import { getSoundSettings, subscribeSoundSettings, type SoundSettings } from '../../lib/soundPreference'
import type { BladeDisplayState } from '../../lib/bladeDisplay'

/**
 * Original, fully synthesised blade sounds (Web Audio only — no files, no
 * samples, no new dependency). Output chain: sources → master gain (volume) →
 * compressor/limiter → destination. Every start/stop is ramped so nothing
 * clicks. The context is created lazily and only when sound is actually
 * wanted; it never plays while the window is hidden or during the boot intro.
 */

const RED_PERIOD = 1.15 // seconds — the visual heartbeat is 1.15 s (never faster than 1/s)
const HUM_IDLE = 0.04
const HUM_BOOST = 0.1

function holdParam(param: AudioParam, time: number): void {
  const holdable = param as AudioParam & { cancelAndHoldAtTime?: (t: number) => void }
  if (typeof holdable.cancelAndHoldAtTime === 'function') {
    holdable.cancelAndHoldAtTime(time)
  } else {
    param.cancelScheduledValues(time)
    param.setValueAtTime(param.value, time)
  }
}

function makeNoise(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 1.5)
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buffer.getChannelData(0)
  for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1
  return buffer
}

interface NoiseOptions {
  type: BiquadFilterType
  freq: number
  q?: number
  peak: number
  attack?: number
}

class BladeSoundEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private limiter: DynamicsCompressorNode | null = null
  private noiseBuffer: AudioBuffer | null = null

  private humGain: GainNode | null = null
  private humBoostUntil = 0
  private humMuted = false

  private redGain: GainNode | null = null
  private redActive = false
  private crackleTimer: number | null = null

  private settings: SoundSettings = getSoundSettings()
  private hidden = false
  private bootActive = false
  private state: BladeDisplayState = {
    connected: false,
    lit: false,
    level: null,
    charging: false,
    tone: 'off'
  }
  private onBay = false

  constructor() {
    subscribeSoundSettings(() => {
      this.settings = getSoundSettings()
      this.applySettings()
    })

    if (typeof window !== 'undefined') {
      // Safe resume under stricter autoplay policies: a gesture unlocks audio
      // if the context started suspended. No main-process change needed.
      const unlock = (): void => {
        if (this.ctx && this.ctx.state === 'suspended' && !this.hidden && this.settings.enabled) {
          void this.ctx.resume().catch(() => undefined)
        }
      }
      window.addEventListener('pointerdown', unlock, { passive: true })
      window.addEventListener('keydown', unlock)
    }
  }

  private ensureContext(): AudioContext | null {
    if (!this.settings.enabled) return null
    if (!this.ctx) {
      try {
        const Ctor =
          window.AudioContext ??
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
        if (!Ctor) return null

        const ctx = new Ctor()
        const master = ctx.createGain()
        master.gain.value = this.settings.volume

        const limiter = ctx.createDynamicsCompressor()
        limiter.threshold.value = -14
        limiter.knee.value = 8
        limiter.ratio.value = 14
        limiter.attack.value = 0.003
        limiter.release.value = 0.22

        master.connect(limiter)
        limiter.connect(ctx.destination)

        this.ctx = ctx
        this.master = master
        this.limiter = limiter
        this.noiseBuffer = makeNoise(ctx)
      } catch {
        return null
      }
    }

    const ctx = this.ctx
    if (ctx && ctx.state === 'suspended' && !this.hidden) {
      void ctx.resume().catch(() => undefined)
    }
    return ctx
  }

  private noiseBurst(ctx: AudioContext, at: number, duration: number, options: NoiseOptions): void {
    if (!this.noiseBuffer || !this.master) return
    const source = ctx.createBufferSource()
    source.buffer = this.noiseBuffer
    source.loop = true

    const filter = ctx.createBiquadFilter()
    filter.type = options.type
    filter.frequency.value = options.freq
    filter.Q.value = options.q ?? 0.7

    const gain = ctx.createGain()
    const attack = options.attack ?? 0.01
    gain.gain.setValueAtTime(0.0001, at)
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, options.peak), at + attack)
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration)

    source.connect(filter)
    filter.connect(gain)
    gain.connect(this.master)
    source.start(at, Math.random() * 1.2)
    source.stop(at + duration + 0.02)
  }

  private ensureHum(ctx: AudioContext): void {
    if (this.humGain || !this.master) return

    const gain = ctx.createGain()
    gain.gain.value = 0

    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.value = 700
    filter.Q.value = 0.5

    const a = ctx.createOscillator()
    a.type = 'sine'
    a.frequency.value = 110
    const ga = ctx.createGain()
    ga.gain.value = 0.6

    const b = ctx.createOscillator()
    b.type = 'triangle'
    b.frequency.value = 165
    const gb = ctx.createGain()
    gb.gain.value = 0.35

    a.connect(ga)
    b.connect(gb)
    ga.connect(filter)
    gb.connect(filter)
    filter.connect(gain)
    gain.connect(this.master)
    a.start()
    b.start()
    this.humGain = gain
  }

  private ensureRed(ctx: AudioContext): void {
    if (this.redGain || !this.master) return

    const enable = ctx.createGain()
    enable.gain.value = 0
    enable.connect(this.master)

    const throb = ctx.createGain()
    throb.gain.value = 0.075

    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.value = 46

    const lfo = ctx.createOscillator()
    lfo.type = 'sine'
    lfo.frequency.value = 1 / RED_PERIOD
    const depth = ctx.createGain()
    depth.gain.value = 0.075

    lfo.connect(depth)
    depth.connect(throb.gain)
    osc.connect(throb)
    throb.connect(enable)
    osc.start()
    lfo.start()
    this.redGain = enable
  }

  private humTarget(): number {
    const lit = this.state.lit && this.state.connected
    const wanted =
      lit &&
      this.onBay &&
      this.settings.idleHum &&
      this.settings.enabled &&
      !this.hidden &&
      !this.bootActive &&
      !this.humMuted
    return wanted ? HUM_IDLE : 0
  }

  ignite(): void {
    if (!this.settings.enabled || this.hidden || this.bootActive) return
    const ctx = this.ensureContext()
    if (!ctx || !this.master) return
    this.humMuted = false

    const t = ctx.currentTime + 0.02

    // Rising electric zap.
    const zap = ctx.createOscillator()
    zap.type = 'sawtooth'
    zap.frequency.setValueAtTime(110, t)
    zap.frequency.exponentialRampToValueAtTime(880, t + 0.32)
    const zapFilter = ctx.createBiquadFilter()
    zapFilter.type = 'lowpass'
    zapFilter.frequency.setValueAtTime(900, t)
    zapFilter.frequency.exponentialRampToValueAtTime(3200, t + 0.25)
    const zapGain = ctx.createGain()
    zapGain.gain.setValueAtTime(0.0001, t)
    zapGain.gain.exponentialRampToValueAtTime(0.18, t + 0.04)
    zapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.38)
    zap.connect(zapFilter)
    zapFilter.connect(zapGain)
    zapGain.connect(this.master)
    zap.start(t)
    zap.stop(t + 0.42)

    // Crackle over the top of the zap.
    this.noiseBurst(ctx, t, 0.38, { type: 'highpass', freq: 1400, peak: 0.12, attack: 0.03 })

    // Low thump under it.
    const thump = ctx.createOscillator()
    thump.type = 'sine'
    thump.frequency.setValueAtTime(86, t)
    thump.frequency.exponentialRampToValueAtTime(40, t + 0.42)
    const thumpGain = ctx.createGain()
    thumpGain.gain.setValueAtTime(0.0001, t)
    thumpGain.gain.exponentialRampToValueAtTime(0.38, t + 0.03)
    thumpGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.55)
    thump.connect(thumpGain)
    thumpGain.connect(this.master)
    thump.start(t)
    thump.stop(t + 0.58)

    // Quiet two-tone hum fading in, then settling to the idle level (or out).
    this.ensureHum(ctx)
    if (this.humGain) {
      const gain = this.humGain.gain
      holdParam(gain, t)
      gain.setValueAtTime(0, t)
      gain.linearRampToValueAtTime(HUM_BOOST, t + 0.28)
      gain.linearRampToValueAtTime(this.humTarget(), t + 0.95)
      this.humBoostUntil = t + 0.95
    }
  }

  retract(): void {
    if (!this.settings.enabled || this.hidden || this.bootActive) return
    const ctx = this.ensureContext()
    if (!ctx || !this.master) return

    const t = ctx.currentTime + 0.01
    this.humMuted = true
    this.humBoostUntil = 0

    // Hum cut at the hilt.
    if (this.humGain) {
      const gain = this.humGain.gain
      holdParam(gain, t)
      gain.linearRampToValueAtTime(0, t + 0.06)
    }

    // Falling sweep with crackle, short fade so it never clicks.
    const sweep = ctx.createOscillator()
    sweep.type = 'sawtooth'
    sweep.frequency.setValueAtTime(560, t)
    sweep.frequency.exponentialRampToValueAtTime(65, t + 0.34)
    const filter = ctx.createBiquadFilter()
    filter.type = 'lowpass'
    filter.frequency.setValueAtTime(2600, t)
    filter.frequency.exponentialRampToValueAtTime(600, t + 0.34)
    const gain = ctx.createGain()
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.16, t + 0.03)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.4)
    sweep.connect(filter)
    filter.connect(gain)
    gain.connect(this.master)
    sweep.start(t)
    sweep.stop(t + 0.44)

    this.noiseBurst(ctx, t, 0.3, { type: 'bandpass', freq: 1500, peak: 0.09, attack: 0.02 })
    this.stopRed()
  }

  private startRed(): void {
    if (this.redActive) return
    const ctx = this.ensureContext()
    if (!ctx || !this.master) return
    this.ensureRed(ctx)
    if (!this.redGain) return

    this.redActive = true
    const t = ctx.currentTime
    const gain = this.redGain.gain
    holdParam(gain, t)
    gain.setValueAtTime(0, t)
    gain.linearRampToValueAtTime(1, t + 0.3)
    this.scheduleCrackle()
  }

  private stopRed(): void {
    this.redActive = false
    if (this.crackleTimer !== null) {
      window.clearTimeout(this.crackleTimer)
      this.crackleTimer = null
    }
    if (this.redGain && this.ctx) {
      const t = this.ctx.currentTime
      const gain = this.redGain.gain
      holdParam(gain, t)
      gain.linearRampToValueAtTime(0, t + 0.25)
    }
  }

  private scheduleCrackle(): void {
    if (this.crackleTimer !== null) return
    const delay = 320 + Math.random() * 520
    this.crackleTimer = window.setTimeout(() => {
      this.crackleTimer = null
      if (!this.redActive || !this.ctx || !this.master || this.hidden || !this.settings.enabled) {
        return
      }
      const t = this.ctx.currentTime + 0.01
      this.noiseBurst(this.ctx, t, 0.04 + Math.random() * 0.07, {
        type: 'bandpass',
        freq: 1400 + Math.random() * 2200,
        q: 1.2,
        peak: 0.05 + Math.random() * 0.03,
        attack: 0.004
      })
      this.scheduleCrackle()
    }, delay)
  }

  private applySettings(): void {
    const ctx = this.ctx
    const master = this.master
    if (ctx && master) {
      const target = this.settings.enabled ? this.settings.volume : 0
      const t = ctx.currentTime
      holdParam(master.gain, t)
      master.gain.linearRampToValueAtTime(target, t + 0.05)
    }
    if (!this.settings.enabled) this.stopRed()
    this.applyState()
  }

  setState(state: BladeDisplayState, onBay: boolean): void {
    this.state = state
    this.onBay = onBay
    if (!state.lit) this.humMuted = false
    this.applyState()
  }

  private applyState(): void {
    const lit = this.state.lit && this.state.connected
    const redWanted =
      lit &&
      this.state.tone === 'red' &&
      this.onBay &&
      !this.hidden &&
      !this.bootActive &&
      this.settings.enabled

    if (redWanted) this.startRed()
    else this.stopRed()

    const humWanted =
      lit &&
      this.onBay &&
      this.settings.idleHum &&
      this.settings.enabled &&
      !this.hidden &&
      !this.bootActive &&
      !this.humMuted

    if (humWanted && !this.humGain) {
      const ctx = this.ensureContext()
      if (ctx) this.ensureHum(ctx)
    }

    if (this.humGain && this.ctx) {
      const t = this.ctx.currentTime
      if (t >= this.humBoostUntil) {
        const gain = this.humGain.gain
        holdParam(gain, t)
        gain.linearRampToValueAtTime(this.humTarget(), t + 0.3)
      }
    }
  }

  setHidden(hidden: boolean): void {
    if (this.hidden === hidden) return
    this.hidden = hidden

    if (hidden) {
      this.stopRed()
      if (this.humGain && this.ctx) {
        const t = this.ctx.currentTime
        const gain = this.humGain.gain
        holdParam(gain, t)
        gain.linearRampToValueAtTime(0, t + 0.08)
      }
      if (this.ctx) void this.ctx.suspend().catch(() => undefined)
    } else {
      if (this.ctx && this.settings.enabled) void this.ctx.resume().catch(() => undefined)
      this.applyState()
    }
  }

  setBootActive(active: boolean): void {
    if (this.bootActive === active) return
    this.bootActive = active
    if (active) {
      this.stopRed()
      if (this.humGain && this.ctx) {
        const t = this.ctx.currentTime
        const gain = this.humGain.gain
        holdParam(gain, t)
        gain.linearRampToValueAtTime(0, t + 0.05)
      }
    }
    this.applyState()
  }
}

export const bladeSound = new BladeSoundEngine()

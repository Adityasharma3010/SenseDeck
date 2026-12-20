/**
 * One full-window 2D effects layer. Everything is additive and decorative:
 * streaks, particles, sparks, shockwaves, arcs and light columns. The layer
 * never draws while the window is hidden or reduced motion is requested, and
 * it lowers its particle budget if frames start to slip.
 */

export type FxTier = 1 | 0.6 | 0.35

export interface FxStats {
  fps: number
  tier: FxTier
  particles: number
  lastChange: string | null
}

export interface BurstOptions {
  count?: number
  color?: string
  speed?: number
  spread?: number
  angle?: number
  gravity?: number
  drag?: number
  life?: number
  size?: number
}

export interface SparkOptions extends BurstOptions {
  trail?: number
}

export interface ShockwaveOptions {
  maxR?: number
  duration?: number
  width?: number
  color?: string
}

export interface ArcOptions {
  /** Fraction of a full turn, 0..1, clockwise from the top. */
  sweep?: number
  duration?: number
  width?: number
  color?: string
}

export interface ColumnOptions {
  duration?: number
  width?: number
  color?: string
}

export interface TouchFingerFx {
  slot: number
  active: boolean
  /** Viewport CSS pixels. */
  x: number
  /** Viewport CSS pixels. */
  y: number
  color: string
}

interface Streak {
  angle: number
  dist: number
  speed: number
  length: number
  width: number
  color: string
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  age: number
  life: number
  size: number
  color: string
  gravity: number
  drag: number
  spark: boolean
  trail: number
}

interface Wave {
  x: number
  y: number
  age: number
  life: number
  maxR: number
  width: number
  color: string
}

interface ArcFx {
  cx: number
  cy: number
  radius: number
  sweep: number
  age: number
  life: number
  width: number
  color: string
}

interface ColumnFx {
  x: number
  top: number
  bottom: number
  age: number
  life: number
  width: number
  color: string
}

interface Mote {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  phase: number
  phaseSpeed: number
  alpha: number
  color: string
}

interface JumpStreak {
  angle: number
  start: number
  reach: number
  maxLen: number
  width: number
  alpha: number
}

interface JumpFx {
  age: number
  life: number
  peak: number
  color: string
  streaks: JumpStreak[]
}

interface TouchTrailPoint {
  x: number
  y: number
  age: number
}

interface TouchFingerState {
  slot: number
  active: boolean
  x: number
  y: number
  color: string
  trail: TouchTrailPoint[]
}

const TAU = Math.PI * 2
const DEFAULT_COLOR = '#7fc8ff'
const MAX_PARTICLES = 700
const MAX_TOUCH_FINGERS = 2
const MAX_TOUCH_TRAIL_POINTS = 24
const TOUCH_TRAIL_LIFE = 0.22
const TOUCH_TRAIL_MIN_DIST = 1.5

// Quality fallback: ignore startup frames so window load, the ~3.5 s boot
// intro and compositor warm-up never count, then require sustained motion.
// Resuming from hidden/minimised only needs a short settle window.
const LAUNCH_WARMUP_MS = 4000
const RESUME_WARMUP_MS = 1000
const LINK_WARMUP_MS = 1500
const LOW_FPS = 45
const LOW_HOLD_SECONDS = 1.5
const HIGH_FPS = 58
const HIGH_HOLD_SECONDS = 3
const EMA_ALPHA = 0.08

function rgba(hex: string, alpha: number): string {
  const raw = hex.replace('#', '')
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw
  const value = Number.parseInt(full, 16)

  if (Number.isNaN(value)) return `rgba(127, 200, 255, ${alpha})`

  return `rgba(${(value >> 16) & 255}, ${(value >> 8) & 255}, ${value & 255}, ${alpha})`
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function parseHex(hex: string): [number, number, number] | null {
  const raw = hex.trim().replace('#', '')
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw
  if (!/^[0-9a-f]{6}$/i.test(full)) return null
  const value = Number.parseInt(full, 16)
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255]
}

/** Mix two hex colours; returns a hex colour (fallback light-blue base). */
function mixHex(from: string, to: string, amount: number): string {
  const a = parseHex(from) ?? [45, 125, 255]
  const b = parseHex(to) ?? [255, 255, 255]
  const channel = (index: number): string =>
    Math.round(a[index] + (b[index] - a[index]) * amount)
      .toString(16)
      .padStart(2, '0')
  return `#${channel(0)}${channel(1)}${channel(2)}`
}

export class EffectsLayer {
  private canvas: HTMLCanvasElement | null = null
  private ctx: CanvasRenderingContext2D | null = null
  private dpr = 1
  private width = 0
  private height = 0

  private streaks: Streak[] = []
  private particles: Particle[] = []
  private waves: Wave[] = []
  private arcs: ArcFx[] = []
  private columns: ColumnFx[] = []
  private motes: Mote[] = []
  private touchFingers: TouchFingerState[] = []
  private ambient = false
  private jump: JumpFx | null = null

  private raf = 0
  private lastFrame = 0
  private paused = false
  private reduced = false
  private hyperUntil = 0
  private hyperAccumulator = 0
  private hyperColor = DEFAULT_COLOR

  private tier: FxTier = 1
  private tierListeners = new Set<(tier: FxTier) => void>()
  private fps = 60
  private lastChange: string | null = null

  private launchedAt = 0
  private resumedAt = 0
  private resumeKind: 'launch' | 'resume' | 'connect' = 'launch'
  private activity = 'fx'
  private warmupUntil = 0
  private emaFrameMs = 1000 / 60
  private lowTime = 0
  private lowStartedAt = 0
  private lowSlowestMs = 0
  private lowFrames = 0
  private highTime = 0

  attach(canvas: HTMLCanvasElement): void {
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.resize()
    this.launchedAt = performance.now()
    this.beginWarmup('launch', this.launchedAt)
    window.addEventListener('resize', this.resize)
    this.ensureLoop()
  }

  detach(): void {
    window.removeEventListener('resize', this.resize)
    this.stopLoop()
    this.canvas = null
    this.ctx = null
    this.clearTransient()
  }

  setPaused(paused: boolean): void {
    if (this.paused === paused) return
    this.paused = paused

    if (paused) {
      this.touchFingers = []
      this.stopLoop()
    } else {
      // Returning from hidden/minimised: skip the first second of frames so
      // the restore hitch is never read as a slow effect.
      this.lastFrame = 0
      this.beginWarmup('resume', performance.now())
      this.ensureLoop()
    }
  }

  /** Labels the next tier-change log with what kicked the effects off. */
  markActivity(activity: string): void {
    this.activity = activity
  }

  /**
   * Skips the connect/disconnect burst frames (~1.5 s) so they never count
   * toward the low-FPS hold. Same pattern as launch/resume warmup.
   */
  warmupLink(): void {
    if (this.paused) return
    this.beginWarmup('connect', performance.now())
  }

  setReduced(reduced: boolean): void {
    this.reduced = reduced
    if (reduced) {
      this.clearTransient()
      this.stopLoop()
    } else {
      this.ensureLoop()
    }
  }

  /** Ambient drifting motes for the idle layer; stops the loop when off. */
  setAmbient(enabled: boolean): void {
    if (this.ambient === enabled) return
    this.ambient = enabled
    if (enabled) {
      this.ensureMotes()
      this.ensureLoop()
    } else {
      this.motes = []
      if (!this.hasActivity()) this.stopLoop()
    }
  }

  getStats(): FxStats {
    return {
      fps: Math.round(this.fps),
      tier: this.tier,
      particles: this.streaks.length + this.particles.length,
      lastChange: this.lastChange
    }
  }

  /** Read-only view of the current quality tier for render layers. */
  getTier(): FxTier {
    return this.tier
  }

  /** Read-only subscription fired when the tier changes; never steps it. */
  subscribeTier(listener: (tier: FxTier) => void): () => void {
    this.tierListeners.add(listener)
    return () => {
      this.tierListeners.delete(listener)
    }
  }

  clearTransient(): void {
    this.streaks = []
    this.particles = []
    this.waves = []
    this.arcs = []
    this.columns = []
    this.motes = []
    this.touchFingers = []
    this.jump = null
    this.hyperUntil = 0
  }

  /** Streaks racing outward from the viewport centre. */
  hyperspace(durationMs = 900, color = '#dcefff'): void {
    if (this.reduced || !this.ctx) return
    this.hyperColor = color
    this.hyperUntil = performance.now() + durationMs
    this.hyperAccumulator = 0
    this.ensureLoop()
  }

  stopHyperspace(): void {
    this.hyperUntil = 0
  }

  /**
   * Hyperspace jump pass for page changes: star streaks radiating from the
   * centre that accelerate outward, plus a soft centre flash peaking at
   * `peakMs`. Only one pass can exist; calling again replaces the previous.
   * Returns false when the canvas/reduced-motion path cannot draw it.
   */
  hyperspaceJump(durationMs = 380, peakMs = 150, color = '#dcefff'): boolean {
    if (this.reduced || !this.ctx) return false

    const life = Math.max(0.12, durationMs / 1000)
    const peak = clamp(peakMs / 1000, 0.001, life * 0.95)
    const count = this.tier === 1 ? 90 : 40
    const diagonal = Math.hypot(this.width, this.height) || Math.max(this.width, this.height) || 1000
    const streaks: JumpStreak[] = []

    for (let index = 0; index < count; index += 1) {
      streaks.push({
        angle: Math.random() * TAU,
        start: Math.random() * Math.min(this.width, this.height) * 0.035,
        reach: 0.7 + Math.random() * 0.55,
        maxLen: (diagonal * 0.045) * (0.7 + Math.random() * 1.1),
        width: 0.8 + Math.random() * 1.5,
        alpha: 0.55 + Math.random() * 0.45
      })
    }

    this.jump = { age: 0, life, peak, color, streaks }
    this.ensureLoop()
    return true
  }

  /** Cancels the jump pass and clears its pixels immediately. */
  stopJump(): void {
    if (!this.jump) return
    this.jump = null
    if (!this.ctx) return
    this.draw()
    if (!this.hasActivity()) this.stopLoop()
  }

  burst(x: number, y: number, options: BurstOptions = {}): void {
    if (this.reduced || !this.ctx) return

    const {
      color = DEFAULT_COLOR,
      speed = 280,
      spread = TAU,
      angle = 0,
      gravity = 140,
      drag = 0.72,
      life = 1,
      size = 2,
      count = 70
    } = options
    const total = Math.round(count * this.tier)

    for (let index = 0; index < total; index += 1) {
      if (this.particles.length >= MAX_PARTICLES) break
      const direction = angle + (Math.random() - 0.5) * spread
      const velocity = speed * (0.25 + Math.random() * 0.95)
      this.particles.push({
        x,
        y,
        vx: Math.cos(direction) * velocity,
        vy: Math.sin(direction) * velocity,
        age: 0,
        life: life * (0.55 + Math.random() * 0.9),
        size: size * (0.5 + Math.random()),
        color,
        gravity,
        drag,
        spark: false,
        trail: 0
      })
    }

    this.ensureLoop()
  }

  sparks(x: number, y: number, options: SparkOptions = {}): void {
    if (this.reduced || !this.ctx) return

    const {
      color = '#ffd9a0',
      speed = 110,
      spread = Math.PI * 1.5,
      angle = -Math.PI / 2,
      gravity = 620,
      drag = 0.94,
      life = 1,
      size = 1.6,
      count = 26,
      trail = 0.028
    } = options
    const total = Math.round(count * this.tier)

    for (let index = 0; index < total; index += 1) {
      if (this.particles.length >= MAX_PARTICLES) break
      const direction = angle + (Math.random() - 0.5) * spread
      const velocity = speed * (0.3 + Math.random())
      this.particles.push({
        x,
        y,
        vx: Math.cos(direction) * velocity,
        vy: Math.sin(direction) * velocity,
        age: 0,
        life: life * (0.6 + Math.random() * 0.8),
        size: size * (0.55 + Math.random()),
        color,
        gravity,
        drag,
        spark: true,
        trail: trail * (0.6 + Math.random())
      })
    }

    this.ensureLoop()
  }

  shockwave(x: number, y: number, options: ShockwaveOptions = {}): void {
    if (this.reduced || !this.ctx) return

    const { maxR = 190, duration = 0.8, width = 2.5, color = DEFAULT_COLOR } = options
    this.waves.push({
      x,
      y,
      age: 0,
      life: duration,
      maxR,
      width,
      color
    })

    this.ensureLoop()
  }

  arc(cx: number, cy: number, radius: number, sweep: number, options: ArcOptions = {}): void {
    if (this.reduced || !this.ctx) return

    const { duration = 1, width = 3, color = DEFAULT_COLOR } = options
    this.arcs.push({
      cx,
      cy,
      radius,
      sweep: clamp(sweep, 0, 1),
      age: 0,
      life: duration,
      width,
      color
    })

    this.ensureLoop()
  }

  column(x: number, top: number, bottom: number, options: ColumnOptions = {}): void {
    if (this.reduced || !this.ctx) return

    const { duration = 1.2, width = 46, color = '#9fd0ff' } = options
    this.columns.push({ x, top, bottom, age: 0, life: duration, width, color })

    this.ensureLoop()
  }

  /**
   * Live touchpad fingers (up to 2). Moving fingers append capped trail points;
   * holding keeps the dot still while old trail points age out; lifting hides
   * the dot and lets the trail fade. Reduced motion draws no trail here.
   */
  setTouchFingers(fingers: TouchFingerFx[]): void {
    if (this.reduced) {
      this.touchFingers = []
      return
    }

    const next = new Map<number, TouchFingerState>()
    for (const state of this.touchFingers) next.set(state.slot, state)
    const handled = new Set<number>()

    for (const finger of fingers.slice(0, MAX_TOUCH_FINGERS)) {
      const active =
        Boolean(finger.active) && Number.isFinite(finger.x) && Number.isFinite(finger.y)
      let state = next.get(finger.slot)

      if (!state) {
        if (!active) continue
        state = {
          slot: finger.slot,
          active: false,
          x: 0,
          y: 0,
          color: finger.color,
          trail: []
        }
        next.set(finger.slot, state)
      }

      const wasActive = state.active
      state.color = finger.color
      handled.add(finger.slot)

      if (!active) {
        state.active = false
        continue
      }

      const moved =
        !wasActive ||
        state.trail.length === 0 ||
        Math.hypot(finger.x - state.x, finger.y - state.y) >= TOUCH_TRAIL_MIN_DIST

      state.active = true
      state.x = finger.x
      state.y = finger.y

      if (moved) {
        state.trail.push({ x: finger.x, y: finger.y, age: 0 })
        if (state.trail.length > MAX_TOUCH_TRAIL_POINTS) {
          state.trail.splice(0, state.trail.length - MAX_TOUCH_TRAIL_POINTS)
        }
      }
    }

    for (const state of next.values()) {
      if (!handled.has(state.slot)) state.active = false
    }

    this.touchFingers = Array.from(next.values()).filter(
      (state) => state.active || state.trail.length > 0
    )

    if (this.touchFingers.length > 0) this.ensureLoop()
  }

  /** Clears touch dots and trails (disconnect, hidden window, unmount). */
  clearTouch(): void {
    if (this.touchFingers.length === 0) return
    this.touchFingers = []
    if (!this.hasActivity()) {
      this.draw()
      this.stopLoop()
    }
  }

  private resize = (): void => {
    if (!this.canvas) return

    this.dpr = Math.min(2, window.devicePixelRatio || 1)
    this.width = window.innerWidth
    this.height = window.innerHeight
    this.canvas.width = Math.round(this.width * this.dpr)
    this.canvas.height = Math.round(this.height * this.dpr)
    this.ctx = this.canvas.getContext('2d')
    this.ctx?.setTransform(this.dpr, 0, 0, this.dpr, 0, 0)
    if (this.ambient) this.motes = []
  }

  private ensureLoop(): void {
    if (this.raf || this.paused || this.reduced || !this.ctx) return
    this.raf = requestAnimationFrame(this.frame)
  }

  private stopLoop(): void {
    if (this.raf) {
      cancelAnimationFrame(this.raf)
      this.raf = 0
    }
    this.lastFrame = 0
    this.lowTime = 0
    this.highTime = 0
  }

  private beginWarmup(kind: 'launch' | 'resume' | 'connect', at: number): void {
    this.resumedAt = at
    this.resumeKind = kind
    this.warmupUntil =
      at +
      (kind === 'launch'
        ? LAUNCH_WARMUP_MS
        : kind === 'resume'
          ? RESUME_WARMUP_MS
          : LINK_WARMUP_MS)
    this.emaFrameMs = 1000 / 60
    this.lowTime = 0
    this.highTime = 0
    this.lowStartedAt = 0
    this.lowSlowestMs = 0
    this.lowFrames = 0
  }

  private frame = (): void => {
    this.raf = 0
    if (this.paused || this.reduced || !this.ctx) return

    const now = performance.now()
    const raw = this.lastFrame === 0 ? 1 / 60 : (now - this.lastFrame) / 1000
    const dt = clamp(raw, 0.001, 0.05)
    this.lastFrame = now

    this.sampleFrame(now, raw)
    this.spawnHyperspace(dt)

    this.updateAmbient(dt)
    this.updateParticles(dt)
    this.updateEffects(dt)
    this.draw()

    if (this.hasActivity()) {
      this.raf = requestAnimationFrame(this.frame)
    } else {
      this.lastFrame = 0
      this.lowTime = 0
      this.highTime = 0
    }
  }

  private sampleFrame(now: number, raw: number): void {
    const frameMs = raw * 1000

    if (now < this.warmupUntil) {
      this.lowTime = 0
      this.highTime = 0
      return
    }

    // Smooth frame time so one long frame cannot trigger a step down.
    const boundedMs = Math.min(frameMs, 200)
    this.emaFrameMs += (boundedMs - this.emaFrameMs) * EMA_ALPHA
    const smoothedFps = 1000 / this.emaFrameMs
    this.fps = smoothedFps
    const elapsed = Math.min(raw, 0.25)

    if (smoothedFps < LOW_FPS) {
      this.highTime = 0

      if (this.tier > 0.35) {
        if (this.lowTime === 0) {
          this.lowStartedAt = now
          this.lowSlowestMs = frameMs
          this.lowFrames = 0
        }
        this.lowTime += elapsed
        this.lowSlowestMs = Math.max(this.lowSlowestMs, frameMs)
        this.lowFrames += 1

        if (this.lowTime >= LOW_HOLD_SECONDS) {
          this.stepDown(now, frameMs)
          this.lowTime = 0
        }
      }
      return
    }

    this.lowTime = 0

    if (smoothedFps >= HIGH_FPS && this.tier < 1) {
      this.highTime += elapsed
      if (this.highTime >= HIGH_HOLD_SECONDS) {
        this.stepUp(now, frameMs)
        this.highTime = 0
      }
    } else {
      this.highTime = 0
    }
  }

  private stepDown(now: number, frameMs: number): void {
    const from = this.tier
    const to: FxTier = from === 1 ? 0.6 : 0.35
    this.tier = to
    this.reportTierChange('down', from, to, now, frameMs)
    this.notifyTier()
  }

  private stepUp(now: number, frameMs: number): void {
    const from = this.tier
    const to: FxTier = from === 0.35 ? 0.6 : 1
    this.tier = to
    this.reportTierChange('up', from, to, now, frameMs)
    this.notifyTier()
  }

  private notifyTier(): void {
    for (const listener of this.tierListeners) listener(this.tier)
  }

  private reportTierChange(
    direction: 'down' | 'up',
    from: FxTier,
    to: FxTier,
    now: number,
    frameMs: number
  ): void {
    const sinceLaunch = Math.round(now - this.launchedAt)
    const sinceResume = Math.round(now - this.resumedAt)
    const atResume =
      this.resumeKind === 'resume' && this.resumedAt > this.launchedAt + 50
    const phase =
      atResume && sinceResume < 10_000
        ? `after hidden→visible (${sinceResume} ms since resume)`
        : this.activity !== 'fx'
          ? `${this.activity} (${sinceLaunch} ms since launch)`
          : sinceLaunch < 5_000
            ? `window load (${sinceLaunch} ms since launch)`
            : `${this.activity} (${sinceLaunch} ms since launch)`

    const detail = {
      direction,
      from,
      to,
      phase,
      activity: this.activity,
      sinceLaunchMs: sinceLaunch,
      sinceResumeMs: sinceResume,
      resumeKind: this.resumeKind,
      frameMs: Math.round(frameMs * 10) / 10,
      slowestFrameMs: direction === 'down' ? Math.round(this.lowSlowestMs * 10) / 10 : undefined,
      lowFrames: direction === 'down' ? this.lowFrames : undefined,
      lowWindowMs:
        direction === 'down' && this.lowStartedAt !== 0
          ? Math.round(now - this.lowStartedAt)
          : undefined,
      smoothedFps: Math.round(this.fps)
    }

    this.lastChange = `${from}→${to} @${(sinceLaunch / 1000).toFixed(1)}s ${this.activity}`

    if (import.meta.env.DEV) {
      console.info(`[fx] tier ${from} → ${to} · ${phase}`, detail)
    }
  }

  private spawnHyperspace(dt: number): void {
    if (performance.now() >= this.hyperUntil) return

    this.hyperAccumulator += dt * 620 * this.tier
    const cx = this.width / 2
    const cy = this.height / 2
    let spawned = 0

    while (this.hyperAccumulator >= 1 && spawned < 90) {
      this.hyperAccumulator -= 1
      spawned += 1
      if (this.streaks.length > 320 * this.tier) continue

      const angle = Math.random() * TAU
      const radius = Math.random() * 24
      this.streaks.push({
        angle,
        dist: Math.hypot(cx, cy) * 0.08 + radius,
        speed: 900 + Math.random() * 1900,
        length: 0.035 + Math.random() * 0.075,
        width: 0.7 + Math.random() * 1.8,
        color: this.hyperColor
      })
    }
  }

  private ensureMotes(): void {
    if (!this.ambient || this.motes.length || this.width === 0 || this.height === 0) return

    const count = Math.round(26 * this.tier)
    for (let index = 0; index < count; index += 1) {
      this.motes.push({
        x: Math.random() * this.width,
        y: Math.random() * this.height,
        vx: (Math.random() - 0.5) * 6,
        vy: -(4 + Math.random() * 10),
        size: 0.6 + Math.random() * 1.3,
        phase: Math.random() * TAU,
        phaseSpeed: 0.4 + Math.random(),
        alpha: 0.18 + Math.random() * 0.35,
        color: Math.random() < 0.3 ? '#dcefff' : '#9fd0ff'
      })
    }
  }

  private updateAmbient(dt: number): void {
    if (!this.ambient) return
    this.ensureMotes()

    const budget = Math.round(26 * this.tier)
    if (this.motes.length > budget) this.motes.length = budget

    for (const mote of this.motes) {
      mote.x += mote.vx * dt
      mote.y += mote.vy * dt
      mote.phase += mote.phaseSpeed * dt

      if (mote.y < -10) {
        mote.y = this.height + 10
        mote.x = Math.random() * this.width
      }
      if (mote.x < -10) mote.x = this.width + 10
      else if (mote.x > this.width + 10) mote.x = -10
    }
  }

  private updateParticles(dt: number): void {
    const alive: Particle[] = []

    for (const particle of this.particles) {
      particle.age += dt
      if (particle.age >= particle.life) continue

      particle.vy += particle.gravity * dt
      particle.vx *= Math.pow(particle.drag, dt * 60)
      particle.vy *= Math.pow(particle.drag, dt * 60)
      particle.x += particle.vx * dt
      particle.y += particle.vy * dt

      if (particle.y > this.height + 60) continue
      alive.push(particle)
    }

    this.particles = alive
  }

  private updateEffects(dt: number): void {
    for (const streak of this.streaks) {
      streak.dist += streak.speed * dt
    }
    this.streaks = this.streaks.filter(
      (streak) => streak.dist < Math.hypot(this.width, this.height) * 0.62
    )

    this.waves = this.waves.filter((wave) => {
      wave.age += dt
      return wave.age < wave.life
    })
    this.arcs = this.arcs.filter((arc) => {
      arc.age += dt
      return arc.age < arc.life
    })
    this.columns = this.columns.filter((column) => {
      column.age += dt
      return column.age < column.life
    })

    if (this.jump) {
      this.jump.age += dt
      if (this.jump.age >= this.jump.life) {
        this.jump = null
      } else {
        const budget = this.tier === 1 ? 90 : 40
        if (this.jump.streaks.length > budget) this.jump.streaks.length = budget
      }
    }

    if (this.touchFingers.length > 0) {
      for (const finger of this.touchFingers) {
        for (const point of finger.trail) point.age += dt
        finger.trail = finger.trail.filter((point) => point.age < TOUCH_TRAIL_LIFE)
      }
      this.touchFingers = this.touchFingers.filter(
        (finger) => finger.active || finger.trail.length > 0
      )
    }
  }

  private hasActivity(): boolean {
    return (
      this.ambient ||
      this.jump !== null ||
      this.streaks.length > 0 ||
      this.particles.length > 0 ||
      this.waves.length > 0 ||
      this.arcs.length > 0 ||
      this.columns.length > 0 ||
      this.touchFingers.length > 0 ||
      performance.now() < this.hyperUntil
    )
  }

  private draw(): void {
    const ctx = this.ctx
    if (!ctx) return

    ctx.clearRect(0, 0, this.width, this.height)
    ctx.globalCompositeOperation = 'lighter'

    this.drawJump(ctx)
    this.drawColumns(ctx)
    this.drawWaves(ctx)
    this.drawArcs(ctx)
    this.drawStreaks(ctx)
    this.drawMotes(ctx)
    this.drawParticles(ctx)
    this.drawTouch(ctx)

    ctx.globalCompositeOperation = 'source-over'
  }

  private drawJump(ctx: CanvasRenderingContext2D): void {
    const jump = this.jump
    if (!jump) return

    const u = clamp(jump.age / jump.life, 0, 1)
    const peakU = clamp(jump.peak / jump.life, 0.001, 0.999)
    const cx = this.width / 2
    const cy = this.height / 2
    const maxR = Math.hypot(this.width, this.height) * 0.62

    // Flash: eases up to full at the swap peak, then fades out by the end.
    const flash =
      u <= peakU
        ? Math.pow(u / peakU, 2.2)
        : Math.pow(Math.max(0, 1 - (u - peakU) / (1 - peakU)), 1.5)

    if (flash > 0.001) {
      const radius = Math.max(this.width, this.height) * 0.62
      const flashTint = mixHex(jump.color, '#dcefff', 0.6)
      const gradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius)
      gradient.addColorStop(0, rgba('#ffffff', 0.78 * flash))
      gradient.addColorStop(0.24, rgba(flashTint, 0.46 * flash))
      gradient.addColorStop(0.6, rgba(jump.color, 0.16 * flash))
      gradient.addColorStop(1, rgba(jump.color, 0))
      ctx.fillStyle = gradient
      ctx.fillRect(0, 0, this.width, this.height)
    }

    // Streaks: dot → accelerating stretch outward, fading after the peak.
    const rise = clamp(u / 0.1, 0, 1)
    const fall = 1 - clamp((u - peakU) / (1 - peakU), 0, 1)
    const envelope = rise * Math.pow(fall, 1.15)
    if (envelope <= 0.002) return

    const streakTint = mixHex(jump.color, '#ffffff', 0.5)
    const move = Math.pow(u, 2.3)
    const stretch = Math.pow(u, 2)

    for (const streak of jump.streaks) {
      const alpha = streak.alpha * envelope
      const cos = Math.cos(streak.angle)
      const sin = Math.sin(streak.angle)
      const head = streak.start + move * maxR * streak.reach
      const tail = Math.max(streak.start, head - stretch * streak.maxLen)
      const hx = cx + cos * head
      const hy = cy + sin * head
      const tx = cx + cos * tail
      const ty = cy + sin * tail

      if (stretch > 0.015 && head - tail > 0.5) {
        const gradient = ctx.createLinearGradient(tx, ty, hx, hy)
        gradient.addColorStop(0, rgba(streakTint, 0))
        gradient.addColorStop(0.55, rgba(streakTint, alpha * 0.45))
        gradient.addColorStop(1, rgba('#ffffff', alpha * 0.95))
        ctx.strokeStyle = gradient
        ctx.lineWidth = streak.width
        ctx.lineCap = 'round'
        ctx.beginPath()
        ctx.moveTo(tx, ty)
        ctx.lineTo(hx, hy)
        ctx.stroke()
      }

      ctx.beginPath()
      ctx.arc(hx, hy, Math.max(0.45, streak.width * 0.7), 0, TAU)
      ctx.fillStyle = rgba('#ffffff', alpha)
      ctx.fill()
    }
  }

  private drawColumns(ctx: CanvasRenderingContext2D): void {
    for (const column of this.columns) {
      const progress = column.age / column.life
      const alpha = Math.sin(progress * Math.PI) * 0.55
      const width = column.width * (1 - progress * 0.4)
      const gradient = ctx.createLinearGradient(column.x - width / 2, 0, column.x + width / 2, 0)
      gradient.addColorStop(0, rgba(column.color, 0))
      gradient.addColorStop(0.5, rgba(column.color, alpha))
      gradient.addColorStop(1, rgba(column.color, 0))

      ctx.fillStyle = gradient
      ctx.fillRect(column.x - width / 2, column.top, width, column.bottom - column.top)
    }
  }

  private drawMotes(ctx: CanvasRenderingContext2D): void {
    const time = performance.now() / 1000
    for (const mote of this.motes) {
      const twinkle = 0.55 + 0.45 * Math.sin(mote.phase + time * 0.15)
      ctx.beginPath()
      ctx.arc(mote.x, mote.y, mote.size, 0, TAU)
      ctx.fillStyle = rgba(mote.color, mote.alpha * twinkle)
      ctx.fill()
    }
  }

  private drawWaves(ctx: CanvasRenderingContext2D): void {
    for (const wave of this.waves) {
      const progress = wave.age / wave.life
      const eased = 1 - Math.pow(1 - progress, 3)
      const alpha = (1 - progress) * 0.72

      ctx.beginPath()
      ctx.arc(wave.x, wave.y, Math.max(1, wave.maxR * eased), 0, TAU)
      ctx.strokeStyle = rgba(wave.color, alpha)
      ctx.lineWidth = wave.width * (1 - progress * 0.55)
      ctx.stroke()
    }
  }

  private drawArcs(ctx: CanvasRenderingContext2D): void {
    for (const arc of this.arcs) {
      const progress = arc.age / arc.life
      const eased = 1 - Math.pow(1 - progress, 2.4)
      const alpha = (1 - progress * 0.85) * 0.9
      const start = -Math.PI / 2

      ctx.beginPath()
      ctx.arc(arc.cx, arc.cy, arc.radius, start, start + TAU * arc.sweep * eased)
      ctx.strokeStyle = rgba(arc.color, alpha)
      ctx.lineWidth = arc.width
      ctx.lineCap = 'round'
      ctx.stroke()
    }
  }

  private drawStreaks(ctx: CanvasRenderingContext2D): void {
    const cx = this.width / 2
    const cy = this.height / 2

    for (const streak of this.streaks) {
      const cos = Math.cos(streak.angle)
      const sin = Math.sin(streak.angle)
      const head = streak.dist
      const tail = Math.max(0, streak.dist - streak.speed * streak.length)
      const alpha = clamp(0.16 + head / Math.max(1, Math.hypot(cx, cy)) * 0.65, 0, 0.8)

      ctx.beginPath()
      ctx.moveTo(cx + cos * tail, cy + sin * tail)
      ctx.lineTo(cx + cos * head, cy + sin * head)
      ctx.strokeStyle = rgba(streak.color, alpha)
      ctx.lineWidth = streak.width
      ctx.lineCap = 'round'
      ctx.stroke()
    }
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const particle of this.particles) {
      const progress = particle.age / particle.life
      const alpha = Math.max(0, 1 - progress) * (particle.spark ? 0.95 : 0.8)

      if (particle.spark) {
        ctx.beginPath()
        ctx.moveTo(particle.x - particle.vx * particle.trail, particle.y - particle.vy * particle.trail)
        ctx.lineTo(particle.x, particle.y)
        ctx.strokeStyle = rgba(particle.color, alpha)
        ctx.lineWidth = particle.size
        ctx.lineCap = 'round'
        ctx.stroke()
      } else {
        ctx.beginPath()
        ctx.arc(particle.x, particle.y, Math.max(0.4, particle.size * (1 - progress * 0.5)), 0, TAU)
        ctx.fillStyle = rgba(particle.color, alpha)
        ctx.fill()
      }
    }
  }

  private drawTouch(ctx: CanvasRenderingContext2D): void {
    for (const finger of this.touchFingers) {
      const { trail, color } = finger

      for (let index = 1; index < trail.length; index += 1) {
        const from = trail[index - 1]
        const to = trail[index]
        const life = 1 - to.age / TOUCH_TRAIL_LIFE
        if (life <= 0) continue
        ctx.beginPath()
        ctx.moveTo(from.x, from.y)
        ctx.lineTo(to.x, to.y)
        ctx.strokeStyle = rgba(color, life * 0.42)
        ctx.lineWidth = 1 + life * 3
        ctx.lineCap = 'round'
        ctx.stroke()
      }

      for (const point of trail) {
        const life = 1 - point.age / TOUCH_TRAIL_LIFE
        if (life <= 0) continue
        ctx.beginPath()
        ctx.arc(point.x, point.y, 1 + life * 2.6, 0, TAU)
        ctx.fillStyle = rgba(color, life * 0.55)
        ctx.fill()
      }

      if (!finger.active) continue

      const glow = ctx.createRadialGradient(finger.x, finger.y, 0, finger.x, finger.y, 16)
      glow.addColorStop(0, rgba('#ffffff', 0.95))
      glow.addColorStop(0.22, rgba(color, 0.9))
      glow.addColorStop(0.58, rgba(color, 0.3))
      glow.addColorStop(1, rgba(color, 0))

      ctx.fillStyle = glow
      ctx.beginPath()
      ctx.arc(finger.x, finger.y, 16, 0, TAU)
      ctx.fill()

      ctx.beginPath()
      ctx.arc(finger.x, finger.y, 3, 0, TAU)
      ctx.fillStyle = rgba('#ffffff', 0.95)
      ctx.fill()
    }
  }
}

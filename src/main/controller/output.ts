import { TriggerEffect, type Dualsense, type TriggerFeedbackConfig } from 'dualsense-ts'
import {
  INTENSITY_RANGE,
  LIGHTBAR_MAX_MS,
  RGB_RANGE,
  RUMBLE_MAX_MS,
  RUMBLE_PATTERNS,
  TRIGGER_FREQUENCY_RANGE,
  TRIGGER_PERIOD_RANGE,
  TRIGGER_UNIT_RANGE,
  type LightbarParams,
  type OutputResult,
  type RumbleParams,
  type RumblePatternId,
  type RumblePatternSpec,
  type TriggerEffectMode,
  type TriggerEffectParams,
  type TriggerResetParams,
  type TriggerResetSide,
  type TriggerSetParams,
  type TriggerSide
} from '../../shared/output'

/** Default blue restored when a lightbar intent ends or any stop runs. */
const DEFAULT_LIGHTBAR = { r: 0, g: 0, b: 255 } as const

const RUMBLE_KEYS = ['left', 'right', 'durationMs'] as const
const RUMBLE_PATTERN_KEYS = ['patternId'] as const
const LIGHTBAR_KEYS = ['r', 'g', 'b', 'durationMs'] as const
const TRIGGER_RESET_KEYS = ['side'] as const

/** Exact key set per trigger effect mode (side included). */
const TRIGGER_EFFECT_KEYS: Record<TriggerEffectMode, readonly string[]> = {
  off: ['side', 'effect'],
  feedback: ['side', 'effect', 'position', 'strength'],
  weapon: ['side', 'effect', 'start', 'end', 'strength'],
  bow: ['side', 'effect', 'start', 'end', 'strength', 'snapForce'],
  galloping: ['side', 'effect', 'start', 'end', 'firstFoot', 'secondFoot', 'frequency'],
  vibration: ['side', 'effect', 'position', 'amplitude', 'frequency'],
  machine: ['side', 'effect', 'start', 'end', 'amplitudeA', 'amplitudeB', 'frequency', 'period']
}

const TRIGGER_SIDES: readonly TriggerSide[] = ['left', 'right']
const TRIGGER_RESET_SIDES: readonly TriggerResetSide[] = ['left', 'right', 'both']

/** Zone steps used to keep end/secondFoot after their start by clamping. */
const TRIGGER_END_STEP = 1 / 9
const TRIGGER_BOW_STEP = 1 / 8
const TRIGGER_FOOT_STEP = 1 / 7

interface TriggerState {
  left: TriggerSetParams | null
  right: TriggerSetParams | null
}

interface PatternState {
  spec: RumblePatternSpec
  index: number
  token: number
}

export interface OutputLink {
  getController(): Dualsense | null
  /** True only while our own report-recency link is live, not just the library handle. */
  isLinkLive(): boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)
  if (actual.length !== keys.length) return false
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function readDurationMs(value: unknown, max: number): number | null {
  const numeric = readFiniteNumber(value)
  if (numeric === null || numeric <= 0) return null
  return Math.min(max, Math.max(1, Math.round(numeric)))
}

function parseRumble(payload: unknown): RumbleParams | null {
  if (!isRecord(payload) || !hasExactKeys(payload, RUMBLE_KEYS)) return null
  const left = readFiniteNumber(payload.left)
  const right = readFiniteNumber(payload.right)
  const durationMs = readDurationMs(payload.durationMs, RUMBLE_MAX_MS)
  if (left === null || right === null || durationMs === null) return null
  return {
    left: clamp(left, INTENSITY_RANGE.min, INTENSITY_RANGE.max),
    right: clamp(right, INTENSITY_RANGE.min, INTENSITY_RANGE.max),
    durationMs
  }
}

function parseRumblePattern(payload: unknown): RumblePatternSpec | null {
  if (!isRecord(payload) || !hasExactKeys(payload, RUMBLE_PATTERN_KEYS)) return null
  const id = payload.patternId
  if (typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(RUMBLE_PATTERNS, id)) {
    return null
  }
  const spec = RUMBLE_PATTERNS[id as RumblePatternId]
  if (spec.totalMs > RUMBLE_MAX_MS || spec.steps.length === 0) return null
  return spec
}

function parseLightbar(payload: unknown): LightbarParams | null {
  if (!isRecord(payload) || !hasExactKeys(payload, LIGHTBAR_KEYS)) return null
  const r = readFiniteNumber(payload.r)
  const g = readFiniteNumber(payload.g)
  const b = readFiniteNumber(payload.b)
  const durationMs = readDurationMs(payload.durationMs, LIGHTBAR_MAX_MS)
  if (r === null || g === null || b === null || durationMs === null) return null
  return {
    r: Math.round(clamp(r, RGB_RANGE.min, RGB_RANGE.max)),
    g: Math.round(clamp(g, RGB_RANGE.min, RGB_RANGE.max)),
    b: Math.round(clamp(b, RGB_RANGE.min, RGB_RANGE.max)),
    durationMs
  }
}

function clampUnit(value: number): number {
  return clamp(value, TRIGGER_UNIT_RANGE.min, TRIGGER_UNIT_RANGE.max)
}

function clampFrequency(value: number): number {
  return Math.round(clamp(value, TRIGGER_FREQUENCY_RANGE.min, TRIGGER_FREQUENCY_RANGE.max))
}

function clampPeriod(value: number): number {
  return Math.round(clamp(value, TRIGGER_PERIOD_RANGE.min, TRIGGER_PERIOD_RANGE.max))
}

/** Keeps `end` strictly after `start` by clamping both into 0..1. */
function clampAfter(startRaw: number, endRaw: number, step: number): [number, number] {
  const start = clampUnit(Math.min(startRaw, 1 - step))
  const end = clampUnit(Math.max(endRaw, start + step))
  return [start, end]
}

function readUnit(record: Record<string, unknown>, key: string): number | null {
  const value = readFiniteNumber(record[key])
  return value === null ? null : clampUnit(value)
}

function readHz(record: Record<string, unknown>, key: string): number | null {
  const value = readFiniteNumber(record[key])
  return value === null ? null : clampFrequency(value)
}

function readTenths(record: Record<string, unknown>, key: string): number | null {
  const value = readFiniteNumber(record[key])
  return value === null ? null : clampPeriod(value)
}

/** Validates, clamps and narrows a trigger-effect intent. Null = invalid-intent. */
function parseTriggerSet(payload: unknown): TriggerSetParams | null {
  if (!isRecord(payload)) return null
  const side = payload.side
  const effect = payload.effect
  if (side !== 'left' && side !== 'right') return null
  if (typeof effect !== 'string' || !(effect in TRIGGER_EFFECT_KEYS)) return null
  const mode = effect as TriggerEffectMode
  if (!hasExactKeys(payload, TRIGGER_EFFECT_KEYS[mode])) return null

  switch (mode) {
    case 'off':
      return { side, effect: 'off' }
    case 'feedback': {
      const position = readUnit(payload, 'position')
      const strength = readUnit(payload, 'strength')
      if (position === null || strength === null) return null
      return { side, effect: 'feedback', position, strength }
    }
    case 'weapon': {
      const startRaw = readUnit(payload, 'start')
      const endRaw = readUnit(payload, 'end')
      const strength = readUnit(payload, 'strength')
      if (startRaw === null || endRaw === null || strength === null) return null
      const [start, end] = clampAfter(startRaw, endRaw, TRIGGER_END_STEP)
      return { side, effect: 'weapon', start, end, strength }
    }
    case 'bow': {
      const startRaw = readUnit(payload, 'start')
      const endRaw = readUnit(payload, 'end')
      const strength = readUnit(payload, 'strength')
      const snapForce = readUnit(payload, 'snapForce')
      if (startRaw === null || endRaw === null || strength === null || snapForce === null) {
        return null
      }
      const [start, end] = clampAfter(startRaw, endRaw, TRIGGER_BOW_STEP)
      return { side, effect: 'bow', start, end, strength, snapForce }
    }
    case 'galloping': {
      const startRaw = readUnit(payload, 'start')
      const endRaw = readUnit(payload, 'end')
      const firstRaw = readUnit(payload, 'firstFoot')
      const secondRaw = readUnit(payload, 'secondFoot')
      const frequency = readHz(payload, 'frequency')
      if (
        startRaw === null ||
        endRaw === null ||
        firstRaw === null ||
        secondRaw === null ||
        frequency === null
      ) {
        return null
      }
      const [start, end] = clampAfter(startRaw, endRaw, TRIGGER_END_STEP)
      const [firstFoot, secondFoot] = clampAfter(firstRaw, secondRaw, TRIGGER_FOOT_STEP)
      return { side, effect: 'galloping', start, end, firstFoot, secondFoot, frequency }
    }
    case 'vibration': {
      const position = readUnit(payload, 'position')
      const amplitude = readUnit(payload, 'amplitude')
      const frequency = readHz(payload, 'frequency')
      if (position === null || amplitude === null || frequency === null) return null
      return { side, effect: 'vibration', position, amplitude, frequency }
    }
    case 'machine': {
      const startRaw = readUnit(payload, 'start')
      const endRaw = readUnit(payload, 'end')
      const amplitudeA = readUnit(payload, 'amplitudeA')
      const amplitudeB = readUnit(payload, 'amplitudeB')
      const frequency = readHz(payload, 'frequency')
      const period = readTenths(payload, 'period')
      if (
        startRaw === null ||
        endRaw === null ||
        amplitudeA === null ||
        amplitudeB === null ||
        frequency === null ||
        period === null
      ) {
        return null
      }
      const [start, end] = clampAfter(startRaw, endRaw, TRIGGER_END_STEP)
      return {
        side,
        effect: 'machine',
        start,
        end,
        amplitudeA,
        amplitudeB,
        frequency,
        period
      }
    }
  }
}

function parseTriggerReset(payload: unknown): TriggerResetParams | null {
  if (!isRecord(payload) || !hasExactKeys(payload, TRIGGER_RESET_KEYS)) return null
  const side = payload.side
  if (typeof side !== 'string' || !TRIGGER_RESET_SIDES.includes(side as TriggerResetSide)) {
    return null
  }
  return { side: side as TriggerResetSide }
}

/** Translates a validated trigger intent into the library's TriggerEffect config. */
function toLibraryTriggerEffect(params: TriggerEffectParams): TriggerFeedbackConfig {
  switch (params.effect) {
    case 'off':
      return { effect: TriggerEffect.Off }
    case 'feedback':
      return { effect: TriggerEffect.Feedback, position: params.position, strength: params.strength }
    case 'weapon':
      return {
        effect: TriggerEffect.Weapon,
        start: params.start,
        end: params.end,
        strength: params.strength
      }
    case 'bow':
      return {
        effect: TriggerEffect.Bow,
        start: params.start,
        end: params.end,
        strength: params.strength,
        snapForce: params.snapForce
      }
    case 'galloping':
      return {
        effect: TriggerEffect.Galloping,
        start: params.start,
        end: params.end,
        firstFoot: params.firstFoot,
        secondFoot: params.secondFoot,
        frequency: params.frequency
      }
    case 'vibration':
      return {
        effect: TriggerEffect.Vibration,
        position: params.position,
        amplitude: params.amplitude,
        frequency: params.frequency
      }
    case 'machine':
      return {
        effect: TriggerEffect.Machine,
        start: params.start,
        end: params.end,
        amplitudeA: params.amplitudeA,
        amplitudeB: params.amplitudeB,
        frequency: params.frequency,
        period: params.period
      }
  }
}

/**
 * The single owner of Dualsense output calls. Renderer intents are validated,
 * clamped, tied to a timer, and cleared on every stop path.
 */
export class ControllerOutputService {
  private rumbleState: RumbleParams | null = null
  private lightbarState: { r: number; g: number; b: number } | null = null
  private triggerState: TriggerState = { left: null, right: null }
  private rumbleTimer: ReturnType<typeof setTimeout> | null = null
  private lightbarTimer: ReturnType<typeof setTimeout> | null = null
  private pattern: PatternState | null = null
  private patternTimer: ReturnType<typeof setTimeout> | null = null
  private patternToken = 0

  constructor(private readonly link: OutputLink) {}

  handleRumble(payload: unknown): OutputResult {
    const params = parseRumble(payload)
    if (!params) return { ok: false, reason: 'invalid-intent' }

    const controller = this.liveController()
    if (!controller) return { ok: false, reason: 'not-connected' }

    // Only one rumble runs at a time: a new Play cancels any active pattern
    // (and a new pattern cancels a plain rumble, see handleRumblePattern).
    this.cancelRumble()
    try {
      controller.left.rumble(params.left)
      controller.right.rumble(params.right)
    } catch (error) {
      console.error('[output] rumble failed', error)
      this.rumbleState = null
      this.zeroAndReleaseRumble(controller)
      return { ok: false, reason: 'error' }
    }

    this.rumbleState = params
    this.rumbleTimer = setTimeout(() => {
      this.rumbleTimer = null
      this.stopRumble()
    }, params.durationMs)
    return { ok: true }
  }

  /**
   * Starts a built-in pulse pattern by id. Timing comes from RUMBLE_PATTERNS
   * in shared/output.ts, never from the renderer. One timer chain in main
   * plays the steps; any stop path cancels the token so no later step fires.
   */
  handleRumblePattern(payload: unknown): OutputResult {
    const spec = parseRumblePattern(payload)
    if (!spec) return { ok: false, reason: 'invalid-intent' }

    const controller = this.liveController()
    if (!controller) return { ok: false, reason: 'not-connected' }

    this.cancelRumble()
    return this.beginPattern(controller, spec)
  }

  /** Stops rumble only (plain rumble or pattern); triggers and lightbar untouched. */
  handleRumbleStop(): OutputResult {
    this.cancelRumble()
    this.rumbleState = null
    const controller = this.link.getController()
    if (!controller) return { ok: true }

    let ok = true
    ok = this.tryCall('rumble zero', () => controller.left.rumble(0)) && ok
    ok = this.tryCall('rumble zero', () => controller.right.rumble(0)) && ok
    ok = this.tryCall('releaseRumble', () => controller.hid.releaseRumble()) && ok
    return ok ? { ok: true } : { ok: false, reason: 'error' }
  }

  /**
   * The library reports a failed HID write asynchronously (hid.on('error')).
   * Drop any rumble/pattern so no later pattern step can be queued, and zero
   * the stored intensities. Those calls only store values; nothing here
   * queues a HID command, so a failing write cannot restart the error loop.
   * The library's 30 Hz loop then sends setRumble(0, 0) for its fade tail
   * (at most 15 ticks) and one releaseRumble, then goes quiet; the firmware
   * also stops rumble by itself 5 s after the last rumble report.
   */
  handleRumbleWriteError(): void {
    this.cancelRumble()
    this.rumbleState = null
    const controller = this.link.getController()
    if (!controller) return
    this.tryCall('rumble zero', () => controller.left.rumble(0))
    this.tryCall('rumble zero', () => controller.right.rumble(0))
  }

  handleLightbar(payload: unknown): OutputResult {
    const params = parseLightbar(payload)
    if (!params) return { ok: false, reason: 'invalid-intent' }

    const controller = this.liveController()
    if (!controller) return { ok: false, reason: 'not-connected' }

    this.clearLightbarTimer()
    try {
      controller.lightbar.set({ r: params.r, g: params.g, b: params.b })
    } catch (error) {
      console.error('[output] lightbar failed', error)
      this.lightbarState = null
      this.restoreLightbar(controller)
      return { ok: false, reason: 'error' }
    }

    this.lightbarState = { r: params.r, g: params.g, b: params.b }
    this.lightbarTimer = setTimeout(() => {
      this.lightbarTimer = null
      this.stopLightbar()
    }, params.durationMs)
    return { ok: true }
  }

  /**
   * Validates, clamps and applies an adaptive trigger effect on one side.
   * Effects persist until a reset, stopAll, disconnect, blur/hide or quit.
   */
  handleTriggerSet(payload: unknown): OutputResult {
    const params = parseTriggerSet(payload)
    if (!params) return { ok: false, reason: 'invalid-intent' }

    const controller = this.liveController()
    if (!controller) return { ok: false, reason: 'not-connected' }

    try {
      const feedback =
        params.side === 'left'
          ? controller.left.trigger.feedback
          : controller.right.trigger.feedback
      feedback.set(toLibraryTriggerEffect(params))
    } catch (error) {
      console.error('[output] trigger effect failed', error)
      this.resetTriggerSide(controller, params.side)
      return { ok: false, reason: 'error' }
    }

    this.triggerState = { ...this.triggerState, [params.side]: params }
    return { ok: true }
  }

  /**
   * Per-trigger reset to Off. Allowed while the link is down so the library's
   * desired state is cleared and a reconnect cannot replay the effect.
   */
  handleTriggerReset(payload: unknown): OutputResult {
    const params = parseTriggerReset(payload)
    if (!params) return { ok: false, reason: 'invalid-intent' }

    const controller = this.link.getController()
    if (!controller) return { ok: false, reason: 'not-connected' }

    let ok = true
    const sides: TriggerSide[] = params.side === 'both' ? [...TRIGGER_SIDES] : [params.side]
    for (const side of sides) {
      ok = this.resetTriggerSide(controller, side) && ok
      this.triggerState = { ...this.triggerState, [side]: null }
    }
    return ok ? { ok: true } : { ok: false, reason: 'error' }
  }

  /**
   * Safety stop: clear timers, zero rumble, restore blue and reset both
   * triggers to Off. Safe when disconnected and safe to call repeatedly; the
   * library reset still runs on a disconnected handle so its reconnect
   * auto-restore can only re-push Off.
   */
  stopAll(): OutputResult {
    this.cancelRumble()
    this.clearLightbarTimer()
    this.rumbleState = null
    this.lightbarState = null
    this.triggerState = { left: null, right: null }

    const controller = this.link.getController()
    if (!controller) return { ok: true }

    let ok = true
    ok = this.tryCall('rumble zero', () => controller.left.rumble(0)) && ok
    ok = this.tryCall('rumble zero', () => controller.right.rumble(0)) && ok
    ok = this.tryCall('releaseRumble', () => controller.hid.releaseRumble()) && ok
    ok = this.tryCall('lightbar restore', () => controller.lightbar.set(DEFAULT_LIGHTBAR)) && ok
    ok = this.tryCall('trigger reset', () => controller.resetTriggerFeedback()) && ok
    return ok ? { ok: true } : { ok: false, reason: 'error' }
  }

  private resetTriggerSide(controller: Dualsense, side: TriggerSide): boolean {
    return this.tryCall('trigger reset', () => {
      if (side === 'left') controller.left.trigger.feedback.reset()
      else controller.right.trigger.feedback.reset()
    })
  }

  private liveController(): Dualsense | null {
    if (!this.link.isLinkLive()) return null
    return this.link.getController()
  }

  private stopRumble(): void {
    this.cancelRumble()
    this.rumbleState = null
    const controller = this.link.getController()
    if (controller) this.zeroAndReleaseRumble(controller)
  }

  private beginPattern(controller: Dualsense, spec: RumblePatternSpec): OutputResult {
    const token = ++this.patternToken
    this.pattern = { spec, index: 0, token }
    return this.playPatternStep(controller, token)
  }

  private playPatternStep(controller: Dualsense, token: number): OutputResult {
    const state = this.pattern
    if (!state || state.token !== token) return { ok: true }
    const step = state.spec.steps[state.index]
    if (!step) {
      this.stopRumble()
      return { ok: true }
    }

    try {
      controller.left.rumble(step.left)
      controller.right.rumble(step.right)
    } catch (error) {
      console.error('[output] rumble pattern failed', error)
      this.cancelRumble()
      this.rumbleState = null
      this.zeroAndReleaseRumble(controller)
      return { ok: false, reason: 'error' }
    }

    this.rumbleState = { left: step.left, right: step.right, durationMs: step.durationMs }
    this.patternTimer = setTimeout(() => {
      this.patternTimer = null
      this.afterPatternPulse(controller, token)
    }, step.durationMs)
    return { ok: true }
  }

  /**
   * Between pulses the motors are zeroed but the controller is NOT taken out
   * of rumble mode (no releaseRumble): the library keeps sending the zero
   * report while the motors spin down, and the next pulse is just a new
   * intensity on the next 30 Hz tick with no extra rumble-select report.
   */
  private afterPatternPulse(controller: Dualsense, token: number): void {
    const state = this.pattern
    if (!state || state.token !== token) return
    const step = state.spec.steps[state.index]
    const nextIndex = state.index + 1
    if (!step || step.gapAfterMs <= 0 || nextIndex >= state.spec.steps.length) {
      this.stopRumble()
      return
    }

    const zeroed =
      this.tryCall('rumble zero', () => controller.left.rumble(0)) &&
      this.tryCall('rumble zero', () => controller.right.rumble(0))
    if (!zeroed) {
      this.cancelRumble()
      this.rumbleState = null
      return
    }

    this.patternTimer = setTimeout(() => {
      this.patternTimer = null
      const current = this.pattern
      if (!current || current.token !== token) return
      if (!this.link.isLinkLive()) {
        this.cancelRumble()
        this.rumbleState = null
        return
      }
      this.pattern = { ...current, index: nextIndex }
      this.playPatternStep(controller, token)
    }, step.gapAfterMs)
  }

  private stopLightbar(): void {
    this.clearLightbarTimer()
    this.lightbarState = null
    const controller = this.link.getController()
    if (controller) this.restoreLightbar(controller)
  }

  private zeroAndReleaseRumble(controller: Dualsense): void {
    this.tryCall('rumble zero', () => controller.left.rumble(0))
    this.tryCall('rumble zero', () => controller.right.rumble(0))
    this.tryCall('releaseRumble', () => controller.hid.releaseRumble())
  }

  private restoreLightbar(controller: Dualsense): void {
    this.tryCall('lightbar restore', () => controller.lightbar.set(DEFAULT_LIGHTBAR))
  }

  private tryCall(label: string, call: () => void): boolean {
    try {
      call()
      return true
    } catch (error) {
      console.error(`[output] ${label} failed`, error)
      return false
    }
  }

  private clearRumbleTimer(): void {
    if (this.rumbleTimer !== null) {
      clearTimeout(this.rumbleTimer)
      this.rumbleTimer = null
    }
  }

  /** Cancels any plain rumble timer and any pattern (timer + pending steps). */
  private cancelRumble(): void {
    this.clearRumbleTimer()
    this.clearPattern()
  }

  private clearPattern(): void {
    if (this.patternTimer !== null) {
      clearTimeout(this.patternTimer)
      this.patternTimer = null
    }
    this.pattern = null
    this.patternToken += 1
  }

  private clearLightbarTimer(): void {
    if (this.lightbarTimer !== null) {
      clearTimeout(this.lightbarTimer)
      this.lightbarTimer = null
    }
  }
}

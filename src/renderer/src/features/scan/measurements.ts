import type { ControllerButtons, InputReportMode, StickPosition, Transport } from '../../../../shared/controller'
export type { StickPosition }
import {
  BLUETOOTH_LIMITED_LABEL,
  GYRO_THRESHOLDS,
  STICK_DRIFT_THRESHOLDS,
  STICK_RANGE_THRESHOLDS,
  TILT_RANGE_THRESHOLDS,
  TOUCHPAD_SPAN_THRESHOLDS,
  TRIGGER_RANGE_THRESHOLDS,
  type TestOutcome
} from '../../../../shared/guidedTest'

export type ButtonKey = keyof ControllerButtons

export interface ButtonDefinition {
  key: ButtonKey
  label: string
  partId: string
}

export const BUTTON_DEFINITIONS: ButtonDefinition[] = [
  { key: 'cross', label: 'Cross', partId: 'cross' },
  { key: 'circle', label: 'Circle', partId: 'circle' },
  { key: 'square', label: 'Square', partId: 'square' },
  { key: 'triangle', label: 'Triangle', partId: 'triangle' },
  { key: 'dpadUp', label: 'D-pad up', partId: 'dpad-up' },
  { key: 'dpadDown', label: 'D-pad down', partId: 'dpad-down' },
  { key: 'dpadLeft', label: 'D-pad left', partId: 'dpad-left' },
  { key: 'dpadRight', label: 'D-pad right', partId: 'dpad-right' },
  { key: 'l1', label: 'L1', partId: 'l1' },
  { key: 'r1', label: 'R1', partId: 'r1' },
  { key: 'l3', label: 'L3', partId: 'l3' },
  { key: 'r3', label: 'R3', partId: 'r3' },
  { key: 'create', label: 'Create', partId: 'create' },
  { key: 'options', label: 'Options', partId: 'options' },
  { key: 'ps', label: 'PS', partId: 'ps' },
  { key: 'mute', label: 'Mute', partId: 'mute' },
  { key: 'touchpad', label: 'Touchpad click', partId: 'touchpad' }
]

export type ButtonCheckStatus = 'pending' | 'pressed' | 'done' | 'unavailable' | 'detecting'

export interface ButtonCheck {
  key: ButtonKey
  label: string
  partId: string
  status: ButtonCheckStatus
}

export const STICK_DIRECTIONS = ['up', 'down', 'left', 'right'] as const
export type StickDirection = (typeof STICK_DIRECTIONS)[number]

export interface StickPeaks {
  up: number
  down: number
  left: number
  right: number
}

export interface StickRangePeaks {
  left: StickPeaks
  right: StickPeaks
}

export const emptyStickPeaks = (): StickPeaks => ({ up: 0, down: 0, left: 0, right: 0 })

export const emptyStickRangePeaks = (): StickRangePeaks => ({
  left: emptyStickPeaks(),
  right: emptyStickPeaks()
})

export const STICK_DRIFT_SAMPLE_MS = 2000

/**
 * Stationary tolerance for drift sampling: the running spread (max - min) of
 * radial magnitude within the current window may not exceed this. Steady
 * offsets (even above the pass limit) keep their small spread and finish;
 * wobble and slow pushes grow the spread and restart the window.
 */
export const DRIFT_MOVE_TOLERANCE = 0.05

/** True only when Bluetooth is confirmed to be in limited 0x01 mode. */
export function isBluetoothLimited(
  transport: Transport | null,
  reportMode: InputReportMode | null
): boolean {
  return transport === 'bluetooth' && reportMode === 'limited'
}

/** Bluetooth report mode still unknown: touchpad/motion cannot be decided yet. */
export function isReportModeUnresolved(
  transport: Transport | null,
  reportMode: InputReportMode | null
): boolean {
  return transport === 'bluetooth' && reportMode === null
}

/** Bluetooth mute is unresolved (still detecting) when mode is null. */
export function isMuteUnresolved(
  transport: Transport | null,
  reportMode: InputReportMode | null
): boolean {
  return transport === 'bluetooth' && reportMode === null
}

export function requiredButtonKeys(
  transport: Transport | null,
  reportMode: InputReportMode | null
): ButtonKey[] {
  const limited = isBluetoothLimited(transport, reportMode)
  return BUTTON_DEFINITIONS.filter((def) => !(limited && def.key === 'mute')).map((def) => def.key)
}

export function classifyButtonList(
  transport: Transport | null,
  reportMode: InputReportMode | null,
  pressedSeen: ReadonlySet<ButtonKey>,
  releasedSeen: ReadonlySet<ButtonKey>
): ButtonCheck[] {
  const limited = isBluetoothLimited(transport, reportMode)
  const unresolved = isMuteUnresolved(transport, reportMode)
  return BUTTON_DEFINITIONS.map((def) => {
    if (def.key === 'mute' && limited) {
      return { ...def, status: 'unavailable' as const }
    }
    if (def.key === 'mute' && unresolved) {
      return { ...def, status: 'detecting' as const }
    }
    if (releasedSeen.has(def.key)) return { ...def, status: 'done' as const }
    if (pressedSeen.has(def.key)) return { ...def, status: 'pressed' as const }
    return { ...def, status: 'pending' as const }
  })
}

export const OUTCOME_RANK: Record<TestOutcome, number> = {
  skipped: 0,
  'unavailable-bluetooth': 0,
  pass: 1,
  check: 2,
  fail: 3
}

/** Worst (most severe) outcome of the given list; fail > check > pass. */
export function worstOutcome(outcomes: readonly TestOutcome[]): TestOutcome {
  let worst: TestOutcome = 'pass'
  for (const outcome of outcomes) {
    if (OUTCOME_RANK[outcome] > OUTCOME_RANK[worst]) worst = outcome
  }
  return worst
}

export function evaluateButtons(
  transport: Transport | null,
  reportMode: InputReportMode | null,
  pressedSeen: ReadonlySet<ButtonKey>,
  releasedSeen: ReadonlySet<ButtonKey>
): TestOutcome {
  const required = requiredButtonKeys(transport, reportMode)
  if (required.length === 0) return 'fail'
  const unresolved = isMuteUnresolved(transport, reportMode)
  const allRequiredDone = required
    .filter((key) => key !== 'mute' || !unresolved)
    .every((key) => releasedSeen.has(key))
  if (unresolved) {
    // Do not decide while Bluetooth report mode is unknown (mute may be excluded).
    return 'check'
  }
  if (allRequiredDone) return 'pass'
  const anyPressed = required.some((key) => pressedSeen.has(key) || releasedSeen.has(key))
  return anyPressed ? 'check' : 'fail'
}

export function areButtonsComplete(
  transport: Transport | null,
  reportMode: InputReportMode | null,
  pressedSeen: ReadonlySet<ButtonKey>,
  releasedSeen: ReadonlySet<ButtonKey>
): boolean {
  if (isMuteUnresolved(transport, reportMode)) return false
  const required = requiredButtonKeys(transport, reportMode)
  return required.length > 0 && required.every((key) => releasedSeen.has(key))
}

export function classifyStickRangeAxis(value: number): TestOutcome {
  const magnitude = Number.isFinite(value) ? Math.abs(value) : 0
  if (magnitude >= STICK_RANGE_THRESHOLDS.pass.minAxis) return 'pass'
  if (magnitude >= STICK_RANGE_THRESHOLDS.check.minAxis) return 'check'
  return 'fail'
}

export function evaluateStickRange(peaks: StickRangePeaks): TestOutcome {
  const outcomes: TestOutcome[] = []
  for (const side of ['left', 'right'] as const) {
    for (const direction of STICK_DIRECTIONS) {
      outcomes.push(classifyStickRangeAxis(peaks[side][direction]))
    }
  }
  return worstOutcome(outcomes)
}

export interface StickRangeDirectionResult {
  side: 'left' | 'right'
  direction: StickDirection
  peak: number
  outcome: TestOutcome
}

export function classifyStickRangeDirections(peaks: StickRangePeaks): StickRangeDirectionResult[] {
  const results: StickRangeDirectionResult[] = []
  for (const side of ['left', 'right'] as const) {
    for (const direction of STICK_DIRECTIONS) {
      const peak = peaks[side][direction]
      results.push({ side, direction, peak, outcome: classifyStickRangeAxis(peak) })
    }
  }
  return results
}

/** Record one raw stick sample against the per-direction max peaks. */
export function updateStickPeaks(peaks: StickPeaks, stick: StickPosition): void {
  const x = Number.isFinite(stick.x) ? stick.x : 0
  const y = Number.isFinite(stick.y) ? stick.y : 0
  if (x > peaks.right) peaks.right = x
  if (-x > peaks.left) peaks.left = -x
  if (y > peaks.up) peaks.up = y
  if (-y > peaks.down) peaks.down = -y
}

export function stickRadialMagnitude(stick: StickPosition): number {
  const x = Number.isFinite(stick.x) ? stick.x : 0
  const y = Number.isFinite(stick.y) ? stick.y : 0
  return Math.hypot(x, y)
}

/** True when the radial magnitude spread between two values exceeds tolerance. */
export function stickMovedBetweenSpread(minMagnitude: number, maxMagnitude: number): boolean {
  return maxMagnitude - minMagnitude > DRIFT_MOVE_TOLERANCE
}

export interface StickDriftWindow {
  min: number
  max: number
}

export interface StickDriftState {
  elapsedMs: number
  /** Current window spread bounds and max radial per stick. */
  left: StickDriftWindow
  right: StickDriftWindow
  /** Latched maximum radial over the current window (same as window.max). */
  maxLeft: number
  maxRight: number
  complete: boolean
  primed: boolean
}

export type StickDriftEvent = 'sampling' | 'restarted' | 'completed'

export function createStickDriftState(): StickDriftState {
  return {
    elapsedMs: 0,
    left: { min: 0, max: 0 },
    right: { min: 0, max: 0 },
    maxLeft: 0,
    maxRight: 0,
    complete: false,
    primed: false
  }
}

/**
 * Advances one drift sampling window in place using window spread per stick
 * (max radial - min radial within the current window). Exceeding
 * DRIFT_MOVE_TOLERANCE on either stick restarts the window at the new sample.
 */
export function advanceStickDrift(
  state: StickDriftState,
  raw: { left: StickPosition; right: StickPosition },
  deltaMs: number
): StickDriftEvent {
  const magLeft = stickRadialMagnitude(raw.left)
  const magRight = stickRadialMagnitude(raw.right)

  if (!state.primed) {
    state.left.min = magLeft
    state.left.max = magLeft
    state.right.min = magRight
    state.right.max = magRight
    state.maxLeft = magLeft
    state.maxRight = magRight
    state.primed = true
    return 'sampling'
  }

  const nextLeftMin = Math.min(state.left.min, magLeft)
  const nextLeftMax = Math.max(state.left.max, magLeft)
  const nextRightMin = Math.min(state.right.min, magRight)
  const nextRightMax = Math.max(state.right.max, magRight)

  if (
    stickMovedBetweenSpread(nextLeftMin, nextLeftMax) ||
    stickMovedBetweenSpread(nextRightMin, nextRightMax)
  ) {
    state.left.min = magLeft
    state.left.max = magLeft
    state.right.min = magRight
    state.right.max = magRight
    state.maxLeft = magLeft
    state.maxRight = magRight
    state.elapsedMs = 0
    state.complete = false
    return 'restarted'
  }

  state.left.min = nextLeftMin
  state.left.max = nextLeftMax
  state.right.min = nextRightMin
  state.right.max = nextRightMax
  state.maxLeft = nextLeftMax
  state.maxRight = nextRightMax

  const step = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0
  state.elapsedMs = Math.min(STICK_DRIFT_SAMPLE_MS, state.elapsedMs + step)
  if (state.elapsedMs >= STICK_DRIFT_SAMPLE_MS) {
    state.complete = true
    return 'completed'
  }
  return 'sampling'
}

export type MeasuredStepKey =
  | 'buttons'
  | 'stick-range'
  | 'stick-drift'
  | 'triggers'
  | 'touchpad'
  | 'gyro'
  | 'rumble'
  | 'lights'
  | 'bluetooth-check'
export type GuidedStepPhase = 'idle' | 'running' | 'awaiting-user' | 'recorded'

/** Record/Skip gating: drift and triggers need their completion condition first. */
export function canRecordStep(
  stepId: MeasuredStepKey,
  phase: GuidedStepPhase,
  complete: boolean,
  modeUnresolved = false,
  interrupted = false
): boolean {
  if (phase !== 'running' && phase !== 'awaiting-user') return false
  if ((stepId === 'touchpad' || stepId === 'gyro') && modeUnresolved) return false
  if (stepId === 'rumble' || stepId === 'lights') return complete || interrupted
  if (stepId === 'stick-drift' || stepId === 'triggers') return complete
  return true
}

export function classifyDriftMagnitude(magnitude: number): TestOutcome {
  const value = Number.isFinite(magnitude) ? Math.max(0, magnitude) : Infinity
  if (value <= STICK_DRIFT_THRESHOLDS.pass.maxMagnitude) return 'pass'
  if (value <= STICK_DRIFT_THRESHOLDS.check.maxMagnitude) return 'check'
  return 'fail'
}

export interface StickDriftMax {
  left: number
  right: number
}

export function evaluateStickDrift(maxima: StickDriftMax): TestOutcome {
  return worstOutcome([
    classifyDriftMagnitude(maxima.left),
    classifyDriftMagnitude(maxima.right)
  ])
}

/* ---------- triggers ---------- */

/** Trigger must stay <= Check end this long to count as settled after release. */
export const TRIGGER_RELEASE_SETTLE_MS = 150

/** Live X-ray parts show 'active' while the trigger's current pull is above this. */
export const TRIGGER_ACTIVE_LIVE_MIN = 0.02

export interface TriggerTrack {
  /** Latest live trigger value, 0..1, for the live readout. */
  current: number
  peak: number
  /** True once peak reached the Check peak level. */
  armed: boolean
  /** Time the trigger first dropped <= Check end; null while above. */
  lowSince: number | null
  /** True once it stayed low for TRIGGER_RELEASE_SETTLE_MS. */
  settled: boolean
  /** Last value seen while settled (the settled post-release value). */
  end: number | null
  released: boolean
}

export interface TriggersTrack {
  l2: TriggerTrack
  r2: TriggerTrack
}

const emptyTriggerTrack = (): TriggerTrack => ({
  current: 0,
  peak: 0,
  armed: false,
  lowSince: null,
  settled: false,
  end: null,
  released: false
})

export const createTriggersTrack = (): TriggersTrack => ({
  l2: emptyTriggerTrack(),
  r2: emptyTriggerTrack()
})

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.min(1, Math.max(0, value))
}

/**
 * Updates one trigger track in place. Pass nowMs so the press/release settle
 * window can advance even when the snapshot value is not changing.
 */
export function updateTriggerTrack(track: TriggerTrack, rawValue: number, nowMs: number): boolean {
  const value = clamp01(rawValue)
  const now = Number.isFinite(nowMs) ? nowMs : 0
  const beforeCurrent = track.current
  const beforePeak = track.peak
  const beforeArmed = track.armed
  const beforeSettled = track.settled
  const beforeReleased = track.released
  const beforeEnd = track.end

  track.current = value
  if (value > track.peak) track.peak = value
  if (track.peak >= TRIGGER_RANGE_THRESHOLDS.check.peakMin) track.armed = true

  if (track.armed) {
    if (value <= TRIGGER_RANGE_THRESHOLDS.check.endMax) {
      if (track.lowSince === null) track.lowSince = now
      if (track.settled) {
        // Always the latest settled value after release, not the minimum.
        track.end = value
      } else if (now - track.lowSince >= TRIGGER_RELEASE_SETTLE_MS) {
        track.settled = true
        track.released = true
        track.end = value
      }
    } else {
      track.lowSince = null
      if (track.settled) {
        track.settled = false
        track.released = false
        track.end = null
      }
    }
  }

  return (
    beforeCurrent !== track.current ||
    beforePeak !== track.peak ||
    beforeArmed !== track.armed ||
    beforeSettled !== track.settled ||
    beforeReleased !== track.released ||
    beforeEnd !== track.end
  )
}

export function triggersComplete(track: TriggersTrack): boolean {
  return track.l2.released && track.r2.released
}

export function classifyTrigger(trigger: Pick<TriggerTrack, 'peak' | 'end'>): TestOutcome {
  const end = trigger.end
  if (end === null) return 'fail'
  if (
    trigger.peak >= TRIGGER_RANGE_THRESHOLDS.pass.peakMin &&
    end <= TRIGGER_RANGE_THRESHOLDS.pass.endMax
  ) {
    return 'pass'
  }
  if (
    trigger.peak >= TRIGGER_RANGE_THRESHOLDS.check.peakMin &&
    end <= TRIGGER_RANGE_THRESHOLDS.check.endMax
  ) {
    return 'check'
  }
  return 'fail'
}

export function evaluateTriggers(track: TriggersTrack): TestOutcome {
  return worstOutcome([classifyTrigger(track.l2), classifyTrigger(track.r2)])
}

export type TriggerLiveState = 'pull' | 'release' | 'done'

/** Live display state for one trigger during the trigger step. */
export function triggerLiveState(track: Pick<TriggerTrack, 'released' | 'armed'>): TriggerLiveState {
  if (track.released) return 'done'
  return track.armed ? 'release' : 'pull'
}

/** True when motion change clears the existing GYRO Check level (any axis or tilt range). */
export function gyroMotionObserved(track: GyroTrack): boolean {
  if (!track.motionAvailable) return false
  const { pitchRange, rollRange } = gyroTiltRanges(track)
  const minAxis = GYRO_THRESHOLDS.check.axisPeakMin
  return (
    track.gyroPeak.x >= minAxis ||
    track.gyroPeak.y >= minAxis ||
    track.gyroPeak.z >= minAxis ||
    pitchRange >= TILT_RANGE_THRESHOLDS.check.rangeMin ||
    rollRange >= TILT_RANGE_THRESHOLDS.check.rangeMin
  )
}

/* ---------- touchpad ---------- */

export interface TouchpadTrack {
  seen: boolean
  twoFingers: boolean
  minX: number | null
  maxX: number | null
  minY: number | null
  maxY: number | null
}

export const createTouchpadTrack = (): TouchpadTrack => ({
  seen: false,
  twoFingers: false,
  minX: null,
  maxX: null,
  minY: null,
  maxY: null
})

function addPoint(track: TouchpadTrack, x: number, y: number): void {
  const nx = Number.isFinite(x) ? Math.min(1, Math.max(-1, x)) : 0
  const ny = Number.isFinite(y) ? Math.min(1, Math.max(-1, y)) : 0
  track.seen = true
  track.minX = track.minX === null ? nx : Math.min(track.minX, nx)
  track.maxX = track.maxX === null ? nx : Math.max(track.maxX, nx)
  track.minY = track.minY === null ? ny : Math.min(track.minY, ny)
  track.maxY = track.maxY === null ? ny : Math.max(track.maxY, ny)
}

/** Updates touchpad span tracking in place from the two HID touch slots. */
export function updateTouchpadTrack(
  track: TouchpadTrack,
  points: ReadonlyArray<{ active: boolean; x: number; y: number }>
): void {
  let activeCount = 0
  for (let i = 0; i < points.length && i < 2; i++) {
    const point = points[i]
    if (!point || !point.active) continue
    activeCount += 1
    addPoint(track, point.x, point.y)
  }
  if (activeCount === 2) track.twoFingers = true
}

export function touchpadSpan(track: TouchpadTrack): { xSpan: number; ySpan: number } {
  if (track.minX === null || track.maxX === null || track.minY === null || track.maxY === null) {
    return { xSpan: 0, ySpan: 0 }
  }
  return { xSpan: track.maxX - track.minX, ySpan: track.maxY - track.minY }
}

/**
 * Touchpad outcome. Returns null while Bluetooth report mode is still unknown
 * (cannot decide); 'unavailable-bluetooth' in limited 0x01 mode, never Fail.
 */
export function evaluateTouchpad(
  track: TouchpadTrack,
  transport: Transport | null,
  reportMode: InputReportMode | null
): TestOutcome | null {
  if (isReportModeUnresolved(transport, reportMode)) return null
  if (isBluetoothLimited(transport, reportMode)) return 'unavailable-bluetooth'
  if (!track.seen) return 'fail'
  const { xSpan, ySpan } = touchpadSpan(track)
  if (
    xSpan >= TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin &&
    ySpan >= TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin
  ) {
    return 'pass'
  }
  return 'check'
}

/* ---------- gyro / tilt ---------- */

export interface GyroTrack {
  gyroPeak: { x: number; y: number; z: number }
  tiltPitchMin: number | null
  tiltPitchMax: number | null
  tiltRollMin: number | null
  tiltRollMax: number | null
  motionAvailable: boolean
}

export const createGyroTrack = (): GyroTrack => ({
  gyroPeak: { x: 0, y: 0, z: 0 },
  tiltPitchMin: null,
  tiltPitchMax: null,
  tiltRollMin: null,
  tiltRollMax: null,
  motionAvailable: false
})

/** Updates gyro peaks and tilt ranges in place from one motion sample. */
export function updateGyroTrack(
  track: GyroTrack,
  motion: {
    available: boolean
    gyro: { x: number; y: number; z: number }
    orientation: { tiltPitch: number; tiltRoll: number }
  }
): boolean {
  if (!motion.available) return false
  const wasAvailable = track.motionAvailable
  track.motionAvailable = true
  const abs = (v: number): number => (Number.isFinite(v) ? Math.abs(v) : 0)
  track.gyroPeak.x = Math.max(track.gyroPeak.x, abs(motion.gyro.x))
  track.gyroPeak.y = Math.max(track.gyroPeak.y, abs(motion.gyro.y))
  track.gyroPeak.z = Math.max(track.gyroPeak.z, abs(motion.gyro.z))

  const pitch = motion.orientation.tiltPitch
  const roll = motion.orientation.tiltRoll
  if (Number.isFinite(pitch)) {
    track.tiltPitchMin = track.tiltPitchMin === null ? pitch : Math.min(track.tiltPitchMin, pitch)
    track.tiltPitchMax = track.tiltPitchMax === null ? pitch : Math.max(track.tiltPitchMax, pitch)
  }
  if (Number.isFinite(roll)) {
    track.tiltRollMin = track.tiltRollMin === null ? roll : Math.min(track.tiltRollMin, roll)
    track.tiltRollMax = track.tiltRollMax === null ? roll : Math.max(track.tiltRollMax, roll)
  }
  return !wasAvailable
}

export function gyroTiltRanges(track: GyroTrack): { pitchRange: number; rollRange: number } {
  const pitchRange =
    track.tiltPitchMin === null || track.tiltPitchMax === null
      ? 0
      : track.tiltPitchMax - track.tiltPitchMin
  const rollRange =
    track.tiltRollMin === null || track.tiltRollMax === null
      ? 0
      : track.tiltRollMax - track.tiltRollMin
  return { pitchRange, rollRange }
}

/**
 * Gyro/tilt outcome. All three gyro axes and both tilt ranges must clear the
 * same level for Pass/Check. Returns null while Bluetooth report mode is
 * unknown; 'unavailable-bluetooth' in limited 0x01 mode, never Fail.
 */
export function evaluateGyro(
  track: GyroTrack,
  transport: Transport | null,
  reportMode: InputReportMode | null
): TestOutcome | null {
  if (isReportModeUnresolved(transport, reportMode)) return null
  if (isBluetoothLimited(transport, reportMode)) return 'unavailable-bluetooth'
  if (!track.motionAvailable) return 'fail'
  const { pitchRange, rollRange } = gyroTiltRanges(track)
  const axes = [track.gyroPeak.x, track.gyroPeak.y, track.gyroPeak.z]
  const allAxes = (min: number): boolean => axes.every((peak) => peak >= min)
  const bothTilts = (min: number): boolean => pitchRange >= min && rollRange >= min
  if (
    allAxes(GYRO_THRESHOLDS.pass.axisPeakMin) &&
    bothTilts(TILT_RANGE_THRESHOLDS.pass.rangeMin)
  ) {
    return 'pass'
  }
  if (
    allAxes(GYRO_THRESHOLDS.check.axisPeakMin) &&
    bothTilts(TILT_RANGE_THRESHOLDS.check.rangeMin)
  ) {
    return 'check'
  }
  return 'fail'
}

export { BLUETOOTH_LIMITED_LABEL }

import {
  BLUETOOTH_LIMITED_LABEL,
  STICK_RANGE_THRESHOLDS,
  STICK_DRIFT_THRESHOLDS,
  TRIGGER_RANGE_THRESHOLDS,
  TOUCHPAD_SPAN_THRESHOLDS,
  GYRO_THRESHOLDS,
  TILT_RANGE_THRESHOLDS,
  type TestMeasuredValues,
  type TestOutcome,
  type TestStepId,
  type TestStepResult
} from '../../../../shared/guidedTest'
import type {
  ControllerInputs,
  InputReportMode,
  TouchPoint,
  Transport
} from '../../../../shared/controller'
import {
  BUTTON_DEFINITIONS,
  DRIFT_MOVE_TOLERANCE,
  STICK_DIRECTIONS,
  TRIGGER_ACTIVE_LIVE_MIN,
  areButtonsComplete,
  canRecordStep,
  classifyButtonList,
  classifyDriftMagnitude,
  classifyStickRangeDirections,
  classifyTrigger,
  createGyroTrack,
  createTouchpadTrack,
  createTriggersTrack,
  emptyStickRangePeaks,
  evaluateButtons,
  evaluateGyro,
  evaluateStickDrift,
  evaluateStickRange,
  evaluateTouchpad,
  evaluateTriggers,
  gyroTiltRanges,
  gyroMotionObserved,
  isBluetoothLimited,
  isReportModeUnresolved,
  requiredButtonKeys,
  stickRadialMagnitude,
  triggerLiveState,
  triggersComplete,
  updateGyroTrack,
  updateStickPeaks,
  updateTouchpadTrack,
  updateTriggerTrack,
  type ButtonCheck,
  type ButtonKey,
  type GyroTrack,
  type StickDriftMax,
  type StickPosition,
  type StickRangeDirectionResult,
  type StickRangePeaks,
  type TouchpadTrack,
  type TriggerLiveState,
  type TriggersTrack
} from './measurements'
import type { ControllerPartId, PartState, PartStateMap } from './partStates'
import {
  evaluateLightChecks,
  evaluateRumbleChecks,
  type LightChecks,
  type LightSentValues,
  type MotorCheck,
  type RumbleChecks,
  type RumbleSentValues,
  type RumbleTarget
} from './outputTests'
import {
  BLUETOOTH_CHECK_ITEMS,
  evaluateBluetoothCheck,
  type BluetoothCheckItems
} from './bluetoothCheck'

export type MeasuredStepId =
  | 'buttons'
  | 'stick-range'
  | 'stick-drift'
  | 'triggers'
  | 'touchpad'
  | 'gyro'
  | 'rumble'
  | 'lights'
  | 'bluetooth-check'

export const MEASURED_STEP_IDS: readonly MeasuredStepId[] = [
  'buttons',
  'stick-range',
  'stick-drift',
  'triggers',
  'touchpad',
  'gyro',
  'rumble',
  'lights',
  'bluetooth-check'
]

export type OutputStepId = 'rumble' | 'lights'

/* ---------- full-scan mode ---------- */

/** Order used by "Begin full scan". bluetooth-check only on a Bluetooth run. */
export const FULL_SCAN_ORDER: readonly MeasuredStepId[] = [
  'buttons',
  'stick-range',
  'stick-drift',
  'triggers',
  'touchpad',
  'gyro',
  'rumble',
  'lights',
  'bluetooth-check'
]

export function fullScanSteps(transport: Transport): MeasuredStepId[] {
  return FULL_SCAN_ORDER.filter((id) => id !== 'bluetooth-check' || transport === 'bluetooth')
}

/** Input steps auto-record in full scan; outputs and the BT check wait for the user. */
export function isAutoRecordStep(stepId: MeasuredStepId): boolean {
  return stepId !== 'rumble' && stepId !== 'lights' && stepId !== 'bluetooth-check'
}

/** Banner hold before the next full-scan step. */
export const FULL_SCAN_BANNER_MS = 1500

export interface FullScanBanner {
  stepId: MeasuredStepId
  outcome: TestOutcome
  auto: boolean
}

export interface FullScanProgress {
  active: boolean
  paused: boolean
  /** Zero-based index of the current step. */
  index: number
  total: number
  banner: FullScanBanner | null
  /** Paused after a step finished: waiting for Resume before the next step. */
  waitingNext: boolean
  steps: MeasuredStepId[]
  /** True once the last step finished; the debrief opens and the scan resets. */
  done: boolean
}

/** Manual control panel state for rumble and lightbar steps. */
export interface OutputRunState {
  /** In-flight send kind, if any. */
  sending: 'rumble' | 'lightbar' | null
  /** Motor(s) targeted by the in-flight rumble send (for X-ray part state). */
  sendingTarget: RumbleTarget | null
  /** Last send failure reason, e.g. 'not-connected'. */
  errorReason: string | null
  /** True when restore-to-blue succeeded after the last stop/exit. */
  restoreOk: boolean | null
  // Rumble
  rumbleLeftSends: number
  rumbleRightSends: number
  rumbleSendCount: number
  lastRumble: RumbleSentValues | null
  rumbleChecks: RumbleChecks
  // Lightbar
  lightSendCount: number
  lastLight: LightSentValues | null
  lightChecks: LightChecks
}

export interface BluetoothTiltLive {
  available: boolean
  pitch: number
  roll: number
}

export interface BluetoothDisconnectState {
  /** True once a link drop has been seen during the step. */
  observed: boolean
  /** True when the link came back on the same transport after a drop. */
  reconnected: boolean
  /** Whether the disconnected snapshot showed each input back at neutral. */
  buttonsReset: boolean | null
  sticksReset: boolean | null
  touchReset: boolean | null
}

export interface BluetoothDisconnectLive extends BluetoothDisconnectState {
  /** True when the drop was observed and all three reset checks passed. */
  suggested: boolean
}

export interface BluetoothRunState {
  /** Manual items checked by the user. */
  items: BluetoothCheckItems
  /** Live observation: true only after a real input has been observed. */
  streaming: { buttons: boolean; touchpadSurface: boolean; motion: boolean }
  /** Motion track used to detect gyro/tilt change beyond the existing Check level. */
  motionTrack: GyroTrack
  /** Latest touch slots from touchpad.points (refreshed per snapshot, live view at ~10 Hz). */
  touchPoints: [TouchPoint, TouchPoint]
  /** Latest raw gravity tilt (refreshed per snapshot, live view at ~10 Hz). */
  tilt: BluetoothTiltLive
  /** Link-drop observation for the disconnect-clears check. */
  disconnect: BluetoothDisconnectState
}

export function createOutputRunState(): OutputRunState {
  return {
    sending: null,
    sendingTarget: null,
    errorReason: null,
    restoreOk: null,
    rumbleLeftSends: 0,
    rumbleRightSends: 0,
    rumbleSendCount: 0,
    lastRumble: null,
    rumbleChecks: { left: null, right: null },
    lightSendCount: 0,
    lastLight: null,
    lightChecks: { colourMatched: null, restoredBlue: null }
  }
}

export function createBluetoothRunState(): BluetoothRunState {
  return {
    items: {},
    streaming: { buttons: false, touchpadSurface: false, motion: false },
    motionTrack: createGyroTrack(),
    touchPoints: [
      { active: false, x: 0, y: 0 },
      { active: false, x: 0, y: 0 }
    ],
    tilt: { available: false, pitch: 0, roll: 0 },
    disconnect: {
      observed: false,
      reconnected: false,
      buttonsReset: null,
      sticksReset: null,
      touchReset: null
    }
  }
}

export type GuidedPhase = 'idle' | 'running' | 'awaiting-user' | 'recorded'

const LIVE_COMMIT_MS = 100

export interface GuidedLiveView {
  stepId: MeasuredStepId
  phase: GuidedPhase
  interrupted: boolean
  complete: boolean
  transport: Transport
  reportMode: InputReportMode | null
  buttons?: {
    checks: ButtonCheck[]
    done: number
    required: number
  }
  range?: {
    peaks: StickRangePeaks
    directions: StickRangeDirectionResult[]
    outcome: TestOutcome
  }
  drift?: {
    maxima: StickDriftMax
    elapsedMs: number
    restarted: boolean
    sampling: boolean
    leftOutcome: TestOutcome
    rightOutcome: TestOutcome
    outcome: TestOutcome
  }
  triggers?: {
    l2: {
      current: number
      peak: number
      end: number | null
      armed: boolean
      released: boolean
      state: TriggerLiveState
      outcome: TestOutcome
    }
    r2: {
      current: number
      peak: number
      end: number | null
      armed: boolean
      released: boolean
      state: TriggerLiveState
      outcome: TestOutcome
    }
    outcome: TestOutcome
  }
  touchpad?: {
    seen: boolean
    twoFingers: boolean
    xSpan: number
    ySpan: number
    outcome: TestOutcome | null
  }
  gyro?: {
    gyroPeak: { x: number; y: number; z: number }
    pitchRange: number
    rollRange: number
    motionAvailable: boolean
    outcome: TestOutcome | null
  }
  outputs?: {
    stepId: OutputStepId
    errorReason: string | null
    restoreOk: boolean | null
    sending: 'rumble' | 'lightbar' | null
    outcome: TestOutcome
    bluetoothNote: boolean
    /** True when Record is allowed (see isOutputRecordable). */
    recordable: boolean
    rumble?: {
      leftSends: number
      rightSends: number
      sendCount: number
      last: RumbleSentValues | null
      checks: RumbleChecks
    }
    light?: {
      sendCount: number
      last: LightSentValues | null
      checks: LightChecks
    }
  }
  bluetooth?: {
    streaming: { buttons: boolean; touchpadSurface: boolean; motion: boolean }
    items: BluetoothCheckItems
    outcome: TestOutcome
    touchPoints: [TouchPoint, TouchPoint]
    tilt: BluetoothTiltLive
    disconnect: BluetoothDisconnectLive
  }
}

export interface ActiveRun {
  stepId: MeasuredStepId
  transport: Transport
  reportMode: InputReportMode | null
  interrupted: boolean
  complete: boolean
  samples: number
  outcome: TestOutcome | null
  pressedSeen: Set<ButtonKey>
  releasedSeen: Set<ButtonKey>
  rangePeaks: StickRangePeaks
  rangeSig: string
  driftMax: StickDriftMax
  driftMinLeft: number
  driftMaxLeft: number
  driftMinRight: number
  driftMaxRight: number
  driftPrimed: boolean
  driftElapsedMs: number
  driftLastAt: number
  driftRestarted: boolean
  triggers: TriggersTrack
  triggersSig: string
  touchpad: TouchpadTrack
  gyro: GyroTrack
  gyroSig: string
  output: OutputRunState
  bluetooth: BluetoothRunState
}

export function createGuidedTestRun(
  stepId: MeasuredStepId,
  transport: Transport,
  reportMode: InputReportMode | null
): ActiveRun {
  return {
    stepId,
    transport,
    reportMode,
    interrupted: false,
    complete: false,
    samples: 0,
    outcome: null,
    pressedSeen: new Set(),
    releasedSeen: new Set(),
    rangePeaks: emptyStickRangePeaks(),
    rangeSig: '',
    driftMax: { left: 0, right: 0 },
    driftMinLeft: 0,
    driftMaxLeft: 0,
    driftMinRight: 0,
    driftMaxRight: 0,
    driftPrimed: false,
    driftElapsedMs: 0,
    driftLastAt: 0,
    driftRestarted: false,
    triggers: createTriggersTrack(),
    triggersSig: '',
    touchpad: createTouchpadTrack(),
    gyro: createGyroTrack(),
    gyroSig: '',
    output: createOutputRunState(),
    bluetooth: createBluetoothRunState()
  }
}

function partStateForOutcome(outcome: TestOutcome): PartState | null {
  if (outcome === 'pass') return 'pass'
  if (outcome === 'check') return 'check'
  if (outcome === 'fail') return 'fail'
  if (outcome === 'skipped') return 'skipped'
  if (outcome === 'unavailable-bluetooth') return 'unavailable'
  return null
}

function setPart(map: PartStateMap, partId: ControllerPartId, state: PartState): void {
  if (state !== 'idle') map[partId] = state
}

export function buildGuidedPartStates(run: ActiveRun, phase: GuidedPhase): PartStateMap {
  const map: PartStateMap = {}
  const recorded = phase === 'recorded'
  const skipped = recorded && run.outcome === 'skipped'

  if (run.stepId === 'buttons') {
    const limited = isBluetoothLimited(run.transport, run.reportMode)
    const unresolved =
      run.transport === 'bluetooth' && run.reportMode === null && phase !== 'recorded'
    for (const def of BUTTON_DEFINITIONS) {
      const partId = def.partId as ControllerPartId
      if (skipped) {
        if (!(limited && def.key === 'mute')) setPart(map, partId, 'skipped')
        continue
      }
      if (def.key === 'mute' && limited) {
        setPart(map, partId, 'unavailable')
        continue
      }
      if (def.key === 'mute' && unresolved) continue
      if (run.releasedSeen.has(def.key)) {
        setPart(map, partId, 'pass')
      } else if (run.pressedSeen.has(def.key)) {
        setPart(map, partId, 'active')
      } else if (recorded && run.outcome === 'fail') {
        setPart(map, partId, 'fail')
      }
    }
    return map
  }

  if (run.stepId === 'stick-range') {
    const sides: Array<['left' | 'right', ControllerPartId]> = [
      ['left', 'left-stick'],
      ['right', 'right-stick']
    ]
    for (const [side, partId] of sides) {
      if (skipped) {
        setPart(map, partId, 'skipped')
        continue
      }
      const dirs = classifyStickRangeDirections(run.rangePeaks).filter(
        (entry) => entry.side === side
      )
      const reached = dirs.filter((entry) => entry.outcome !== 'fail').length
      if (recorded && run.outcome !== null) {
        const worst = dirs.reduce<TestOutcome>(
          (acc, entry) =>
            entry.outcome === 'fail'
              ? 'fail'
              : entry.outcome === 'check' && acc !== 'fail'
                ? 'check'
                : acc,
          'pass'
        )
        const state = partStateForOutcome(worst)
        if (state) setPart(map, partId, state)
      } else if (reached === dirs.length) {
        const state = partStateForOutcome(
          evaluateStickRange({ left: run.rangePeaks.left, right: run.rangePeaks.right })
        )
        if (state) setPart(map, partId, state)
      } else if (reached > 0) {
        setPart(map, partId, 'active')
      }
    }
    return map
  }

  if (run.stepId === 'stick-drift') {
    const sides: Array<['left' | 'right', ControllerPartId]> = [
      ['left', 'left-stick'],
      ['right', 'right-stick']
    ]
    for (const [side, partId] of sides) {
      if (skipped) {
        setPart(map, partId, 'skipped')
        continue
      }
      if (run.complete || recorded) {
        const state = partStateForOutcome(classifyDriftMagnitude(run.driftMax[side]))
        if (state) setPart(map, partId, state)
      } else if (run.driftPrimed || run.driftLastAt > 0) {
        setPart(map, partId, 'active')
      }
    }
    return map
  }

  if (run.stepId === 'triggers') {
    if (skipped) {
      setPart(map, 'l2', 'skipped')
      setPart(map, 'r2', 'skipped')
      return map
    }
    const sides: Array<['l2' | 'r2', ControllerPartId]> = [
      ['l2', 'l2'],
      ['r2', 'r2']
    ]
    for (const [side, partId] of sides) {
      const track = run.triggers[side]
      if (recorded && run.outcome !== null) {
        const state = partStateForOutcome(
          run.outcome === 'skipped' ? 'skipped' : classifyTrigger(track)
        )
        if (state) setPart(map, partId, state)
      } else if (track.released) {
        const state = partStateForOutcome(classifyTrigger(track))
        if (state) setPart(map, partId, state)
      } else if (track.current > TRIGGER_ACTIVE_LIVE_MIN) {
        // Live pull: only the boundary crossing changes the map.
        setPart(map, partId, 'active')
      } else if (run.complete) {
        const state = partStateForOutcome(classifyTrigger(track))
        if (state) setPart(map, partId, state)
      }
    }
    return map
  }

  if (run.stepId === 'touchpad') {
    if (skipped) {
      setPart(map, 'touchpad', 'skipped')
      return map
    }
    const outcome = evaluateTouchpad(run.touchpad, run.transport, run.reportMode)
    if (recorded && run.outcome !== null) {
      const state = partStateForOutcome(run.outcome)
      if (state) setPart(map, 'touchpad', state)
    } else if (outcome === 'unavailable-bluetooth') {
      setPart(map, 'touchpad', 'unavailable')
    } else if (run.touchpad.seen) {
      const isPass = outcome === 'pass'
      setPart(map, 'touchpad', isPass ? 'pass' : 'active')
    }
    return map
  }

  if (run.stepId === 'gyro') {
    const bodyParts: ControllerPartId[] = ['left-grip', 'right-grip']
    if (skipped) {
      for (const part of bodyParts) setPart(map, part, 'skipped')
      return map
    }
    const outcome = evaluateGyro(run.gyro, run.transport, run.reportMode)
    for (const part of bodyParts) {
      if (recorded && run.outcome !== null) {
        const state = partStateForOutcome(run.outcome)
        if (state) setPart(map, part, state)
      } else if (outcome === 'unavailable-bluetooth') {
        setPart(map, part, 'unavailable')
      } else if (run.gyro.motionAvailable) {
        if (outcome === 'pass') setPart(map, part, 'pass')
        else if (outcome === 'check') setPart(map, part, 'check')
        else if (outcome === 'fail') setPart(map, part, 'fail')
        else setPart(map, part, 'active')
      }
    }
    return map
  }

  if (run.stepId === 'rumble') {
    const parts: Array<['left' | 'right', ControllerPartId]> = [
      ['left', 'left-grip'],
      ['right', 'right-grip']
    ]
    for (const [side, partId] of parts) {
      if (skipped) {
        setPart(map, partId, 'skipped')
        continue
      }
      if (recorded && run.outcome !== null) {
        const state = partStateForOutcome(run.outcome)
        if (state) setPart(map, partId, state)
      } else if (
        run.output.sending === 'rumble' &&
        (run.output.sendingTarget === 'both' || run.output.sendingTarget === side)
      ) {
        setPart(map, partId, 'active')
      } else {
        const check = run.output.rumbleChecks[side]
        if (check === 'felt') setPart(map, partId, 'pass')
        else if (check === 'not-felt') setPart(map, partId, 'fail')
        else if (check === 'unsure') setPart(map, partId, 'check')
      }
    }
    return map
  }

  if (run.stepId === 'lights') {
    const part: ControllerPartId = 'lightbar'
    if (skipped) {
      setPart(map, part, 'skipped')
      return map
    }
    if (recorded && run.outcome !== null) {
      const state = partStateForOutcome(run.outcome)
      if (state) setPart(map, part, state)
    } else if (run.output.sending === 'lightbar') {
      setPart(map, part, 'active')
    } else {
      const { colourMatched, restoredBlue } = run.output.lightChecks
      if (colourMatched === true && restoredBlue === true) setPart(map, part, 'pass')
      else if (colourMatched === false && restoredBlue === false) setPart(map, part, 'fail')
      else if (colourMatched !== null || restoredBlue !== null) setPart(map, part, 'check')
    }
    return map
  }

  if (run.stepId === 'bluetooth-check') {
    const limited = isBluetoothLimited(run.transport, run.reportMode)
    for (const def of BUTTON_DEFINITIONS) {
      const partId = def.partId as ControllerPartId
      if (skipped) {
        if (!(limited && def.key === 'mute')) setPart(map, partId, 'skipped')
        continue
      }
      if (def.key === 'mute' && limited) {
        setPart(map, partId, 'unavailable')
        continue
      }
      if (run.releasedSeen.has(def.key)) setPart(map, partId, 'pass')
      else if (run.pressedSeen.has(def.key)) setPart(map, partId, 'active')
    }
    if (skipped) {
      setPart(map, 'left-grip', 'skipped')
      setPart(map, 'right-grip', 'skipped')
    } else {
      if (run.pressedSeen.has('touchpad')) setPart(map, 'touchpad', 'active')
      if (run.bluetooth.streaming.touchpadSurface) setPart(map, 'touchpad', 'pass')
      if (run.bluetooth.streaming.motion) {
        setPart(map, 'left-grip', 'pass')
        setPart(map, 'right-grip', 'pass')
      }
    }
    return map
  }

  return map
}

const NEUTRAL_AXIS_EPS = 0.01

function copyTouchPoint(point: TouchPoint | undefined): TouchPoint {
  if (!point) return { active: false, x: 0, y: 0 }
  return {
    active: Boolean(point.active),
    x: Number.isFinite(point.x) ? point.x : 0,
    y: Number.isFinite(point.y) ? point.y : 0
  }
}

/** Which inputs are back at neutral in a disconnected snapshot. */
export function disconnectNeutralState(inputs: ControllerInputs): {
  buttonsReset: boolean
  sticksReset: boolean
  touchReset: boolean
} {
  const buttonsReset = !BUTTON_DEFINITIONS.some((def) => Boolean(inputs.buttons[def.key]))
  const axisNeutral = (value: number): boolean =>
    Number.isFinite(value) && Math.abs(value) <= NEUTRAL_AXIS_EPS
  const raw = inputs.rawSticks
  const sticksReset =
    axisNeutral(raw.left.x) &&
    axisNeutral(raw.left.y) &&
    axisNeutral(raw.right.x) &&
    axisNeutral(raw.right.y)
  const points = inputs.touchpad?.points ?? []
  const touchReset = !points.some((point) => Boolean(point && point.active))
  return { buttonsReset, sticksReset, touchReset }
}

/**
 * Records a link drop during bluetooth-check without interrupting it.
 * Returns true when the stored observation changed and the live view needs a commit.
 */
export function observeBluetoothDisconnect(run: ActiveRun, inputs: ControllerInputs): boolean {
  if (run.stepId !== 'bluetooth-check') return false
  const state = run.bluetooth.disconnect
  if (state.observed && !state.reconnected) return false
  const { buttonsReset, sticksReset, touchReset } = disconnectNeutralState(inputs)
  const changed =
    !state.observed ||
    state.reconnected ||
    state.buttonsReset !== buttonsReset ||
    state.sticksReset !== sticksReset ||
    state.touchReset !== touchReset
  state.observed = true
  state.reconnected = false
  state.buttonsReset = buttonsReset
  state.sticksReset = sticksReset
  state.touchReset = touchReset
  const hadTouch = run.bluetooth.touchPoints.some((point) => point.active)
  const hadTilt = run.bluetooth.tilt.available
  run.bluetooth.touchPoints = [
    { active: false, x: 0, y: 0 },
    { active: false, x: 0, y: 0 }
  ]
  run.bluetooth.tilt = { available: false, pitch: 0, roll: 0 }
  return changed || hadTouch || hadTilt
}

/** Marks that the link came back on the same transport; the step stays open. */
export function markBluetoothReconnected(run: ActiveRun): boolean {
  if (run.stepId !== 'bluetooth-check') return false
  const state = run.bluetooth.disconnect
  if (!state.observed || state.reconnected) return false
  state.reconnected = true
  return true
}

export function buildGuidedLive(run: ActiveRun, phase: GuidedPhase): GuidedLiveView {
  const base: GuidedLiveView = {
    stepId: run.stepId,
    phase,
    interrupted: run.interrupted,
    complete: run.complete,
    transport: run.transport,
    reportMode: run.reportMode
  }

  if (run.stepId === 'buttons') {
    const checks = classifyButtonList(
      run.transport,
      run.reportMode,
      run.pressedSeen,
      run.releasedSeen
    )
    const required = requiredButtonKeys(run.transport, run.reportMode)
    return {
      ...base,
      buttons: {
        checks,
        done: required.filter((key) => run.releasedSeen.has(key)).length,
        required: required.length
      }
    }
  }

  if (run.stepId === 'stick-range') {
    const directions = classifyStickRangeDirections(run.rangePeaks)
    return {
      ...base,
      range: {
        peaks: {
          left: { ...run.rangePeaks.left },
          right: { ...run.rangePeaks.right }
        },
        directions,
        outcome: evaluateStickRange(run.rangePeaks)
      }
    }
  }

  if (run.stepId === 'stick-drift') {
    const leftOutcome = classifyDriftMagnitude(run.driftMax.left)
    const rightOutcome = classifyDriftMagnitude(run.driftMax.right)
    return {
      ...base,
      drift: {
        maxima: { ...run.driftMax },
        elapsedMs: run.driftElapsedMs,
        restarted: run.driftRestarted,
        sampling: phase === 'running' && !run.interrupted,
        leftOutcome,
        rightOutcome,
        outcome: evaluateStickDrift(run.driftMax)
      }
    }
  }

  if (run.stepId === 'triggers') {
    const l2 = run.triggers.l2
    const r2 = run.triggers.r2
    return {
      ...base,
      triggers: {
        l2: {
          current: l2.current,
          peak: l2.peak,
          end: l2.end,
          armed: l2.armed,
          released: l2.released,
          state: triggerLiveState(l2),
          outcome: classifyTrigger(l2)
        },
        r2: {
          current: r2.current,
          peak: r2.peak,
          end: r2.end,
          armed: r2.armed,
          released: r2.released,
          state: triggerLiveState(r2),
          outcome: classifyTrigger(r2)
        },
        outcome: evaluateTriggers(run.triggers)
      }
    }
  }

  if (run.stepId === 'touchpad') {
    const { xSpan, ySpan } = spanOf(run.touchpad)
    return {
      ...base,
      touchpad: {
        seen: run.touchpad.seen,
        twoFingers: run.touchpad.twoFingers,
        xSpan,
        ySpan,
        outcome: evaluateTouchpad(run.touchpad, run.transport, run.reportMode)
      }
    }
  }

  if (run.stepId === 'gyro') {
    const { pitchRange, rollRange } = gyroTiltRanges(run.gyro)
    return {
      ...base,
      gyro: {
        gyroPeak: { ...run.gyro.gyroPeak },
        pitchRange,
        rollRange,
        motionAvailable: run.gyro.motionAvailable,
        outcome: evaluateGyro(run.gyro, run.transport, run.reportMode)
      }
    }
  }

  if (run.stepId === 'rumble' || run.stepId === 'lights') {
    return {
      ...base,
      complete: run.complete,
      outputs: {
        stepId: run.stepId,
        errorReason: run.output.errorReason,
        restoreOk: run.output.restoreOk,
        sending: run.output.sending,
        outcome: computeOutcome(run),
        bluetoothNote: run.transport === 'bluetooth',
        recordable: isOutputRecordable(run),
        ...(run.stepId === 'rumble'
          ? {
              rumble: {
                leftSends: run.output.rumbleLeftSends,
                rightSends: run.output.rumbleRightSends,
                sendCount: run.output.rumbleSendCount,
                last: run.output.lastRumble ? { ...run.output.lastRumble } : null,
                checks: { ...run.output.rumbleChecks }
              }
            }
          : {
              light: {
                sendCount: run.output.lightSendCount,
                last: run.output.lastLight ? { ...run.output.lastLight } : null,
                checks: { ...run.output.lightChecks }
              }
            })
      }
    }
  }

  const disconnect = run.bluetooth.disconnect
  return {
    ...base,
    bluetooth: {
      streaming: { ...run.bluetooth.streaming },
      items: { ...run.bluetooth.items },
      outcome: evaluateBluetoothCheck(run.bluetooth.items),
      touchPoints: [
        { ...run.bluetooth.touchPoints[0] },
        { ...run.bluetooth.touchPoints[1] }
      ],
      tilt: { ...run.bluetooth.tilt },
      disconnect: {
        observed: disconnect.observed,
        reconnected: disconnect.reconnected,
        buttonsReset: disconnect.buttonsReset,
        sticksReset: disconnect.sticksReset,
        touchReset: disconnect.touchReset,
        suggested:
          disconnect.observed &&
          disconnect.buttonsReset === true &&
          disconnect.sticksReset === true &&
          disconnect.touchReset === true
      }
    }
  }
}

function spanOf(track: TouchpadTrack): { xSpan: number; ySpan: number } {
  if (track.minX === null || track.maxX === null || track.minY === null || track.maxY === null) {
    return { xSpan: 0, ySpan: 0 }
  }
  return { xSpan: track.maxX - track.minX, ySpan: track.maxY - track.minY }
}

export function samePartStates(a: PartStateMap, b: PartStateMap): boolean {
  const same = (x: PartState | undefined, y: PartState | undefined): boolean =>
    (x ?? 'idle') === (y ?? 'idle')
  for (const key of Object.keys(a) as ControllerPartId[]) {
    if (!same(a[key], b[key])) return false
  }
  for (const key of Object.keys(b) as ControllerPartId[]) {
    if (!same(a[key], b[key])) return false
  }
  return true
}

function checkToMeasured(check: MotorCheck | null): boolean | null {
  if (check === 'felt') return true
  if (check === 'not-felt') return false
  return null
}

export function snapshotMeasured(run: ActiveRun): TestMeasuredValues {
  if (run.stepId === 'buttons') {
    const required = requiredButtonKeys(run.transport, run.reportMode)
    return {
      required: required.length,
      pressed: required.filter((key) => run.pressedSeen.has(key)).length,
      released: required.filter((key) => run.releasedSeen.has(key)).length,
      muteExcluded: isBluetoothLimited(run.transport, run.reportMode)
    }
  }
  if (run.stepId === 'stick-range') {
    const round = (value: number): number => Math.round(value * 1000) / 1000
    return {
      leftUp: round(run.rangePeaks.left.up),
      leftDown: round(run.rangePeaks.left.down),
      leftLeft: round(run.rangePeaks.left.left),
      leftRight: round(run.rangePeaks.left.right),
      rightUp: round(run.rangePeaks.right.up),
      rightDown: round(run.rangePeaks.right.down),
      rightLeft: round(run.rangePeaks.right.left),
      rightRight: round(run.rangePeaks.right.right)
    }
  }
  if (run.stepId === 'stick-drift') {
    const round = (value: number): number => Math.round(value * 10000) / 10000
    return {
      leftMaxMagnitude: round(run.driftMax.left),
      rightMaxMagnitude: round(run.driftMax.right),
      sampledMs: Math.round(run.driftElapsedMs)
    }
  }
  if (run.stepId === 'triggers') {
    const round = (value: number): number => Math.round(value * 1000) / 1000
    return {
      l2Peak: round(run.triggers.l2.peak),
      l2End: run.triggers.l2.end === null ? null : round(run.triggers.l2.end),
      r2Peak: round(run.triggers.r2.peak),
      r2End: run.triggers.r2.end === null ? null : round(run.triggers.r2.end)
    }
  }
  if (run.stepId === 'touchpad') {
    const round = (value: number): number => Math.round(value * 1000) / 1000
    const { xSpan, ySpan } = spanOf(run.touchpad)
    return {
      xSpan: round(xSpan),
      ySpan: round(ySpan),
      twoFingersSeen: run.touchpad.twoFingers,
      contactSeen: run.touchpad.seen
    }
  }
  if (run.stepId === 'gyro') {
    const round = (value: number): number => Math.round(value * 1000) / 1000
    const { pitchRange, rollRange } = gyroTiltRanges(run.gyro)
    return {
      gyroXPeak: round(run.gyro.gyroPeak.x),
      gyroYPeak: round(run.gyro.gyroPeak.y),
      gyroZPeak: round(run.gyro.gyroPeak.z),
      tiltPitchRange: round(pitchRange),
      tiltRollRange: round(rollRange),
      motionAvailable: run.gyro.motionAvailable
    }
  }
  if (run.stepId === 'rumble') {
    const last = run.output.lastRumble
    const round = (value: number): number => Math.round(value * 1000) / 1000
    return {
      leftSends: run.output.rumbleLeftSends,
      rightSends: run.output.rumbleRightSends,
      sendCount: run.output.rumbleSendCount,
      lastLeft: last ? round(last.left) : null,
      lastRight: last ? round(last.right) : null,
      lastDurationMs: last ? last.durationMs : null,
      leftFelt: checkToMeasured(run.output.rumbleChecks.left),
      rightFelt: checkToMeasured(run.output.rumbleChecks.right),
      error: run.output.errorReason !== null
    }
  }
  if (run.stepId === 'lights') {
    const last = run.output.lastLight
    return {
      sendCount: run.output.lightSendCount,
      lastR: last ? last.r : null,
      lastG: last ? last.g : null,
      lastB: last ? last.b : null,
      lastDurationMs: last ? last.durationMs : null,
      colourMatched: run.output.lightChecks.colourMatched,
      restoredBlue: run.output.lightChecks.restoredBlue,
      restoreOk: run.output.restoreOk,
      error: run.output.errorReason !== null
    }
  }
  // bluetooth-check
  const disconnect = run.bluetooth.disconnect
  const measured: TestMeasuredValues = {
    streamingButtons: run.bluetooth.streaming.buttons,
    streamingTouchpad: run.bluetooth.streaming.touchpadSurface,
    streamingMotion: run.bluetooth.streaming.motion,
    disconnectObserved: disconnect.observed,
    disconnectButtonsReset: disconnect.buttonsReset,
    disconnectSticksReset: disconnect.sticksReset,
    disconnectTouchReset: disconnect.touchReset
  }
  for (const item of BLUETOOTH_CHECK_ITEMS) {
    measured[item.id] = Boolean(run.bluetooth.items[item.id])
  }
  return measured
}

/**
 * Record gating for the manual output panels. A send failure always allows
 * Record (so the Fail can be stored). Rumble needs at least one send per motor
 * and both checkboxes answered; lightbar needs at least one send.
 */
export function isOutputRecordable(run: ActiveRun): boolean {
  if (run.stepId !== 'rumble' && run.stepId !== 'lights') return false
  if (run.output.errorReason !== null) return true
  if (run.stepId === 'rumble') {
    const checks = run.output.rumbleChecks
    return (
      run.output.rumbleLeftSends >= 1 &&
      run.output.rumbleRightSends >= 1 &&
      checks.left !== null &&
      checks.right !== null
    )
  }
  return run.output.lightSendCount >= 1
}

/** Outcome for output steps: a send failure forces Fail regardless of checkboxes. */
export function evaluateOutputRun(run: ActiveRun): TestOutcome {
  if (run.stepId !== 'rumble' && run.stepId !== 'lights') return 'fail'
  const sendFailed = run.output.errorReason !== null
  if (run.stepId === 'rumble') {
    return evaluateRumbleChecks(run.output.rumbleChecks, sendFailed)
  }
  return evaluateLightChecks(run.output.lightChecks, sendFailed)
}

export function computeOutcome(run: ActiveRun): TestOutcome {
  let outcome: TestOutcome
  if (run.stepId === 'buttons') {
    outcome = evaluateButtons(run.transport, run.reportMode, run.pressedSeen, run.releasedSeen)
  } else if (run.stepId === 'stick-range') {
    outcome = evaluateStickRange(run.rangePeaks)
  } else if (run.stepId === 'stick-drift') {
    outcome = run.complete ? evaluateStickDrift(run.driftMax) : run.driftElapsedMs > 0 ? 'check' : 'fail'
  } else if (run.stepId === 'triggers') {
    outcome = evaluateTriggers(run.triggers)
  } else if (run.stepId === 'touchpad') {
    outcome = evaluateTouchpad(run.touchpad, run.transport, run.reportMode) ?? 'fail'
  } else if (run.stepId === 'gyro') {
    outcome = evaluateGyro(run.gyro, run.transport, run.reportMode) ?? 'fail'
  } else if (run.stepId === 'rumble' || run.stepId === 'lights') {
    outcome = evaluateOutputRun(run)
  } else {
    outcome = evaluateBluetoothCheck(run.bluetooth.items)
  }
  // An interrupted step can never be recorded as Pass.
  if (run.interrupted && outcome === 'pass') return 'check'
  return outcome
}

export function buildResult(
  run: ActiveRun,
  outcome: TestOutcome,
  options?: { autoRecorded?: boolean }
): TestStepResult {
  const autoFlag = options?.autoRecorded === true ? { autoRecorded: true } : {}
  if (run.stepId === 'rumble' || run.stepId === 'lights') {
    const anySendFailed = run.output.errorReason !== null
    const hardware: HardwareResultShape = anySendFailed
      ? { evidence: 'user-confirmed', ok: null }
      : {
          evidence: 'user-confirmed',
          ok:
            outcome === 'pass' ? true : outcome === 'fail' ? false : null
        }
    const app: AppResultShape = {
      ok: !anySendFailed && run.output.restoreOk !== false,
      dataDelivered: null,
      commandSent: !anySendFailed && run.output.errorReason === null,
      restoreOk: run.output.restoreOk,
      ...(run.output.errorReason ? { note: run.output.errorReason } : {}),
      ...(run.interrupted ? { note: 'Interrupted' } : {})
    }
    return {
      stepId: run.stepId,
      ruleId: run.stepId,
      outcome,
      hardware,
      app,
      measured: snapshotMeasured(run),
      transport: run.transport,
      reportMode: run.reportMode,
      interrupted: run.interrupted,
      timestamp: Date.now(),
      ...autoFlag
    }
  }
  if (run.stepId === 'bluetooth-check') {
    const dataDelivered =
      run.bluetooth.streaming.buttons ||
      run.bluetooth.streaming.touchpadSurface ||
      run.bluetooth.streaming.motion
    const hardware: HardwareResultShape = {
      evidence: 'user-confirmed',
      ok: outcome === 'pass' ? true : outcome === 'fail' ? false : null
    }
    const app: AppResultShape = {
      ok: dataDelivered,
      dataDelivered,
      commandSent: null,
      restoreOk: null,
      ...(run.interrupted ? { note: 'Interrupted' } : {})
    }
    return {
      stepId: run.stepId,
      ruleId: run.stepId,
      outcome,
      hardware,
      app,
      measured: snapshotMeasured(run),
      transport: run.transport,
      reportMode: run.reportMode,
      interrupted: run.interrupted,
      timestamp: Date.now(),
      ...autoFlag
    }
  }
  const hardware: HardwareResultShape = {
    evidence: 'measured',
    ok: outcome === 'pass' ? true : outcome === 'fail' ? false : null
  }
  const dataDelivered = run.samples > 0
  const app: AppResultShape = {
    ok: dataDelivered,
    dataDelivered,
    commandSent: null,
    restoreOk: null,
    ...(run.interrupted ? { note: 'Interrupted' } : {})
  }
  return {
    stepId: run.stepId,
    ruleId: run.stepId,
    outcome,
    hardware,
    app,
    measured: snapshotMeasured(run),
    transport: run.transport,
    reportMode: run.reportMode,
    interrupted: run.interrupted,
    timestamp: Date.now(),
    ...autoFlag
  }
}

type HardwareResultShape = TestStepResult['hardware']
type AppResultShape = TestStepResult['app']

/** Steps that are Bluetooth-limited in 0x01 mode. */
export function isBluetoothUnavailableStep(stepId: MeasuredStepId): boolean {
  return stepId === 'touchpad' || stepId === 'gyro'
}

export function isStepModeUnresolved(run: ActiveRun): boolean {
  return isBluetoothUnavailableStep(run.stepId) && isReportModeUnresolved(run.transport, run.reportMode)
}

/**
 * Full-scan completion for an input step. Interrupted steps never count.
 * touchpad/gyro complete on Pass (or auto-unavailable on BT limited); their
 * report-mode-unknown state never decides.
 */
export function isFullScanStepComplete(run: ActiveRun): boolean {
  if (run.interrupted || !isAutoRecordStep(run.stepId)) return false
  if (run.stepId === 'touchpad') {
    if (isReportModeUnresolved(run.transport, run.reportMode)) return false
    const outcome = evaluateTouchpad(run.touchpad, run.transport, run.reportMode)
    return outcome === 'pass' || outcome === 'unavailable-bluetooth'
  }
  if (run.stepId === 'gyro') {
    if (isReportModeUnresolved(run.transport, run.reportMode)) return false
    const outcome = evaluateGyro(run.gyro, run.transport, run.reportMode)
    return outcome === 'pass' || outcome === 'unavailable-bluetooth'
  }
  return run.complete
}

/** Pure step-completion check shared by the hook and tests. */
export function isRunComplete(run: ActiveRun): boolean {
  if (run.stepId === 'buttons') {
    return areButtonsComplete(run.transport, run.reportMode, run.pressedSeen, run.releasedSeen)
  }
  if (run.stepId === 'stick-range') {
    return classifyStickRangeDirections(run.rangePeaks).every((entry) => entry.outcome !== 'fail')
  }
  if (run.stepId === 'stick-drift') return run.complete
  if (run.stepId === 'triggers') return triggersComplete(run.triggers)
  return false
}

/** Trigger/range/touchpad updates that do not need the hook. */
export function stepInputsChanged(
  run: ActiveRun,
  inputs: ControllerInputs,
  nowMs = Date.now()
): { changed: boolean; completed: boolean } {
  if (run.stepId === 'buttons') {
    let changed = false
    const buttons = inputs.buttons
    for (const def of BUTTON_DEFINITIONS) {
      const pressed = Boolean(buttons[def.key])
      if (pressed) {
        if (!run.pressedSeen.has(def.key)) {
          run.pressedSeen.add(def.key)
          run.samples += 1
          changed = true
        }
      } else if (run.pressedSeen.has(def.key) && !run.releasedSeen.has(def.key)) {
        run.releasedSeen.add(def.key)
        run.samples += 1
        changed = true
      }
    }
    return { changed, completed: isRunComplete(run) }
  }
  if (run.stepId === 'stick-range') {
    run.samples += 1
    const raw = inputs.rawSticks
    updateStickPeaks(run.rangePeaks.left, raw.left)
    updateStickPeaks(run.rangePeaks.right, raw.right)
    const dirs = classifyStickRangeDirections(run.rangePeaks)
    const sig = dirs.map((entry) => entry.outcome).join(',')
    const sigChanged = sig !== run.rangeSig
    if (sigChanged) run.rangeSig = sig
    return { changed: sigChanged, completed: isRunComplete(run) }
  }
  if (run.stepId === 'triggers') {
    run.samples += 1
    // Update both triggers every sample: no short-circuit skipping R2.
    const changedL = updateTriggerTrack(run.triggers.l2, inputs.triggers.l2, nowMs)
    const changedR = updateTriggerTrack(run.triggers.r2, inputs.triggers.r2, nowMs)
    const changed = changedL || changedR
    const sig = `${classifyTrigger(run.triggers.l2)},${classifyTrigger(run.triggers.r2)}`
    const sigChanged = sig !== run.triggersSig
    if (sigChanged) run.triggersSig = sig
    return { changed: changed || sigChanged, completed: isRunComplete(run) }
  }
  if (run.stepId === 'touchpad') {
    run.samples += 1
    const wasSeen = run.touchpad.seen
    const wasTwo = run.touchpad.twoFingers
    updateTouchpadTrack(run.touchpad, inputs.touchpad.points)
    return {
      changed: wasSeen !== run.touchpad.seen || wasTwo !== run.touchpad.twoFingers,
      completed: false
    }
  }
  if (run.stepId === 'gyro') {
    run.samples += 1
    const changed = updateGyroTrack(run.gyro, inputs.motion)
    const outcome = evaluateGyro(run.gyro, run.transport, run.reportMode)
    const sig = `${outcome ?? 'pending'}`
    const sigChanged = sig !== run.gyroSig
    if (sigChanged) run.gyroSig = sig
    return { changed: changed || sigChanged, completed: false }
  }
  if (run.stepId === 'bluetooth-check') {
    // Cells stay Waiting until a real input is observed. Buttons: any button
    // press seen. Touchpad: a touch contact seen. Motion: gyro or tilt change
    // beyond the existing GYRO Check level.
    const before =
      `${+run.bluetooth.streaming.buttons}${+run.bluetooth.streaming.touchpadSurface}${+run.bluetooth.streaming.motion}`
    let changed = false
    const buttons = inputs.buttons
    for (const def of BUTTON_DEFINITIONS) {
      const pressed = Boolean(buttons[def.key])
      if (pressed) {
        if (!run.pressedSeen.has(def.key)) {
          run.pressedSeen.add(def.key)
          run.samples += 1
          changed = true
        }
      } else if (run.pressedSeen.has(def.key) && !run.releasedSeen.has(def.key)) {
        run.releasedSeen.add(def.key)
        changed = true
      }
    }
    const wasSeen = run.touchpad.seen
    updateTouchpadTrack(run.touchpad, inputs.touchpad.points)
    if (wasSeen !== run.touchpad.seen) changed = true
    if (inputs.motion.available) updateGyroTrack(run.bluetooth.motionTrack, inputs.motion)
    if (run.pressedSeen.size > 0) run.bluetooth.streaming.buttons = true
    if (run.touchpad.seen) run.bluetooth.streaming.touchpadSurface = true
    if (gyroMotionObserved(run.bluetooth.motionTrack)) run.bluetooth.streaming.motion = true
    // Live HUD data stays in the run ref; the 100 ms ticker commits it at ~10 Hz.
    const points = inputs.touchpad?.points ?? []
    run.bluetooth.touchPoints = [copyTouchPoint(points[0]), copyTouchPoint(points[1])]
    const motion = inputs.motion
    const tiltPitch = motion?.orientation?.tiltPitch
    const tiltRoll = motion?.orientation?.tiltRoll
    run.bluetooth.tilt =
      motion?.available && Number.isFinite(tiltPitch) && Number.isFinite(tiltRoll)
        ? { available: true, pitch: tiltPitch, roll: tiltRoll }
        : { available: false, pitch: 0, roll: 0 }
    const after =
      `${+run.bluetooth.streaming.buttons}${+run.bluetooth.streaming.touchpadSurface}${+run.bluetooth.streaming.motion}`
    return { changed: changed || before !== after, completed: false }
  }
  return { changed: false, completed: false }
}

export {
  canRecordStep,
  DRIFT_MOVE_TOLERANCE,
  evaluateBluetoothCheck,
  BLUETOOTH_CHECK_ITEMS
}
export { STICK_RANGE_THRESHOLDS, STICK_DRIFT_THRESHOLDS, TRIGGER_RANGE_THRESHOLDS, TOUCHPAD_SPAN_THRESHOLDS, GYRO_THRESHOLDS, TILT_RANGE_THRESHOLDS }
export { BLUETOOTH_LIMITED_LABEL }
export type { TestStepId }
export type { StickPosition }

import { memo, useEffect, useRef } from 'react'
import {
  BLUETOOTH_LIMITED_LABEL,
  GYRO_THRESHOLDS,
  STICK_DRIFT_THRESHOLDS,
  STICK_RANGE_THRESHOLDS,
  TILT_RANGE_THRESHOLDS,
  TOUCHPAD_SPAN_THRESHOLDS,
  TRIGGER_RANGE_THRESHOLDS
} from '../../../../shared/guidedTest'
import {
  BUTTON_DEFINITIONS,
  STICK_DIRECTIONS,
  STICK_DRIFT_SAMPLE_MS,
  type StickDirection
} from './measurements'
import type { GuidedLiveView, MeasuredStepId } from './guidedStepLogic'
import {
  LIGHTBAR_MAX_MS,
  RUMBLE_MAX_MS
} from '../../../../shared/output'
import {
  LIGHT_DEFAULT_DURATION_MS,
  LIGHT_DURATION_OPTIONS,
  LIGHT_PRESETS,
  RUMBLE_DEFAULT_DURATION_MS,
  RUMBLE_DURATION_OPTIONS,
  clampIntensity,
  clampRgbChannel,
  formatHexColour,
  parseHexColour,
  type LightChecks,
  type MotorCheck,
  type RumbleChecks,
  type RumbleTarget
} from './outputTests'
import { BLUETOOTH_CHECK_ITEMS, type BluetoothCheckItemId } from './bluetoothCheck'

const STEP_COPY: Record<MeasuredStepId, { title: string; hint: string }> = {
  buttons: {
    title: 'Buttons',
    hint: 'Press and release each button shown. Mute is not available over Bluetooth in limited 0x01 mode.'
  },
  'stick-range': {
    title: 'Stick range',
    hint: 'Push each stick fully up, down, left and right. Each direction is checked separately using raw stick axes.'
  },
  'stick-drift': {
    title: 'Stick drift',
    hint: 'Leave both sticks untouched at rest for 2 s. Sampling restarts if either stick moves.'
  },
  triggers: {
    title: 'Trigger range',
    hint: 'Pull L2 fully to the stop, then release it completely. Repeat for R2.'
  },
  touchpad: {
    title: 'Touchpad',
    hint: 'Touch and slide across the touchpad surface horizontally and vertically.'
  },
  gyro: {
    title: 'Gyro & tilt',
    hint: 'Tilt and twist the controller so every gyro axis and both tilt directions respond.'
  },
  rumble: {
    title: 'Rumble',
    hint: 'Set each motor, choose a duration and send. Tick what you felt, then Record.'
  },
  lights: {
    title: 'Lightbar',
    hint: 'Pick a colour and duration, send, then Restore blue. Tick what you saw, then Record.'
  },
  'bluetooth-check': {
    title: 'Bluetooth check',
    hint: 'Observe which inputs stream over Bluetooth, then tick each manual check you verified.'
  }
}

const OUTCOME_TEXT: Record<string, string> = {
  pass: 'Pass',
  check: 'Check',
  fail: 'Fail',
  skipped: 'Skipped',
  'unavailable-bluetooth': BLUETOOTH_LIMITED_LABEL
}

function formatPeak(value: number): string {
  return (Math.abs(value) < 0.005 ? 0 : value).toFixed(2)
}

function formatMagnitude(value: number): string {
  return value.toFixed(3)
}

function rangeClass(peak: number): string {
  if (peak >= STICK_RANGE_THRESHOLDS.pass.minAxis) return 'is-pass'
  if (peak >= STICK_RANGE_THRESHOLDS.check.minAxis) return 'is-check'
  return 'is-fail'
}

function driftClass(value: number): string {
  if (value <= STICK_DRIFT_THRESHOLDS.pass.maxMagnitude) return 'is-pass'
  if (value <= STICK_DRIFT_THRESHOLDS.check.maxMagnitude) return 'is-check'
  return 'is-fail'
}

function directionLabel(direction: StickDirection): string {
  return direction.charAt(0).toUpperCase() + direction.slice(1)
}

function outcomeText(outcome: string | null | undefined): string {
  if (!outcome) return 'detecting…'
  return OUTCOME_TEXT[outcome] ?? outcome
}

function outcomeClass(level: number, passMin: number, checkMin: number): string {
  if (level >= passMin) return 'is-pass'
  if (level >= checkMin) return 'is-check'
  return 'is-fail'
}

function tiltClass(range: number): string {
  if (range >= TILT_RANGE_THRESHOLDS.pass.rangeMin) return 'is-pass'
  if (range >= TILT_RANGE_THRESHOLDS.check.rangeMin) return 'is-check'
  return 'is-fail'
}

function triggerClass(peak: number, end: number | null): string {
  if (end === null) return 'is-pending'
  if (
    peak >= TRIGGER_RANGE_THRESHOLDS.pass.peakMin &&
    end <= TRIGGER_RANGE_THRESHOLDS.pass.endMax
  ) {
    return 'is-pass'
  }
  if (
    peak >= TRIGGER_RANGE_THRESHOLDS.check.peakMin &&
    end <= TRIGGER_RANGE_THRESHOLDS.check.endMax
  ) {
    return 'is-check'
  }
  return 'is-fail'
}

export const StepPanel = memo(function StepPanel({
  live,
  onSendRumble,
  onSetRumbleCheck,
  onSendLightbar,
  onSetLightCheck,
  onRestoreBlue,
  onStopOutput,
  onToggleBluetooth,
  showBluetoothChecklist = true
}: {
  live: GuidedLiveView
  onSendRumble: (target: RumbleTarget, left: number, right: number, durationMs: number) => void
  onSetRumbleCheck: (side: 'left' | 'right', check: MotorCheck) => void
  onSendLightbar: (r: number, g: number, b: number, durationMs: number) => void
  onSetLightCheck: (key: keyof LightChecks, value: boolean) => void
  onRestoreBlue: () => void
  onStopOutput: () => void
  onToggleBluetooth: (itemId: BluetoothCheckItemId) => void
  /** Bluetooth check: show the manual checklist (default shown). */
  showBluetoothChecklist?: boolean
}) {
  const copy = STEP_COPY[live.stepId]
  const requiredCount = live.buttons?.required ?? 0
  const doneCount = live.buttons?.done ?? 0
  const requiredSum = live.buttons
    ? live.buttons.checks.filter((check) => check.status === 'pressed').length + doneCount
    : 0
  const progress =
    live.stepId === 'buttons'
      ? requiredCount === 0
        ? 0
        : Math.min(100, Math.round((requiredSum / requiredCount) * 100))
      : live.stepId === 'stick-range'
        ? Math.round(
            ((live.range?.directions.filter((entry) => entry.outcome !== 'fail').length ?? 0) /
              8) *
              100
          )
        : live.stepId === 'stick-drift'
          ? Math.min(100, Math.round(((live.drift?.elapsedMs ?? 0) / STICK_DRIFT_SAMPLE_MS) * 100))
          : live.stepId === 'triggers'
            ? (live.triggers?.l2.released ? 50 : 0) + (live.triggers?.r2.released ? 50 : 0)
            : live.stepId === 'touchpad'
              ? Math.min(
                  100,
                  Math.round(
                    ((live.touchpad?.xSpan ?? 0) / (TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin * 2) +
                      (live.touchpad?.ySpan ?? 0) / (TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin * 2)) *
                      50
                  )
                )
              : Math.min(
                  100,
                  Math.round(
                    (Math.min(
                      (live.gyro?.gyroPeak.x ?? 0) / GYRO_THRESHOLDS.pass.axisPeakMin,
                      (live.gyro?.gyroPeak.y ?? 0) / GYRO_THRESHOLDS.pass.axisPeakMin,
                      (live.gyro?.gyroPeak.z ?? 0) / GYRO_THRESHOLDS.pass.axisPeakMin,
                      (live.gyro?.pitchRange ?? 0) / TILT_RANGE_THRESHOLDS.pass.rangeMin,
                      (live.gyro?.rollRange ?? 0) / TILT_RANGE_THRESHOLDS.pass.rangeMin
                    ) *
                      100) /
                      5
                  )
                )

  return (
    <section className="step-panel" aria-label={`${copy.title} step`}>
      <header className="step-panel-head">
        <div>
          <p className="hud-label">Step</p>
          <h2>{copy.title}</h2>
        </div>
        <span className="step-phase" data-phase={live.phase}>
          {live.phase === 'running'
            ? live.interrupted
              ? 'Interrupted'
              : 'Running'
            : live.phase === 'awaiting-user'
              ? 'Awaiting record'
              : live.phase === 'recorded'
                ? 'Recorded'
                : 'Idle'}
        </span>
      </header>
      <p className="step-hint">{copy.hint}</p>

      <div className="step-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      {live.stepId === 'buttons' && live.buttons && (
        <div className="button-grid">
          {live.buttons.checks.map((check) => (
            <div key={check.key} className="button-chip" data-status={check.status}>
              <span className="button-chip-dot" aria-hidden="true" />
              <span>{check.label}</span>
              <span className="button-chip-status">
                {check.status === 'unavailable'
                  ? BLUETOOTH_LIMITED_LABEL
                  : check.status === 'detecting'
                    ? 'detecting…'
                    : check.status === 'done'
                      ? 'Seen'
                      : check.status === 'pressed'
                        ? 'Release'
                        : '—'}
              </span>
            </div>
          ))}
        </div>
      )}

      {live.stepId === 'stick-range' && live.range && (
        <div className="stick-tables">
          {(['left', 'right'] as const).map((side) => (
            <div key={side} className="stick-table">
              <h3>Stick {side === 'left' ? 'L' : 'R'}</h3>
              <div className="stick-table-grid">
                {STICK_DIRECTIONS.map((direction) => {
                  const entry = live.range!.directions.find(
                    (item) => item.side === side && item.direction === direction
                  )
                  const peak = entry?.peak ?? 0
                  return (
                    <div
                      key={direction}
                      className={`stick-cell ${rangeClass(peak)}`}
                      data-outcome={entry?.outcome ?? 'fail'}
                    >
                      <span className="stick-cell-name">{directionLabel(direction)}</span>
                      <span className="stick-cell-val">{formatPeak(peak)}</span>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
      )}

      {live.stepId === 'stick-drift' && live.drift && (
        <div className="drift-panel">
          <div className="drift-bar">
            <span style={{ width: `${progress}%` }} />
          </div>
          <div className="drift-values">
            <div className={`drift-value ${driftClass(live.drift.maxima.left)}`}>
              <span>Stick L max</span>
              <strong>{formatMagnitude(live.drift.maxima.left)}</strong>
              <em>{live.drift.leftOutcome}</em>
            </div>
            <div className={`drift-value ${driftClass(live.drift.maxima.right)}`}>
              <span>Stick R max</span>
              <strong>{formatMagnitude(live.drift.maxima.right)}</strong>
              <em>{live.drift.rightOutcome}</em>
            </div>
          </div>
          <p className="drift-note">
            {live.drift.restarted && live.drift.sampling
              ? 'Movement detected — sample restarted'
              : live.complete || live.phase === 'recorded'
                ? 'Sample complete'
                : live.drift.sampling
                  ? `Sampling at rest… ${((live.drift.elapsedMs ?? 0) / 1000).toFixed(1)} s`
                  : 'Not sampling'}
          </p>
        </div>
      )}

      {live.stepId === 'triggers' && live.triggers && (
        <div className="stick-tables">
          {(['l2', 'r2'] as const).map((side) => {
            const entry = live.triggers![side]
            const pct = Math.round(entry.current * 100)
            return (
              <div key={side} className="stick-table">
                <h3>{side.toUpperCase()}</h3>
                <div
                  className={`drift-value trigger-value ${triggerClass(entry.peak, entry.end)}`}
                  data-state={entry.state}
                >
                  <span>Current</span>
                  <strong>{pct}%</strong>
                  <div className="trigger-bar" aria-hidden="true">
                    <span style={{ width: `${pct}%` }} />
                  </div>
                  <span>Peak {entry.peak.toFixed(2)}</span>
                  <em>{entry.state}</em>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {live.stepId === 'touchpad' && live.touchpad && (
        <div className="touchpad-panel">
          <div className="drift-values">
            <div
              className={`drift-value ${outcomeClass(
                live.touchpad.xSpan,
                TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin,
                TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin
              )}`}
            >
              <span>X span</span>
              <strong>{formatMagnitude(live.touchpad.xSpan)}</strong>
              <em>Pass ≥ {TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin.toFixed(2)}</em>
            </div>
            <div
              className={`drift-value ${outcomeClass(
                live.touchpad.ySpan,
                TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin,
                TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin
              )}`}
            >
              <span>Y span</span>
              <strong>{formatMagnitude(live.touchpad.ySpan)}</strong>
              <em>Pass ≥ {TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin.toFixed(2)}</em>
            </div>
          </div>
          <p className="drift-note">
            {live.touchpad.outcome === 'unavailable-bluetooth'
              ? `${BLUETOOTH_LIMITED_LABEL} (report mode limited 0x01)`
              : live.touchpad.outcome === null
                ? 'Report mode detecting…'
                : live.touchpad.seen
                  ? `Contact seen${live.touchpad.twoFingers ? ' · two fingers seen (info only)' : ''}`
                  : 'No contact yet'}
          </p>
        </div>
      )}

      {live.stepId === 'gyro' && live.gyro && (
        <div className="gyro-panel">
          <div className="drift-values">
            {(['x', 'y', 'z'] as const).map((axis) => {
              const peak = live.gyro!.gyroPeak[axis]
              return (
                <div
                  key={axis}
                  className={`drift-value ${outcomeClass(
                    peak,
                    GYRO_THRESHOLDS.pass.axisPeakMin,
                    GYRO_THRESHOLDS.check.axisPeakMin
                  )}`}
                >
                  <span>Gyro {axis.toUpperCase()}</span>
                  <strong>{formatMagnitude(peak)}</strong>
                  <em>Pass ≥ {GYRO_THRESHOLDS.pass.axisPeakMin.toFixed(2)}</em>
                </div>
              )
            })}
            <div className={`drift-value ${tiltClass(live.gyro.pitchRange)}`}>
              <span>Tilt pitch range</span>
              <strong>{formatMagnitude(live.gyro.pitchRange)}</strong>
              <em>Pass ≥ {TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad</em>
            </div>
            <div className={`drift-value ${tiltClass(live.gyro.rollRange)}`}>
              <span>Tilt roll range</span>
              <strong>{formatMagnitude(live.gyro.rollRange)}</strong>
              <em>Pass ≥ {TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad</em>
            </div>
          </div>
          <p className="drift-note">
            {live.gyro.outcome === 'unavailable-bluetooth'
              ? `${BLUETOOTH_LIMITED_LABEL} (report mode limited 0x01)`
              : live.gyro.outcome === null
                ? 'Report mode detecting…'
                : !live.gyro.motionAvailable
                  ? 'No motion data delivered'
                  : `Outcome: ${outcomeText(live.gyro.outcome)}`}
          </p>
        </div>
      )}

      {live.stepId === 'rumble' && live.outputs && (
        <RumblePanel
          live={live}
          onSend={onSendRumble}
          onCheck={onSetRumbleCheck}
          onStop={onStopOutput}
        />
      )}

      {live.stepId === 'lights' && live.outputs && (
        <LightsPanel
          live={live}
          onSend={onSendLightbar}
          onCheck={onSetLightCheck}
          onRestoreBlue={onRestoreBlue}
        />
      )}

      {live.stepId === 'bluetooth-check' && live.bluetooth && (
        <div className="bluetooth-check-panel">
          <div className="drift-values">
            {(
              [
                ['buttons', 'Buttons', live.bluetooth.streaming.buttons],
                ['touchpadSurface', 'Touchpad surface', live.bluetooth.streaming.touchpadSurface],
                ['motion', 'Motion', live.bluetooth.streaming.motion]
              ] as const
            ).map(([key, label, seen]) => (
              <div
                key={key}
                className={`drift-value ${seen ? 'is-pass' : ''}`}
                data-state={seen ? 'seen' : 'waiting'}
              >
                <span>{label}</span>
                <strong>{seen ? 'Seen' : 'Waiting'}</strong>
              </div>
            ))}
          </div>
          <div className="check-list">
            {showBluetoothChecklist &&
              BLUETOOTH_CHECK_ITEMS.map((item) => {
                const checked = Boolean(live.bluetooth!.items[item.id])
                return (
                  <label key={item.id} className="check-item" data-checked={checked}>
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={live.phase === 'recorded'}
                      onChange={() => onToggleBluetooth(item.id)}
                    />
                    <span>{item.label}</span>
                  </label>
                )
              })}
          </div>
        </div>
      )}

      <dl className="step-rules">
        {live.stepId === 'stick-range' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>≥ {STICK_RANGE_THRESHOLDS.pass.minAxis.toFixed(2)} each direction</dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>≥ {STICK_RANGE_THRESHOLDS.check.minAxis.toFixed(2)} each direction</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>&lt; {STICK_RANGE_THRESHOLDS.check.minAxis.toFixed(2)} in any direction</dd>
            </div>
          </>
        )}
        {live.stepId === 'stick-drift' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>≤ {STICK_DRIFT_THRESHOLDS.pass.maxMagnitude.toFixed(2)} radial max</dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>≤ {STICK_DRIFT_THRESHOLDS.check.maxMagnitude.toFixed(2)} radial max</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>&gt; {STICK_DRIFT_THRESHOLDS.check.maxMagnitude.toFixed(2)} radial max</dd>
            </div>
          </>
        )}
        {live.stepId === 'buttons' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>All {live.buttons?.required ?? BUTTON_DEFINITIONS.length} required controls pressed and released</dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>Some controls seen, not all</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>No required control seen</dd>
            </div>
          </>
        )}
        {live.stepId === 'triggers' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>
                Peak ≥ {TRIGGER_RANGE_THRESHOLDS.pass.peakMin.toFixed(2)} and end ≤{' '}
                {TRIGGER_RANGE_THRESHOLDS.pass.endMax.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>
                Peak ≥ {TRIGGER_RANGE_THRESHOLDS.check.peakMin.toFixed(2)} and end ≤{' '}
                {TRIGGER_RANGE_THRESHOLDS.check.endMax.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>Below Check on either trigger</dd>
            </div>
          </>
        )}
        {live.stepId === 'touchpad' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>
                X span ≥ {TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin.toFixed(2)} and Y span ≥{' '}
                {TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>Any contact below pass span</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>No contact</dd>
            </div>
          </>
        )}
        {live.stepId === 'gyro' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>
                Every gyro axis ≥ {GYRO_THRESHOLDS.pass.axisPeakMin.toFixed(2)} and both tilt
                ranges ≥ {TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad
              </dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>
                Every gyro axis ≥ {GYRO_THRESHOLDS.check.axisPeakMin.toFixed(2)} and both tilt
                ranges ≥ {TILT_RANGE_THRESHOLDS.check.rangeMin.toFixed(2)} rad
              </dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>Any axis or tilt below Check, or no motion data</dd>
            </div>
          </>
        )}
      </dl>

      {live.stepId === 'rumble' && (
        <dl className="step-rules">
          <div>
            <dt>Manual</dt>
            <dd>Left / right 0–100%, duration up to {RUMBLE_MAX_MS} ms; Stop always available</dd>
          </div>
          <div>
            <dt>Pass</dt>
            <dd>Both motors felt</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>One motor felt, or unsure</dd>
          </div>
          <div>
            <dt>Fail</dt>
            <dd>Neither felt, or send failed</dd>
          </div>
        </dl>
      )}
      {live.stepId === 'lights' && (
        <dl className="step-rules">
          <div>
            <dt>Manual</dt>
            <dd>RGB colour, duration up to {LIGHTBAR_MAX_MS} ms; Restore blue always available</dd>
          </div>
          <div>
            <dt>Pass</dt>
            <dd>Colour matched and restored to blue</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>One confirmed, or unsure</dd>
          </div>
          <div>
            <dt>Fail</dt>
            <dd>Neither confirmed, or send failed</dd>
          </div>
        </dl>
      )}
      {live.stepId === 'bluetooth-check' && (
        <dl className="step-rules">
          <div>
            <dt>Pass</dt>
            <dd>All {BLUETOOTH_CHECK_ITEMS.length} manual checks ticked</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>Some checks not ticked</dd>
          </div>
          <div>
            <dt>Skipped</dt>
            <dd>Not verified right now</dd>
          </div>
        </dl>
      )}

      {live.interrupted && (
        <p className="step-interrupt" role="status">
          {live.stepId === 'rumble' || live.stepId === 'lights'
            ? 'Interrupted — link dropped, transport changed, or window lost focus. Record cannot pass.'
            : 'Interrupted — link dropped or transport changed. Record cannot pass.'}
        </p>
      )}
    </section>
  )
})

function RumblePanel({
  live,
  onSend,
  onCheck,
  onStop
}: {
  live: GuidedLiveView
  onSend: (target: RumbleTarget, left: number, right: number, durationMs: number) => void
  onCheck: (side: 'left' | 'right', check: MotorCheck) => void
  onStop: () => void
}) {
  const outputs = live.outputs
  const rumble = outputs?.rumble
  const leftRef = useRef<HTMLInputElement>(null)
  const rightRef = useRef<HTMLInputElement>(null)
  const leftPctRef = useRef<HTMLSpanElement>(null)
  const rightPctRef = useRef<HTMLSpanElement>(null)
  const valuesRef = useRef({ left: 0.5, right: 0.5 })
  const lastPctRef = useRef({ left: -1, right: -1 })
  const lastFlushRef = useRef(0)
  const dirtyRef = useRef(false)

  // Slider values live in refs; readouts update on release or at most ~10 Hz.
  const flush = (force: boolean): void => {
    const now = Date.now()
    if (!force && now - lastFlushRef.current < 100) return
    lastFlushRef.current = now
    dirtyRef.current = false
    const l = Math.round(valuesRef.current.left * 100)
    const r = Math.round(valuesRef.current.right * 100)
    if (lastPctRef.current.left !== l && leftPctRef.current) {
      leftPctRef.current.textContent = `${l}%`
    }
    if (lastPctRef.current.right !== r && rightPctRef.current) {
      rightPctRef.current.textContent = `${r}%`
    }
    lastPctRef.current = { left: l, right: r }
  }
  useEffect(() => {
    const id = window.setInterval(() => {
      if (dirtyRef.current) flush(true)
    }, 100)
    return () => window.clearInterval(id)
  }, [])
  const readSlider = (side: 'left' | 'right', input: HTMLInputElement): void => {
    const value = clampIntensity(Number(input.value) / 100)
    valuesRef.current[side] = value
    dirtyRef.current = true
    flush(false)
  }

  if (!outputs || !rumble) return null
  const locked = live.phase === 'recorded'
  const disabled = locked || live.interrupted
  const durationRef = useRef(RUMBLE_DEFAULT_DURATION_MS)

  return (
    <div className="output-panel manual-panel">
      {outputs.bluetoothNote && (
        <p className="output-note">
          Output over Bluetooth is slower and hardware-unverified. Not a failure.
        </p>
      )}
      <div className="manual-row">
        <label className="manual-slider">
          <span>Left motor</span>
          <input
            ref={leftRef}
            type="range"
            min={0}
            max={100}
            step={1}
            defaultValue={50}
            disabled={disabled}
            onChange={(event) => readSlider('left', event.currentTarget)}
            onPointerUp={() => flush(true)}
            onKeyUp={() => flush(true)}
            onBlur={() => flush(true)}
          />
          <span ref={leftPctRef} className="manual-pct">50%</span>
        </label>
        <label className="manual-slider">
          <span>Right motor</span>
          <input
            ref={rightRef}
            type="range"
            min={0}
            max={100}
            step={1}
            defaultValue={50}
            disabled={disabled}
            onChange={(event) => readSlider('right', event.currentTarget)}
            onPointerUp={() => flush(true)}
            onKeyUp={() => flush(true)}
            onBlur={() => flush(true)}
          />
          <span ref={rightPctRef} className="manual-pct">50%</span>
        </label>
      </div>
      <div className="manual-row">
        <label className="manual-field">
          <span>Duration</span>
          <select
            defaultValue={RUMBLE_DEFAULT_DURATION_MS}
            disabled={disabled}
            onChange={(event) => {
              durationRef.current = Number(event.currentTarget.value)
            }}
          >
            {RUMBLE_DURATION_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {ms} ms
              </option>
            ))}
          </select>
        </label>
        <span className="manual-count">Sends: {rumble.sendCount}</span>
      </div>
      <div className="confirm-row">
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={disabled}
          onClick={() => onSend('left', valuesRef.current.left, valuesRef.current.right, durationRef.current)}
        >
          Send left only
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={disabled}
          onClick={() => onSend('right', valuesRef.current.left, valuesRef.current.right, durationRef.current)}
        >
          Send right only
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={disabled}
          onClick={() => onSend('both', valuesRef.current.left, valuesRef.current.right, durationRef.current)}
        >
          Send both
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={locked}
          onClick={onStop}
        >
          Stop
        </button>
      </div>
      {outputs.errorReason && (
        <span className="output-error">Send failed: {outputs.errorReason}</span>
      )}
      {rumble.last && (
        <p className="drift-note">
          Last sent: L {Math.round(rumble.last.left * 100)}% · R {Math.round(rumble.last.right * 100)}% ·{' '}
          {rumble.last.durationMs} ms
        </p>
      )}
      <p className="drift-note">
        Sent L: {rumble.leftSends} · R: {rumble.rightSends}
      </p>
      <div className="manual-checks">
        {(['left', 'right'] as const).map((side) => (
          <div key={side} className="manual-check-row">
            <label className="check-item">
              <input
                type="checkbox"
                checked={rumble.checks[side] === 'felt'}
                disabled={locked}
                onChange={(event) =>
                  onCheck(side, event.currentTarget.checked ? 'felt' : 'not-felt')
                }
              />
              <span>{side === 'left' ? 'Left motor felt' : 'Right motor felt'}</span>
            </label>
            <button
              type="button"
              className="scan-action scan-action--small"
              data-selected={rumble.checks[side] === 'not-felt' ? 'true' : 'false'}
              disabled={locked}
              onClick={() => onCheck(side, 'not-felt')}
            >
              Not felt
            </button>
            <button
              type="button"
              className="scan-action scan-action--small"
              data-selected={rumble.checks[side] === 'unsure' ? 'true' : 'false'}
              disabled={locked}
              onClick={() => onCheck(side, rumble.checks[side] === 'unsure' ? 'not-felt' : 'unsure')}
            >
              Unsure
            </button>
          </div>
        ))}
      </div>
    </div>
  )
}

function LightsPanel({
  live,
  onSend,
  onCheck,
  onRestoreBlue
}: {
  live: GuidedLiveView
  onSend: (r: number, g: number, b: number, durationMs: number) => void
  onCheck: (key: keyof LightChecks, value: boolean) => void
  onRestoreBlue: () => void
}) {
  const outputs = live.outputs
  const light = outputs?.light
  const rgbRef = useRef({ r: 255, g: 0, b: 0 })
  const hexRef = useRef<HTMLInputElement>(null)
  const swatchRef = useRef<HTMLSpanElement>(null)
  const durationRef = useRef(LIGHT_DEFAULT_DURATION_MS)
  const lastPctRef = useRef({ r: -1, g: -1, b: -1 })
  const dirtyRef = useRef(false)
  const lastFlushRef = useRef(0)

  const applyRgb = (r: number, g: number, b: number, force: boolean): void => {
    rgbRef.current = { r: clampRgbChannel(r), g: clampRgbChannel(g), b: clampRgbChannel(b) }
    const now = Date.now()
    if (!force && now - lastFlushRef.current < 100) return
    lastFlushRef.current = now
    dirtyRef.current = false
    const c = rgbRef.current
    if (swatchRef.current) {
      swatchRef.current.style.background = `rgb(${c.r}, ${c.g}, ${c.b})`
    }
    if (hexRef.current && document.activeElement !== hexRef.current) {
      hexRef.current.value = formatHexColour(c.r, c.g, c.b)
    }
    lastPctRef.current = { r: c.r, g: c.g, b: c.b }
  }
  useEffect(() => {
    const id = window.setInterval(() => {
      if (dirtyRef.current) applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)
    }, 100)
    return () => window.clearInterval(id)
  }, [])

  if (!outputs || !light) return null
  const locked = live.phase === 'recorded'
  const disabled = locked || live.interrupted

  return (
    <div className="output-panel manual-panel">
      {outputs.bluetoothNote && (
        <p className="output-note">
          Output over Bluetooth is slower and hardware-unverified. Not a failure.
        </p>
      )}
      <div className="manual-row">
        <span ref={swatchRef} className="manual-swatch" style={{ background: 'rgb(255, 0, 0)' }} />
        <label className="manual-field">
          <span>Hex</span>
          <input
            ref={hexRef}
            type="text"
            defaultValue="#ff0000"
            maxLength={7}
            disabled={disabled}
            onChange={(event) => {
              const parsed = parseHexColour(event.currentTarget.value)
              if (parsed) {
                rgbRef.current = parsed
                if (swatchRef.current) {
                  swatchRef.current.style.background = `rgb(${parsed.r}, ${parsed.g}, ${parsed.b})`
                }
              }
            }}
          />
        </label>
        <label className="manual-field">
          <span>Duration</span>
          <select
            defaultValue={LIGHT_DEFAULT_DURATION_MS}
            disabled={disabled}
            onChange={(event) => {
              durationRef.current = Number(event.currentTarget.value)
            }}
          >
            {LIGHT_DURATION_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {ms} ms
              </option>
            ))}
          </select>
        </label>
      </div>
      {(['r', 'g', 'b'] as const).map((channel) => (
        <label key={channel} className="manual-slider">
          <span>{channel.toUpperCase()}</span>
          <input
            type="range"
            min={0}
            max={255}
            step={1}
            defaultValue={channel === 'r' ? 255 : 0}
            disabled={disabled}
            onChange={(event) => {
              const v = Number(event.currentTarget.value)
              const c = rgbRef.current
              applyRgb(
                channel === 'r' ? v : c.r,
                channel === 'g' ? v : c.g,
                channel === 'b' ? v : c.b,
                false
              )
              dirtyRef.current = true
            }}
            onPointerUp={() => applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)}
            onKeyUp={() => applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)}
            onBlur={() => applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)}
          />
        </label>
      ))}
      <div className="preset-swatches">
        {LIGHT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="preset-swatch"
            aria-label={preset.label}
            title={preset.label}
            disabled={disabled}
            style={{ background: `rgb(${preset.rgb.r}, ${preset.rgb.g}, ${preset.rgb.b})` }}
            onClick={() => applyRgb(preset.rgb.r, preset.rgb.g, preset.rgb.b, true)}
          />
        ))}
      </div>
      <div className="confirm-row">
        <button
          type="button"
          className="scan-action scan-action--primary scan-action--small"
          disabled={disabled}
          onClick={() =>
            onSend(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, durationRef.current)
          }
        >
          Send
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={locked}
          onClick={onRestoreBlue}
        >
          Restore blue
        </button>
        <span className="manual-count">Sends: {light.sendCount}</span>
      </div>
      {outputs.errorReason && (
        <span className="output-error">Send failed: {outputs.errorReason}</span>
      )}
      {light.last && (
        <p className="drift-note">
          Last sent: rgb({light.last.r}, {light.last.g}, {light.last.b}) · {light.last.durationMs} ms
        </p>
      )}
      <div className="manual-checks">
        <div className="manual-check-row">
          <label className="check-item">
            <input
              type="checkbox"
              checked={light.checks.colourMatched === true}
              disabled={locked}
              onChange={(event) => onCheck('colourMatched', event.currentTarget.checked)}
            />
            <span>Colour matched what I sent</span>
          </label>
          <button
            type="button"
            className="scan-action scan-action--small"
            data-selected={light.checks.colourMatched === false ? 'true' : 'false'}
            disabled={locked}
            onClick={() => onCheck('colourMatched', false)}
          >
            Not matched
          </button>
        </div>
        <div className="manual-check-row">
          <label className="check-item">
            <input
              type="checkbox"
              checked={light.checks.restoredBlue === true}
              disabled={locked}
              onChange={(event) => onCheck('restoredBlue', event.currentTarget.checked)}
            />
            <span>Restored to blue</span>
          </label>
          <button
            type="button"
            className="scan-action scan-action--small"
            data-selected={light.checks.restoredBlue === false ? 'true' : 'false'}
            disabled={locked}
            onClick={() => onCheck('restoredBlue', false)}
          >
            Not restored
          </button>
        </div>
      </div>
    </div>
  )
}

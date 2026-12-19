import { memo } from 'react'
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
  LIGHT_EFFECT_MS,
  RUMBLE_EFFECT_MS,
  RUMBLE_TEST_INTENSITY,
  type OutputConfirm,
  type OutputEffectId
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
    hint: 'Send each motor, confirm what you felt, then Record.'
  },
  lights: {
    title: 'Lightbar',
    hint: 'Send red, green and blue in turn, confirm each colour, then Record. Default blue restores after each test.'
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
  onRunOutput,
  onConfirmOutput,
  onToggleBluetooth,
  showBluetoothChecklist = true
}: {
  live: GuidedLiveView
  onRunOutput: (effectId: OutputEffectId) => void
  onConfirmOutput: (effectId: OutputEffectId, confirm: OutputConfirm) => void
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
        <div className="output-panel">
          {live.outputs.bluetoothNote && (
            <p className="output-note">
              Output over Bluetooth is slower and hardware-unverified. Not a failure.
            </p>
          )}
          <div className="drift-values">
            {live.outputs.effects.map((effect) => (
              <div key={effect.id} className="drift-value output-effect">
                <span>{effect.label}</span>
                <strong>{Math.round(RUMBLE_TEST_INTENSITY * 100)}%</strong>
                <em>{RUMBLE_EFFECT_MS} ms</em>
                <button
                  type="button"
                  className="scan-action scan-action--small"
                  disabled={live.phase === 'recorded' || live.interrupted}
                  onClick={() => onRunOutput(effect.id)}
                >
                  {effect.sent === false ? 'Retry' : effect.sent ? 'Send again' : 'Send'}
                </button>
                <div className="confirm-row">
                  {(['yes', 'no', 'unsure'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className="scan-action scan-action--small"
                      data-selected={effect.confirmation === value ? 'true' : 'false'}
                      disabled={live.phase === 'recorded' || live.interrupted}
                      onClick={() => onConfirmOutput(effect.id, value)}
                    >
                      {value === 'yes' ? 'Felt' : value === 'no' ? 'Not felt' : 'Unsure'}
                    </button>
                  ))}
                </div>
                {effect.sent === false && (
                  <span className="output-error">
                    Send failed: {live.outputs?.errorReason ?? 'error'}
                  </span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {live.stepId === 'lights' && live.outputs && (
        <div className="output-panel">
          {live.outputs.bluetoothNote && (
            <p className="output-note">
              Output over Bluetooth is slower and hardware-unverified. Not a failure.
            </p>
          )}
          <div className="drift-values">
            {live.outputs.effects.map((effect) => (
              <div key={effect.id} className="drift-value output-effect">
                <span>{effect.label}</span>
                <strong>{LIGHT_EFFECT_MS} ms</strong>
                <button
                  type="button"
                  className="scan-action scan-action--small"
                  disabled={live.phase === 'recorded' || live.interrupted}
                  onClick={() => onRunOutput(effect.id)}
                >
                  {effect.sent === false ? 'Retry' : effect.sent ? 'Send again' : 'Send'}
                </button>
                <div className="confirm-row">
                  {(['yes', 'no', 'unsure'] as const).map((value) => (
                    <button
                      key={value}
                      type="button"
                      className="scan-action scan-action--small"
                      data-selected={effect.confirmation === value ? 'true' : 'false'}
                      disabled={live.phase === 'recorded' || live.interrupted}
                      onClick={() => onConfirmOutput(effect.id, value)}
                    >
                      {value === 'yes' ? 'Seen' : value === 'no' ? 'Not seen' : 'Unsure'}
                    </button>
                  ))}
                </div>
                {effect.sent === false && (
                  <span className="output-error">
                    Send failed: {live.outputs?.errorReason ?? 'error'}
                  </span>
                )}
              </div>
            ))}
          </div>
          <p className="drift-note">
            Restore to default blue:{' '}
            {live.outputs.restoreOk === null
              ? 'pending'
              : live.outputs.restoreOk
                ? 'sent'
                : 'failed'}
          </p>
        </div>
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
            <dt>Intensity</dt>
            <dd>{Math.round(RUMBLE_TEST_INTENSITY * 100)}% · {RUMBLE_EFFECT_MS} ms per motor</dd>
          </div>
          <div>
            <dt>Pass</dt>
            <dd>Both motors felt</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>Any unsure, or one not felt</dd>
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
            <dt>Each colour</dt>
            <dd>{LIGHT_EFFECT_MS} ms, restored to blue after</dd>
          </div>
          <div>
            <dt>Pass</dt>
            <dd>All three colours seen</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>Any unsure, or one not seen</dd>
          </div>
          <div>
            <dt>Fail</dt>
            <dd>None seen, or send failed</dd>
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

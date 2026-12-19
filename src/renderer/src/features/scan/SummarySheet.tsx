import {
  GYRO_THRESHOLDS,
  STICK_DRIFT_THRESHOLDS,
  STICK_RANGE_THRESHOLDS,
  TILT_RANGE_THRESHOLDS,
  TOUCHPAD_SPAN_THRESHOLDS,
  TRIGGER_RANGE_THRESHOLDS,
  type TestOutcome,
  type TestStepId,
  type TestStepResult
} from '../../../../shared/guidedTest'
import { TEST_STEP_IDS } from '../../../../shared/guidedTest'
import { LIGHTBAR_MAX_MS, RUMBLE_MAX_MS } from '../../../../shared/output'
import { RUMBLE_TEST_INTENSITY, RUMBLE_EFFECT_MS, LIGHT_EFFECT_MS } from './outputTests'
import { BLUETOOTH_CHECK_ITEMS } from './bluetoothCheck'
import { DRIFT_MOVE_TOLERANCE, STICK_DRIFT_SAMPLE_MS } from './measurements'

const STEP_TITLES: Record<TestStepId, string> = {
  buttons: 'Buttons',
  'stick-range': 'Stick range',
  'stick-drift': 'Stick drift',
  triggers: 'Trigger range',
  touchpad: 'Touchpad',
  gyro: 'Gyro & tilt',
  rumble: 'Rumble',
  lights: 'Lightbar',
  'bluetooth-check': 'Bluetooth check'
}

const OUTCOME_LABEL: Record<TestOutcome, string> = {
  pass: 'Pass',
  check: 'Check',
  fail: 'Fail',
  skipped: 'Skipped',
  'unavailable-bluetooth': 'Not available over Bluetooth'
}

function ruleText(stepId: TestStepId): string {
  switch (stepId) {
    case 'stick-drift':
      return `Pass ≤ ${STICK_DRIFT_THRESHOLDS.pass.maxMagnitude.toFixed(2)}, Check ≤ ${STICK_DRIFT_THRESHOLDS.check.maxMagnitude.toFixed(2)} radial max over ${STICK_DRIFT_SAMPLE_MS / 1000} s (restart on spread > ${DRIFT_MOVE_TOLERANCE.toFixed(2)})`
    case 'stick-range':
      return `Pass ≥ ${STICK_RANGE_THRESHOLDS.pass.minAxis.toFixed(2)}, Check ≥ ${STICK_RANGE_THRESHOLDS.check.minAxis.toFixed(2)} each direction (8 checks)`
    case 'triggers':
      return `Pass peak ≥ ${TRIGGER_RANGE_THRESHOLDS.pass.peakMin.toFixed(2)} & end ≤ ${TRIGGER_RANGE_THRESHOLDS.pass.endMax.toFixed(2)}; Check peak ≥ ${TRIGGER_RANGE_THRESHOLDS.check.peakMin.toFixed(2)} & end ≤ ${TRIGGER_RANGE_THRESHOLDS.check.endMax.toFixed(2)}`
    case 'touchpad':
      return `Pass X span ≥ ${TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin.toFixed(2)} & Y span ≥ ${TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin.toFixed(2)}; Check any contact`
    case 'gyro':
      return `Pass every axis ≥ ${GYRO_THRESHOLDS.pass.axisPeakMin.toFixed(2)} & both tilt ranges ≥ ${TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad; Check every axis ≥ ${GYRO_THRESHOLDS.check.axisPeakMin.toFixed(2)} & both tilts ≥ ${TILT_RANGE_THRESHOLDS.check.rangeMin.toFixed(2)} rad`
    case 'rumble':
      return `Both motors felt = Pass, unsure/partial = Check, none = Fail (${Math.round(RUMBLE_TEST_INTENSITY * 100)}%, ${RUMBLE_EFFECT_MS} ms each; max ${RUMBLE_MAX_MS} ms)`
    case 'lights':
      return `Red, green, blue seen = Pass, unsure/partial = Check, none = Fail (${LIGHT_EFFECT_MS} ms each; max ${LIGHTBAR_MAX_MS} ms); restored to blue`
    case 'bluetooth-check':
      return `Pass when all ${BLUETOOTH_CHECK_ITEMS.length} manual checks are ticked; Check if some not; Skipped if skipped`
    case 'buttons':
      return 'Every required control seen pressed then released (mute excluded in BT limited 0x01)'
  }
}

function transportText(transport: TestStepResult['transport']): string {
  if (transport === 'usb') return 'USB'
  if (transport === 'bluetooth') return 'Bluetooth'
  return '—'
}

function reportModeText(reportMode: TestStepResult['reportMode']): string {
  if (reportMode === 'full') return 'full 0x31'
  if (reportMode === 'limited') return 'limited 0x01'
  return '—'
}

function measuredRows(result: TestStepResult): Array<[string, string]> {
  const entries = Object.entries(result.measured)
  return entries.map(([key, value]) => [
    key,
    value === null ? '—' : typeof value === 'boolean' ? (value ? 'Yes' : 'No') : String(value)
  ])
}

function sideOk(value: boolean | null): string {
  if (value === null) return '—'
  return value ? 'OK' : 'Problem'
}

export function SummarySheet({
  results,
  onClose
}: {
  results: Partial<Record<TestStepId, TestStepResult>>
  onClose: () => void
}) {
  const recorded = TEST_STEP_IDS.filter((id) => results[id])

  return (
    <section className="summary-sheet" aria-label="Test summary">
      <header className="summary-head">
        <div>
          <p className="hud-label">Guided Full Test</p>
          <h2>Summary report</h2>
        </div>
        <button type="button" className="scan-action scan-action--small" onClick={onClose}>
          Close sheet
        </button>
      </header>

      {recorded.length === 0 ? (
        <p className="summary-empty">No results recorded yet.</p>
      ) : (
        <div className="summary-list">
          {recorded.map((id) => {
            const result = results[id] as TestStepResult
            const unavailable = result.outcome === 'unavailable-bluetooth'
            return (
              <article
                key={id}
                className="summary-item"
                data-outcome={result.outcome}
                data-unavailable={unavailable ? 'true' : 'false'}
              >
                <div className="summary-item-head">
                  <h3>{STEP_TITLES[id]}</h3>
                  <strong className="summary-outcome">
                    {outcomeLabelWithInterrupt(result)}
                  </strong>
                </div>
                <p className="summary-rule">{ruleText(id)}</p>
                <div className="summary-meta">
                  <span>
                    Transport: <strong>{transportText(result.transport)}</strong>
                  </span>
                  <span>
                    Report: <strong>{reportModeText(result.reportMode)}</strong>
                  </span>
                  <span>
                    Hardware ({result.hardware.evidence}):{' '}
                    <strong>{sideOk(result.hardware.ok)}</strong>
                  </span>
                  <span>
                    App: <strong>{sideOk(result.app.ok)}</strong>
                    {result.app.dataDelivered !== null && (
                      <> · data {result.app.dataDelivered ? 'delivered' : 'not delivered'}</>
                    )}
                    {result.app.commandSent !== null && (
                      <> · command {result.app.commandSent ? 'sent' : 'not sent'}</>
                    )}
                    {result.app.restoreOk !== null && (
                      <> · restore {result.app.restoreOk ? 'ok' : 'failed'}</>
                    )}
                    {result.app.note && <> · {result.app.note}</>}
                  </span>
                  {result.interrupted && <span className="summary-interrupted">Interrupted</span>}
                </div>
                <dl className="summary-measured">
                  {measuredRows(result).map(([label, value]) => (
                    <div key={label}>
                      <dt>{label}</dt>
                      <dd>{value}</dd>
                    </div>
                  ))}
                </dl>
              </article>
            )
          })}
        </div>
      )}

      <p className="summary-note">
        Not run: {TEST_STEP_IDS.filter((id) => !results[id]).map((id) => STEP_TITLES[id]).join(', ') || '—'}
      </p>
    </section>
  )
}

function outcomeLabelWithInterrupt(result: TestStepResult): string {
  const base = OUTCOME_LABEL[result.outcome]
  return result.interrupted ? `${base} · interrupted` : base
}

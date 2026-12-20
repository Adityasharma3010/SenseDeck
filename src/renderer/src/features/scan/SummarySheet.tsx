import { useState } from 'react'
import packageJson from '../../../../../package.json'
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
import { BLUETOOTH_CHECK_ITEMS } from './bluetoothCheck'
import { DRIFT_MOVE_TOLERANCE, STICK_DRIFT_SAMPLE_MS } from './measurements'
import type {
  ReportExportPayload,
  ReportMeasuredEntry,
  ReportStepPayload
} from '../../../../shared/report'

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
      return `Pass = both motors felt, Check = one motor felt or unsure, Fail = neither felt or send failed (manual panel; max ${RUMBLE_MAX_MS} ms)`
    case 'lights':
      return `Pass = colour matched and restored to blue, Check = one confirmed or unsure, Fail = neither confirmed or send failed (manual panel; max ${LIGHTBAR_MAX_MS} ms)`
    case 'bluetooth-check':
      return `Pass when all ${BLUETOOTH_CHECK_ITEMS.length} manual checks are ticked; Check if some not; Skipped if skipped`
    case 'buttons':
      return 'Every required control seen pressed then released (mute excluded in BT limited 0x01)'
  }
}

function thresholdsText(stepId: TestStepId): string {
  switch (stepId) {
    case 'buttons':
      return 'Every required control pressed then released; mute excluded in Bluetooth limited 0x01'
    case 'stick-range':
      return `Pass ≥ ${STICK_RANGE_THRESHOLDS.pass.minAxis.toFixed(2)} · Check ≥ ${STICK_RANGE_THRESHOLDS.check.minAxis.toFixed(2)} in each of 8 directions`
    case 'stick-drift':
      return `Pass ≤ ${STICK_DRIFT_THRESHOLDS.pass.maxMagnitude.toFixed(2)} · Check ≤ ${STICK_DRIFT_THRESHOLDS.check.maxMagnitude.toFixed(2)} radial max over ${STICK_DRIFT_SAMPLE_MS / 1000} s · restart spread > ${DRIFT_MOVE_TOLERANCE.toFixed(2)}`
    case 'triggers':
      return `Pass peak ≥ ${TRIGGER_RANGE_THRESHOLDS.pass.peakMin.toFixed(2)} & end ≤ ${TRIGGER_RANGE_THRESHOLDS.pass.endMax.toFixed(2)} · Check peak ≥ ${TRIGGER_RANGE_THRESHOLDS.check.peakMin.toFixed(2)} & end ≤ ${TRIGGER_RANGE_THRESHOLDS.check.endMax.toFixed(2)}`
    case 'touchpad':
      return `Pass X span ≥ ${TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin.toFixed(2)} & Y span ≥ ${TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin.toFixed(2)} · Check contact seen`
    case 'gyro':
      return `Pass every axis ≥ ${GYRO_THRESHOLDS.pass.axisPeakMin.toFixed(2)} & both tilt ranges ≥ ${TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad · Check every axis ≥ ${GYRO_THRESHOLDS.check.axisPeakMin.toFixed(2)} & both tilts ≥ ${TILT_RANGE_THRESHOLDS.check.rangeMin.toFixed(2)} rad`
    case 'rumble':
      return `Pass both motors felt · Check one or unsure · Fail neither felt or send failed · max ${RUMBLE_MAX_MS} ms`
    case 'lights':
      return `Pass colour matched and restored blue · Check one or unsure · Fail neither or send failed · max ${LIGHTBAR_MAX_MS} ms`
    case 'bluetooth-check':
      return `Pass all ${BLUETOOTH_CHECK_ITEMS.length} manual checks ticked · Check partial · Skipped if skipped`
  }
}

/** Builds the plain data payload for main; no HTML, path or controller identifier. */
export function buildReportPayload(
  results: Partial<Record<TestStepId, TestStepResult>>
): ReportExportPayload {
  const overall = overallRating(results)
  const reportResults: ReportStepPayload[] = []
  for (const id of TEST_STEP_IDS) {
    const result = results[id]
    if (!result) continue
    const measured: ReportMeasuredEntry[] = measuredRows(result).map(([label, value]) => ({
      label,
      value
    }))
    reportResults.push({
      stepId: id,
      outcome: result.outcome,
      rule: ruleText(id),
      thresholds: thresholdsText(id),
      measured,
      hardware: { evidence: result.hardware.evidence, ok: result.hardware.ok },
      app: {
        ok: result.app.ok,
        dataDelivered: result.app.dataDelivered,
        commandSent: result.app.commandSent,
        restoreOk: result.app.restoreOk,
        note: result.app.note ?? ''
      },
      transport: result.transport,
      reportMode: result.reportMode,
      interrupted: result.interrupted,
      autoRecorded: result.autoRecorded === true,
      timestamp: result.timestamp
    })
  }
  return {
    results: reportResults,
    overall: { rating: overall.rating, label: overall.label, detail: overall.detail },
    appVersion: packageJson.version,
    date: new Date().toISOString()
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

function formatMeasuredValue(value: unknown): string {
  return value === null || value === undefined
    ? '—'
    : typeof value === 'boolean'
      ? value ? 'Yes' : 'No'
      : String(value)
}

function measuredRows(result: TestStepResult): Array<[string, string]> {
  const m = result.measured
  if (result.stepId === 'rumble') {
    const pct = (v: unknown): string => (typeof v === 'number' ? `${Math.round(v * 100)}%` : '—')
    return [
      ['Sends left', formatMeasuredValue(m.leftSends)],
      ['Sends right', formatMeasuredValue(m.rightSends)],
      ['Send count', formatMeasuredValue(m.sendCount)],
      ['Last left', pct(m.lastLeft)],
      ['Last right', pct(m.lastRight)],
      ['Last duration', m.lastDurationMs === null || m.lastDurationMs === undefined ? '—' : `${m.lastDurationMs} ms`],
      ['Left motor felt', formatMeasuredValue(m.leftFelt)],
      ['Right motor felt', formatMeasuredValue(m.rightFelt)],
      ['Send failed', m.error === true ? 'Yes' : 'No']
    ]
  }
  if (result.stepId === 'lights') {
    const rgb =
      typeof m.lastR === 'number' && typeof m.lastG === 'number' && typeof m.lastB === 'number'
        ? `rgb(${m.lastR}, ${m.lastG}, ${m.lastB})`
        : '—'
    return [
      ['Send count', formatMeasuredValue(m.sendCount)],
      ['Last colour', rgb],
      ['Last duration', m.lastDurationMs === null || m.lastDurationMs === undefined ? '—' : `${m.lastDurationMs} ms`],
      ['Colour matched', formatMeasuredValue(m.colourMatched)],
      ['Restored to blue', formatMeasuredValue(m.restoredBlue)],
      ['Restore ok', formatMeasuredValue(m.restoreOk)],
      ['Send failed', m.error === true ? 'Yes' : 'No']
    ]
  }
  return Object.entries(m).map(([key, value]) => [key, formatMeasuredValue(value)])
}

function sideOk(value: boolean | null): string {
  if (value === null) return '—'
  return value ? 'OK' : 'Problem'
}

type OverallRating = 'pass' | 'check' | 'fail'

/** Presentation-only debrief rating: any Fail = Fail; any Check/interrupted/missing = Check; all Pass = Pass. */
export function overallRating(
  results: Partial<Record<TestStepId, TestStepResult>>
): { rating: OverallRating; label: string; detail: string } {
  const recorded = TEST_STEP_IDS.filter((id) => results[id])
  const missing = TEST_STEP_IDS.length - recorded.length
  const outcomes = recorded.map((id) => results[id] as TestStepResult)
  const anyFail = outcomes.some((result) => result.outcome === 'fail')
  const anyCheck = outcomes.some(
    (result) =>
      result.outcome === 'check' ||
      result.outcome === 'skipped' ||
      result.outcome === 'unavailable-bluetooth' ||
      result.interrupted
  )
  const allPass = recorded.length > 0 && outcomes.every((result) => result.outcome === 'pass' && !result.interrupted)
  let rating: OverallRating
  let label: string
  if (anyFail) {
    rating = 'fail'
    label = 'Fail'
  } else if (allPass && missing === 0) {
    rating = 'pass'
    label = 'Pass'
  } else {
    rating = 'check'
    label = 'Check'
  }
  const detail =
    recorded.length === 0
      ? 'No steps recorded'
      : `${recorded.length} of ${TEST_STEP_IDS.length} steps recorded${missing > 0 ? ` · ${missing} not run` : ''}${anyCheck ? ' · check/interrupted present' : ''}${anyFail ? ' · fail present' : ''}`
  return { rating, label, detail }
}

export function SummarySheet({
  results,
  onClose
}: {
  results: Partial<Record<TestStepId, TestStepResult>>
  onClose: () => void
}) {
  const recorded = TEST_STEP_IDS.filter((id) => results[id])
  const overall = overallRating(results)
  const [exporting, setExporting] = useState(false)
  const [exportNote, setExportNote] = useState<{
    text: string
    state: 'ok' | 'neutral' | 'error'
  } | null>(null)

  const handleExport = async (): Promise<void> => {
    if (exporting) return
    setExporting(true)
    setExportNote(null)
    try {
      const result = await window.senseDeck.report.exportPdf(buildReportPayload(results))
      if (result.ok) {
        setExportNote({ text: 'PDF saved.', state: 'ok' })
      } else if (result.reason === 'cancelled') {
        setExportNote({ text: 'Export cancelled.', state: 'neutral' })
      } else {
        setExportNote({ text: `Export failed (${result.reason ?? 'error'}).`, state: 'error' })
      }
    } catch {
      setExportNote({ text: 'Export failed (error).', state: 'error' })
    } finally {
      setExporting(false)
    }
  }

  return (
    <section className="summary-sheet" aria-label="Test summary" data-rating={overall.rating}>
      <header className="summary-head">
        <div>
          <p className="hud-label">Guided Full Test · Debrief</p>
          <h2>Summary report</h2>
        </div>
        <div className="summary-rating" data-rating={overall.rating}>
          <span className="hud-label">Overall rating</span>
          <strong className="summary-rating-value">{overall.label}</strong>
          <span className="summary-rating-detail">{overall.detail}</span>
        </div>
        <div className="summary-head-actions">
          <button
            type="button"
            className="scan-action scan-action--primary scan-action--small"
            disabled={exporting}
            onClick={() => {
              void handleExport()
            }}
          >
            {exporting ? 'Exporting...' : 'Export PDF'}
          </button>
          <button type="button" className="scan-action scan-action--small" onClick={onClose}>
            Close sheet
          </button>
        </div>
      </header>
      {exportNote && (
        <p className="summary-export-note" data-state={exportNote.state} role="status">
          {exportNote.text}
        </p>
      )}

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

import { app, BrowserWindow, dialog } from 'electron'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { TEST_STEP_IDS, type TestOutcome, type TestStepId } from '../shared/guidedTest'
import type {
  ReportAppSide,
  ReportExportPayload,
  ReportExportResult,
  ReportHardwareSide,
  ReportMeasuredEntry,
  ReportOverallPayload,
  ReportRating,
  ReportStepPayload
} from '../shared/report'

/* ---------- validation and size caps ---------- */

const LIMIT = {
  results: TEST_STEP_IDS.length,
  measured: 64,
  rule: 500,
  thresholds: 500,
  label: 120,
  value: 240,
  note: 240,
  detail: 300,
  version: 64,
  date: 64,
  evidence: 40
} as const

const OUTCOMES: readonly TestOutcome[] = [
  'pass',
  'check',
  'fail',
  'skipped',
  'unavailable-bluetooth'
]
const RATINGS: readonly ReportRating[] = ['pass', 'check', 'fail']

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

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStepId(value: unknown): value is TestStepId {
  return typeof value === 'string' && (TEST_STEP_IDS as readonly string[]).includes(value)
}

function isOutcome(value: unknown): value is TestOutcome {
  return typeof value === 'string' && (OUTCOMES as readonly string[]).includes(value)
}

function isRating(value: unknown): value is ReportRating {
  return typeof value === 'string' && (RATINGS as readonly string[]).includes(value)
}

function readString(value: unknown, max: number, optional = false): string | null {
  if (optional && (value === undefined || value === null)) return ''
  if (typeof value !== 'string') return null
  return value.slice(0, max)
}

function readNullableBoolean(value: unknown): { ok: boolean; value: boolean | null } {
  if (value === null) return { ok: true, value: null }
  if (typeof value === 'boolean') return { ok: true, value }
  return { ok: false, value: null }
}

function readTransport(value: unknown): ReportStepPayload['transport'] | undefined {
  if (value === null || value === 'usb' || value === 'bluetooth') return value
  return undefined
}

function readReportMode(value: unknown): ReportStepPayload['reportMode'] | undefined {
  if (value === null || value === 'full' || value === 'limited') return value
  return undefined
}

function parseMeasuredEntry(value: unknown): ReportMeasuredEntry | null {
  if (!isRecord(value)) return null
  const label = readString(value.label, LIMIT.label)
  const text = readString(value.value, LIMIT.value)
  if (label === null || text === null) return null
  return { label, value: text }
}

function parseHardware(value: unknown): ReportHardwareSide | null {
  if (!isRecord(value)) return null
  const evidence = readString(value.evidence, LIMIT.evidence)
  const ok = readNullableBoolean(value.ok)
  if (evidence === null || !ok.ok) return null
  return { evidence, ok: ok.value }
}

function parseApp(value: unknown): ReportAppSide | null {
  if (!isRecord(value)) return null
  if (typeof value.ok !== 'boolean') return null
  const dataDelivered = readNullableBoolean(value.dataDelivered)
  const commandSent = readNullableBoolean(value.commandSent)
  const restoreOk = readNullableBoolean(value.restoreOk)
  const note = readString(value.note, LIMIT.note, true)
  if (!dataDelivered.ok || !commandSent.ok || !restoreOk.ok || note === null) return null
  return {
    ok: value.ok,
    dataDelivered: dataDelivered.value,
    commandSent: commandSent.value,
    restoreOk: restoreOk.value,
    note
  }
}

function parseStepResult(value: unknown): ReportStepPayload | null {
  if (!isRecord(value)) return null
  if (!isStepId(value.stepId) || !isOutcome(value.outcome)) return null
  const rule = readString(value.rule, LIMIT.rule)
  const thresholds = readString(value.thresholds, LIMIT.thresholds)
  if (rule === null || thresholds === null) return null
  if (!Array.isArray(value.measured)) return null
  const measured: ReportMeasuredEntry[] = []
  for (const rawEntry of value.measured.slice(0, LIMIT.measured)) {
    const entry = parseMeasuredEntry(rawEntry)
    if (!entry) return null
    measured.push(entry)
  }
  const hardware = parseHardware(value.hardware)
  const appSide = parseApp(value.app)
  const transport = readTransport(value.transport)
  const reportMode = readReportMode(value.reportMode)
  if (!hardware || !appSide || transport === undefined || reportMode === undefined) return null
  if (
    typeof value.interrupted !== 'boolean' ||
    typeof value.autoRecorded !== 'boolean' ||
    typeof value.timestamp !== 'number' ||
    !Number.isFinite(value.timestamp)
  ) {
    return null
  }
  return {
    stepId: value.stepId,
    outcome: value.outcome,
    rule,
    thresholds,
    measured,
    hardware,
    app: appSide,
    transport,
    reportMode,
    interrupted: value.interrupted,
    autoRecorded: value.autoRecorded,
    timestamp: value.timestamp
  }
}

function parseOverall(value: unknown): ReportOverallPayload | null {
  if (!isRecord(value) || !isRating(value.rating)) return null
  const label = readString(value.label, LIMIT.label)
  const detail = readString(value.detail, LIMIT.detail)
  if (label === null || detail === null) return null
  return { rating: value.rating, label, detail }
}

/**
 * Validates the renderer payload, ignores unknown fields, caps string/array
 * sizes and returns a clean copy. Null means invalid-payload.
 */
export function validateReportPayload(value: unknown): ReportExportPayload | null {
  if (!isRecord(value)) return null
  if (!Array.isArray(value.results)) return null
  const overall = parseOverall(value.overall)
  const appVersion = readString(value.appVersion, LIMIT.version)
  const date = readString(value.date, LIMIT.date)
  if (!overall || appVersion === null || date === null) return null

  const results: ReportStepPayload[] = []
  const seen = new Set<TestStepId>()
  for (const raw of value.results.slice(0, LIMIT.results)) {
    const result = parseStepResult(raw)
    if (!result) return null
    if (seen.has(result.stepId)) continue
    seen.add(result.stepId)
    results.push(result)
  }
  return { results, overall, appVersion, date }
}

/* ---------- HTML escaping and report template ---------- */

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function transportLabel(transport: ReportStepPayload['transport']): string {
  if (transport === 'usb') return 'USB'
  if (transport === 'bluetooth') return 'Bluetooth'
  return '—'
}

function reportModeLabel(reportMode: ReportStepPayload['reportMode']): string {
  if (reportMode === 'full') return 'full 0x31'
  if (reportMode === 'limited') return 'limited 0x01'
  return '—'
}

function sideLabel(value: boolean | null): string {
  if (value === null) return '—'
  return value ? 'OK' : 'Problem'
}

function formatTimestamp(timestamp: number): string {
  const date = new Date(timestamp)
  if (Number.isNaN(date.getTime())) return '—'
  return date.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit'
  })
}

function formatReportDate(dateText: string): string {
  const parsed = new Date(dateText)
  if (Number.isNaN(parsed.getTime())) return dateText
  return parsed.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  })
}

function aggregateValues<T extends string>(
  results: ReportStepPayload[],
  pick: (result: ReportStepPayload) => T | null,
  label: (value: T | null) => string
): string {
  const values: string[] = []
  for (const result of results) {
    const value = pick(result)
    if (value === null) continue
    const text = label(value)
    if (!values.includes(text)) values.push(text)
  }
  return values.length > 0 ? values.join(' · ') : '—'
}

function appDetail(result: ReportStepPayload): string {
  const parts: string[] = []
  if (result.app.dataDelivered !== null) {
    parts.push(`data ${result.app.dataDelivered ? 'delivered' : 'not delivered'}`)
  }
  if (result.app.commandSent !== null) {
    parts.push(`command ${result.app.commandSent ? 'sent' : 'not sent'}`)
  }
  if (result.app.restoreOk !== null) {
    parts.push(`restore ${result.app.restoreOk ? 'ok' : 'failed'}`)
  }
  if (result.app.note) parts.push(result.app.note)
  return parts.length > 0 ? parts.join(' · ') : '—'
}

function renderMeasured(measured: ReportMeasuredEntry[]): string {
  if (measured.length === 0) return '<p class="muted">No measured values.</p>'
  const rows = measured
    .map(
      (entry) =>
        `<tr><th>${escapeHtml(entry.label)}</th><td>${escapeHtml(entry.value)}</td></tr>`
    )
    .join('')
  return `<table class="measured"><tbody>${rows}</tbody></table>`
}

function renderStepCard(id: TestStepId, result: ReportStepPayload | undefined): string {
  const title = escapeHtml(STEP_TITLES[id])
  if (!result) {
    return `<section class="step-card is-missing" data-outcome="missing">
      <header class="card-head">
        <h2>${title}</h2>
        <span class="outcome outcome-missing">Not run</span>
      </header>
      <p class="rule">This step was not recorded in this session.</p>
    </section>`
  }
  const outcomeLabel = `${OUTCOME_LABEL[result.outcome]}${result.interrupted ? ' · interrupted' : ''}`
  return `<section class="step-card" data-outcome="${escapeHtml(result.outcome)}">
    <header class="card-head">
      <h2>${title}</h2>
      <span class="outcome outcome-${escapeHtml(result.outcome)}">${escapeHtml(outcomeLabel)}</span>
    </header>
    <p class="rule"><span class="field-label">Rule:</span> ${escapeHtml(result.rule)}</p>
    <p class="rule"><span class="field-label">Thresholds:</span> ${escapeHtml(result.thresholds)}</p>
    <dl class="meta">
      <div><dt>Transport</dt><dd>${escapeHtml(transportLabel(result.transport))}</dd></div>
      <div><dt>Report mode</dt><dd>${escapeHtml(reportModeLabel(result.reportMode))}</dd></div>
      <div><dt>Hardware (${escapeHtml(result.hardware.evidence)})</dt><dd>${escapeHtml(sideLabel(result.hardware.ok))}</dd></div>
      <div><dt>App</dt><dd>${escapeHtml(sideLabel(result.app.ok))} · ${escapeHtml(appDetail(result))}</dd></div>
      <div><dt>Recorded</dt><dd>${escapeHtml(formatTimestamp(result.timestamp))}</dd></div>
      <div><dt>Flags</dt><dd>${escapeHtml(
        [result.autoRecorded ? 'auto-recorded' : 'manual', result.interrupted ? 'interrupted' : 'not interrupted'].join(' · ')
      )}</dd></div>
    </dl>
    <div class="measured-wrap">
      <h3>Measured values</h3>
      ${renderMeasured(result.measured)}
    </div>
  </section>`
}

/** Builds the self-contained, escaped print-styled A4 report HTML in main. */
export function buildReportHtml(data: ReportExportPayload): string {
  const byId = new Map<TestStepId, ReportStepPayload>()
  for (const result of data.results) byId.set(result.stepId, result)
  const recorded = data.results.length
  const transport = aggregateValues(data.results, (r) => r.transport, transportLabel)
  const reportMode = aggregateValues(data.results, (r) => r.reportMode, reportModeLabel)
  const cards = TEST_STEP_IDS.map((id) => renderStepCard(id, byId.get(id))).join('\n')

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
<title>SenseDeck Scan Summary</title>
<style>
@page { size: A4; margin: 14mm; }
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; background: #ffffff; color: #18202c; font-family: "Segoe UI", system-ui, -apple-system, sans-serif; font-size: 11px; line-height: 1.45; }
.report-header { padding-bottom: 10px; margin-bottom: 14px; border-bottom: 2px solid #24344d; }
.report-title { margin: 0 0 2px; font-size: 20px; font-weight: 600; letter-spacing: 0.01em; color: #122033; }
.report-subtitle { margin: 0 0 10px; font-size: 10px; color: #5b6b80; }
.summary-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 6px 18px; margin: 0; }
.summary-grid div { display: flex; gap: 8px; border-bottom: 1px solid #e5eaf1; padding-bottom: 3px; }
.summary-grid dt { margin: 0; width: 110px; flex: 0 0 auto; color: #5b6b80; text-transform: uppercase; letter-spacing: 0.06em; font-size: 9px; }
.summary-grid dd { margin: 0; color: #18202c; font-weight: 500; }
.overall-row { display: flex; align-items: center; gap: 10px; margin-top: 8px; }
.overall-badge { display: inline-block; padding: 2px 10px; border: 1px solid currentColor; border-radius: 3px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.08em; font-size: 11px; }
.overall-badge.rating-pass { color: #157347; background: #e8f6ee; }
.overall-badge.rating-check { color: #8a5a00; background: #fff4dc; }
.overall-badge.rating-fail { color: #a61b24; background: #fdecee; }
.overall-detail { color: #5b6b80; }
.step-card { border: 1px solid #d5dce6; border-radius: 5px; padding: 12px 14px; background: #ffffff; break-inside: avoid; page-break-inside: avoid; }
.step-card + .step-card { break-before: page; page-break-before: always; }
.step-card.is-missing { background: #f8fafc; color: #5b6b80; }
.card-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 8px; padding-bottom: 6px; border-bottom: 1px solid #e5eaf1; }
.card-head h2 { margin: 0; font-size: 15px; font-weight: 600; color: #122033; }
.outcome { display: inline-block; padding: 2px 8px; border: 1px solid currentColor; border-radius: 3px; font-size: 10px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; white-space: nowrap; }
.outcome-pass { color: #157347; background: #e8f6ee; }
.outcome-check { color: #8a5a00; background: #fff4dc; }
.outcome-fail { color: #a61b24; background: #fdecee; }
.outcome-skipped, .outcome-unavailable-bluetooth, .outcome-missing { color: #4b5563; background: #f1f5f9; }
.rule { margin: 0 0 5px; }
.field-label { font-weight: 600; color: #24344d; }
.meta { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 16px; margin: 10px 0 12px; padding: 8px 10px; background: #f6f8fb; border: 1px solid #e5eaf1; border-radius: 4px; }
.meta div { display: flex; gap: 8px; }
.meta dt { margin: 0; flex: 0 0 auto; color: #5b6b80; font-size: 9px; text-transform: uppercase; letter-spacing: 0.05em; min-width: 92px; }
.meta dd { margin: 0; color: #18202c; }
.measured-wrap h3 { margin: 0 0 5px; font-size: 11px; font-weight: 600; color: #24344d; }
.measured { width: 100%; border-collapse: collapse; }
.measured th, .measured td { padding: 4px 8px; border: 1px solid #e5eaf1; text-align: left; vertical-align: top; }
.measured th { width: 42%; background: #f6f8fb; color: #5b6b80; font-weight: 500; }
.measured td { color: #18202c; word-break: break-word; }
.rule, .meta dd, .measured th, .measured td { overflow-wrap: anywhere; }
.muted { color: #5b6b80; margin: 0; }
</style>
</head>
<body>
<header class="report-header">
  <h1 class="report-title">SenseDeck — Scan Summary</h1>
  <p class="report-subtitle">Guided Full Test · session report</p>
  <dl class="summary-grid">
    <div><dt>Date</dt><dd>${escapeHtml(formatReportDate(data.date))}</dd></div>
    <div><dt>App version</dt><dd>${escapeHtml(data.appVersion)}</dd></div>
    <div><dt>Transport</dt><dd>${escapeHtml(transport)}</dd></div>
    <div><dt>Report mode</dt><dd>${escapeHtml(reportMode)}</dd></div>
    <div><dt>Steps recorded</dt><dd>${recorded} of ${TEST_STEP_IDS.length}</dd></div>
    <div><dt>Overall rating</dt><dd><span class="overall-badge rating-${escapeHtml(data.overall.rating)}">${escapeHtml(data.overall.label)}</span></dd></div>
  </dl>
  <div class="overall-row"><span class="overall-detail">${escapeHtml(data.overall.detail)}</span></div>
</header>
${cards}
</body>
</html>`
}

/* ---------- filename, print, save ---------- */

function filenameDate(dateText: string): string {
  const parsed = new Date(dateText)
  const date = Number.isNaN(parsed.getTime()) ? new Date() : parsed
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function defaultReportFilename(data: ReportExportPayload): string {
  return `sensedeck-scan-${filenameDate(data.date)}.pdf`
}

/**
 * Validates the payload, renders a hidden JS-disabled BrowserWindow to PDF,
 * then asks for a save path and writes it. The hidden window is destroyed on
 * every path. Cancelled is returned as {ok:false, reason:'cancelled'}.
 */
export async function exportReportPdf(
  payload: unknown,
  parentWindow: BrowserWindow | null = null
): Promise<ReportExportResult> {
  const data = validateReportPayload(payload)
  if (!data) return { ok: false, reason: 'invalid-payload' }

  const html = buildReportHtml(data)
  let pdf: Buffer | null = null
  let hidden: BrowserWindow | null = null
  try {
    hidden = new BrowserWindow({
      show: false,
      width: 900,
      height: 1200,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true,
        sandbox: true,
        javascript: false,
        webSecurity: true,
        spellcheck: false
      }
    })
    await hidden.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`)
    pdf = await hidden.webContents.printToPDF({
      printBackground: true,
      pageSize: 'A4',
      preferCSSPageSize: true
    })
  } catch (error) {
    console.error('[report] failed to render PDF', error)
    return { ok: false, reason: 'pdf-failed' }
  } finally {
    if (hidden && !hidden.isDestroyed()) hidden.destroy()
  }

  const options = {
    title: 'Export summary PDF',
    defaultPath: join(app.getPath('documents'), defaultReportFilename(data)),
    filters: [{ name: 'PDF document', extensions: ['pdf'] }]
  }
  try {
    const result = parentWindow
      ? await dialog.showSaveDialog(parentWindow, options)
      : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) {
      return { ok: false, reason: 'cancelled' }
    }
    await writeFile(result.filePath, pdf)
    return { ok: true }
  } catch (error) {
    console.error('[report] failed to save PDF', error)
    return { ok: false, reason: 'write-failed' }
  }
}

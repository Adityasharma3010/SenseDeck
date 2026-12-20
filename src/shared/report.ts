import type { InputReportMode, Transport } from './controller'
import type { TestOutcome, TestStepId } from './guidedTest'

/** Typed IPC channel for exporting the Scan summary as a PDF. */
export const REPORT_CHANNELS = {
  exportPdf: 'report:export-pdf'
} as const

export type ReportRating = 'pass' | 'check' | 'fail'

export interface ReportMeasuredEntry {
  label: string
  value: string
}

export interface ReportHardwareSide {
  evidence: string
  ok: boolean | null
}

export interface ReportAppSide {
  ok: boolean
  dataDelivered: boolean | null
  commandSent: boolean | null
  restoreOk: boolean | null
  note: string
}

export interface ReportStepPayload {
  stepId: TestStepId
  outcome: TestOutcome
  rule: string
  thresholds: string
  measured: ReportMeasuredEntry[]
  hardware: ReportHardwareSide
  app: ReportAppSide
  transport: Transport | null
  reportMode: InputReportMode | null
  interrupted: boolean
  autoRecorded: boolean
  timestamp: number
}

export interface ReportOverallPayload {
  rating: ReportRating
  label: string
  detail: string
}

/** Plain data sent from the renderer; main validates, caps and escapes it. */
export interface ReportExportPayload {
  results: ReportStepPayload[]
  overall: ReportOverallPayload
  appVersion: string
  date: string
}

export type ReportExportReason =
  | 'cancelled'
  | 'invalid-payload'
  | 'pdf-failed'
  | 'write-failed'
  | 'error'

export interface ReportExportResult {
  ok: boolean
  reason?: ReportExportReason
}

export interface ReportApi {
  exportPdf(payload: ReportExportPayload): Promise<ReportExportResult>
}

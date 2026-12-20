import type { ControllerApi } from '../shared/controller'
import type { OutputApi } from '../shared/output'
import type { ReportApi } from '../shared/report'

declare global {
  interface Window {
    senseDeck: {
      controller: ControllerApi
      output: OutputApi
      report: ReportApi
    }
  }
}

export {}

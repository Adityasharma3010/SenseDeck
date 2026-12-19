import type { ControllerApi } from '../shared/controller'
import type { OutputApi } from '../shared/output'

declare global {
  interface Window {
    senseDeck: {
      controller: ControllerApi
      output: OutputApi
    }
  }
}

export {}

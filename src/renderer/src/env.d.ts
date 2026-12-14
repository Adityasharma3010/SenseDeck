/// <reference types="vite/client" />
import type { ControllerApi } from '../../shared/controller'

declare global {
  interface Window {
    senseDeck: {
      controller: ControllerApi
    }
  }
}

export {}

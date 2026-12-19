/// <reference types="vite/client" />
import type { ControllerApi } from '../../shared/controller'
import type { OutputApi } from '../../shared/output'

declare module '*.svg?raw' {
  const content: string
  export default content
}

declare global {
  interface Window {
    senseDeck: {
      controller: ControllerApi
      output: OutputApi
    }
  }
}

export {}

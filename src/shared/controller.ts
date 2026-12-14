export const CONTROLLER_CHANNELS = {
  getState: 'controller:get-state',
  state: 'controller:state'
} as const

export type Transport = 'usb' | 'bluetooth'

export type ChargeState =
  | 'charging'
  | 'discharging'
  | 'full'
  | 'abnormal-voltage'
  | 'abnormal-temperature'
  | 'charging-error'
  | 'unknown'

export interface ControllerSnapshot {
  connected: boolean
  transport: Transport | null
  battery: {
    /** 0..1 as reported by the controller, or null before the first reading. */
    level: number | null
    charge: ChargeState
    /** True once the controller has supplied a battery value or status. */
    known: boolean
  }
  /**
   * Controller body colour name (e.g. "White"), or null when disconnected or
   * unknown. This is the only factory detail that crosses IPC — never the
   * serial number.
   */
  bodyColor: string | null
  updatedAt: number
}

export interface ControllerApi {
  getState(): Promise<ControllerSnapshot>
  onState(callback: (snapshot: ControllerSnapshot) => void): () => void
}

export const INITIAL_CONTROLLER_SNAPSHOT: ControllerSnapshot = {
  connected: false,
  transport: null,
  battery: {
    level: null,
    charge: 'unknown',
    known: false
  },
  bodyColor: null,
  updatedAt: 0
}

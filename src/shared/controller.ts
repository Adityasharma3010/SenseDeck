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
  /** Epoch ms when the current link was adopted, or null when disconnected. */
  connectedAt: number | null
  /** Epoch ms of the most recent HID report, or null when disconnected. */
  lastReportAt: number | null
  /** Reports per second over the most recent 1 s window, or null when disconnected. */
  reportRate: number | null
  battery: {
    /** 0..1 as reported by the controller, or null before the first reading. */
    level: number | null
    charge: ChargeState
    /** True once the controller has supplied a battery value or status. */
    known: boolean
    /** Epoch ms when level or charge last changed, or null when disconnected. */
    changedAt: number | null
    /** 0..1 level captured when the controller first reported Full. */
    fullAtLevel: number | null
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
  connectedAt: null,
  lastReportAt: null,
  reportRate: null,
  battery: {
    level: null,
    charge: 'unknown',
    known: false,
    changedAt: null,
    fullAtLevel: null
  },
  bodyColor: null,
  updatedAt: 0
}

export const CONTROLLER_CHANNELS = {
  getState: 'controller:get-state',
  state: 'controller:state'
} as const

export type Transport = 'usb' | 'bluetooth'

export type InputReportMode = 'full' | 'limited'

export type ChargeState =
  | 'charging'
  | 'discharging'
  | 'full'
  | 'abnormal-voltage'
  | 'abnormal-temperature'
  | 'charging-error'
  | 'unknown'

export interface ControllerButtons {
  cross: boolean
  circle: boolean
  square: boolean
  triangle: boolean
  dpadUp: boolean
  dpadDown: boolean
  dpadLeft: boolean
  dpadRight: boolean
  l1: boolean
  r1: boolean
  l3: boolean
  r3: boolean
  create: boolean
  options: boolean
  ps: boolean
  mute: boolean
  touchpad: boolean
}

export interface StickPosition {
  /** -1..1, right positive. */
  x: number
  /** -1..1, up positive (library convention). */
  y: number
}

export interface TouchPoint {
  active: boolean
  /** -1..1 across the touchpad, right positive. */
  x: number
  /** -1..1 across the touchpad, down positive. */
  y: number
}

export interface Vec3 {
  x: number
  y: number
  z: number
}

export interface MotionInputs {
  /** False when disconnected, stale, provider-limited (BT 0x01), or malformed. */
  available: boolean
  /** Calibrated library values, -1..1; 1.0 = 2000 deg/s. */
  gyro: Vec3
  /** Calibrated library values, -1..1; ~0.25 = 1 g (includes gravity). */
  accel: Vec3
  /** Radians. tiltPitch/tiltRoll are gravity-only (no drift, no yaw). */
  orientation: {
    pitch: number
    yaw: number
    roll: number
    tiltPitch: number
    tiltRoll: number
  }
}

export interface ControllerInputs {
  buttons: ControllerButtons
  triggers: {
    /** 0..1 linear pull. */
    l2: number
    /** 0..1 linear pull. */
    r2: number
  }
  sticks: {
    left: StickPosition
    right: StickPosition
  }
  /**
   * Deadzone-free stick axes, same sign and range as `sticks`, straight from
   * the library's raw axis state. Used for diagnostics such as drift tests.
   */
  rawSticks: {
    left: StickPosition
    right: StickPosition
  }
  /**
   * HID input report mode of the live link. USB is always `full`; Bluetooth is
   * `limited` when the library is receiving 0x01 reports, `full` for 0x31, and
   * null when disconnected or not yet known.
   */
  reportMode: InputReportMode | null
  touchpad: {
    /** Two HID touch slots; inactive slots carry zero coordinates. */
    points: [TouchPoint, TouchPoint]
  }
  motion: MotionInputs
}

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
  /** Live inputs, neutral while disconnected or when reports are stale. */
  inputs: ControllerInputs
  updatedAt: number
}

export interface ControllerApi {
  getState(): Promise<ControllerSnapshot>
  onState(callback: (snapshot: ControllerSnapshot) => void): () => void
}

export const NEUTRAL_INPUTS: ControllerInputs = {
  buttons: {
    cross: false,
    circle: false,
    square: false,
    triangle: false,
    dpadUp: false,
    dpadDown: false,
    dpadLeft: false,
    dpadRight: false,
    l1: false,
    r1: false,
    l3: false,
    r3: false,
    create: false,
    options: false,
    ps: false,
    mute: false,
    touchpad: false
  },
  triggers: { l2: 0, r2: 0 },
  sticks: {
    left: { x: 0, y: 0 },
    right: { x: 0, y: 0 }
  },
  rawSticks: {
    left: { x: 0, y: 0 },
    right: { x: 0, y: 0 }
  },
  reportMode: null,
  touchpad: {
    points: [
      { active: false, x: 0, y: 0 },
      { active: false, x: 0, y: 0 }
    ]
  },
  motion: {
    available: false,
    gyro: { x: 0, y: 0, z: 0 },
    accel: { x: 0, y: 0, z: 0 },
    orientation: {
      pitch: 0,
      yaw: 0,
      roll: 0,
      tiltPitch: 0,
      tiltRoll: 0
    }
  }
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
  inputs: NEUTRAL_INPUTS,
  updatedAt: 0
}

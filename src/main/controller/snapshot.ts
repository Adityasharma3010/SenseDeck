import { ChargeStatus } from 'dualsense-ts'
import {
  NEUTRAL_INPUTS,
  type ChargeState,
  type ControllerInputs,
  type ControllerSnapshot,
  type InputReportMode,
  type MotionInputs,
  type StickPosition,
  type TouchPoint,
  type Vec3
} from '../../shared/controller'

/** Triggers are snapped to ~1/64 so the snapshot key changes on visible steps only. */
export const ANALOG_STEPS = 64
/** Sticks are rounded to 0.01 so the readout and dot match smoothly while moving. */
export const STICK_STEPS = 100
/** Raw axes keep the 8-bit HID resolution (~2/255) without the deadzone. */
export const RAW_STICK_STEPS = 128
/** Touch coordinates are snapped to a coarser grid so sensor jitter does not publish every tick. */
export const TOUCH_STEPS = 32
/** Motion axes are snapped to ~1/128; angles to 0.005 rad (~0.29 deg). */
export const MOTION_STEPS = 128
export const MOTION_ANGLE_STEP = 0.005

export interface RawControllerState {
  connected: boolean
  wireless: boolean
  level: number | null
  charge: number | null
  batteryKnown: boolean
  bodyColor: string | null
  connectedAt: number | null
  lastReportAt: number | null
  reportRate: number | null
  batteryChangedAt: number | null
  fullAtLevel: number | null
  inputs: ControllerInputs
}

export function neutralMotion(): MotionInputs {
  return {
    available: false,
    gyro: { ...NEUTRAL_INPUTS.motion.gyro },
    accel: { ...NEUTRAL_INPUTS.motion.accel },
    orientation: { ...NEUTRAL_INPUTS.motion.orientation }
  }
}

export function neutralInputs(): ControllerInputs {
  return {
    buttons: { ...NEUTRAL_INPUTS.buttons },
    triggers: { ...NEUTRAL_INPUTS.triggers },
    sticks: {
      left: { ...NEUTRAL_INPUTS.sticks.left },
      right: { ...NEUTRAL_INPUTS.sticks.right }
    },
    rawSticks: {
      left: { ...NEUTRAL_INPUTS.rawSticks.left },
      right: { ...NEUTRAL_INPUTS.rawSticks.right }
    },
    reportMode: null,
    touchpad: {
      points: [
        { ...NEUTRAL_INPUTS.touchpad.points[0] },
        { ...NEUTRAL_INPUTS.touchpad.points[1] }
      ]
    },
    motion: neutralMotion()
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function quantizeSigned(value: number, steps: number): number {
  if (!Number.isFinite(value)) return 0
  const rounded = Math.round(clamp(value, -1, 1) * steps) / steps
  return rounded === 0 ? 0 : rounded
}

function quantizeTrigger(value: number): number {
  if (!Number.isFinite(value)) return 0
  const rounded = Math.round(clamp(value, 0, 1) * ANALOG_STEPS) / ANALOG_STEPS
  return rounded === 0 ? 0 : rounded
}

function quantizeAngle(value: number): number {
  if (!Number.isFinite(value)) return Number.NaN
  const rounded =
    Math.round(clamp(value, -Math.PI, Math.PI) / MOTION_ANGLE_STEP) * MOTION_ANGLE_STEP
  const fixed = Number(rounded.toFixed(3))
  return fixed === 0 ? 0 : fixed
}

function sanitizeVec3(value: Vec3 | undefined, steps: number): Vec3 | null {
  if (
    !value ||
    !Number.isFinite(value.x) ||
    !Number.isFinite(value.y) ||
    !Number.isFinite(value.z)
  ) {
    return null
  }
  return {
    x: quantizeSigned(value.x, steps),
    y: quantizeSigned(value.y, steps),
    z: quantizeSigned(value.z, steps)
  }
}

function sanitizeMotion(motion: MotionInputs | undefined): MotionInputs {
  if (!motion || !motion.available) return neutralMotion()

  const gyro = sanitizeVec3(motion.gyro, MOTION_STEPS)
  const accel = sanitizeVec3(motion.accel, MOTION_STEPS)
  const orientation = motion.orientation
  if (!gyro || !accel || !orientation) return neutralMotion()

  const pitch = quantizeAngle(orientation.pitch)
  const yaw = quantizeAngle(orientation.yaw)
  const roll = quantizeAngle(orientation.roll)
  const tiltPitch = quantizeAngle(orientation.tiltPitch)
  const tiltRoll = quantizeAngle(orientation.tiltRoll)
  if (
    !Number.isFinite(pitch) ||
    !Number.isFinite(yaw) ||
    !Number.isFinite(roll) ||
    !Number.isFinite(tiltPitch) ||
    !Number.isFinite(tiltRoll)
  ) {
    return neutralMotion()
  }

  return {
    available: true,
    gyro,
    accel,
    orientation: { pitch, yaw, roll, tiltPitch, tiltRoll }
  }
}

function sanitizeTouch(point: TouchPoint | undefined): TouchPoint {
  if (!point || !point.active) return { active: false, x: 0, y: 0 }
  return {
    active: true,
    x: quantizeSigned(point.x, TOUCH_STEPS),
    y: quantizeSigned(point.y, TOUCH_STEPS)
  }
}

function sanitizeRawStick(stick: StickPosition | undefined): StickPosition {
  if (!stick) return { x: 0, y: 0 }
  return {
    x: quantizeSigned(stick.x, RAW_STICK_STEPS),
    y: quantizeSigned(stick.y, RAW_STICK_STEPS)
  }
}

function sanitizeReportMode(mode: InputReportMode | null | undefined): InputReportMode | null {
  return mode === 'full' || mode === 'limited' ? mode : null
}

/** Quantises raw library inputs; buttons stay as reported. */
export function quantizeInputs(inputs: ControllerInputs): ControllerInputs {
  return {
    buttons: { ...inputs.buttons },
    triggers: {
      l2: quantizeTrigger(inputs.triggers.l2),
      r2: quantizeTrigger(inputs.triggers.r2)
    },
    sticks: {
      left: {
        x: quantizeSigned(inputs.sticks.left.x, STICK_STEPS),
        y: quantizeSigned(inputs.sticks.left.y, STICK_STEPS)
      },
      right: {
        x: quantizeSigned(inputs.sticks.right.x, STICK_STEPS),
        y: quantizeSigned(inputs.sticks.right.y, STICK_STEPS)
      }
    },
    rawSticks: {
      left: sanitizeRawStick(inputs.rawSticks?.left),
      right: sanitizeRawStick(inputs.rawSticks?.right)
    },
    reportMode: sanitizeReportMode(inputs.reportMode),
    touchpad: {
      points: [
        sanitizeTouch(inputs.touchpad?.points?.[0]),
        sanitizeTouch(inputs.touchpad?.points?.[1])
      ]
    },
    motion: sanitizeMotion(inputs.motion)
  }
}

export function toChargeState(value: number | null): ChargeState {
  switch (value) {
    case ChargeStatus.Charging:
      return 'charging'
    case ChargeStatus.Full:
      return 'full'
    case ChargeStatus.Discharging:
      return 'discharging'
    case ChargeStatus.AbnormalVoltage:
      return 'abnormal-voltage'
    case ChargeStatus.AbnormalTemperature:
      return 'abnormal-temperature'
    case ChargeStatus.ChargingError:
      return 'charging-error'
    default:
      return 'unknown'
  }
}

export function buildControllerSnapshot(raw: RawControllerState): ControllerSnapshot {
  const transport = raw.connected ? (raw.wireless ? 'bluetooth' : 'usb') : null
  const known = raw.connected && raw.batteryKnown

  return {
    connected: raw.connected,
    transport,
    connectedAt: raw.connected ? raw.connectedAt : null,
    lastReportAt: raw.connected ? raw.lastReportAt : null,
    reportRate: raw.connected ? raw.reportRate : null,
    battery: {
      level: known ? raw.level : null,
      charge: known ? toChargeState(raw.charge) : 'unknown',
      known,
      changedAt: known ? raw.batteryChangedAt : null,
      fullAtLevel: known ? raw.fullAtLevel : null
    },
    bodyColor: raw.connected ? raw.bodyColor : null,
    inputs: raw.connected ? quantizeInputs(raw.inputs) : neutralInputs(),
    updatedAt: Date.now()
  }
}

export function snapshotKey(snapshot: ControllerSnapshot): string {
  return JSON.stringify({
    connected: snapshot.connected,
    transport: snapshot.transport,
    level: snapshot.battery.level,
    charge: snapshot.battery.charge,
    known: snapshot.battery.known,
    bodyColor: snapshot.bodyColor,
    inputs: snapshot.inputs
  })
}

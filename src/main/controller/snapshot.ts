import { ChargeStatus } from 'dualsense-ts'
import {
  NEUTRAL_INPUTS,
  type ChargeState,
  type ControllerInputs,
  type ControllerSnapshot,
  type TouchPoint
} from '../../shared/controller'

/** Triggers are snapped to ~1/64 so the snapshot key changes on visible steps only. */
export const ANALOG_STEPS = 64
/** Sticks are rounded to 0.01 so the readout and dot match smoothly while moving. */
export const STICK_STEPS = 100
/** Touch coordinates are snapped to a coarser grid so sensor jitter does not publish every tick. */
export const TOUCH_STEPS = 32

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

export function neutralInputs(): ControllerInputs {
  return {
    buttons: { ...NEUTRAL_INPUTS.buttons },
    triggers: { ...NEUTRAL_INPUTS.triggers },
    sticks: {
      left: { ...NEUTRAL_INPUTS.sticks.left },
      right: { ...NEUTRAL_INPUTS.sticks.right }
    },
    touchpad: {
      points: [
        { ...NEUTRAL_INPUTS.touchpad.points[0] },
        { ...NEUTRAL_INPUTS.touchpad.points[1] }
      ]
    }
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

function sanitizeTouch(point: TouchPoint | undefined): TouchPoint {
  if (!point || !point.active) return { active: false, x: 0, y: 0 }
  return {
    active: true,
    x: quantizeSigned(point.x, TOUCH_STEPS),
    y: quantizeSigned(point.y, TOUCH_STEPS)
  }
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
    touchpad: {
      points: [
        sanitizeTouch(inputs.touchpad?.points?.[0]),
        sanitizeTouch(inputs.touchpad?.points?.[1])
      ]
    }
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

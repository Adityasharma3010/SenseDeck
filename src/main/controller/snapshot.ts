import { ChargeStatus } from 'dualsense-ts'
import type { ChargeState, ControllerSnapshot } from '../../shared/controller'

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
    bodyColor: snapshot.bodyColor
  })
}

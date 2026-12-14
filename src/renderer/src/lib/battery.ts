import type { ControllerSnapshot, Transport } from '../../../shared/controller'

export type BatteryTone = 'good' | 'warn' | 'low' | 'unknown'

export interface PowerTheme {
  color: string
  glow: string
}

const THEMES: Record<Exclude<BatteryTone, 'unknown'>, PowerTheme> = {
  good: { color: '#3ddc97', glow: 'rgba(61, 220, 151, 0.6)' },
  warn: { color: '#ffb020', glow: 'rgba(255, 176, 32, 0.55)' },
  low: { color: '#ff5a5f', glow: 'rgba(255, 90, 95, 0.55)' }
}

export function batteryTone(level: number | null): BatteryTone {
  if (level === null || !Number.isFinite(level)) return 'unknown'
  if (level > 0.5) return 'good'
  if (level > 0.2) return 'warn'
  return 'low'
}

export function powerTheme(level: number | null): PowerTheme {
  const tone = batteryTone(level)
  return tone === 'unknown' ? THEMES.good : THEMES[tone]
}

export function batteryPercent(level: number | null): number | null {
  if (level === null || !Number.isFinite(level)) return null
  return Math.round(level * 100)
}

export function transportLabel(transport: Transport | null): string {
  if (transport === 'bluetooth') return 'Bluetooth'
  if (transport === 'usb') return 'USB'
  return 'Unknown'
}

export function transportShort(transport: Transport | null): string {
  if (transport === 'bluetooth') return 'BT'
  if (transport === 'usb') return 'USB'
  return '—'
}

export interface BatteryCopy {
  state: string
  explanation?: string
  charging: boolean
}

export function batteryCopy(snapshot: ControllerSnapshot): BatteryCopy {
  if (!snapshot.connected) {
    return { state: 'Awaiting link', charging: false }
  }

  const transport = transportLabel(snapshot.transport)
  const level = snapshot.battery.level
  const percent = batteryPercent(level)

  if (!snapshot.battery.known || percent === null) {
    return { state: 'Reading battery…', charging: false }
  }

  switch (snapshot.battery.charge) {
    case 'charging':
      return { state: `Charging · ${transport}`, charging: true }
    case 'full':
      if (percent >= 99) {
        return { state: `Fully charged · ${transport}`, charging: false }
      }
      return {
        state: `Full reported at ${percent}% · ${transport}`,
        explanation: `The controller reports status Full; the hardware level is ${percent}%.`,
        charging: false
      }
    case 'discharging':
      return { state: `On battery · ${transport}`, charging: false }
    case 'unknown':
      return { state: `Charge status unknown · ${transport}`, charging: false }
    case 'abnormal-voltage':
      return {
        state: `Charge warning: voltage · ${transport}`,
        explanation: 'The controller reported abnormal battery voltage.',
        charging: false
      }
    case 'abnormal-temperature':
      return {
        state: `Charge warning: temperature · ${transport}`,
        explanation: 'The controller reported an abnormal battery temperature.',
        charging: false
      }
    case 'charging-error':
      return {
        state: `Charge warning: error · ${transport}`,
        explanation: 'The controller reported a charging error.',
        charging: false
      }
    default:
      return { state: `Charge status unknown · ${transport}`, charging: false }
  }
}

import type { ControllerSnapshot } from '../../../shared/controller'

export interface LightbarState {
  /** CSS colour for the lightbar strokes. */
  color: string
  /** True while charging, which adds the pulse. */
  pulse: boolean
}

const CHARGING = '#ff7a00'
const LOW = '#ff5a5f'
const MEDIUM = '#ffb020'
const HIGH = '#2d7dff'

/**
 * Display-only lightbar colour from battery state. The app cannot read the
 * controller's real lightbar colour, so this is inferred:
 *   charging (any level) → pulsing orange, takes priority
 *   ≤ 20%                → red
 *   21–50%               → amber
 *   > 50%                → blue
 * Disconnected or unread battery → null (lightbar unlit).
 */
export function lightbarState(snapshot: ControllerSnapshot): LightbarState | null {
  if (!snapshot.connected) return null
  if (snapshot.battery.charge === 'charging') return { color: CHARGING, pulse: true }

  const level = snapshot.battery.level
  if (!snapshot.battery.known || level === null || !Number.isFinite(level)) return null

  const percent = level * 100
  if (percent <= 20) return { color: LOW, pulse: false }
  if (percent <= 50) return { color: MEDIUM, pulse: false }
  return { color: HIGH, pulse: false }
}

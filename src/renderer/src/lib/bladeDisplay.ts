import { useMemo, useSyncExternalStore } from 'react'
import type { ControllerSnapshot } from '../../../shared/controller'

export type BladeTone = 'off' | 'blue' | 'amber' | 'red' | 'charge'

export interface BladeDisplayState {
  connected: boolean
  lit: boolean
  /** 0..1 when known, null when unread/disconnected. */
  level: number | null
  charging: boolean
  tone: BladeTone
}

export interface DevBladeOverride {
  connected: boolean
  level: number | null
  charging: boolean
}

export function deriveBladeDisplay(
  connected: boolean,
  level: number | null,
  charging: boolean
): BladeDisplayState {
  if (!connected) {
    return { connected: false, lit: false, level: null, charging: false, tone: 'off' }
  }
  if (level === null || !Number.isFinite(level)) {
    return { connected: true, lit: false, level: null, charging, tone: 'off' }
  }
  const clamped = Math.min(1, Math.max(0, level))
  const tone: BladeTone = charging ? 'charge' : clamped > 0.5 ? 'blue' : clamped > 0.2 ? 'amber' : 'red'
  return { connected: true, lit: true, level: clamped, charging, tone }
}

/** Display state derived from the real snapshot (presentation only). */
export function bladeDisplayFromSnapshot(snapshot: ControllerSnapshot): BladeDisplayState {
  const connected = snapshot.connected
  const level = connected && snapshot.battery.known ? snapshot.battery.level : null
  const charging = connected && snapshot.battery.charge === 'charging'
  return deriveBladeDisplay(connected, level, charging)
}

// Dev-only override: changes what the blade and its sound display, never the
// snapshot or any controller logic. Not present in production builds.
let devOverride: DevBladeOverride | null = null
const devListeners = new Set<() => void>()

export function setDevBladeOverride(next: DevBladeOverride | null): void {
  if (!import.meta.env.DEV) return
  devOverride = next
  for (const listener of devListeners) listener()
}

export function getDevBladeOverride(): DevBladeOverride | null {
  return devOverride
}

function subscribeDevOverride(listener: () => void): () => void {
  devListeners.add(listener)
  return () => devListeners.delete(listener)
}

export function useBladeDisplay(snapshot: ControllerSnapshot): BladeDisplayState {
  const override = useSyncExternalStore(
    subscribeDevOverride,
    getDevBladeOverride,
    () => null
  )
  return useMemo(() => {
    if (override) {
      return deriveBladeDisplay(
        override.connected,
        override.connected ? override.level : null,
        override.connected && override.charging
      )
    }
    return bladeDisplayFromSnapshot(snapshot)
  }, [override, snapshot])
}

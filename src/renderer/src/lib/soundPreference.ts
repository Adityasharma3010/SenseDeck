import { useSyncExternalStore } from 'react'

export interface SoundSettings {
  enabled: boolean
  /** 0..1, applied to the master gain. */
  volume: number
  /** Very quiet two-tone hum while the blade is lit (off by default). */
  idleHum: boolean
}

const KEYS = {
  enabled: 'sensedeck.soundEnabled',
  volume: 'sensedeck.soundVolume',
  idleHum: 'sensedeck.soundIdleHum'
} as const

export const DEFAULT_SOUND_SETTINGS: SoundSettings = {
  enabled: true,
  volume: 0.3,
  idleHum: false
}

let current: SoundSettings | null = null
const listeners = new Set<() => void>()

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SOUND_SETTINGS.volume
  return Math.min(1, Math.max(0, value))
}

function readStored(): SoundSettings {
  try {
    const enabled = window.localStorage.getItem(KEYS.enabled) !== 'off'
    const rawVolume = window.localStorage.getItem(KEYS.volume)
    const volume = rawVolume === null ? DEFAULT_SOUND_SETTINGS.volume : clampVolume(Number(rawVolume))
    const idleHum = window.localStorage.getItem(KEYS.idleHum) === 'on'
    return { enabled, volume, idleHum }
  } catch {
    return { ...DEFAULT_SOUND_SETTINGS }
  }
}

export function getSoundSettings(): SoundSettings {
  if (current === null) current = readStored()
  return current
}

function write(next: SoundSettings): void {
  current = next
  try {
    if (next.enabled) window.localStorage.removeItem(KEYS.enabled)
    else window.localStorage.setItem(KEYS.enabled, 'off')
    if (next.volume === DEFAULT_SOUND_SETTINGS.volume) window.localStorage.removeItem(KEYS.volume)
    else window.localStorage.setItem(KEYS.volume, String(next.volume))
    if (next.idleHum) window.localStorage.setItem(KEYS.idleHum, 'on')
    else window.localStorage.removeItem(KEYS.idleHum)
  } catch {
    // Storage can be unavailable; the in-memory value still applies.
  }
  for (const listener of listeners) listener()
}

export function updateSoundSettings(patch: Partial<SoundSettings>): void {
  const previous = getSoundSettings()
  write({
    enabled: patch.enabled ?? previous.enabled,
    volume: patch.volume === undefined ? previous.volume : clampVolume(patch.volume),
    idleHum: patch.idleHum ?? previous.idleHum
  })
}

export function subscribeSoundSettings(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useSoundSettings(): [SoundSettings, (patch: Partial<SoundSettings>) => void] {
  const settings = useSyncExternalStore(subscribeSoundSettings, getSoundSettings, () => DEFAULT_SOUND_SETTINGS)
  return [settings, updateSoundSettings]
}

import { useSyncExternalStore } from 'react'
import { artIdForColorName, isArtId } from './controllerArt'

/**
 * Controller artwork choice for the Bay.
 *   'auto'  → follow the connected controller's reported colour
 *   <id>    → a prepared artwork id from the generated manifest
 *
 * Persisted under the original key. Old stored values are migrated on read:
 * a DualsenseColor name (e.g. "Cosmic Red") becomes its artwork id, and the
 * removed "none" choice becomes "auto".
 */
export type ControllerArtChoice = 'auto' | string

const STORAGE_KEY = 'sensedeck.bodyColor'
const DEFAULT_CHOICE: ControllerArtChoice = 'auto'

let current: ControllerArtChoice | null = null
const listeners = new Set<() => void>()

function normalize(stored: string | null): ControllerArtChoice {
  if (!stored || stored === 'auto' || stored === 'none') return DEFAULT_CHOICE
  if (isArtId(stored)) return stored
  return artIdForColorName(stored) ?? DEFAULT_CHOICE
}

function read(): ControllerArtChoice {
  if (current !== null) return current
  try {
    current = normalize(window.localStorage.getItem(STORAGE_KEY))
  } catch {
    current = DEFAULT_CHOICE
  }
  return current
}

function write(next: ControllerArtChoice): void {
  current = next
  try {
    if (next === DEFAULT_CHOICE) window.localStorage.removeItem(STORAGE_KEY)
    else window.localStorage.setItem(STORAGE_KEY, next)
  } catch {
    // Storage can be unavailable (private window, blocked site data); the
    // in-memory value still applies for this session.
  }
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function useControllerArtChoice(): [
  ControllerArtChoice,
  (next: ControllerArtChoice) => void
] {
  const choice = useSyncExternalStore(subscribe, read, () => DEFAULT_CHOICE)
  return [choice, write]
}

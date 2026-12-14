import { useSyncExternalStore } from 'react'
import type { ControllerSnapshot } from '../../../shared/controller'

/**
 * Body colour choice for the controller fill.
 *   'auto'  → follow the connected controller's colour
 *   'none'  → no fill, outlines only
 *   <name>  → a DualsenseColor name, overriding the live value
 */
export type BodyColorChoice = 'auto' | 'none' | string

const STORAGE_KEY = 'sensedeck.bodyColor'
const DEFAULT_CHOICE: BodyColorChoice = 'auto'

let current: BodyColorChoice | null = null
const listeners = new Set<() => void>()

function read(): BodyColorChoice {
  if (current !== null) return current
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY)
    current = stored && stored.length > 0 ? stored : DEFAULT_CHOICE
  } catch {
    current = DEFAULT_CHOICE
  }
  return current
}

function write(next: BodyColorChoice): void {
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

export function useBodyColorChoice(): [BodyColorChoice, (next: BodyColorChoice) => void] {
  const choice = useSyncExternalStore(subscribe, read, () => DEFAULT_CHOICE)
  return [choice, write]
}

/**
 * Resolves the override against the live snapshot:
 *   'auto' → the controller's colour (or null)
 *   'none' → null (outlines only)
 *   name   → that colour, regardless of what is connected
 */
export function effectiveBodyColor(
  choice: BodyColorChoice,
  live: ControllerSnapshot['bodyColor']
): string | null {
  if (choice === 'auto') return live
  if (choice === 'none') return null
  return choice
}

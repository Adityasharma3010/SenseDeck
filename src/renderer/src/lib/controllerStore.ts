import { useEffect, useSyncExternalStore } from 'react'
import {
  INITIAL_CONTROLLER_SNAPSHOT,
  type ControllerSnapshot
} from '../../../shared/controller'

let snapshot: ControllerSnapshot = INITIAL_CONTROLLER_SNAPSHOT
let initialRequested = false
// Presentation-only: true when the very first real state after launch was
// already connected (used to skip the ignite sound on launch).
let launchConnected = false
let launchResolved = false
const listeners = new Set<() => void>()

/** Consumes the launch-connected flag once; true only for the first state. */
export function consumeLaunchConnected(): boolean {
  if (!launchResolved) return false
  const value = launchConnected
  launchConnected = false
  return value
}

function emit(): void {
  for (const listener of listeners) listener()
}

function update(next: ControllerSnapshot): void {
  if (!launchResolved) {
    launchResolved = true
    launchConnected = next.connected
  }
  snapshot = next
  emit()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getSnapshot(): ControllerSnapshot {
  return snapshot
}

function startBridge(): () => void {
  if (!window.senseDeck) {
    console.warn('[controller] preload bridge unavailable')
    return () => {}
  }

  if (!initialRequested) {
    initialRequested = true
    void window.senseDeck.controller.getState().then(update).catch((error: unknown) => {
      console.error('[controller] failed to read initial state', error)
    })
  }

  return window.senseDeck.controller.onState(update)
}

export function useControllerSnapshot(): ControllerSnapshot {
  const state = useSyncExternalStore(subscribe, getSnapshot, getSnapshot)

  useEffect(() => {
    return startBridge()
  }, [])

  return state
}

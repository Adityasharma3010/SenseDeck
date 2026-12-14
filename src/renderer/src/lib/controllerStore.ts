import { useEffect, useSyncExternalStore } from 'react'
import {
  INITIAL_CONTROLLER_SNAPSHOT,
  type ControllerSnapshot
} from '../../../shared/controller'

let snapshot: ControllerSnapshot = INITIAL_CONTROLLER_SNAPSHOT
let initialRequested = false
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function update(next: ControllerSnapshot): void {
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

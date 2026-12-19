import { useSyncExternalStore } from 'react'
import type { TestStepId, TestStepResult } from '../../../../shared/guidedTest'

/**
 * Session-only guided test results, lifted out of the Scan page so switching
 * to another bay and back keeps recorded outcomes. No persistence.
 */
let results: Partial<Record<TestStepId, TestStepResult>> = {}
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function getResults(): Partial<Record<TestStepId, TestStepResult>> {
  return results
}

export function setStepResult(stepId: TestStepId, result: TestStepResult): void {
  results = { ...results, [stepId]: result }
  emit()
}

/**
 * Records a result only when the step has no recorded result yet. Used by
 * interruption paths so an existing recorded result is never overwritten.
 */
export function setStepResultIfAbsent(stepId: TestStepId, result: TestStepResult): boolean {
  if (stepId in results) return false
  results = { ...results, [stepId]: result }
  emit()
  return true
}

export function clearStepResult(stepId: TestStepId): void {
  if (!(stepId in results)) return
  const next = { ...results }
  delete next[stepId]
  results = next
  emit()
}

/** Resets all results (session end / tests only). */
export function resetStepResults(): void {
  if (Object.keys(results).length === 0) return
  results = {}
  emit()
}

/** Non-hook read for tests and non-React callers. */
export function getGuidedResults(): Partial<Record<TestStepId, TestStepResult>> {
  return results
}

export function useGuidedResults(): Partial<Record<TestStepId, TestStepResult>> {
  return useSyncExternalStore(subscribe, getResults, getResults)
}

import {
  LIGHTBAR_MAX_MS,
  RUMBLE_MAX_MS,
  type OutputResult
} from '../../../../shared/output'
import type { TestOutcome } from '../../../../shared/guidedTest'

export type OutputConfirm = 'yes' | 'no' | 'unsure'

export type OutputEffectId =
  | 'rumble-left'
  | 'rumble-right'
  | 'light-red'
  | 'light-green'
  | 'light-blue'

export interface OutputEffectDefinition {
  id: OutputEffectId
  label: string
  kind: 'rumble' | 'light'
  side?: 'left' | 'right'
  colorName?: 'red' | 'green' | 'blue'
  rgb?: { r: number; g: number; b: number }
  durationMs: number
}

/** Moderate test rumble intensity on the tested motor (0..1). */
export const RUMBLE_TEST_INTENSITY = 0.5

/** Each rumble motor test length in ms, capped by the shared maximum. */
export const RUMBLE_EFFECT_MS = Math.min(1000, RUMBLE_MAX_MS)

/** Each lightbar colour test length in ms, capped by the shared maximum. */
export const LIGHT_EFFECT_MS = Math.min(1000, LIGHTBAR_MAX_MS)

export const RUMBLE_EFFECTS: OutputEffectDefinition[] = [
  {
    id: 'rumble-left',
    label: 'Left motor (heavy)',
    kind: 'rumble',
    side: 'left',
    durationMs: RUMBLE_EFFECT_MS
  },
  {
    id: 'rumble-right',
    label: 'Right motor (soft)',
    kind: 'rumble',
    side: 'right',
    durationMs: RUMBLE_EFFECT_MS
  }
]

export const LIGHT_EFFECTS: OutputEffectDefinition[] = [
  {
    id: 'light-red',
    label: 'Red',
    kind: 'light',
    colorName: 'red',
    rgb: { r: 255, g: 0, b: 0 },
    durationMs: LIGHT_EFFECT_MS
  },
  {
    id: 'light-green',
    label: 'Green',
    kind: 'light',
    colorName: 'green',
    rgb: { r: 0, g: 255, b: 0 },
    durationMs: LIGHT_EFFECT_MS
  },
  {
    id: 'light-blue',
    label: 'Blue',
    kind: 'light',
    colorName: 'blue',
    rgb: { r: 0, g: 0, b: 255 },
    durationMs: LIGHT_EFFECT_MS
  }
]

export function effectDefinitions(stepId: 'rumble' | 'lights'): OutputEffectDefinition[] {
  return stepId === 'rumble' ? RUMBLE_EFFECTS : LIGHT_EFFECTS
}

export type OutputConfirmations = Partial<Record<OutputEffectId, OutputConfirm>>

export function confirmationValue(confirm: OutputConfirm | undefined): number | null {
  if (confirm === 'yes') return 1
  if (confirm === 'no') return 0
  return null
}

/**
 * Maps user confirmations to an outcome. All yes = Pass; none yes and no
 * unsure = Fail; everything else (any unsure, partial) = Check.
 */
export function evaluateOutputConfirmations(
  ids: readonly OutputEffectId[],
  confirmations: OutputConfirmations
): TestOutcome {
  const values = ids.map((id) => confirmations[id])
  if (values.some((value) => value === undefined)) return 'check'
  if (values.every((value) => value === 'yes')) return 'pass'
  if (values.every((value) => value === 'no')) return 'fail'
  return 'check'
}

/** App-side replacement outcome when the output service refused or failed to send. */
export function outputFailureOutcome(): TestOutcome {
  return 'fail'
}

/** True when the output call reported it accepted/queued the effect. */
export function outputSendSucceeded(result: OutputResult | null | undefined): boolean {
  return Boolean(result && result.ok)
}

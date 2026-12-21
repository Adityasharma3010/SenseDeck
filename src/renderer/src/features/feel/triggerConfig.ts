import {
  TRIGGER_FREQUENCY_RANGE,
  TRIGGER_PERIOD_RANGE,
  TRIGGER_UNIT_RANGE,
  type TriggerEffectMode,
  type TriggerEffectParams,
  type TriggerSetParams
} from '../../../../shared/output'

/** All 7 trigger modes, in dropdown order. */
export const TRIGGER_MODES: readonly TriggerEffectMode[] = [
  'off',
  'feedback',
  'weapon',
  'bow',
  'galloping',
  'vibration',
  'machine'
]

export const MODE_LABEL: Record<TriggerEffectMode, string> = {
  off: 'Off',
  feedback: 'Feedback · resistance',
  weapon: 'Weapon · snap',
  bow: 'Bow',
  galloping: 'Galloping',
  vibration: 'Vibration',
  machine: 'Machine'
}

export type FieldKey =
  | 'position'
  | 'strength'
  | 'start'
  | 'end'
  | 'snapForce'
  | 'firstFoot'
  | 'secondFoot'
  | 'frequency'
  | 'amplitude'
  | 'amplitudeA'
  | 'amplitudeB'
  | 'period'

export type FieldKind = 'unit' | 'hz' | 'period'

export interface FieldSpec {
  key: FieldKey
  label: string
  kind: FieldKind
  min: number
  max: number
  step: number
}

const UNIT: Omit<FieldSpec, 'key' | 'label'> = {
  kind: 'unit',
  min: TRIGGER_UNIT_RANGE.min,
  max: TRIGGER_UNIT_RANGE.max,
  step: 0.01
}

const HZ: Omit<FieldSpec, 'key' | 'label'> = {
  kind: 'hz',
  min: TRIGGER_FREQUENCY_RANGE.min,
  max: TRIGGER_FREQUENCY_RANGE.max,
  step: 1
}

const PERIOD: Omit<FieldSpec, 'key' | 'label'> = {
  kind: 'period',
  min: TRIGGER_PERIOD_RANGE.min,
  max: TRIGGER_PERIOD_RANGE.max,
  step: 1
}

function unit(key: FieldKey, label: string): FieldSpec {
  return { key, label, ...UNIT }
}

function hz(key: FieldKey, label: string): FieldSpec {
  return { key, label, ...HZ }
}

function period(key: FieldKey, label: string): FieldSpec {
  return { key, label, ...PERIOD }
}

/** Sliders shown for each mode; fields match the keys main's parser requires. */
export const MODE_FIELDS: Record<TriggerEffectMode, readonly FieldSpec[]> = {
  off: [],
  feedback: [unit('position', 'Start'), unit('strength', 'Strength')],
  weapon: [unit('start', 'Start'), unit('end', 'End'), unit('strength', 'Strength')],
  bow: [
    unit('start', 'Start'),
    unit('end', 'End'),
    unit('strength', 'Strength'),
    unit('snapForce', 'Snap force')
  ],
  galloping: [
    unit('start', 'Start'),
    unit('end', 'End'),
    unit('firstFoot', 'First foot'),
    unit('secondFoot', 'Second foot'),
    hz('frequency', 'Frequency')
  ],
  vibration: [unit('position', 'Start'), unit('amplitude', 'Amplitude'), hz('frequency', 'Frequency')],
  machine: [
    unit('start', 'Start'),
    unit('end', 'End'),
    unit('amplitudeA', 'Amplitude A'),
    unit('amplitudeB', 'Amplitude B'),
    hz('frequency', 'Frequency'),
    period('period', 'Period')
  ]
}

export type FieldValues = Partial<Record<FieldKey, number>>

/** Starting slider values for a mode; only keys that mode uses are present. */
export const MODE_DEFAULTS: Record<TriggerEffectMode, FieldValues> = {
  off: {},
  feedback: { position: 0.2, strength: 0.6 },
  weapon: { start: 0.2, end: 0.5, strength: 0.8 },
  bow: { start: 0.1, end: 0.6, strength: 0.7, snapForce: 0.8 },
  galloping: { start: 0.1, end: 0.7, firstFoot: 0.3, secondFoot: 0.6, frequency: 20 },
  vibration: { position: 0.2, amplitude: 0.6, frequency: 40 },
  machine: {
    start: 0.1,
    end: 0.7,
    amplitudeA: 0.5,
    amplitudeB: 0.8,
    frequency: 30,
    period: 10
  }
}

/* Mirror of src/main/controller/output.ts clamping so the "sent" readout shows
   the values main actually applies. The IPC contract stays { ok, reason }. */

const TRIGGER_END_STEP = 1 / 9
const TRIGGER_BOW_STEP = 1 / 8
const TRIGGER_FOOT_STEP = 1 / 7

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function clampUnit(value: number): number {
  return clamp(value, TRIGGER_UNIT_RANGE.min, TRIGGER_UNIT_RANGE.max)
}

function clampHz(value: number): number {
  return Math.round(clamp(value, TRIGGER_FREQUENCY_RANGE.min, TRIGGER_FREQUENCY_RANGE.max))
}

function clampPeriod(value: number): number {
  return Math.round(clamp(value, TRIGGER_PERIOD_RANGE.min, TRIGGER_PERIOD_RANGE.max))
}

function clampAfter(startRaw: number, endRaw: number, step: number): [number, number] {
  const start = clampUnit(Math.min(startRaw, 1 - step))
  const end = clampUnit(Math.max(endRaw, start + step))
  return [start, end]
}

function read(values: FieldValues, key: FieldKey): number {
  const value = values[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

/**
 * Builds the exact payload main expects for a mode, with main's clamping
 * applied (ranges, rounding for Hz/period, minimum gaps after start/feet).
 */
export function buildTriggerParams(mode: TriggerEffectMode, values: FieldValues): TriggerEffectParams {
  switch (mode) {
    case 'off':
      return { effect: 'off' }
    case 'feedback':
      return {
        effect: 'feedback',
        position: clampUnit(read(values, 'position')),
        strength: clampUnit(read(values, 'strength'))
      }
    case 'weapon': {
      const [start, end] = clampAfter(read(values, 'start'), read(values, 'end'), TRIGGER_END_STEP)
      return { effect: 'weapon', start, end, strength: clampUnit(read(values, 'strength')) }
    }
    case 'bow': {
      const [start, end] = clampAfter(read(values, 'start'), read(values, 'end'), TRIGGER_BOW_STEP)
      return {
        effect: 'bow',
        start,
        end,
        strength: clampUnit(read(values, 'strength')),
        snapForce: clampUnit(read(values, 'snapForce'))
      }
    }
    case 'galloping': {
      const [start, end] = clampAfter(read(values, 'start'), read(values, 'end'), TRIGGER_END_STEP)
      const [firstFoot, secondFoot] = clampAfter(
        read(values, 'firstFoot'),
        read(values, 'secondFoot'),
        TRIGGER_FOOT_STEP
      )
      return {
        effect: 'galloping',
        start,
        end,
        firstFoot,
        secondFoot,
        frequency: clampHz(read(values, 'frequency'))
      }
    }
    case 'vibration':
      return {
        effect: 'vibration',
        position: clampUnit(read(values, 'position')),
        amplitude: clampUnit(read(values, 'amplitude')),
        frequency: clampHz(read(values, 'frequency'))
      }
    case 'machine': {
      const [start, end] = clampAfter(read(values, 'start'), read(values, 'end'), TRIGGER_END_STEP)
      return {
        effect: 'machine',
        start,
        end,
        amplitudeA: clampUnit(read(values, 'amplitudeA')),
        amplitudeB: clampUnit(read(values, 'amplitudeB')),
        frequency: clampHz(read(values, 'frequency')),
        period: clampPeriod(read(values, 'period'))
      }
    }
  }
}

/** Formats one slider value for its readout. */
export function formatFieldValue(kind: FieldKind, value: number): string {
  if (kind === 'unit') return value.toFixed(2)
  if (kind === 'hz') return `${Math.round(value)} Hz`
  return `${Math.round(value)}`
}

/** Formats a sent trigger payload for the readout, using the mode's fields. */
export function describeTriggerParams(params: TriggerSetParams): string {
  const record = params as unknown as Record<string, unknown>
  const fields = MODE_FIELDS[params.effect]
  if (fields.length === 0) return MODE_LABEL[params.effect]
  const parts = fields.map((field) => {
    const value = record[field.key]
    return `${field.label.toLowerCase()} ${typeof value === 'number' ? formatFieldValue(field.kind, value) : '—'}`
  })
  return `${MODE_LABEL[params.effect]} · ${parts.join(' · ')}`
}

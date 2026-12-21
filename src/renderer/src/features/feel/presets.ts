import type { TriggerEffectMode, TriggerSide } from '../../../../shared/output'
import type { FieldValues } from './triggerConfig'

export interface TriggerSetting {
  mode: TriggerEffectMode
  values: FieldValues
}

export interface PresetRumble {
  left: number
  right: number
  durationMs: number
}

export interface FeelPreset {
  id: string
  name: string
  builtIn: boolean
  left: TriggerSetting
  right: TriggerSetting
  /** Session presets only: built-in trigger presets leave rumble untouched. */
  rumble?: PresetRumble
}

function both(mode: TriggerEffectMode, values: FieldValues): { left: TriggerSetting; right: TriggerSetting } {
  return {
    left: { mode, values: { ...values } },
    right: { mode, values: { ...values } }
  }
}

/**
 * Built-in presets. Values sit inside the ranges in src/shared/output.ts and
 * keep start < end (and firstFoot < secondFoot) so main's clamping is a no-op.
 */
export const BUILT_IN_PRESETS: readonly FeelPreset[] = [
  {
    id: 'builtin-off',
    name: 'Off',
    builtIn: true,
    left: { mode: 'off', values: {} },
    right: { mode: 'off', values: {} }
  },
  {
    id: 'builtin-light-resistance',
    name: 'Light resistance',
    builtIn: true,
    ...both('feedback', { position: 0.25, strength: 0.35 })
  },
  {
    id: 'builtin-heavy-resistance',
    name: 'Heavy resistance',
    builtIn: true,
    ...both('feedback', { position: 0.15, strength: 0.9 })
  },
  {
    id: 'builtin-weapon-snap',
    name: 'Weapon snap',
    builtIn: true,
    ...both('weapon', { start: 0.15, end: 0.5, strength: 0.85 })
  },
  {
    id: 'builtin-bow',
    name: 'Bow',
    builtIn: true,
    ...both('bow', { start: 0.1, end: 0.6, strength: 0.7, snapForce: 0.85 })
  },
  {
    id: 'builtin-gallop',
    name: 'Gallop',
    builtIn: true,
    ...both('galloping', { start: 0.1, end: 0.7, firstFoot: 0.3, secondFoot: 0.6, frequency: 18 })
  },
  {
    id: 'builtin-vibration',
    name: 'Vibration',
    builtIn: true,
    ...both('vibration', { position: 0.2, amplitude: 0.6, frequency: 40 })
  },
  {
    id: 'builtin-machine',
    name: 'Machine',
    builtIn: true,
    ...both('machine', {
      start: 0.1,
      end: 0.7,
      amplitudeA: 0.5,
      amplitudeB: 0.8,
      frequency: 30,
      period: 10
    })
  }
]

export interface RumblePreset {
  id: string
  name: string
  left: number
  right: number
  durationMs: number
}

/** Built-in rumble presets; fill haptics controls only, never play. */
export const BUILT_IN_RUMBLE_PRESETS: readonly RumblePreset[] = [
  { id: 'rumble-light-buzz', name: 'Light buzz', left: 0.25, right: 0.25, durationMs: 1000 },
  { id: 'rumble-heavy', name: 'Heavy', left: 0.85, right: 0.1, durationMs: 2000 },
  { id: 'rumble-soft-hum', name: 'Soft hum', left: 0.05, right: 0.6, durationMs: 1000 },
  { id: 'rumble-dual', name: 'Dual', left: 0.7, right: 0.7, durationMs: 1000 }
]

/* Session-only saved presets: module scope survives page switches and is
   cleared on app quit. No electron-store, no persistence. */
let sessionPresets: FeelPreset[] = []
let sessionCounter = 0

export function getSessionPresets(): readonly FeelPreset[] {
  return sessionPresets
}

/** Adds a copied preset (triggers + rumble) to the session list. */
export function addSessionPreset(
  name: string,
  left: TriggerSetting,
  right: TriggerSetting,
  rumble: PresetRumble
): FeelPreset[] {
  sessionCounter += 1
  const preset: FeelPreset = {
    id: `session-${sessionCounter}`,
    name,
    builtIn: false,
    left: { mode: left.mode, values: { ...left.values } },
    right: { mode: right.mode, values: { ...right.values } },
    rumble: { left: rumble.left, right: rumble.right, durationMs: rumble.durationMs }
  }
  sessionPresets = [...sessionPresets, preset]
  return sessionPresets
}

export function nextSessionPresetName(): string {
  return `Preset ${sessionCounter + 1}`
}

/** Deep copy of one side's setting so later slider moves can't mutate it. */
export function copySetting(setting: TriggerSetting): TriggerSetting {
  return { mode: setting.mode, values: { ...setting.values } }
}

export function sideSettingOf(preset: FeelPreset, side: TriggerSide): TriggerSetting {
  return side === 'left' ? preset.left : preset.right
}

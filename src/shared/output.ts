/**
 * High-level output intents passed from renderer to main. The renderer never
 * sends raw report bytes or HID values; the main-process output service
 * validates, clamps and applies these.
 */

export interface RumbleIntent {
  type: 'rumble'
  /** Left (heavy, low-frequency) motor, within INTENSITY_RANGE. */
  left: number
  /** Right (soft, high-frequency) motor, within INTENSITY_RANGE. */
  right: number
  /** Requested duration in ms; main clamps to RUMBLE_MAX_MS. */
  durationMs: number
}

export interface LightbarIntent {
  type: 'lightbar'
  /** RGB channels, each within RGB_RANGE. */
  r: number
  g: number
  b: number
  /** Requested duration in ms; main clamps to LIGHTBAR_MAX_MS. */
  durationMs: number
}

export interface StopAllIntent {
  type: 'stopAll'
}

/* ---------- Adaptive trigger effects (Phase 3.5 / Scan manual control) ---------- */

export type TriggerSide = 'left' | 'right'
export type TriggerResetSide = TriggerSide | 'both'

export type TriggerEffectMode =
  | 'off'
  | 'feedback'
  | 'weapon'
  | 'bow'
  | 'galloping'
  | 'vibration'
  | 'machine'

export interface TriggerOffParams {
  effect: 'off'
}

/** Zone-based continuous resistance from a start position. */
export interface TriggerFeedbackParams {
  effect: 'feedback'
  /** Where resistance begins along travel. */
  position: number
  /** Resistance strength. */
  strength: number
}

/** Resistance with a snap release point. */
export interface TriggerWeaponParams {
  effect: 'weapon'
  start: number
  /** Snap release point; kept after start by clamping. */
  end: number
  strength: number
}

/** Weapon feel with snap-back force. */
export interface TriggerBowParams {
  effect: 'bow'
  start: number
  end: number
  strength: number
  snapForce: number
}

/** Rhythmic two-stroke oscillation. */
export interface TriggerGallopingParams {
  effect: 'galloping'
  start: number
  end: number
  firstFoot: number
  /** Kept after firstFoot by clamping. */
  secondFoot: number
  frequency: number
}

/** Zone-based oscillation with amplitude and frequency. */
export interface TriggerVibrationParams {
  effect: 'vibration'
  position: number
  amplitude: number
  frequency: number
}

/** Dual-amplitude vibration with frequency and period. */
export interface TriggerMachineParams {
  effect: 'machine'
  start: number
  end: number
  amplitudeA: number
  amplitudeB: number
  frequency: number
  /** Period in tenths of a second. */
  period: number
}

export type TriggerEffectParams =
  | TriggerOffParams
  | TriggerFeedbackParams
  | TriggerWeaponParams
  | TriggerBowParams
  | TriggerGallopingParams
  | TriggerVibrationParams
  | TriggerMachineParams

export type TriggerSetParams = TriggerEffectParams & { side: TriggerSide }

export interface TriggerResetParams {
  side: TriggerResetSide
}

export type TriggerSetIntent = TriggerSetParams & { type: 'triggerEffect' }
export type TriggerResetIntent = { type: 'triggerReset'; side: TriggerResetSide }

/**
 * Phase 3 intents. Phase 3.5 extends this union with trigger-effect intents;
 * no raw HID bytes belong in this contract.
 */
export type OutputIntent =
  | RumbleIntent
  | LightbarIntent
  | StopAllIntent
  | TriggerSetIntent
  | TriggerResetIntent

export type OutputFailureReason =
  | 'not-connected'
  | 'invalid-intent'
  | 'unsupported'
  | 'error'

export const OUTPUT_CHANNELS = {
  rumble: 'output:rumble',
  lightbar: 'output:lightbar',
  triggerSet: 'output:trigger-set',
  triggerReset: 'output:trigger-reset',
  stopAll: 'output:stop-all'
} as const

export interface OutputResult {
  ok: boolean
  reason?: OutputFailureReason
}

/** Params sent over each typed output channel (the channel carries the kind). */
export type RumbleParams = Omit<RumbleIntent, 'type'>
export type LightbarParams = Omit<LightbarIntent, 'type'>

export interface OutputApi {
  rumble(params: RumbleParams): Promise<OutputResult>
  lightbar(params: LightbarParams): Promise<OutputResult>
  triggerSet(params: TriggerSetParams): Promise<OutputResult>
  triggerReset(params: TriggerResetParams): Promise<OutputResult>
  stopAll(): Promise<OutputResult>
}

/** Maximum continuous rumble duration applied by main. */
export const RUMBLE_MAX_MS = 5000

/** Maximum lightbar test duration applied by main. */
export const LIGHTBAR_MAX_MS = 3000

/** Rumble motor intensity range (0..1). */
export const INTENSITY_RANGE = {
  min: 0,
  max: 1
} as const

/** Lightbar RGB channel range (0..255). */
export const RGB_RANGE = {
  min: 0,
  max: 255
} as const

/** Adaptive trigger 0..1 fields (position, strength, amplitude, feet, end, etc.). */
export const TRIGGER_UNIT_RANGE = {
  min: 0,
  max: 1
} as const

/** Trigger vibration frequency range in Hz. */
export const TRIGGER_FREQUENCY_RANGE = {
  min: 1,
  max: 255
} as const

/** Trigger machine period in tenths of a second. */
export const TRIGGER_PERIOD_RANGE = {
  min: 1,
  max: 255
} as const

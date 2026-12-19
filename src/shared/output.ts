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

/**
 * Phase 3 intents. Phase 3.5 extends this union with trigger-effect intents;
 * no raw HID bytes belong in this contract.
 */
export type OutputIntent = RumbleIntent | LightbarIntent | StopAllIntent

export type OutputFailureReason =
  | 'not-connected'
  | 'invalid-intent'
  | 'unsupported'
  | 'error'

export const OUTPUT_CHANNELS = {
  rumble: 'output:rumble',
  lightbar: 'output:lightbar',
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

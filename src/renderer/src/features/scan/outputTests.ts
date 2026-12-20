import {
  INTENSITY_RANGE,
  LIGHTBAR_MAX_MS,
  RGB_RANGE,
  RUMBLE_MAX_MS
} from '../../../../shared/output'
import type { TestOutcome } from '../../../../shared/guidedTest'

/** Manual output control panels: rumble and lightbar. User-confirmed, never auto-pass. */

export type RumbleTarget = 'left' | 'right' | 'both'

export type MotorCheck = 'felt' | 'not-felt' | 'unsure'

export interface RumbleChecks {
  left: MotorCheck | null
  right: MotorCheck | null
}

export interface LightChecks {
  colourMatched: boolean | null
  restoredBlue: boolean | null
}

export interface RumbleSentValues {
  left: number
  right: number
  durationMs: number
}

export interface LightSentValues {
  r: number
  g: number
  b: number
  durationMs: number
}

export const RUMBLE_DURATION_OPTIONS: readonly number[] = [500, 1000, 2000, 5000].filter(
  (ms) => ms <= RUMBLE_MAX_MS
)
export const LIGHT_DURATION_OPTIONS: readonly number[] = [500, 1000, 2000, 3000].filter(
  (ms) => ms <= LIGHTBAR_MAX_MS
)
export const RUMBLE_DEFAULT_DURATION_MS = 1000
export const LIGHT_DEFAULT_DURATION_MS = 1000

interface LightPreset {
  id: string
  label: string
  rgb: { r: number; g: number; b: number }
}

export const LIGHT_PRESETS: LightPreset[] = [
  { id: 'red', label: 'Red', rgb: { r: 255, g: 0, b: 0 } },
  { id: 'green', label: 'Green', rgb: { r: 0, g: 255, b: 0 } },
  { id: 'blue', label: 'Blue', rgb: { r: 0, g: 0, b: 255 } },
  { id: 'yellow', label: 'Yellow', rgb: { r: 255, g: 255, b: 0 } },
  { id: 'magenta', label: 'Magenta', rgb: { r: 255, g: 0, b: 255 } },
  { id: 'white', label: 'White', rgb: { r: 255, g: 255, b: 255 } },
  { id: 'cyan', label: 'Cyan', rgb: { r: 0, g: 255, b: 255 } },
  { id: 'orange', label: 'Orange', rgb: { r: 255, g: 128, b: 0 } }
]

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min
  return Math.min(max, Math.max(min, value))
}

/** Clamp a 0..1 motor intensity; non-finite becomes 0. */
export function clampIntensity(value: number): number {
  return clamp(value, INTENSITY_RANGE.min, INTENSITY_RANGE.max)
}

/** Clamp and round one 0..255 RGB channel; non-finite becomes 0. */
export function clampRgbChannel(value: number): number {
  return Math.round(clamp(value, RGB_RANGE.min, RGB_RANGE.max))
}

/** Clamp duration to 1..max ms. */
function clampDurationMs(value: number, max: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1
  return Math.min(max, Math.max(1, Math.round(value)))
}

/**
 * Builds the clamped rumble intent for the chosen target. Only the targeted
 * motor(s) use the slider values; the other motor is sent as 0.
 */
export function rumblePayloadFor(
  target: RumbleTarget,
  left: number,
  right: number,
  durationMs: number
): RumbleSentValues {
  const l = clampIntensity(left)
  const r = clampIntensity(right)
  return {
    left: target === 'left' || target === 'both' ? l : 0,
    right: target === 'right' || target === 'both' ? r : 0,
    durationMs: clampDurationMs(durationMs, RUMBLE_MAX_MS)
  }
}

/** Clamped lightbar intent. */
export function lightPayloadFor(
  r: number,
  g: number,
  b: number,
  durationMs: number
): LightSentValues {
  return {
    r: clampRgbChannel(r),
    g: clampRgbChannel(g),
    b: clampRgbChannel(b),
    durationMs: clampDurationMs(durationMs, LIGHTBAR_MAX_MS)
  }
}

/** Parses a #rgb or #rrggbb hex string; returns null when malformed. */
export function parseHexColour(value: string): { r: number; g: number; b: number } | null {
  const raw = value.trim().replace(/^#/, '')
  const full =
    raw.length === 3
      ? raw
          .split('')
          .map((char) => char + char)
          .join('')
      : raw
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null
  const n = Number.parseInt(full, 16)
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 }
}

export function formatHexColour(r: number, g: number, b: number): string {
  const hex = (v: number): string => clampRgbChannel(v).toString(16).padStart(2, '0')
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/**
 * Rumble outcome. Send failure = Fail; both felt = Pass; neither felt = Fail;
 * anything else (one felt, or unsure) = Check.
 */
export function evaluateRumbleChecks(checks: RumbleChecks, sendFailed: boolean): TestOutcome {
  if (sendFailed) return 'fail'
  if (checks.left === null || checks.right === null) return 'check'
  if (checks.left === 'felt' && checks.right === 'felt') return 'pass'
  if (checks.left === 'not-felt' && checks.right === 'not-felt') return 'fail'
  return 'check'
}

/**
 * Lightbar outcome. Send failure = Fail; both confirmed = Pass; neither = Fail;
 * anything else = Check.
 */
export function evaluateLightChecks(checks: LightChecks, sendFailed: boolean): TestOutcome {
  if (sendFailed) return 'fail'
  if (checks.colourMatched === null || checks.restoredBlue === null) return 'check'
  if (checks.colourMatched && checks.restoredBlue) return 'pass'
  if (!checks.colourMatched && !checks.restoredBlue) return 'fail'
  return 'check'
}

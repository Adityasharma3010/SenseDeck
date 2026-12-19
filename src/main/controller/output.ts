import type { Dualsense } from 'dualsense-ts'
import {
  INTENSITY_RANGE,
  LIGHTBAR_MAX_MS,
  RGB_RANGE,
  RUMBLE_MAX_MS,
  type LightbarParams,
  type OutputResult,
  type RumbleParams
} from '../../shared/output'

/** Default blue restored when a lightbar intent ends or any stop runs. */
const DEFAULT_LIGHTBAR = { r: 0, g: 0, b: 255 } as const

const RUMBLE_KEYS = ['left', 'right', 'durationMs'] as const
const LIGHTBAR_KEYS = ['r', 'g', 'b', 'durationMs'] as const

export interface OutputLink {
  getController(): Dualsense | null
  /** True only while our own report-recency link is live, not just the library handle. */
  isLinkLive(): boolean
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasExactKeys(value: Record<string, unknown>, keys: readonly string[]): boolean {
  const actual = Object.keys(value)
  if (actual.length !== keys.length) return false
  return keys.every((key) => Object.prototype.hasOwnProperty.call(value, key))
}

function readFiniteNumber(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

function readDurationMs(value: unknown, max: number): number | null {
  const numeric = readFiniteNumber(value)
  if (numeric === null || numeric <= 0) return null
  return Math.min(max, Math.max(1, Math.round(numeric)))
}

function parseRumble(payload: unknown): RumbleParams | null {
  if (!isRecord(payload) || !hasExactKeys(payload, RUMBLE_KEYS)) return null
  const left = readFiniteNumber(payload.left)
  const right = readFiniteNumber(payload.right)
  const durationMs = readDurationMs(payload.durationMs, RUMBLE_MAX_MS)
  if (left === null || right === null || durationMs === null) return null
  return {
    left: clamp(left, INTENSITY_RANGE.min, INTENSITY_RANGE.max),
    right: clamp(right, INTENSITY_RANGE.min, INTENSITY_RANGE.max),
    durationMs
  }
}

function parseLightbar(payload: unknown): LightbarParams | null {
  if (!isRecord(payload) || !hasExactKeys(payload, LIGHTBAR_KEYS)) return null
  const r = readFiniteNumber(payload.r)
  const g = readFiniteNumber(payload.g)
  const b = readFiniteNumber(payload.b)
  const durationMs = readDurationMs(payload.durationMs, LIGHTBAR_MAX_MS)
  if (r === null || g === null || b === null || durationMs === null) return null
  return {
    r: Math.round(clamp(r, RGB_RANGE.min, RGB_RANGE.max)),
    g: Math.round(clamp(g, RGB_RANGE.min, RGB_RANGE.max)),
    b: Math.round(clamp(b, RGB_RANGE.min, RGB_RANGE.max)),
    durationMs
  }
}

/**
 * The single owner of Dualsense output calls. Renderer intents are validated,
 * clamped, tied to a timer, and cleared on every stop path.
 */
export class ControllerOutputService {
  private rumbleState: RumbleParams | null = null
  private lightbarState: { r: number; g: number; b: number } | null = null
  private rumbleTimer: ReturnType<typeof setTimeout> | null = null
  private lightbarTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly link: OutputLink) {}

  handleRumble(payload: unknown): OutputResult {
    const params = parseRumble(payload)
    if (!params) return { ok: false, reason: 'invalid-intent' }

    const controller = this.liveController()
    if (!controller) return { ok: false, reason: 'not-connected' }

    this.clearRumbleTimer()
    try {
      controller.left.rumble(params.left)
      controller.right.rumble(params.right)
    } catch (error) {
      console.error('[output] rumble failed', error)
      this.rumbleState = null
      this.zeroAndReleaseRumble(controller)
      return { ok: false, reason: 'error' }
    }

    this.rumbleState = params
    this.rumbleTimer = setTimeout(() => {
      this.rumbleTimer = null
      this.stopRumble()
    }, params.durationMs)
    return { ok: true }
  }

  handleLightbar(payload: unknown): OutputResult {
    const params = parseLightbar(payload)
    if (!params) return { ok: false, reason: 'invalid-intent' }

    const controller = this.liveController()
    if (!controller) return { ok: false, reason: 'not-connected' }

    this.clearLightbarTimer()
    try {
      controller.lightbar.set({ r: params.r, g: params.g, b: params.b })
    } catch (error) {
      console.error('[output] lightbar failed', error)
      this.lightbarState = null
      this.restoreLightbar(controller)
      return { ok: false, reason: 'error' }
    }

    this.lightbarState = { r: params.r, g: params.g, b: params.b }
    this.lightbarTimer = setTimeout(() => {
      this.lightbarTimer = null
      this.stopLightbar()
    }, params.durationMs)
    return { ok: true }
  }

  /**
   * Safety stop: clear timers and reset desired output to zero/blue. Safe when
   * disconnected and safe to call repeatedly; library calls are only state
   * resets when no link exists, so nothing is written to an absent device.
   */
  stopAll(): OutputResult {
    this.clearRumbleTimer()
    this.clearLightbarTimer()
    this.rumbleState = null
    this.lightbarState = null

    const controller = this.link.getController()
    if (!controller) return { ok: true }

    let ok = true
    ok = this.tryCall('rumble zero', () => controller.left.rumble(0)) && ok
    ok = this.tryCall('rumble zero', () => controller.right.rumble(0)) && ok
    ok = this.tryCall('releaseRumble', () => controller.hid.releaseRumble()) && ok
    ok = this.tryCall('lightbar restore', () => controller.lightbar.set(DEFAULT_LIGHTBAR)) && ok
    return ok ? { ok: true } : { ok: false, reason: 'error' }
  }

  private liveController(): Dualsense | null {
    if (!this.link.isLinkLive()) return null
    return this.link.getController()
  }

  private stopRumble(): void {
    this.clearRumbleTimer()
    this.rumbleState = null
    const controller = this.link.getController()
    if (controller) this.zeroAndReleaseRumble(controller)
  }

  private stopLightbar(): void {
    this.clearLightbarTimer()
    this.lightbarState = null
    const controller = this.link.getController()
    if (controller) this.restoreLightbar(controller)
  }

  private zeroAndReleaseRumble(controller: Dualsense): void {
    this.tryCall('rumble zero', () => controller.left.rumble(0))
    this.tryCall('rumble zero', () => controller.right.rumble(0))
    this.tryCall('releaseRumble', () => controller.hid.releaseRumble())
  }

  private restoreLightbar(controller: Dualsense): void {
    this.tryCall('lightbar restore', () => controller.lightbar.set(DEFAULT_LIGHTBAR))
  }

  private tryCall(label: string, call: () => void): boolean {
    try {
      call()
      return true
    } catch (error) {
      console.error(`[output] ${label} failed`, error)
      return false
    }
  }

  private clearRumbleTimer(): void {
    if (this.rumbleTimer !== null) {
      clearTimeout(this.rumbleTimer)
      this.rumbleTimer = null
    }
  }

  private clearLightbarTimer(): void {
    if (this.lightbarTimer !== null) {
      clearTimeout(this.lightbarTimer)
      this.lightbarTimer = null
    }
  }
}

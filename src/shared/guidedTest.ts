import type { InputReportMode, Transport } from './controller'

/** How a guided test step ended. */
export type TestOutcome =
  | 'pass'
  | 'check'
  | 'fail'
  | 'skipped'
  | 'unavailable-bluetooth'

export const TEST_STEP_IDS = [
  'buttons',
  'stick-range',
  'stick-drift',
  'triggers',
  'touchpad',
  'gyro',
  'rumble',
  'lights',
  'bluetooth-check'
] as const

export type TestStepId = (typeof TEST_STEP_IDS)[number]

export type TestRuleId =
  | 'buttons'
  | 'stick-range'
  | 'stick-drift'
  | 'triggers'
  | 'touchpad'
  | 'gyro'
  | 'rumble'
  | 'lights'
  | 'bluetooth-check'

export type TestEvidence = 'measured' | 'user-confirmed'

/** The controller's side: measured inputs, or the user's observation for outputs. */
export interface HardwareResult {
  /** Input tests are measured; output tests are confirmed by the user. */
  evidence: TestEvidence
  /**
   * True = met the pass rule / effect observed; false = not met / not observed;
   * null = incomplete or unsure.
   */
  ok: boolean | null
}

/** The app's own side: data reached the step, or output was sent and cleaned up. */
export interface AppResult {
  /** Overall software path succeeded for this step. */
  ok: boolean
  /** Input tests: snapshot data delivered. Null when not applicable. */
  dataDelivered: boolean | null
  /** Output tests: intent accepted and sent. Null when not applicable. */
  commandSent: boolean | null
  /** Output tests: output stopped/restored afterwards. Null when not applicable. */
  restoreOk: boolean | null
  /** Optional short diagnostic (e.g. an IPC error). */
  note?: string
}

export type TestMeasuredValue = number | boolean | null
export type TestMeasuredValues = Record<string, TestMeasuredValue>

export interface TestStepResult {
  stepId: TestStepId
  ruleId: TestRuleId
  outcome: TestOutcome
  hardware: HardwareResult
  app: AppResult
  /** Measured quantities, or recorded per-item user confirmations for output tests. */
  measured: TestMeasuredValues
  /** Transport the step ran on; null if it never ran. */
  transport: Transport | null
  /** Input report mode at run time; null when disconnected or unknown. */
  reportMode: InputReportMode | null
  /** True when disconnect, blur or a transport change cut the step short. */
  interrupted: boolean
  /** Epoch ms when the result was recorded. */
  timestamp: number
  /** True when full-scan mode recorded this input step automatically. */
  autoRecorded?: boolean
}

/**
 * Acceptance thresholds. Pass and Check levels are kept separate so the UI can
 * render them beside live measurements. Below Check is Fail.
 */

/** Normalised raw stick units (1 = full deflection); maximum radial magnitude at rest. */
export const STICK_DRIFT_THRESHOLDS = {
  pass: { maxMagnitude: 0.05 },
  check: { maxMagnitude: 0.10 }
} as const

/** Maximum raw |axis| reached in each of the up, down, left and right directions. */
export const STICK_RANGE_THRESHOLDS = {
  pass: { minAxis: 0.90 },
  check: { minAxis: 0.80 }
} as const

/** Trigger pull 0..1: peak while pulled, and final value after release. */
export const TRIGGER_RANGE_THRESHOLDS = {
  pass: { peakMin: 0.95, endMax: 0.05 },
  check: { peakMin: 0.85, endMax: 0.10 }
} as const

/** Touchpad coordinates -1..1; span is max - min on each axis. Check = any contact. */
export const TOUCHPAD_SPAN_THRESHOLDS = {
  pass: { xSpanMin: 0.50, ySpanMin: 0.50 },
  check: { anyContact: true }
} as const

/** Normalised calibrated gyro per axis (1.0 = 2000 deg/s; 0.10 = 200 deg/s). */
export const GYRO_THRESHOLDS = {
  pass: { axisPeakMin: 0.10 },
  check: { axisPeakMin: 0.05 }
} as const

/** Radians; range of gravity-referenced tiltPitch/tiltRoll (0.12 rad is about 6.9 deg). */
export const TILT_RANGE_THRESHOLDS = {
  pass: { rangeMin: 0.12 },
  check: { rangeMin: 0.06 }
} as const

/**
 * Controls absent when Bluetooth is in limited 0x01 report mode. Only the
 * listed items are marked unavailable; the rest of that step stays required.
 */
export const BLUETOOTH_LIMITED_BY_STEP = {
  buttons: ['mute'],
  touchpad: ['touchpad-surface'],
  gyro: ['motion']
} as const

export type BluetoothLimitedStepId = keyof typeof BLUETOOTH_LIMITED_BY_STEP

/** Single UI label for excluded controls; never counted as a failure. */
export const BLUETOOTH_LIMITED_LABEL = 'Not available over Bluetooth'

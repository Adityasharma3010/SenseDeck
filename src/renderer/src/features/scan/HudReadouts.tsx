import { memo, useEffect, useState } from 'react'
import {
  BLUETOOTH_LIMITED_LABEL,
  GYRO_THRESHOLDS,
  STICK_DRIFT_THRESHOLDS,
  STICK_RANGE_THRESHOLDS,
  TILT_RANGE_THRESHOLDS,
  TOUCHPAD_SPAN_THRESHOLDS,
  TRIGGER_RANGE_THRESHOLDS
} from '../../../../shared/guidedTest'
import {
  STICK_DIRECTIONS,
  STICK_DRIFT_SAMPLE_MS,
  type ButtonCheck,
  type StickDirection
} from './measurements'
import type { GuidedLiveView } from './guidedStepLogic'
import { describeBluetoothDisconnect } from './bluetoothCheck'
import { getTiltBaseline, subscribeTiltBaseline } from '../input/useControllerTilt'

type BluetoothLive = NonNullable<GuidedLiveView['bluetooth']>

const TILT_HUD_MAX_RAD = Math.PI / 2

function formatTilt(value: number): string {
  if (!Number.isFinite(value)) return '--'
  const shown = Math.abs(value) < 0.005 ? 0 : value
  return `${shown > 0 ? '+' : ''}${shown.toFixed(2)} rad`
}

function touchPct(value: number): number {
  const clamped = Number.isFinite(value) ? Math.min(1, Math.max(-1, value)) : 0
  return (clamped + 1) * 50
}

function TiltReadout({
  label,
  value,
  available
}: {
  label: string
  value: number
  available: boolean
}) {
  const clamped =
    available && Number.isFinite(value)
      ? Math.min(TILT_HUD_MAX_RAD, Math.max(-TILT_HUD_MAX_RAD, value))
      : 0
  const pct = (clamped / TILT_HUD_MAX_RAD + 1) * 50
  return (
    <div className="bt-tilt" data-available={available}>
      <span className="bt-tilt-label">{label}</span>
      <strong className="bt-tilt-value">{available ? formatTilt(value) : '--'}</strong>
      <div className="bt-tilt-track" aria-hidden="true">
        <span className="bt-tilt-center" />
        {available && <span className="bt-tilt-dot" style={{ left: `${pct}%` }} />}
      </div>
    </div>
  )
}

function useTiltBaseline(): { pitch: number; roll: number } {
  const [baseline, setBaseline] = useState(() => {
    const current = getTiltBaseline()
    return { pitch: current.pitch, roll: current.roll }
  })
  useEffect(() => {
    const update = (): void => {
      const current = getTiltBaseline()
      setBaseline((prev) =>
        prev.pitch === current.pitch && prev.roll === current.roll
          ? prev
          : { pitch: current.pitch, roll: current.roll }
      )
    }
    return subscribeTiltBaseline(update)
  }, [])
  return baseline
}

function BluetoothTouchpadHud({ bluetooth }: { bluetooth: BluetoothLive }) {
  return (
    <div className="bt-touchpad">
      <span className="bt-touchpad-label">Touchpad</span>
      <div className="bt-touchpad-surface" aria-hidden="true">
        {bluetooth.touchPoints.map((point, index) =>
          point.active ? (
            <span
              key={index}
              className="bt-touchpad-dot"
              style={{ left: `${touchPct(point.x)}%`, top: `${touchPct(point.y)}%` }}
            />
          ) : null
        )}
      </div>
    </div>
  )
}

const OUTCOME_TEXT: Record<string, string> = {
  pass: 'Pass',
  check: 'Check',
  fail: 'Fail',
  skipped: 'Skipped',
  'unavailable-bluetooth': BLUETOOTH_LIMITED_LABEL
}

function formatPeak(value: number): string {
  return (Math.abs(value) < 0.005 ? 0 : value).toFixed(2)
}

function formatMagnitude(value: number): string {
  return value.toFixed(3)
}

function rangeClass(peak: number): string {
  if (peak >= STICK_RANGE_THRESHOLDS.pass.minAxis) return 'is-pass'
  if (peak >= STICK_RANGE_THRESHOLDS.check.minAxis) return 'is-check'
  return 'is-fail'
}

function driftClass(value: number): string {
  if (value <= STICK_DRIFT_THRESHOLDS.pass.maxMagnitude) return 'is-pass'
  if (value <= STICK_DRIFT_THRESHOLDS.check.maxMagnitude) return 'is-check'
  return 'is-fail'
}

function directionLabel(direction: StickDirection): string {
  return direction.charAt(0).toUpperCase() + direction.slice(1)
}

function outcomeText(outcome: string | null | undefined): string {
  if (!outcome) return 'detecting…'
  return OUTCOME_TEXT[outcome] ?? outcome
}

function outcomeClass(level: number, passMin: number, checkMin: number): string {
  if (level >= passMin) return 'is-pass'
  if (level >= checkMin) return 'is-check'
  return 'is-fail'
}

function tiltClass(range: number): string {
  if (range >= TILT_RANGE_THRESHOLDS.pass.rangeMin) return 'is-pass'
  if (range >= TILT_RANGE_THRESHOLDS.check.rangeMin) return 'is-check'
  return 'is-fail'
}

function triggerClass(peak: number, end: number | null): string {
  if (end === null) return 'is-pending'
  if (
    peak >= TRIGGER_RANGE_THRESHOLDS.pass.peakMin &&
    end <= TRIGGER_RANGE_THRESHOLDS.pass.endMax
  ) {
    return 'is-pass'
  }
  if (
    peak >= TRIGGER_RANGE_THRESHOLDS.check.peakMin &&
    end <= TRIGGER_RANGE_THRESHOLDS.check.endMax
  ) {
    return 'is-check'
  }
  return 'is-fail'
}

const BUTTON_LEFT_KEYS = new Set(['l1', 'l3', 'create', 'dpadUp', 'dpadDown', 'dpadLeft', 'dpadRight'])
const BUTTON_CENTER_KEYS = new Set(['touchpad', 'ps', 'mute'])

function buttonSlot(key: string): 'tl' | 'tc' | 'tr' {
  if (BUTTON_LEFT_KEYS.has(key)) return 'tl'
  if (BUTTON_CENTER_KEYS.has(key)) return 'tc'
  return 'tr'
}

function ButtonChip({ check }: { check: ButtonCheck }) {
  return (
    <div className="button-chip" data-status={check.status}>
      <span className="button-chip-dot" aria-hidden="true" />
      <span>{check.label}</span>
      <span className="button-chip-status">
        {check.status === 'unavailable'
          ? BLUETOOTH_LIMITED_LABEL
          : check.status === 'detecting'
            ? 'detecting…'
            : check.status === 'done'
              ? 'Seen'
              : check.status === 'pressed'
                ? 'Release'
                : '—'}
      </span>
    </div>
  )
}

export const HudReadouts = memo(function HudReadouts({ live }: { live: GuidedLiveView }) {
  const tiltBaseline = useTiltBaseline()
  const btTilt = live.bluetooth?.tilt
  const btPitch = btTilt ? btTilt.pitch - tiltBaseline.pitch : 0
  const btRoll = btTilt ? btTilt.roll - tiltBaseline.roll : 0
  const requiredCount = live.buttons?.required ?? 0
  const doneCount = live.buttons?.done ?? 0
  const requiredSum = live.buttons
    ? live.buttons.checks.filter((check) => check.status === 'pressed').length + doneCount
    : 0
  const progress =
    live.stepId === 'buttons'
      ? requiredCount === 0
        ? 0
        : Math.min(100, Math.round((requiredSum / requiredCount) * 100))
      : live.stepId === 'stick-range'
        ? Math.round(
            ((live.range?.directions.filter((entry) => entry.outcome !== 'fail').length ?? 0) /
              8) *
              100
          )
        : live.stepId === 'stick-drift'
          ? Math.min(100, Math.round(((live.drift?.elapsedMs ?? 0) / STICK_DRIFT_SAMPLE_MS) * 100))
          : live.stepId === 'triggers'
            ? (live.triggers?.l2.released ? 50 : 0) + (live.triggers?.r2.released ? 50 : 0)
            : live.stepId === 'touchpad'
              ? Math.min(
                  100,
                  Math.round(
                    ((live.touchpad?.xSpan ?? 0) / (TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin * 2) +
                      (live.touchpad?.ySpan ?? 0) / (TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin * 2)) *
                      50
                  )
                )
              : live.stepId === 'gyro'
                ? Math.min(
                    100,
                    Math.round(
                      (Math.min(
                        (live.gyro?.gyroPeak.x ?? 0) / GYRO_THRESHOLDS.pass.axisPeakMin,
                        (live.gyro?.gyroPeak.y ?? 0) / GYRO_THRESHOLDS.pass.axisPeakMin,
                        (live.gyro?.gyroPeak.z ?? 0) / GYRO_THRESHOLDS.pass.axisPeakMin,
                        (live.gyro?.pitchRange ?? 0) / TILT_RANGE_THRESHOLDS.pass.rangeMin,
                        (live.gyro?.rollRange ?? 0) / TILT_RANGE_THRESHOLDS.pass.rangeMin
                      ) *
                        100) /
                        5
                    )
                  )
                : 0

  const rumble = live.outputs?.rumble
  const light = live.outputs?.light

  return (
    <div className="hud-overlay" aria-live="polite">
      <div className="step-progress hud-progress" aria-hidden="true">
        <span style={{ width: `${progress}%` }} />
      </div>

      {live.stepId === 'buttons' && live.buttons && (
        <>
          {(['tl', 'tc', 'tr'] as const).map((slot) => (
            <div key={slot} className="hud-slot" data-slot={slot}>
              <div className="button-grid">
                {live.buttons!.checks
                  .filter((check) => buttonSlot(check.key) === slot)
                  .map((check) => (
                    <ButtonChip key={check.key} check={check} />
                  ))}
              </div>
            </div>
          ))}
        </>
      )}

      {live.stepId === 'stick-range' && live.range && (
        <>
          {(['left', 'right'] as const).map((side) => (
            <div
              key={side}
              className="hud-slot"
              data-slot={side === 'left' ? 'bl' : 'br'}
            >
              <div className="stick-table">
                <h3>Stick {side === 'left' ? 'L' : 'R'}</h3>
                <div className="stick-table-grid">
                  {STICK_DIRECTIONS.map((direction) => {
                    const entry = live.range!.directions.find(
                      (item) => item.side === side && item.direction === direction
                    )
                    const peak = entry?.peak ?? 0
                    return (
                      <div
                        key={direction}
                        className={`stick-cell ${rangeClass(peak)}`}
                        data-outcome={entry?.outcome ?? 'fail'}
                      >
                        <span className="stick-cell-name">{directionLabel(direction)}</span>
                        <span className="stick-cell-val">{formatPeak(peak)}</span>
                      </div>
                    )
                  })}
                </div>
              </div>
            </div>
          ))}
        </>
      )}

      {live.stepId === 'stick-drift' && live.drift && (
        <>
          <div className="hud-slot" data-slot="bl">
            <div className={`drift-value ${driftClass(live.drift.maxima.left)}`}>
              <span>Stick L max</span>
              <strong>{formatMagnitude(live.drift.maxima.left)}</strong>
              <em>{live.drift.leftOutcome}</em>
            </div>
          </div>
          <div className="hud-slot" data-slot="br">
            <div className={`drift-value ${driftClass(live.drift.maxima.right)}`}>
              <span>Stick R max</span>
              <strong>{formatMagnitude(live.drift.maxima.right)}</strong>
              <em>{live.drift.rightOutcome}</em>
            </div>
          </div>
          <div className="hud-slot" data-slot="bc">
            <p className="drift-note">
              {live.drift.restarted && live.drift.sampling
                ? 'Movement detected — sample restarted'
                : live.complete || live.phase === 'recorded'
                  ? 'Sample complete'
                  : live.drift.sampling
                    ? `Sampling at rest… ${((live.drift.elapsedMs ?? 0) / 1000).toFixed(1)} s`
                    : 'Not sampling'}
            </p>
          </div>
        </>
      )}

      {live.stepId === 'triggers' && live.triggers && (
        <>
          {(['l2', 'r2'] as const).map((side) => {
            const entry = live.triggers![side]
            const pct = Math.round(entry.current * 100)
            return (
              <div
                key={side}
                className="hud-slot"
                data-slot={side === 'l2' ? 'tl' : 'tr'}
              >
                <div className="stick-table">
                  <h3>{side.toUpperCase()}</h3>
                  <div
                    className={`drift-value trigger-value ${triggerClass(entry.peak, entry.end)}`}
                    data-state={entry.state}
                  >
                    <span>Current</span>
                    <strong>{pct}%</strong>
                    <div className="trigger-bar" aria-hidden="true">
                      <span style={{ width: `${pct}%` }} />
                    </div>
                    <span>Peak {entry.peak.toFixed(2)}</span>
                    <em>{entry.state}</em>
                  </div>
                </div>
              </div>
            )
          })}
        </>
      )}

      {live.stepId === 'touchpad' && live.touchpad && (
        <div className="hud-slot" data-slot="tc">
          <div className="touchpad-panel">
            <div className="drift-values">
              <div
                className={`drift-value ${outcomeClass(
                  live.touchpad.xSpan,
                  TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin,
                  TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin
                )}`}
              >
                <span>X span</span>
                <strong>{formatMagnitude(live.touchpad.xSpan)}</strong>
                <em>Pass ≥ {TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin.toFixed(2)}</em>
              </div>
              <div
                className={`drift-value ${outcomeClass(
                  live.touchpad.ySpan,
                  TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin,
                  TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin
                )}`}
              >
                <span>Y span</span>
                <strong>{formatMagnitude(live.touchpad.ySpan)}</strong>
                <em>Pass ≥ {TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin.toFixed(2)}</em>
              </div>
            </div>
            <p className="drift-note">
              {live.touchpad.outcome === 'unavailable-bluetooth'
                ? `${BLUETOOTH_LIMITED_LABEL} (report mode limited 0x01)`
                : live.touchpad.outcome === null
                  ? 'Report mode detecting…'
                  : live.touchpad.seen
                    ? `Contact seen${live.touchpad.twoFingers ? ' · two fingers seen (info only)' : ''}`
                    : 'No contact yet'}
            </p>
          </div>
        </div>
      )}

      {live.stepId === 'gyro' && live.gyro && (
        <>
          <div className="hud-slot" data-slot="ml">
            <div className="drift-values">
              {(['x', 'y', 'z'] as const).map((axis) => {
                const peak = live.gyro!.gyroPeak[axis]
                return (
                  <div
                    key={axis}
                    className={`drift-value ${outcomeClass(
                      peak,
                      GYRO_THRESHOLDS.pass.axisPeakMin,
                      GYRO_THRESHOLDS.check.axisPeakMin
                    )}`}
                  >
                    <span>Gyro {axis.toUpperCase()}</span>
                    <strong>{formatMagnitude(peak)}</strong>
                    <em>Pass ≥ {GYRO_THRESHOLDS.pass.axisPeakMin.toFixed(2)}</em>
                  </div>
                )
              })}
            </div>
          </div>
          <div className="hud-slot" data-slot="mr">
            <div className="drift-values">
              <div className={`drift-value ${tiltClass(live.gyro.pitchRange)}`}>
                <span>Tilt pitch range</span>
                <strong>{formatMagnitude(live.gyro.pitchRange)}</strong>
                <em>Pass ≥ {TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad</em>
              </div>
              <div className={`drift-value ${tiltClass(live.gyro.rollRange)}`}>
                <span>Tilt roll range</span>
                <strong>{formatMagnitude(live.gyro.rollRange)}</strong>
                <em>Pass ≥ {TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad</em>
              </div>
            </div>
          </div>
          <div className="hud-slot" data-slot="tc">
            <p className="drift-note">
              {live.gyro.outcome === 'unavailable-bluetooth'
                ? `${BLUETOOTH_LIMITED_LABEL} (report mode limited 0x01)`
                : live.gyro.outcome === null
                  ? 'Report mode detecting…'
                  : !live.gyro.motionAvailable
                    ? 'No motion data delivered'
                    : `Outcome: ${outcomeText(live.gyro.outcome)}`}
            </p>
          </div>
        </>
      )}

      {live.stepId === 'rumble' && rumble && (
        <>
          <div className="hud-slot" data-slot="bl">
            <div className="drift-value">
              <span>Left motor</span>
              <strong>{rumble.last ? `${Math.round(rumble.last.left * 100)}%` : '—'}</strong>
              <em>sent {rumble.leftSends}</em>
            </div>
          </div>
          <div className="hud-slot" data-slot="br">
            <div className="drift-value">
              <span>Right motor</span>
              <strong>{rumble.last ? `${Math.round(rumble.last.right * 100)}%` : '—'}</strong>
              <em>sent {rumble.rightSends}</em>
            </div>
          </div>
          <div className="hud-slot" data-slot="tc">
            <div className="drift-value">
              <span>Last sent</span>
              <strong>
                {rumble.last
                  ? `L ${Math.round(rumble.last.left * 100)}% · R ${Math.round(rumble.last.right * 100)}%`
                  : '—'}
              </strong>
              <em>{rumble.last ? `${rumble.last.durationMs} ms` : 'no send yet'}</em>
            </div>
          </div>
          <div className="hud-slot" data-slot="bc">
            <p className="drift-note">Send count: {rumble.sendCount}</p>
          </div>
        </>
      )}

      {live.stepId === 'lights' && light && (
        <>
          <div className="hud-slot" data-slot="tc">
            <div className="drift-value">
              <span>Last colour</span>
              <strong>
                {light.last ? `rgb(${light.last.r}, ${light.last.g}, ${light.last.b})` : '—'}
              </strong>
              <em>{light.last ? `${light.last.durationMs} ms` : 'no send yet'}</em>
            </div>
          </div>
          <div className="hud-slot" data-slot="tr">
            <div className="drift-value">
              <span>Restore to blue</span>
              <strong>
                {live.outputs?.restoreOk === null
                  ? 'pending'
                  : live.outputs?.restoreOk
                    ? 'sent'
                    : 'failed'}
              </strong>
              <em>send count {light.sendCount}</em>
            </div>
          </div>
        </>
      )}

      {live.stepId === 'bluetooth-check' && live.bluetooth && (
        <>
          {(
            [
              ['tl', 'buttons', 'Buttons', live.bluetooth.streaming.buttons],
              ['tc', 'touchpadSurface', 'Touchpad surface', live.bluetooth.streaming.touchpadSurface],
              ['tr', 'motion', 'Motion', live.bluetooth.streaming.motion]
            ] as const
          ).map(([slot, key, label, seen]) => (
            <div key={key} className="hud-slot" data-slot={slot}>
              <div
                className={`drift-value ${seen ? 'is-pass' : ''}`}
                data-state={seen ? 'seen' : 'waiting'}
              >
                <span>{label}</span>
                <strong>{seen ? 'Seen' : 'Waiting'}</strong>
              </div>
            </div>
          ))}
          <div className="hud-slot" data-slot="ml">
            <TiltReadout
              label="Tilt pitch"
              value={btPitch}
              available={live.bluetooth.tilt.available}
            />
          </div>
          <div className="hud-slot" data-slot="mr">
            <TiltReadout
              label="Tilt roll"
              value={btRoll}
              available={live.bluetooth.tilt.available}
            />
          </div>
          <div className="hud-slot" data-slot="bc">
            <BluetoothTouchpadHud bluetooth={live.bluetooth} />
          </div>
          <div className="hud-slot" data-slot="bl">
            <p
              className="drift-note bt-disconnect-note"
              data-observed={live.bluetooth.disconnect.observed ? 'true' : 'false'}
            >
              {describeBluetoothDisconnect(live.bluetooth.disconnect)}
            </p>
          </div>
        </>
      )}
    </div>
  )
})


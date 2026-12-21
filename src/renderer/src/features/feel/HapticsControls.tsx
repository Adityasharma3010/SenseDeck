import { memo, useEffect, useRef } from 'react'
import {
  RUMBLE_MAX_MS,
  RUMBLE_PATTERNS,
  type RumblePatternId,
  type TriggerSide
} from '../../../../shared/output'
import { BUILT_IN_RUMBLE_PRESETS } from './presets'
import type { FeelOutput, HapticValues } from './useFeelOutput'

const DURATION_OPTIONS: readonly number[] = [500, 1000, 2000, 5000].filter(
  (ms) => ms <= RUMBLE_MAX_MS
)

const DEFAULT_VALUES: HapticValues = { left: 0.5, right: 0.5, durationMs: 1000 }

const PATTERN_IDS = Object.keys(RUMBLE_PATTERNS) as RumblePatternId[]

export const HapticsControls = memo(function HapticsControls({ output }: { output: FeelOutput }) {
  const leftRef = useRef<HTMLInputElement | null>(null)
  const rightRef = useRef<HTMLInputElement | null>(null)
  const durationRef = useRef<HTMLSelectElement | null>(null)
  const leftPctRef = useRef<HTMLSpanElement | null>(null)
  const rightPctRef = useRef<HTMLSpanElement | null>(null)

  // Sliders write straight to the hook's refs and update their % spans via
  // refs; nothing is sent until Play or a pattern button is pressed. A rumble
  // preset bumps hapticSyncRev and we sync inputs + readouts from the refs.
  useEffect(() => {
    const values = output.readHaptics()
    if (leftRef.current) leftRef.current.value = String(Math.round(values.left * 100))
    if (rightRef.current) rightRef.current.value = String(Math.round(values.right * 100))
    if (durationRef.current) durationRef.current.value = String(values.durationMs)
    if (leftPctRef.current) leftPctRef.current.textContent = `${Math.round(values.left * 100)}%`
    if (rightPctRef.current) rightPctRef.current.textContent = `${Math.round(values.right * 100)}%`
  }, [output.hapticSyncRev, output.readHaptics])

  const onIntensity = (side: TriggerSide, input: HTMLInputElement): void => {
    const pct = Math.round(Math.min(100, Math.max(0, Number(input.value))))
    output.writeHapticIntensity(side, pct / 100)
    const readout = side === 'left' ? leftPctRef.current : rightPctRef.current
    if (readout) readout.textContent = `${pct}%`
  }

  const onDuration = (select: HTMLSelectElement): void => {
    output.setHapticDuration(Number(select.value))
  }

  const { connected, haptics, hapticError } = output

  return (
    <section className="feel-haptics" aria-label="Haptics controls">
      <div className="feel-haptics-head">
        <span className="feel-haptics-title">Haptics</span>
        {haptics && (
          <span className="feel-haptics-playing" role="status">
            Playing · {haptics.playing}
          </span>
        )}
      </div>

      <label className="feel-slider feel-haptic-slider">
        <span className="feel-slider-label">Left</span>
        <input
          ref={leftRef}
          type="range"
          min={0}
          max={100}
          step={1}
          defaultValue={Math.round(DEFAULT_VALUES.left * 100)}
          onChange={(event) => onIntensity('left', event.currentTarget)}
        />
        <span className="feel-slider-val" ref={leftPctRef}>
          50%
        </span>
      </label>

      <label className="feel-slider feel-haptic-slider">
        <span className="feel-slider-label">Right</span>
        <input
          ref={rightRef}
          type="range"
          min={0}
          max={100}
          step={1}
          defaultValue={Math.round(DEFAULT_VALUES.right * 100)}
          onChange={(event) => onIntensity('right', event.currentTarget)}
        />
        <span className="feel-slider-val" ref={rightPctRef}>
          50%
        </span>
      </label>

      <div className="feel-haptics-row">
        <label className="feel-haptics-field">
          <span>Duration</span>
          <select
            ref={durationRef}
            className="feel-select"
            defaultValue={DEFAULT_VALUES.durationMs}
            onChange={(event) => onDuration(event.currentTarget)}
          >
            {DURATION_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {ms} ms
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="scan-action scan-action--primary scan-action--small"
          disabled={!connected}
          onClick={output.playRumble}
        >
          Play
        </button>
      </div>

      <div className="feel-haptics-row">
        {PATTERN_IDS.map((id) => (
          <button
            key={id}
            type="button"
            className="scan-action scan-action--small"
            disabled={!connected}
            onClick={() => output.playPattern(id)}
          >
            {RUMBLE_PATTERNS[id].label}
          </button>
        ))}
        <button
          type="button"
          className="scan-action scan-action--small feel-haptics-stop"
          onClick={output.stopRumble}
        >
          Stop
        </button>
      </div>

      <div className="feel-haptics-row feel-haptics-presets">
        <span className="feel-haptics-presets-label">Rumble presets</span>
        {BUILT_IN_RUMBLE_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="scan-action scan-action--small"
            onClick={() =>
              output.loadHaptics({
                left: preset.left,
                right: preset.right,
                durationMs: preset.durationMs
              })
            }
          >
            {preset.name}
          </button>
        ))}
      </div>

      <p className="feel-sent" data-active={haptics ? 'true' : 'false'}>
        {haptics ? (
          <>
            <span className="feel-sent-key">Sent</span> {haptics.text}
          </>
        ) : hapticError ? (
          <>
            <span className="feel-sent-key">Not applied</span> {hapticError}
          </>
        ) : (
          <>
            <span className="feel-sent-key">Sent</span> —
          </>
        )}
      </p>
    </section>
  )
})

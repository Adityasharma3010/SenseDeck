import { memo, useCallback, useEffect, useRef } from 'react'
import type { TriggerEffectMode, TriggerSide } from '../../../../shared/output'
import {
  MODE_DEFAULTS,
  MODE_FIELDS,
  MODE_LABEL,
  TRIGGER_MODES,
  formatFieldValue,
  type FieldKey,
  type FieldSpec,
  type FieldValues
} from './triggerConfig'
import type { FeelOutput, SentReadout } from './useFeelOutput'

const SIDE_LABEL: Record<TriggerSide, string> = { left: 'L2', right: 'R2' }

function SideGroup({
  side,
  mode,
  sent,
  connected,
  syncRev,
  readValues,
  onMode,
  onValue,
  onApply,
  onReset
}: {
  side: TriggerSide
  mode: TriggerEffectMode
  sent: SentReadout | null
  connected: boolean
  syncRev: number
  readValues: (side: TriggerSide) => FieldValues
  onMode: (side: TriggerSide, mode: TriggerEffectMode) => void
  onValue: (side: TriggerSide, key: FieldKey, value: number) => void
  onApply: (side: TriggerSide) => void
  onReset: (side: TriggerSide) => void
}) {
  const fields = MODE_FIELDS[mode]
  const defaults = MODE_DEFAULTS[mode]
  const pctRefs = useRef<Partial<Record<FieldKey, HTMLSpanElement | null>>>({})
  const inputRefs = useRef<Partial<Record<FieldKey, HTMLInputElement | null>>>({})

  // Sync slider positions and readout numbers from the ref values on mode
  // change or preset load (syncRev), including when the mode is unchanged.
  useEffect(() => {
    const values = readValues(side)
    for (const field of fields) {
      const value = values[field.key] ?? defaults[field.key] ?? field.min
      const input = inputRefs.current[field.key]
      if (input && Number(input.value) !== value) input.value = String(value)
      const readout = pctRefs.current[field.key]
      if (readout) readout.textContent = formatFieldValue(field.kind, value)
    }
  }, [fields, defaults, readValues, side, syncRev, mode])

  const onInput = useCallback(
    (field: FieldSpec, input: HTMLInputElement): void => {
      const value = Number(input.value)
      onValue(side, field.key, value)
      const readout = pctRefs.current[field.key]
      if (readout) readout.textContent = formatFieldValue(field.kind, value)
    },
    [onValue, side]
  )

  return (
    <div className="feel-group" data-side={side}>
      <div className="feel-group-head">
        <span className="feel-group-label">{SIDE_LABEL[side]}</span>
        <select
          className="feel-select"
          aria-label={`${SIDE_LABEL[side]} trigger mode`}
          value={mode}
          onChange={(event) => onMode(side, event.currentTarget.value as TriggerEffectMode)}
        >
          {TRIGGER_MODES.map((option) => (
            <option key={option} value={option}>
              {MODE_LABEL[option]}
            </option>
          ))}
        </select>
        <div className="feel-group-actions">
          <button
            type="button"
            className="scan-action scan-action--primary scan-action--small"
            disabled={!connected}
            onClick={() => onApply(side)}
          >
            Apply
          </button>
          <button
            type="button"
            className="scan-action scan-action--small"
            onClick={() => onReset(side)}
          >
            Reset
          </button>
        </div>
      </div>

      {fields.length > 0 && (
        <div className="feel-fields" key={`${side}-${mode}`}>
          {fields.map((field) => (
            <label className="feel-slider" key={field.key}>
              <span className="feel-slider-label">{field.label}</span>
              <input
                type="range"
                min={field.min}
                max={field.max}
                step={field.step}
                defaultValue={defaults[field.key] ?? field.min}
                ref={(element) => {
                  inputRefs.current[field.key] = element
                }}
                onChange={(event) => onInput(field, event.currentTarget)}
              />
              <span
                className="feel-slider-val"
                ref={(element) => {
                  pctRefs.current[field.key] = element
                }}
              >
                {formatFieldValue(field.kind, defaults[field.key] ?? field.min)}
              </span>
            </label>
          ))}
        </div>
      )}

      <p className="feel-sent" data-active={sent ? 'true' : 'false'}>
        {sent ? (
          sent.failed ? (
            <>
              <span className="feel-sent-key">Not applied</span> {sent.failed}
            </>
          ) : (
            <>
              <span className="feel-sent-key">Sent</span> {sent.text}
            </>
          )
        ) : (
          <>
            <span className="feel-sent-key">Sent</span> —
          </>
        )}
      </p>
    </div>
  )
}

export const TriggerControls = memo(function TriggerControls({ output }: { output: FeelOutput }) {
  return (
    <div className="feel-bar-inner">
      <div className="feel-groups">
        <SideGroup
          side="left"
          mode={output.modes.left}
          sent={output.sent.left}
          connected={output.connected}
          syncRev={output.syncRev}
          readValues={output.readValues}
          onMode={output.setMode}
          onValue={output.writeValue}
          onApply={output.apply}
          onReset={output.reset}
        />
        <SideGroup
          side="right"
          mode={output.modes.right}
          sent={output.sent.right}
          connected={output.connected}
          syncRev={output.syncRev}
          readValues={output.readValues}
          onMode={output.setMode}
          onValue={output.writeValue}
          onApply={output.apply}
          onReset={output.reset}
        />
      </div>
      <div className="feel-global-actions">
        <button type="button" className="scan-action scan-action--small" onClick={output.resetBoth}>
          Reset both
        </button>
        <button type="button" className="scan-action scan-action--small" onClick={output.stopAll}>
          Stop all
        </button>
      </div>
    </div>
  )
})

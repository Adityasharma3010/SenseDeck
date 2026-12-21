import { memo, useState } from 'react'
import {
  BUILT_IN_PRESETS,
  addSessionPreset,
  getSessionPresets,
  nextSessionPresetName,
  type FeelPreset
} from './presets'
import type { FeelOutput } from './useFeelOutput'

export const PresetBar = memo(function PresetBar({ output }: { output: FeelOutput }) {
  const [sessionPresets, setSessionPresets] = useState<readonly FeelPreset[]>(() =>
    getSessionPresets()
  )

  const onLoad = (preset: FeelPreset): void => {
    // Fills controls only; never sends/plays, never touches sent readouts.
    output.loadPreset(preset.left, preset.right)
    if (preset.rumble) output.loadHaptics(preset.rumble)
  }

  const onSave = (): void => {
    const name = nextSessionPresetName()
    const left = { mode: output.modes.left, values: output.readValues('left') }
    const right = { mode: output.modes.right, values: output.readValues('right') }
    const rumble = output.readHaptics()
    setSessionPresets(addSessionPreset(name, left, right, rumble))
  }

  return (
    <section className="hangar-panel feel-presets" aria-label="Feel presets">
      <div className="feel-presets-row">
        <span className="feel-presets-label">Presets</span>
        {BUILT_IN_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="scan-action scan-action--small"
            onClick={() => onLoad(preset)}
          >
            {preset.name}
          </button>
        ))}
      </div>
      <div className="feel-presets-row feel-presets-row--session">
        <span className="feel-presets-label">Session only</span>
        {sessionPresets.length === 0 ? (
          <span className="feel-presets-empty">None saved</span>
        ) : (
          sessionPresets.map((preset) => (
            <button
              key={preset.id}
              type="button"
              className="scan-action scan-action--small"
              onClick={() => onLoad(preset)}
            >
              {preset.name}
            </button>
          ))
        )}
        <button
          type="button"
          className="scan-action scan-action--small feel-presets-save"
          onClick={onSave}
        >
          Save current
        </button>
      </div>
    </section>
  )
})

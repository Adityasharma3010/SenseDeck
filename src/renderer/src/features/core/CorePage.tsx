import type { KeyboardEvent } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import {
  ART_ENTRIES,
  ART_GROUPS,
  artIdForColorName,
  resolveArt
} from '../../lib/controllerArt'
import {
  useControllerArtChoice,
  type ControllerArtChoice
} from '../../lib/bodyColorPreference'
import { useSoundSettings } from '../../lib/soundPreference'

/**
 * Settings surface (Core). Phase 1 exposes the controller artwork choice: Auto
 * follows the colour the controller reports, or any of the 38 prepared
 * colourways can be picked manually. The rest of the phase-9 content stays a
 * placeholder.
 */
export function CorePage({ snapshot }: { snapshot: ControllerSnapshot }) {
  const [choice, setChoice] = useControllerArtChoice()
  const [sound, setSound] = useSoundSettings()
  const liveName = snapshot.bodyColor
  const liveArt = artIdForColorName(liveName)
  const auto = resolveArt('auto', liveName)
  const shown = resolveArt(choice, liveName)

  const base = !snapshot.connected
    ? 'No controller connected'
    : liveName
      ? liveArt
        ? `Controller reports ${liveName}`
        : `Controller reports ${liveName} (not supported)`
      : 'Controller colour unknown'

  const state = snapshot.connected && !liveArt
    ? `${base} — showing ${shown.entry.name}`
    : base

  const option = (id: ControllerArtChoice, label: string, swatch: string | null) => (
    <button
      key={id}
      type="button"
      className={`color-option ${choice === id ? 'is-active' : ''}`}
      aria-pressed={choice === id}
      title={label}
      onClick={() => setChoice(id)}
    >
      {swatch ? (
        <span className="color-swatch" style={{ background: swatch }} aria-hidden="true" />
      ) : (
        <span className="color-swatch color-swatch--auto" aria-hidden="true">
          A
        </span>
      )}
      <span className="color-name">{label}</span>
    </button>
  )

  // Arrow keys move focus across the dots; Tab still reaches every option and
  // Enter/Space selects.
  const onGridKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End']
    if (!keys.includes(event.key)) return
    const buttons = Array.from(event.currentTarget.querySelectorAll('button'))
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    if (index < 0) return
    event.preventDefault()
    let next = index
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = Math.max(0, index - 1)
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown') {
      next = Math.min(buttons.length - 1, index + 1)
    }
    if (event.key === 'Home') next = 0
    if (event.key === 'End') next = buttons.length - 1
    buttons[next]?.focus()
  }

  return (
    <div className="settings">
      <p className="hud-label">Hangar / Core</p>
      <h1 className="settings-title">Settings</h1>

      <section className="settings-section" aria-labelledby="body-colour-label">
        <div className="settings-head">
          <h2 id="body-colour-label">Controller artwork</h2>
          <span className="settings-state" aria-live="polite">
            {state}
          </span>
        </div>
        <p className="settings-copy">
          The controller drawn in the Bay. Auto follows the colour the controller reports; you can
          also pick a standard colourway by hand. Limited Edition artwork is kept on disk but not
          installed. Only the colour name crosses IPC — the serial number is never read.
        </p>

        <div className="color-group">
          <h3>Automatic</h3>
          <div className="color-grid" role="group" aria-label="Automatic artwork">
            {option('auto', `Auto · ${auto.entry.name}`, auto.entry.swatch)}
          </div>
        </div>

        {ART_GROUPS.map((group) => (
          <div className="color-group" key={group.key}>
            <h3>{group.label}</h3>
            <div
              className="color-grid"
              role="group"
              aria-label={`${group.label} artwork`}
              onKeyDown={onGridKeyDown}
            >
              {ART_ENTRIES.filter((entry) => entry.group === group.key).map((entry) =>
                option(entry.id, entry.name, entry.swatch)
              )}
            </div>
          </div>
        ))}

        <p className="settings-note">
          Showing{' '}
          <span
            className="settings-swatch-inline"
            style={{ background: shown.entry.swatch ?? 'transparent' }}
          />
          {shown.entry.name}
          {shown.fallback ? ' (default)' : ''}
        </p>
      </section>

      <section className="settings-section" aria-labelledby="sound-label">
        <div className="settings-head">
          <h2 id="sound-label">Energy blade sound</h2>
          <span className="settings-state" aria-live="polite">
            {sound.enabled ? `On · ${Math.round(sound.volume * 100)}%` : 'Off'}
          </span>
        </div>
        <p className="settings-copy">
          Synthesised locally — no audio files or samples. Ignite and retract play on any page;
          the idle hum and low-battery sounds only play on the Bay.
        </p>

        <div className="sound-controls">
          <label className="sound-toggle">
            <input
              type="checkbox"
              checked={sound.enabled}
              onChange={(event) => setSound({ enabled: event.target.checked })}
            />
            <span>Sound on</span>
          </label>

          <label className="sound-slider">
            <span>Volume</span>
            <input
              type="range"
              min={0}
              max={100}
              step={1}
              value={Math.round(sound.volume * 100)}
              disabled={!sound.enabled}
              onChange={(event) => setSound({ volume: Number(event.target.value) / 100 })}
            />
            <span className="sound-slider-value">{Math.round(sound.volume * 100)}%</span>
          </label>

          <label className="sound-toggle">
            <input
              type="checkbox"
              checked={sound.idleHum}
              disabled={!sound.enabled}
              onChange={(event) => setSound({ idleHum: event.target.checked })}
            />
            <span>Idle hum while lit</span>
          </label>
        </div>
      </section>

      <p className="settings-foot">
        Health history, battery saver, multiple controllers and presets arrive in Phase 9.
      </p>
    </div>
  )
}

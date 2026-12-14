import type { ControllerSnapshot } from '../../../../shared/controller'
import { BODY_COLORS, bodyFill } from '../../lib/bodyColor'
import {
  effectiveBodyColor,
  useBodyColorChoice,
  type BodyColorChoice
} from '../../lib/bodyColorPreference'

/**
 * Settings surface (Core). Phase 1 only exposes the display preference for the
 * controller body fill; the rest of the phase-9 content stays a placeholder.
 */
export function CorePage({ snapshot }: { snapshot: ControllerSnapshot }) {
  const [choice, setChoice] = useBodyColorChoice()
  const liveName = snapshot.bodyColor
  const liveFill = bodyFill(liveName)
  const effective = effectiveBodyColor(choice, liveName)
  const effectiveFill = bodyFill(effective)

  const option = (value: BodyColorChoice, label: string, fill: string | null) => (
    <button
      key={value}
      type="button"
      className={`color-option ${choice === value ? 'is-active' : ''}`}
      aria-pressed={choice === value}
      onClick={() => setChoice(value)}
    >
      <span
        className="color-swatch"
        style={fill ? { background: fill } : undefined}
        aria-hidden="true"
      >
        {fill ? null : '∅'}
      </span>
      <span>{label}</span>
    </button>
  )

  return (
    <div className="settings">
      <p className="hud-label">Hangar / Core</p>
      <h1 className="settings-title">Settings</h1>

      <section className="settings-section" aria-labelledby="body-colour-label">
        <div className="settings-head">
          <h2 id="body-colour-label">Body colour</h2>
          <span className="settings-state" aria-live="polite">
            {snapshot.connected
              ? liveName
                ? `Controller reports ${liveName}`
                : 'Controller colour unknown — outlines only'
              : 'No controller connected'}
          </span>
        </div>
        <p className="settings-copy">
          The fill on the Bay controller. Auto follows the connected controller; the serial number is
          never read.
        </p>

        <div className="color-grid" role="group" aria-label="Body colour">
          {option('auto', `Auto${liveName ? ` · ${liveName}` : ''}`, liveFill)}
          {option('none', 'No fill', null)}
          {BODY_COLORS.map((entry) => option(entry.name, entry.name, entry.fill))}
        </div>

        <p className="settings-note">
          Showing{' '}
          <span className="settings-swatch-inline" style={{ background: effectiveFill ?? 'transparent' }} />
          {effectiveFill ? effective ?? 'filled' : 'outlines only'}
        </p>
      </section>

      <p className="settings-foot">
        Health history, battery saver, multiple controllers and presets arrive in Phase 9.
      </p>
    </div>
  )
}

import type { ControllerSnapshot } from '../../../../shared/controller'

export function TriggerHud({
  snapshot,
  focused = true
}: {
  snapshot: ControllerSnapshot
  focused?: boolean
}) {
  const { buttons, triggers } = snapshot.inputs
  const l2 = focused ? triggers.l2 : 0
  const r2 = focused ? triggers.r2 : 0
  const l2Pct = Math.round(Math.min(1, Math.max(0, l2)) * 100)
  const r2Pct = Math.round(Math.min(1, Math.max(0, r2)) * 100)

  return (
    <div className="trigger-hud" aria-label="Shoulder and trigger inputs">
      <div className="trigger-pair">
        <div className="hud-input">
          <span className="hud-key">L1</span>
          <span className={`hud-lamp${buttons.l1 ? ' is-active' : ''}`} aria-hidden="true" />
        </div>
        <div className="hud-input">
          <span className="hud-key">L2</span>
          <span className="hud-bar" aria-hidden="true">
            <span
              className="hud-fill"
              style={{ width: 'calc(var(--l2-pull, 0) * 100%)' }}
            />
          </span>
          <span className="hud-pct">{l2Pct}%</span>
        </div>
      </div>
      <div className="trigger-pair">
        <div className="hud-input">
          <span className="hud-key">R1</span>
          <span className={`hud-lamp${buttons.r1 ? ' is-active' : ''}`} aria-hidden="true" />
        </div>
        <div className="hud-input">
          <span className="hud-key">R2</span>
          <span className="hud-bar" aria-hidden="true">
            <span
              className="hud-fill"
              style={{ width: 'calc(var(--r2-pull, 0) * 100%)' }}
            />
          </span>
          <span className="hud-pct">{r2Pct}%</span>
        </div>
      </div>
    </div>
  )
}

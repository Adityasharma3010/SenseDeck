export function TriggerHud() {
  return (
    <div
      className="trigger-hud"
      aria-label="Shoulder and trigger inputs, inactive until Phase 2"
      title="Live shoulder and trigger input arrives in Phase 2"
    >
      <div className="trigger-pair">
        <div className="hud-input">
          <span className="hud-key">L1</span>
          <span className="hud-lamp" aria-hidden="true" />
        </div>
        <div className="hud-input">
          <span className="hud-key">L2</span>
          <span className="hud-bar" aria-hidden="true">
            <span className="hud-fill" style={{ width: '0%' }} />
          </span>
          <span className="hud-pct">—</span>
        </div>
      </div>
      <div className="trigger-pair">
        <div className="hud-input">
          <span className="hud-key">R1</span>
          <span className="hud-lamp" aria-hidden="true" />
        </div>
        <div className="hud-input">
          <span className="hud-key">R2</span>
          <span className="hud-bar" aria-hidden="true">
            <span className="hud-fill" style={{ width: '0%' }} />
          </span>
          <span className="hud-pct">—</span>
        </div>
      </div>
    </div>
  )
}

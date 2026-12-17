import { useEffect, useState } from 'react'
import type { EffectsLayer } from './effectsCanvas'

/**
 * Dev-only strip: current measured frame rate and the particle tier the
 * canvas has fallen back to. Ctrl+Shift+B replays the boot intro.
 */
export function DevFxBadge({
  engine,
  onReplay
}: {
  engine: EffectsLayer
  onReplay: () => void
}) {
  const [stats, setStats] = useState(() => engine.getStats())

  useEffect(() => {
    const timer = window.setInterval(() => setStats(engine.getStats()), 500)
    return () => window.clearInterval(timer)
  }, [engine])

  return (
    <div className="dev-fx-badge">
      <span>
        FX {stats.fps} fps · tier {stats.tier} · {stats.particles} active
        {stats.lastChange ? ` · last ${stats.lastChange}` : ''}
      </span>
      <button type="button" onClick={onReplay}>
        Replay boot
      </button>
      <span className="dev-fx-hint">Ctrl+Shift+B</span>
    </div>
  )
}

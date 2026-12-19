import { useEffect, useState } from 'react'
import type { EffectsLayer } from './effectsCanvas'
import {
  getDevBladeOverride,
  setDevBladeOverride,
  type DevBladeOverride
} from '../../lib/bladeDisplay'

const LEVELS = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100]
const PULSE_PARTS = ['cross', 'touchpad', 'l2', 'l1', 'l3']

/**
 * Dev-only strip: current measured frame rate and the particle tier the
 * canvas has fallen back to. Ctrl+Shift+B replays the boot intro. The blade
 * override only changes what the blade and its sound display; it never
 * touches the real snapshot or any controller logic.
 */
export function DevFxBadge({
  engine,
  onReplay,
  onPulsePart
}: {
  engine: EffectsLayer
  onReplay: () => void
  onPulsePart?: (partId: string) => boolean
}) {
  const [stats, setStats] = useState(() => engine.getStats())
  const [override, setOverride] = useState<DevBladeOverride | null>(() =>
    import.meta.env.DEV ? getDevBladeOverride() : null
  )
  const [failPct, setFailPct] = useState(1)
  const [pulseIndex, setPulseIndex] = useState(0)

  useEffect(() => {
    const timer = window.setInterval(() => setStats(engine.getStats()), 500)
    return () => window.clearInterval(timer)
  }, [engine])

  const applyOverride = (next: DevBladeOverride | null): void => {
    setDevBladeOverride(next)
    setOverride(next)
  }

  const setLevel = (percent: number): void => {
    applyOverride({ connected: true, level: percent / 100, charging: override?.charging ?? false })
  }

  const setCharging = (charging: boolean): void => {
    if (!override?.connected) return
    applyOverride({ ...override, charging })
  }

  const setFail = (percent: number): void => {
    const next = Math.min(9, Math.max(1, percent))
    setFailPct(next)
    applyOverride({ connected: true, level: next / 100, charging: false })
  }

  return (
    <div className="dev-fx-badge">
      <span>
        FX {stats.fps} fps · tier {stats.tier} · {stats.particles} active
        {stats.lastChange ? ` · last ${stats.lastChange}` : ''}
      </span>
      <button type="button" onClick={onReplay}>
        Replay boot
      </button>
      {onPulsePart && (
        <button
          type="button"
          onClick={() => {
            onPulsePart(PULSE_PARTS[pulseIndex])
            setPulseIndex((index) => (index + 1) % PULSE_PARTS.length)
          }}
        >
          Pulse {PULSE_PARTS[pulseIndex]}
        </button>
      )}
      <span className="dev-fx-hint">Ctrl+Shift+B</span>

      {import.meta.env.DEV && (
        <div className="dev-blade-controls">
          <span className="dev-fx-hint">Blade</span>
          {LEVELS.map((percent) => (
            <button
              key={percent}
              type="button"
              className={
                override?.connected && override.level === percent / 100 ? 'is-active' : ''
              }
              onClick={() => setLevel(percent)}
            >
              {percent}%
            </button>
          ))}
          <span className="dev-fx-hint">1-9%</span>
          <button
            type="button"
            onClick={() => setFail(failPct - 1)}
            disabled={failPct <= 1}
            aria-label="Lower failing charge"
          >
            −
          </button>
          <button
            type="button"
            className={
              override?.connected &&
              !override.charging &&
              typeof override.level === 'number' &&
              Math.abs(override.level * 100 - failPct) < 0.5
                ? 'is-active'
                : ''
            }
            onClick={() => setFail(failPct)}
          >
            {failPct}%
          </button>
          <button
            type="button"
            onClick={() => setFail(failPct + 1)}
            disabled={failPct >= 9}
            aria-label="Raise failing charge"
          >
            +
          </button>
          <button
            type="button"
            className={override?.connected && override.charging ? 'is-active' : ''}
            onClick={() => setCharging(!(override?.charging ?? false))}
          >
            Charge {override?.charging ? 'on' : 'off'}
          </button>
          <button
            type="button"
            className={override && !override.connected ? 'is-active' : ''}
            onClick={() => applyOverride({ connected: false, level: null, charging: false })}
          >
            Disconnected
          </button>
          <button type="button" onClick={() => applyOverride(null)}>
            Live
          </button>
        </div>
      )}
    </div>
  )
}

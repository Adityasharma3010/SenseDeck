import type { ControllerSnapshot } from '../../../shared/controller'
import { batteryPercent, transportShort } from '../lib/battery'
import type { PageDefinition } from './pages'

export function TopBar({
  page,
  snapshot
}: {
  page: PageDefinition
  snapshot: ControllerSnapshot
}) {
  const percent = snapshot.connected ? batteryPercent(snapshot.battery.level) : null
  const status = snapshot.connected
    ? `${transportShort(snapshot.transport)} · ${percent === null ? '…' : `${percent}%`}`
    : 'No link'

  return (
    <header className="topbar">
      <div className="brand">
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
          <path
            d="M16 3.2 27 9.6v12.8L16 28.8 5 22.4V9.6L16 3.2Z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.6"
          />
          <circle cx="16" cy="16" r="2.6" fill="currentColor" />
        </svg>
        <span className="wordmark">SENSEDECK</span>
        <span className="top-sep" aria-hidden="true" />
        <span className="bay-label">{page.bayLabel}</span>
      </div>
      <div className="top-status">
        <span
          className={`status-chip ${snapshot.connected ? '' : 'offline'}`}
          aria-live="polite"
        >
          <span className="status-dot" aria-hidden="true" />
          {status}
        </span>
      </div>
    </header>
  )
}

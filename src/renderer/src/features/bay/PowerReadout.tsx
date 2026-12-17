import type { ControllerSnapshot } from '../../../../shared/controller'
import {
  batteryCopy,
  batteryPercent,
  powerTheme
} from '../../lib/battery'
import { ScrambleValue } from '../motion/ScrambleValue'

interface PowerReadoutProps {
  snapshot: ControllerSnapshot
  emptyLabel?: string
}

export function PowerReadout({ snapshot, emptyLabel }: PowerReadoutProps) {
  const copy = snapshot.connected
    ? batteryCopy(snapshot)
    : { state: emptyLabel ?? 'Awaiting link', charging: false }
  const percent = snapshot.connected ? batteryPercent(snapshot.battery.level) : null
  const theme = powerTheme(snapshot.connected ? snapshot.battery.level : null)

  return (
    <div className="power-readout" aria-live="polite">
      <div className="power-label">Reactor</div>
      <div className="power-value" style={{ color: percent === null ? undefined : '#f4f8ff' }}>
        {percent === null ? '—' : <ScrambleValue value={percent} />}
        {percent !== null && <span className="unit">%</span>}
      </div>
      <div className="power-meta" style={{ ['--power' as string]: theme.color }} title={copy.explanation}>
        {copy.charging && (
          <svg className="bolt" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M9.2 1 3.4 9h3.5L6.6 15l5.9-8.2H8.9L9.2 1Z" fill="currentColor" />
          </svg>
        )}
        {copy.state}
      </div>
    </div>
  )
}

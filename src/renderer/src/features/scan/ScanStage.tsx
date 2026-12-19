import { memo, type RefObject } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { ControllerGraphic } from '../../components/controller/ControllerGraphic'
import type { PartState, PartStateMap } from './partStates'

const LEGEND: ReadonlyArray<readonly [PartState, string]> = [
  ['idle', 'Idle'],
  ['active', 'Active'],
  ['pass', 'Pass'],
  ['check', 'Check'],
  ['fail', 'Fail'],
  ['unavailable', 'Unavailable'],
  ['skipped', 'Skipped']
]

function ScanStageView({
  snapshot,
  partStates,
  graphicHostRef
}: {
  snapshot: ControllerSnapshot
  partStates?: PartStateMap
  graphicHostRef?: RefObject<HTMLDivElement | null>
}) {
  return (
    <section
      className={`scan-stage${snapshot.connected ? '' : ' is-offline'}`}
      aria-label="Controller X-ray view"
    >
      <div className="scan-stage-head">
        <span className="hud-label">X-Ray</span>
        <span className="scan-stage-note">Part outline state</span>
      </div>

      <div className="scan-viewport">
        <ControllerGraphic
          snapshot={snapshot}
          variant="scan"
          partStates={partStates}
          graphicHostRef={graphicHostRef}
        />
      </div>

      <ul className="scan-legend" aria-label="Part outline key">
        {LEGEND.map(([state, label]) => (
          <li key={state} data-state={state}>
            <span className="scan-legend-swatch" aria-hidden="true" />
            {label}
          </li>
        ))}
      </ul>
    </section>
  )
}

/**
 * Re-renders only when the artwork/link state or part states change, not on
 * every 16 ms snapshot tick.
 */
export const ScanStage = memo(ScanStageView, (prev, next) => {
  return (
    prev.partStates === next.partStates &&
    prev.snapshot.connected === next.snapshot.connected &&
    prev.snapshot.bodyColor === next.snapshot.bodyColor
  )
})

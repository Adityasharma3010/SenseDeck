import type { RefObject } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import type { GuidedLiveView } from './guidedStepLogic'
import type { PartStateMap } from './partStates'
import { HudReadouts } from './HudReadouts'
import { STEP_COPY } from './RulesInfo'
import { ScanStage } from './ScanStage'

export function FocusStage({
  snapshot,
  partStates,
  graphicHostRef,
  live
}: {
  snapshot: ControllerSnapshot
  partStates?: PartStateMap
  graphicHostRef?: RefObject<HTMLDivElement | null>
  live: GuidedLiveView | null
}) {
  return (
    <section className="focus-stage" aria-label="Focus stage">
      <header className="focus-stage-head">
        <div>
          <p className="hud-label">Step</p>
          <h2>{live ? STEP_COPY[live.stepId].title : 'Select a step'}</h2>
        </div>
        {live && (
          <span className="step-phase" data-phase={live.phase}>
            {live.phase === 'running'
              ? live.interrupted
                ? 'Interrupted'
                : 'Running'
              : live.phase === 'awaiting-user'
                ? 'Awaiting record'
                : live.phase === 'recorded'
                  ? 'Recorded'
                  : 'Idle'}
          </span>
        )}
      </header>
      {live && live.interrupted && (
        <p className="step-interrupt" role="status">
          {live.stepId === 'rumble' || live.stepId === 'lights'
            ? 'Interrupted — link dropped, transport changed, or window lost focus. Record cannot pass.'
            : 'Interrupted — link dropped or transport changed. Record cannot pass.'}
        </p>
      )}
      <div className="focus-viewport">
        <ScanStage
          snapshot={snapshot}
          partStates={partStates}
          graphicHostRef={graphicHostRef}
        />
        {live && <HudReadouts live={live} />}
      </div>
    </section>
  )
}

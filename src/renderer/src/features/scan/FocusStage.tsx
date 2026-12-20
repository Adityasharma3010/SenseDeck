import type { RefObject } from 'react'
import {
  TEST_STEP_IDS,
  type TestStepId,
  type TestStepResult
} from '../../../../shared/guidedTest'
import type { ControllerSnapshot } from '../../../../shared/controller'
import type {
  FullScanBanner,
  FullScanProgress,
  GuidedLiveView,
  GuidedPhase,
  MeasuredStepId
} from './guidedStepLogic'
import type { PartStateMap } from './partStates'
import { HudReadouts } from './HudReadouts'
import { STEP_COPY } from './RulesInfo'
import { ScanStage } from './ScanStage'
import { STATE_GLYPH, isStepDisabled, stepRailState } from './MissionRail'

const STEP_PURPOSE: Record<TestStepId, string> = {
  buttons: 'Press and release every button',
  'stick-range': 'Push both sticks to full travel',
  'stick-drift': 'Rest both sticks still for 2 s',
  triggers: 'Pull and release L2 and R2',
  touchpad: 'Slide across the touchpad surface',
  gyro: 'Tilt and twist through every axis',
  rumble: 'Send each motor and confirm feel',
  lights: 'Send colours and restore blue',
  'bluetooth-check': 'Observe streaming inputs over BT'
}

const OUTCOME_TEXT_BANNER: Record<string, string> = {
  pass: 'PASS',
  check: 'CHECK',
  fail: 'FAIL',
  skipped: 'SKIPPED',
  'unavailable-bluetooth': 'NOT AVAILABLE OVER BLUETOOTH'
}

function MissionBriefing({
  activeStep,
  phase,
  results,
  connected,
  transport,
  onSelect,
  onStartFullScan
}: {
  activeStep: MeasuredStepId | null
  phase: GuidedPhase
  results: Partial<Record<TestStepId, TestStepResult>>
  connected: boolean
  transport: ControllerSnapshot['transport']
  onSelect: (stepId: MeasuredStepId) => void
  onStartFullScan: () => void
}) {
  return (
    <div className="mission-briefing">
      <header className="briefing-head">
        <p className="hud-label">Mission briefing</p>
        <h2>Select a system to scan</h2>
      </header>
      <div className="briefing-grid">
        {TEST_STEP_IDS.map((id, index) => {
          const state = stepRailState(id, activeStep, phase, results[id])
          const disabled = isStepDisabled(id, activeStep, phase, connected, transport)
          return (
            <button
              key={id}
              type="button"
              className="briefing-card"
              data-state={state}
              disabled={disabled}
              onClick={() => onSelect(id)}
            >
              <span className="briefing-card-top">
                <span className="briefing-card-num">{String(index + 1).padStart(2, '0')}</span>
                <span className="briefing-card-glyph" aria-hidden="true">
                  {STATE_GLYPH[state] ?? '○'}
                </span>
              </span>
              <strong>{STEP_COPY[id].title}</strong>
              <span className="briefing-card-purpose">{STEP_PURPOSE[id]}</span>
            </button>
          )
        })}
      </div>
      <button
        type="button"
        className="scan-action scan-action--primary briefing-begin"
        disabled={!connected}
        onClick={onStartFullScan}
      >
        Begin full scan
      </button>
    </div>
  )
}

export function FocusStage({
  snapshot,
  partStates,
  graphicHostRef,
  live,
  results,
  phase,
  activeStep,
  onSelect,
  onStartFullScan,
  fullScan
}: {
  snapshot: ControllerSnapshot
  partStates?: PartStateMap
  graphicHostRef?: RefObject<HTMLDivElement | null>
  live: GuidedLiveView | null
  results: Partial<Record<TestStepId, TestStepResult>>
  phase: GuidedPhase
  activeStep: MeasuredStepId | null
  onSelect: (stepId: MeasuredStepId) => void
  onStartFullScan?: () => void
  fullScan?: FullScanProgress | null
}) {
  const banner: FullScanBanner | null = fullScan?.banner ?? null
  const bluetoothWaiting =
    live?.stepId === 'bluetooth-check' &&
    (!snapshot.connected ||
      snapshot.transport === null ||
      (live.bluetooth?.disconnect.observed === true &&
        live.bluetooth.disconnect.reconnected === false))
  const progress =
    fullScan && (fullScan.active || fullScan.paused)
      ? `Step ${Math.min(fullScan.index + 1, fullScan.total)} of ${fullScan.total}${
          fullScan.paused ? ' · Paused' : ''
        }`
      : null
  return (
    <section className="focus-stage" aria-label="Focus stage">
      <header className="focus-stage-head">
        <div>
          <p className="hud-label">
            {progress ? `Full scan · ${progress}` : 'Step'}
          </p>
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
      {bluetoothWaiting && (
        <p className="step-disconnected" role="status">
          Controller disconnected, waiting to reconnect
        </p>
      )}
      {live && live.interrupted && (
        <p className="step-interrupt" role="status">
          {live.stepId === 'rumble' || live.stepId === 'lights'
            ? 'Interrupted — link dropped, transport changed, or window lost focus. Record cannot pass.'
            : 'Interrupted — link dropped or transport changed. Record cannot pass.'}
        </p>
      )}
      {banner && (
        <p className="scan-banner" data-outcome={banner.outcome} role="status">
          {STEP_COPY[banner.stepId].title}: {OUTCOME_TEXT_BANNER[banner.outcome] ?? banner.outcome}
          {banner.auto ? ' · auto' : ''}
        </p>
      )}
      {!live ? (
        <MissionBriefing
          activeStep={activeStep}
          phase={phase}
          results={results}
          connected={snapshot.connected}
          transport={snapshot.transport}
          onSelect={onSelect}
          onStartFullScan={onStartFullScan ?? (() => onSelect('buttons'))}
        />
      ) : (
        <div className="focus-viewport">
          <ScanStage
            snapshot={snapshot}
            partStates={partStates}
            graphicHostRef={graphicHostRef}
          />
          <HudReadouts live={live} />
        </div>
      )}
    </section>
  )
}

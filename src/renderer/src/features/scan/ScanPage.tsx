import { memo, useEffect, useRef, useState } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import {
  TEST_STEP_IDS,
  type TestOutcome,
  type TestStepId,
  type TestStepResult
} from '../../../../shared/guidedTest'
import { ScanStage } from './ScanStage'
import { StepPanel } from './StepPanel'
import { SummarySheet } from './SummarySheet'
import { canRecordStep } from './measurements'
import {
  MEASURED_STEP_IDS,
  useGuidedTest,
  type GuidedPhase,
  type MeasuredStepId
} from './useGuidedTest'
import './scan.css'

const STEP_LABELS: Record<TestStepId, string> = {
  buttons: 'Buttons',
  'stick-range': 'Stick range',
  'stick-drift': 'Stick drift',
  triggers: 'Trigger range',
  touchpad: 'Touchpad',
  gyro: 'Gyro & tilt',
  rumble: 'Rumble',
  lights: 'Lightbar',
  'bluetooth-check': 'Bluetooth check'
}

function transportLabel(transport: ControllerSnapshot['transport']): string {
  if (transport === 'usb') return 'USB'
  if (transport === 'bluetooth') return 'Bluetooth'
  return 'No link'
}

function reportModeLabel(reportMode: ControllerSnapshot['inputs']['reportMode']): string {
  if (reportMode === 'full') return 'full 0x31'
  if (reportMode === 'limited') return 'limited 0x01'
  return 'detecting…'
}

function outcomeLabel(outcome: TestOutcome): string {
  if (outcome === 'pass') return 'Pass'
  if (outcome === 'check') return 'Check'
  if (outcome === 'fail') return 'Fail'
  if (outcome === 'skipped') return 'Skipped'
  return 'Not available over Bluetooth'
}

function stepStateLabel(
  id: TestStepId,
  activeStep: MeasuredStepId | null,
  phase: GuidedPhase,
  result: TestStepResult | undefined
): string {
  if (result) {
    if (result.interrupted && result.outcome === 'pass') return 'Pass (interrupted)'
    return result.interrupted ? `${outcomeLabel(result.outcome)} · interrupted` : outcomeLabel(result.outcome)
  }
  if (id === activeStep) {
    if (phase === 'running') return 'Running'
    if (phase === 'awaiting-user') return 'Review'
    if (phase === 'recorded') return 'Recorded'
  }
  return 'Idle'
}

function stepRailState(
  id: TestStepId,
  activeStep: MeasuredStepId | null,
  phase: GuidedPhase,
  result: TestStepResult | undefined
): string {
  if (result) {
    if (result.outcome === 'skipped') return 'skipped'
    if (result.outcome === 'fail') return 'fail'
    if (result.outcome === 'check' || result.interrupted) return 'check'
    return 'pass'
  }
  if (id === activeStep && phase === 'running') return 'active'
  return 'idle'
}

const StepRail = memo(function StepRail({
  activeStep,
  phase,
  results
}: {
  activeStep: MeasuredStepId | null
  phase: GuidedPhase
  results: Partial<Record<TestStepId, TestStepResult>>
}) {
  const recorded = Object.keys(results).length
  return (
    <aside className="scan-rail" aria-label="Test steps">
      <div className="scan-rail-head">
        <span className="hud-label">Test sequence</span>
        <span className="scan-rail-count">
          {recorded === 0 ? 'All idle' : `${recorded} recorded`}
        </span>
      </div>
      <ol className="scan-steps">
        {TEST_STEP_IDS.map((id, index) => {
          const result = results[id]
          const state = stepRailState(id, activeStep, phase, result)
          const label = stepStateLabel(id, activeStep, phase, result)
          return (
            <li key={id} className="scan-step" data-state={state}>
              <span className="scan-step-id">{String(index + 1).padStart(2, '0')}</span>
              <span className="scan-step-name">{STEP_LABELS[id]}</span>
              <span className="scan-step-state">{label}</span>
            </li>
          )
        })}
      </ol>
      <p className="scan-rail-note">
        {activeStep ? 'Test in progress' : MEASURED_STEP_IDS.length === 0 ? 'No test active' : 'Select a step'}
      </p>
    </aside>
  )
})

export function ScanPage({ snapshot }: { snapshot: ControllerSnapshot }) {
  const transport = snapshot.transport
  const reportMode = snapshot.inputs.reportMode
  const test = useGuidedTest(snapshot)
  const [showSummary, setShowSummary] = useState(false)
  const scanHostRef = useRef<HTMLDivElement | null>(null)
  const lastPullRef = useRef({ l2: -1, r2: -1 })

  // Live L2/R2 pull on the X-ray: same CSS custom-property mechanism as Bay,
  // written straight to the SVG host so ScanStage still skips snapshot ticks.
  useEffect(() => {
    const host = scanHostRef.current
    if (!host) return
    const raw = snapshot.connected ? snapshot.inputs.triggers : { l2: 0, r2: 0 }
    const l2 = Number.isFinite(raw.l2) ? Math.min(1, Math.max(0, raw.l2)) : 0
    const r2 = Number.isFinite(raw.r2) ? Math.min(1, Math.max(0, raw.r2)) : 0
    const prev = lastPullRef.current
    if (prev.l2 !== l2) {
      host.style.setProperty('--l2-pull', String(l2))
      prev.l2 = l2
    }
    if (prev.r2 !== r2) {
      host.style.setProperty('--r2-pull', String(r2))
      prev.r2 = r2
    }
  }, [snapshot.connected, snapshot.inputs.triggers])

  const canStart = snapshot.connected && test.phase === 'idle'
  const canRecord =
    test.live !== null &&
    (test.live.stepId === 'rumble' || test.live.stepId === 'lights'
      ? test.live.outputs?.recordable === true
      : canRecordStep(
          test.live.stepId,
          test.phase,
          test.live.complete,
          test.live.transport === 'bluetooth' &&
            test.live.reportMode === null &&
            (test.live.stepId === 'touchpad' || test.live.stepId === 'gyro'),
          test.live.interrupted
        ))
  const recordedResult = test.activeStep ? test.results[test.activeStep] : undefined
  const visibleSteps = MEASURED_STEP_IDS.filter(
    (stepId) => stepId !== 'bluetooth-check' || transport === 'bluetooth'
  )
  const recordedCount = Object.keys(test.results).length

  return (
    <div className="scan-page">
      <header className="scan-head">
        <div className="scan-title">
          <p className="hud-label">Hangar / Scan</p>
          <h1>Guided Full Test</h1>
        </div>

        <div className="scan-link" aria-live="polite">
          <div className="scan-link-chip">
            <span className="scan-link-key">Transport</span>
            <strong className="scan-link-val" data-mode={transport ?? 'offline'}>
              {transportLabel(transport)}
            </strong>
          </div>
          <div className="scan-link-chip">
            <span className="scan-link-key">Report</span>
            <strong className="scan-link-val" data-mode={reportMode ?? 'detecting'}>
              {reportModeLabel(reportMode)}
            </strong>
          </div>
          <button
            type="button"
            className="scan-action scan-action--small"
            onClick={() => setShowSummary((value) => !value)}
          >
            Summary{recordedCount > 0 ? ` (${recordedCount})` : ''}
          </button>
        </div>
      </header>

      <div className="scan-layout">
        <div className="scan-side">
          <StepRail
            activeStep={test.activeStep}
            phase={test.phase}
            results={test.results}
          />

          <section className="scan-controls" aria-label="Test controls">
            <div className="scan-step-buttons">
              {visibleSteps.map((stepId) => (
                <button
                  key={stepId}
                  type="button"
                  className="scan-btn"
                  data-variant={test.activeStep === stepId ? 'current' : 'idle'}
                  disabled={
                    (!canStart && test.activeStep !== stepId) ||
                    !snapshot.connected ||
                    stepId === 'bluetooth-check' && transport !== 'bluetooth'
                  }
                  onClick={() => test.startStep(stepId)}
                >
                  {STEP_LABELS[stepId]}
                </button>
              ))}
            </div>

            {test.live && (
              <StepPanel
                live={test.live}
                onSendRumble={test.sendRumble}
                onSetRumbleCheck={test.setRumbleCheck}
                onSendLightbar={test.sendLightbar}
                onSetLightCheck={test.setLightCheck}
                onRestoreBlue={test.restoreBlue}
                onStopOutput={test.stopOutputNow}
                onToggleBluetooth={test.toggleBluetoothItem}
              />
            )}

            <div className="scan-actions">
              <button
                type="button"
                className="scan-action scan-action--primary"
                disabled={!canRecord || !snapshot.connected}
                onClick={test.recordStep}
              >
                Record
              </button>
              <button
                type="button"
                className="scan-action"
                disabled={!test.activeStep || test.phase === 'recorded'}
                onClick={test.skipStep}
              >
                Skip
              </button>
              <button
                type="button"
                className="scan-action"
                disabled={!test.activeStep || !snapshot.connected}
                onClick={test.redoStep}
              >
                Redo
              </button>
              <button
                type="button"
                className="scan-action"
                disabled={!test.activeStep}
                onClick={test.closeStep}
              >
                Close
              </button>
            </div>
            {recordedResult && test.phase === 'recorded' && (
              <p className="scan-recorded">
                Recorded: <strong data-outcome={recordedResult.outcome}>
                  {outcomeLabel(recordedResult.outcome)}
                </strong>
                {recordedResult.interrupted ? ' · interrupted' : ''}
              </p>
            )}
          </section>
        </div>

        <ScanStage
          snapshot={snapshot}
          partStates={test.partStates}
          graphicHostRef={scanHostRef}
        />
      </div>

      {showSummary && (
        <SummarySheet results={test.results} onClose={() => setShowSummary(false)} />
      )}
    </div>
  )
}

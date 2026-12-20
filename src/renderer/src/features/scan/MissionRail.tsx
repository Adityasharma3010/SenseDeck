import { memo } from 'react'
import {
  TEST_STEP_IDS,
  type TestStepId,
  type TestStepResult
} from '../../../../shared/guidedTest'
import type { Transport } from '../../../../shared/controller'
import type { FullScanProgress, GuidedPhase, MeasuredStepId } from './guidedStepLogic'
import { STEP_COPY } from './RulesInfo'

export const STATE_GLYPH: Record<string, string> = {
  idle: '○',
  active: '◆',
  pass: '✓',
  check: '!',
  fail: '✕',
  skipped: '–'
}

export function stepRailState(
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

export function isStepDisabled(
  id: TestStepId,
  activeStep: MeasuredStepId | null,
  phase: GuidedPhase,
  connected: boolean,
  transport: Transport | null
): boolean {
  const canStart = connected && phase === 'idle'
  return (
    (!canStart && activeStep !== id) ||
    !connected ||
    (id === 'bluetooth-check' && transport !== 'bluetooth')
  )
}

export const MissionRail = memo(function MissionRail({
  activeStep,
  phase,
  results,
  connected,
  transport,
  onSelect,
  scanProgress
}: {
  activeStep: MeasuredStepId | null
  phase: GuidedPhase
  results: Partial<Record<TestStepId, TestStepResult>>
  connected: boolean
  transport: Transport | null
  onSelect: (stepId: MeasuredStepId) => void
  scanProgress?: { index: number; total: number; paused: boolean; active: boolean } | null
}) {
  return (
    <aside className="scan-rail mission-rail" aria-label="Test steps">
      {scanProgress && (scanProgress.active || scanProgress.paused) && (
        <p className="rail-progress" data-paused={scanProgress.paused ? 'true' : 'false'}>
          Step {Math.min(scanProgress.index + 1, scanProgress.total)} of {scanProgress.total}
          {scanProgress.paused ? ' · Paused' : ''}
        </p>
      )}
      <ol className="scan-steps">
        {TEST_STEP_IDS.map((id, index) => {
          const result = results[id]
          const state = stepRailState(id, activeStep, phase, result)
          const title = STEP_COPY[id].title
          const disabled = isStepDisabled(id, activeStep, phase, connected, transport)
          return (
            <li key={id} className="scan-step" data-state={state}>
              <button
                type="button"
                className="scan-step-btn"
                disabled={disabled}
                aria-label={`${index + 1} ${title}`}
                title={title}
                onClick={() => onSelect(id)}
              >
                <span className="scan-step-id">{String(index + 1).padStart(2, '0')}</span>
                <span className="scan-step-name">{title}</span>
                <span className="scan-step-glyph" aria-hidden="true">
                  {STATE_GLYPH[state] ?? '○'}
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </aside>
  )
})

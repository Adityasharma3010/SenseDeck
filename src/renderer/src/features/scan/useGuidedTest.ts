import { useCallback, useEffect, useRef, useState } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import type { OutputApi, OutputResult } from '../../../../shared/output'
import type { TestStepId, TestStepResult } from '../../../../shared/guidedTest'
import {
  DRIFT_MOVE_TOLERANCE,
  STICK_DRIFT_SAMPLE_MS,
  isBluetoothLimited,
  isReportModeUnresolved,
  stickRadialMagnitude
} from './measurements'
import {
  buildGuidedLive,
  buildGuidedPartStates,
  buildResult,
  canRecordStep,
  computeOutcome,
  createGuidedTestRun,
  effectDefinitions,
  evaluateBluetoothCheck,
  isBluetoothUnavailableStep,
  samePartStates,
  stepInputsChanged,
  type ActiveRun,
  type GuidedLiveView,
  type GuidedPhase,
  type MeasuredStepId,
  type OutputStepId
} from './guidedStepLogic'
import {
  LIGHT_EFFECTS,
  RUMBLE_EFFECTS,
  RUMBLE_TEST_INTENSITY,
  type OutputConfirm,
  type OutputEffectId
} from './outputTests'
import { BLUETOOTH_CHECK_ITEMS, type BluetoothCheckItemId } from './bluetoothCheck'
import {
  clearStepResult,
  setStepResult,
  setStepResultIfAbsent,
  useGuidedResults
} from './resultsStore'
import type { PartStateMap } from './partStates'

export type { GuidedPhase, GuidedLiveView, MeasuredStepId } from './guidedStepLogic'
export { MEASURED_STEP_IDS } from './guidedStepLogic'

const LIVE_COMMIT_MS = 100

export interface GuidedTestApi {
  phase: GuidedPhase
  activeStep: MeasuredStepId | null
  live: GuidedLiveView | null
  results: Partial<Record<TestStepId, TestStepResult>>
  partStates: PartStateMap
  startStep(stepId: MeasuredStepId): void
  recordStep(): void
  skipStep(): void
  redoStep(): void
  closeStep(): void
  /** Output steps: send one effect through the main output service. */
  runOutputEffect(effectId: OutputEffectId): void
  /** Output steps: record the user's confirmation for one effect. */
  confirmOutputEffect(effectId: OutputEffectId, confirm: OutputConfirm): void
  /** Bluetooth check: toggle one manual item. */
  toggleBluetoothItem(itemId: BluetoothCheckItemId): void
}

function outputApi(): OutputApi | null {
  return typeof window !== 'undefined' && window.senseDeck?.output
    ? window.senseDeck.output
    : null
}

async function restoreLightbar(api: OutputApi | null): Promise<OutputResult | null> {
  if (!api) return null
  try {
    // Lightbar intent restores the default blue on duration end; an explicit
    // short blue restore is sent here for every exit path.
    return await api.stopAll()
  } catch {
    return { ok: false, reason: 'error' }
  }
}

/**
 * One guided step at a time. Heavy state lives in refs; React state commits
 * on real changes or at most ~10 Hz for live readouts. Results live in
 * resultsStore so they survive leaving and returning to the Scan page.
 */
export function useGuidedTest(snapshot: ControllerSnapshot): GuidedTestApi {
  const latestSnapshotRef = useRef(snapshot)
  latestSnapshotRef.current = snapshot

  const runRef = useRef<ActiveRun | null>(null)
  const phaseRef = useRef<GuidedPhase>('idle')
  const dirtyRef = useRef(false)
  const lastCommitRef = useRef(0)
  const outputSeqRef = useRef(0)
  const restoreTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const results = useGuidedResults()
  const [phase, setPhaseState] = useState<GuidedPhase>('idle')
  const [activeStep, setActiveStep] = useState<MeasuredStepId | null>(null)
  const [live, setLive] = useState<GuidedLiveView | null>(null)
  const [partStates, setPartStates] = useState<PartStateMap>({})

  const setPhase = useCallback((next: GuidedPhase): void => {
    phaseRef.current = next
    setPhaseState(next)
  }, [])

  const commit = useCallback((force: boolean): void => {
    const run = runRef.current
    if (!run) return
    const now = Date.now()
    if (!force && now - lastCommitRef.current < LIVE_COMMIT_MS) return
    lastCommitRef.current = now
    dirtyRef.current = false
    setLive(buildGuidedLive(run, phaseRef.current))
    const nextParts = buildGuidedPartStates(run, phaseRef.current)
    setPartStates((prev) => (samePartStates(prev, nextParts) ? prev : nextParts))
  }, [])

  const clearRestoreTimer = useCallback((): void => {
    if (restoreTimerRef.current !== null) {
      clearTimeout(restoreTimerRef.current)
      restoreTimerRef.current = null
    }
  }, [])

  /** Stops all output through the main service on every exit path. */
  const stopOutput = useCallback((): void => {
    outputSeqRef.current += 1
    clearRestoreTimer()
    const api = outputApi()
    if (!api) return
    const run = runRef.current
    void restoreLightbar(api).then((result) => {
      if (!run || runRef.current !== run) return
      run.output.restoreOk = Boolean(result && result.ok)
      if (run.stepId === 'lights' || run.stepId === 'rumble') {
        if (phaseRef.current !== 'idle') commit(true)
      }
    })
  }, [clearRestoreTimer, commit])

  const interruptActive = useCallback((): void => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded' || run.interrupted) return
    run.interrupted = true
    run.output.sending = null
    if (phaseRef.current === 'running') {
      setPhase('awaiting-user')
    }
    commit(true)
  }, [commit, setPhase])

  // Drift sampling: spread-based (max - min radial within window) restart rule.
  const sampleDrift = useCallback(
    function tick(now: number): 'idle' | 'sampling' | 'restarted' | 'completed' {
      const run = runRef.current
      const snap = latestSnapshotRef.current
      if (
        !run ||
        run.stepId !== 'stick-drift' ||
        phaseRef.current !== 'running' ||
        run.interrupted ||
        !snap.connected ||
        snap.transport !== run.transport
      ) {
        return 'idle'
      }
      if (run.driftLastAt === 0) {
        run.driftLastAt = now
        const raw = snap.inputs.rawSticks
        const magLeft = stickRadialMagnitude(raw.left)
        const magRight = stickRadialMagnitude(raw.right)
        run.driftMinLeft = magLeft
        run.driftMaxLeft = magLeft
        run.driftMinRight = magRight
        run.driftMaxRight = magRight
        run.driftMax = { left: magLeft, right: magRight }
        run.driftPrimed = true
        dirtyRef.current = true
        return 'sampling'
      }
      const delta = Math.min(LIVE_COMMIT_MS, Math.max(0, now - run.driftLastAt))
      run.driftLastAt = now
      const raw = snap.inputs.rawSticks
      const magLeft = stickRadialMagnitude(raw.left)
      const magRight = stickRadialMagnitude(raw.right)
      const nextMinLeft = Math.min(run.driftMinLeft, magLeft)
      const nextMaxLeft = Math.max(run.driftMaxLeft, magLeft)
      const nextMinRight = Math.min(run.driftMinRight, magRight)
      const nextMaxRight = Math.max(run.driftMaxRight, magRight)
      if (
        nextMaxLeft - nextMinLeft > DRIFT_MOVE_TOLERANCE ||
        nextMaxRight - nextMinRight > DRIFT_MOVE_TOLERANCE
      ) {
        run.driftMinLeft = magLeft
        run.driftMaxLeft = magLeft
        run.driftMinRight = magRight
        run.driftMaxRight = magRight
        run.driftMax = { left: magLeft, right: magRight }
        run.driftElapsedMs = 0
        run.driftRestarted = true
        run.complete = false
        dirtyRef.current = true
        return 'restarted'
      }
      run.driftMinLeft = nextMinLeft
      run.driftMaxLeft = nextMaxLeft
      run.driftMinRight = nextMinRight
      run.driftMaxRight = nextMaxRight
      run.driftMax = { left: nextMaxLeft, right: nextMaxRight }
      run.driftElapsedMs = Math.min(STICK_DRIFT_SAMPLE_MS, run.driftElapsedMs + delta)
      run.samples += 1
      dirtyRef.current = true
      if (run.driftElapsedMs >= STICK_DRIFT_SAMPLE_MS) {
        run.complete = true
        run.driftRestarted = false
        setPhase('awaiting-user')
        commit(true)
        return 'completed'
      }
      return 'sampling'
    },
    [commit, setPhase]
  )

  // Per-snapshot measurement in refs; commits React state only on real changes.
  useEffect(() => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded') return

    if (!snapshot.connected || snapshot.transport !== run.transport) {
      const outputStep =
        run.stepId === 'rumble' || run.stepId === 'lights'
      if (outputStep) stopOutput()
      interruptActive()
      return
    }

    const reportModeChanged = run.reportMode !== snapshot.inputs.reportMode
    if (reportModeChanged) run.reportMode = snapshot.inputs.reportMode

    if (run.interrupted) return

    if (run.stepId === 'stick-drift') {
      if (phaseRef.current === 'running') {
        const result = sampleDrift(Date.now())
        if (result === 'restarted') commit(true)
      }
      return
    }

    // Bluetooth-limited steps: decide availability as soon as reportMode resolves.
    if (isBluetoothUnavailableStep(run.stepId) && reportModeChanged) {
      if (phaseRef.current === 'running') commit(true)
      else if (phaseRef.current === 'awaiting-user') commit(true)
      return
    }

    if (phaseRef.current !== 'running') return

    const { changed, completed } = stepInputsChanged(
      run,
      snapshot.inputs,
      Date.now()
    )
    if (completed) {
      run.complete = true
      setPhase('awaiting-user')
      commit(true)
    } else if (reportModeChanged) {
      commit(true)
    } else if (changed) {
      if (run.stepId === 'triggers') {
        // Live trigger values: throttled to ~10 Hz, never one commit per snapshot.
        dirtyRef.current = true
        commit(false)
      } else {
        commit(true)
      }
    } else {
      dirtyRef.current = true
    }
  }, [snapshot, commit, interruptActive, sampleDrift, setPhase, stopOutput])

  // 100 ms ticker while running: advances drift sampling and flushes throttled live values.
  useEffect(() => {
    if (!activeStep || phase !== 'running') return
    const id = window.setInterval(() => {
      const run = runRef.current
      if (!run || phaseRef.current !== 'running') return
      if (run.stepId === 'stick-drift') {
        sampleDrift(Date.now())
        if (phaseRef.current === 'running' && dirtyRef.current) commit(true)
      } else if (run.stepId === 'triggers' && !run.interrupted) {
        // Advance the trigger release settle window even without new snapshot steps.
        const { changed, completed } = stepInputsChanged(
          run,
          latestSnapshotRef.current.inputs,
          Date.now()
        )
        if (completed) {
          run.complete = true
          setPhase('awaiting-user')
          commit(true)
        } else if (changed || dirtyRef.current) {
          commit(true)
        }
      } else if (dirtyRef.current) {
        commit(true)
      }
    }, LIVE_COMMIT_MS)
    return () => window.clearInterval(id)
  }, [activeStep, phase, sampleDrift, commit, setPhase])

  // Window blur or a hidden window interrupts output steps only and stops
  // output. Input steps are interrupted only by a link drop or transport change.
  useEffect(() => {
    if (activeStep !== 'rumble' && activeStep !== 'lights') return
    const onBlur = (): void => {
      stopOutput()
      interruptActive()
    }
    const onVisibility = (): void => {
      if (document.hidden) {
        stopOutput()
        interruptActive()
      }
    }
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [activeStep, interruptActive, stopOutput])

  const startStep = useCallback(
    (stepId: MeasuredStepId): void => {
      const snap = latestSnapshotRef.current
      if (!snap.connected || !snap.transport) return
      if (stepId === 'bluetooth-check' && snap.transport !== 'bluetooth') return
      // Any step change stops active output before the new run starts.
      if (runRef.current) stopOutput()
      runRef.current = createGuidedTestRun(stepId, snap.transport, snap.inputs.reportMode)
      dirtyRef.current = false
      setActiveStep(stepId)
      setPhase('running')
      clearStepResult(stepId)
      commit(true)
    },
    [commit, setPhase, stopOutput]
  )

  const recordStep = useCallback((): void => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded') return
    const unresolved =
      isBluetoothUnavailableStep(run.stepId) &&
      isReportModeUnresolved(run.transport, run.reportMode)
    const outputStep = run.stepId === 'rumble' || run.stepId === 'lights'
    if (
      !canRecordStep(
        run.stepId,
        phaseRef.current,
        run.complete,
        unresolved,
        run.interrupted
      )
    ) {
      return
    }
    if (outputStep) stopOutput()
    const outcome = computeOutcome(run)
    run.outcome = outcome
    setStepResult(run.stepId, buildResult(run, outcome))
    setPhase('recorded')
    commit(true)
  }, [commit, setPhase, stopOutput])

  const skipStep = useCallback((): void => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded') return
    if (run.stepId === 'rumble' || run.stepId === 'lights') stopOutput()
    run.outcome = 'skipped'
    setStepResult(run.stepId, buildResult(run, 'skipped'))
    setPhase('recorded')
    commit(true)
  }, [commit, setPhase, stopOutput])

  const redoStep = useCallback((): void => {
    const run = runRef.current
    if (!run) return
    if (run.stepId === 'rumble' || run.stepId === 'lights') stopOutput()
    startStep(run.stepId)
  }, [startStep, stopOutput])

  const closeStep = useCallback((): void => {
    const run = runRef.current
    if (run && (run.stepId === 'rumble' || run.stepId === 'lights')) stopOutput()
    runRef.current = null
    dirtyRef.current = false
    setActiveStep(null)
    setPhase('idle')
    setLive(null)
    setPartStates((prev) => (Object.keys(prev).length === 0 ? prev : {}))
  }, [setPhase, stopOutput])

  const runOutputEffect = useCallback(
    (effectId: OutputEffectId): void => {
      const run = runRef.current
      if (!run || (run.stepId !== 'rumble' && run.stepId !== 'lights')) return
      if (phaseRef.current !== 'running' || run.interrupted) return
      const snap = latestSnapshotRef.current
      if (!snap.connected) return
      const api = outputApi()
      const seq = ++outputSeqRef.current
      run.output.sending = effectId
      run.output.errorReason = null
      commit(true)
      if (!api) {
        run.output.sent[effectId] = false
        run.output.errorReason = 'not-connected'
        run.output.sending = null
        commit(true)
        return
      }

      const finish = (result: OutputResult | null): void => {
        const current = runRef.current
        if (!current || current !== run || seq !== outputSeqRef.current) return
        const ok = Boolean(result && result.ok)
        current.output.sent[effectId] = ok
        if (!ok) current.output.errorReason = result?.reason ?? 'error'
        if (current.stepId === 'lights') {
          // Restore-to-blue after the colour's own duration, on every exit path.
          const duration = effectId.startsWith('light-')
            ? effectDuration(effectId)
            : 1000
          clearRestoreTimer()
          restoreTimerRef.current = setTimeout(() => {
            restoreTimerRef.current = null
            const still = runRef.current
            if (!still || still !== run) return
            const restoreApi = outputApi()
            void restoreLightbar(restoreApi).then((restoreResult) => {
              const after = runRef.current
              if (!after || after !== run) return
              after.output.restoreOk = Boolean(restoreResult && restoreResult.ok)
              commit(true)
            })
          }, duration + 50)
        }
        if (!ok && current.output.sending === effectId) current.output.sending = null
        if (ok && current.output.sending === effectId) current.output.sending = null
        commit(true)
      }

      if (run.stepId === 'rumble') {
        const def = RUMBLE_EFFECTS.find((effect) => effect.id === effectId)
        if (!def) {
          run.output.sending = null
          commit(true)
          return
        }
        const intensity = RUMBLE_TEST_INTENSITY
        const payload =
          effectId === 'rumble-left'
            ? { left: intensity, right: 0, durationMs: def.durationMs }
            : { left: 0, right: intensity, durationMs: def.durationMs }
        void api
          .rumble(payload)
          .then((result) => finish(result))
          .catch(() => finish({ ok: false, reason: 'error' }))
        return
      }

      const def = LIGHT_EFFECTS.find((effect) => effect.id === effectId)
      if (!def || !def.rgb) {
        run.output.sending = null
        commit(true)
        return
      }
      void api
        .lightbar({ r: def.rgb.r, g: def.rgb.g, b: def.rgb.b, durationMs: def.durationMs })
        .then((result) => finish(result))
        .catch(() => finish({ ok: false, reason: 'error' }))
    },
    [clearRestoreTimer, commit]
  )

  const confirmOutputEffect = useCallback(
    (effectId: OutputEffectId, confirm: OutputConfirm): void => {
      const run = runRef.current
      if (!run || (run.stepId !== 'rumble' && run.stepId !== 'lights')) return
      if (phaseRef.current !== 'running' || run.interrupted) return
      run.output.confirmations[effectId] = confirm
      const effects = effectDefinitions(run.stepId)
      const allConfirmed = effects.every((effect) => run.output.confirmations[effect.id] !== undefined)
      if (allConfirmed) {
        run.complete = true
        setPhase('awaiting-user')
      }
      commit(true)
    },
    [commit, setPhase]
  )

  const toggleBluetoothItem = useCallback(
    (itemId: BluetoothCheckItemId): void => {
      const run = runRef.current
      if (!run || run.stepId !== 'bluetooth-check') return
      if (phaseRef.current === 'recorded') return
      run.bluetooth.items[itemId] = !run.bluetooth.items[itemId]
      commit(true)
    },
    [commit]
  )

  // Leaving the page: stop output, cancel a running step as interrupted only if
  // no recorded result exists yet (never overwrite an existing result), and
  // discard an unrecorded awaiting-user step.
  useEffect(() => {
    return () => {
      const run = runRef.current
      if (run && (run.stepId === 'rumble' || run.stepId === 'lights')) {
        stopOutput()
        if (phaseRef.current === 'running' && !run.interrupted) {
          run.interrupted = true
          const outcome = computeOutcome(run)
          run.outcome = outcome
          setStepResultIfAbsent(run.stepId, buildResult(run, outcome))
        }
      } else if (run && phaseRef.current === 'running' && !run.interrupted) {
        run.interrupted = true
        const outcome = computeOutcome(run)
        run.outcome = outcome
        setStepResultIfAbsent(run.stepId, buildResult(run, outcome))
      }
      clearRestoreTimer()
      runRef.current = null
      phaseRef.current = 'idle'
    }
  }, [stopOutput, clearRestoreTimer])

  return {
    phase,
    activeStep,
    live,
    results,
    partStates,
    startStep,
    recordStep,
    skipStep,
    redoStep,
    closeStep,
    runOutputEffect,
    confirmOutputEffect,
    toggleBluetoothItem
  }
}

function effectDuration(effectId: OutputEffectId): number {
  return effectId === 'light-red' || effectId === 'light-green' || effectId === 'light-blue'
    ? LIGHT_EFFECTS.find((effect) => effect.id === effectId)?.durationMs ?? 1000
    : RUMBLE_EFFECTS.find((effect) => effect.id === effectId)?.durationMs ?? 1000
}

export { effectDefinitions, evaluateBluetoothCheck, BLUETOOTH_CHECK_ITEMS }
export type { OutputStepId }

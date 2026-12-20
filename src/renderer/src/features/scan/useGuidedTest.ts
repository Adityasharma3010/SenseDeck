import { useCallback, useEffect, useRef, useState } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import type { OutputApi, OutputResult } from '../../../../shared/output'
import type { TestOutcome, TestStepId, TestStepResult } from '../../../../shared/guidedTest'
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
  evaluateBluetoothCheck,
  FULL_SCAN_BANNER_MS,
  fullScanSteps,
  isAutoRecordStep,
  isBluetoothUnavailableStep,
  isFullScanStepComplete,
  isOutputRecordable,
  markBluetoothReconnected,
  observeBluetoothDisconnect,
  samePartStates,
  stepInputsChanged,
  type ActiveRun,
  type FullScanProgress,
  type GuidedLiveView,
  type GuidedPhase,
  type MeasuredStepId,
  type OutputStepId
} from './guidedStepLogic'
import {
  lightPayloadFor,
  rumblePayloadFor,
  type LightChecks,
  type MotorCheck,
  type RumbleChecks,
  type RumbleTarget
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
  /** Rumble panel: send the sliders' values to left, right or both motors. */
  sendRumble(target: RumbleTarget, left: number, right: number, durationMs: number): void
  /** Rumble panel: set one motor's checkbox. */
  setRumbleCheck(side: 'left' | 'right', check: MotorCheck): void
  /** Lightbar panel: send an RGB colour for durationMs. */
  sendLightbar(r: number, g: number, b: number, durationMs: number): void
  /** Lightbar panel: set a confirmation checkbox. */
  setLightCheck(key: keyof LightChecks, value: boolean): void
  /** Lightbar panel: restore the default blue through stopAll. */
  restoreBlue(): void
  /** Output panels: stop all output through the main service. */
  stopOutputNow(): void
  /** Bluetooth check: toggle one manual item. */
  toggleBluetoothItem(itemId: BluetoothCheckItemId): void
  /** Full scan progress (null when not in a full scan). */
  fullScan: FullScanProgress | null
  /** Start the ordered full scan from the first step. */
  startFullScan(): void
  /** Hold before the next step (current step keeps running). */
  pauseFullScan(): void
  /** Resume a paused scan and start any held next step. */
  resumeFullScan(): void
  /** End the scan; recorded results are kept. */
  stopFullScan(): void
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
  const [fullScan, setFullScan] = useState<FullScanProgress | null>(null)

  interface ScanState {
    active: boolean
    paused: boolean
    steps: MeasuredStepId[]
    index: number
    waitingNext: boolean
    banner: { stepId: MeasuredStepId; outcome: TestOutcome; auto: boolean } | null
    done: boolean
  }
  const scanRef = useRef<ScanState>({
    active: false,
    paused: false,
    steps: [],
    index: 0,
    waitingNext: false,
    banner: null,
    done: false
  })
  const scanTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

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
    if (run && (run.stepId === 'rumble' || run.stepId === 'lights')) {
      run.output.sending = null
      run.output.sendingTarget = null
    }
    void restoreLightbar(api).then((result) => {
      if (!run || runRef.current !== run) return
      run.output.restoreOk = Boolean(result && result.ok)
      if (run.stepId === 'lights' || run.stepId === 'rumble') {
        if (phaseRef.current !== 'idle') commit(true)
      }
    })
  }, [clearRestoreTimer, commit])

  const syncScan = useCallback((): void => {
    const s = scanRef.current
    if (!s.active && !s.done && s.banner === null) {
      setFullScan(null)
      return
    }
    setFullScan({
      active: s.active,
      paused: s.paused,
      index: s.index,
      total: s.steps.length,
      banner: s.banner ? { ...s.banner } : null,
      waitingNext: s.waitingNext,
      done: s.done,
      steps: [...s.steps]
    })
  }, [])

  const clearScanTimer = useCallback((): void => {
    if (scanTimerRef.current !== null) {
      clearTimeout(scanTimerRef.current)
      scanTimerRef.current = null
    }
  }, [])

  /** Ends the scan state without touching the active step or results. */
  const abortScan = useCallback((): void => {
    const s = scanRef.current
    if (!s.active && !s.done && s.banner === null) return
    clearScanTimer()
    s.active = false
    s.paused = false
    s.waitingNext = false
    s.banner = null
    s.done = false
    syncScan()
  }, [clearScanTimer, syncScan])

  const beginStepInternal = useCallback(
    (stepId: MeasuredStepId): boolean => {
      const snap = latestSnapshotRef.current
      if (!snap.connected || !snap.transport) return false
      if (stepId === 'bluetooth-check' && snap.transport !== 'bluetooth') return false
      // Any step change stops active output before the new run starts.
      if (runRef.current) stopOutput()
      runRef.current = createGuidedTestRun(stepId, snap.transport, snap.inputs.reportMode)
      dirtyRef.current = false
      setActiveStep(stepId)
      setPhase('running')
      clearStepResult(stepId)
      commit(true)
      return true
    },
    [clearStepResult, commit, setPhase, stopOutput]
  )

  const returnToIdle = useCallback((): void => {
    const run = runRef.current
    if (run && (run.stepId === 'rumble' || run.stepId === 'lights')) stopOutput()
    runRef.current = null
    dirtyRef.current = false
    setActiveStep(null)
    setPhase('idle')
    setLive(null)
    setPartStates((prev) => (Object.keys(prev).length === 0 ? prev : {}))
  }, [setPhase, stopOutput])

  const scanFinish = useCallback((): void => {
    const s = scanRef.current
    clearScanTimer()
    s.active = false
    s.paused = false
    s.waitingNext = false
    s.banner = null
    s.done = true
    returnToIdle()
    syncScan()
  }, [clearScanTimer, returnToIdle, syncScan])

  const scanAdvance = useCallback((): void => {
    const s = scanRef.current
    if (!s.active) return
    if (s.paused) {
      s.waitingNext = true
      syncScan()
      return
    }
    const next = s.index + 1
    if (next >= s.steps.length) {
      scanFinish()
      return
    }
    s.index = next
    s.waitingNext = false
    s.banner = null
    syncScan()
    if (!beginStepInternal(s.steps[next])) {
      abortScan()
    }
  }, [abortScan, beginStepInternal, scanFinish, syncScan])

  const scheduleScanAdvance = useCallback(
    (stepId: MeasuredStepId, outcome: TestOutcome, auto: boolean): void => {
      const s = scanRef.current
      if (!s.active) return
      clearScanTimer()
      s.banner = { stepId, outcome, auto }
      s.waitingNext = false
      syncScan()
      scanTimerRef.current = setTimeout(() => {
        scanTimerRef.current = null
        if (!scanRef.current.active) return
        scanAdvance()
      }, FULL_SCAN_BANNER_MS)
    },
    [clearScanTimer, scanAdvance, syncScan]
  )

  /** Auto-records a completed input step in full scan; never on interruption. */
  const autoRecordRun = useCallback(
    (run: ActiveRun): boolean => {
      if (!scanRef.current.active) return false
      if (!isAutoRecordStep(run.stepId) || run.interrupted) return false
      if (!isFullScanStepComplete(run)) return false
      const outcome = computeOutcome(run)
      run.outcome = outcome
      setStepResult(run.stepId, buildResult(run, outcome, { autoRecorded: true }))
      setPhase('recorded')
      commit(true)
      scheduleScanAdvance(run.stepId, outcome, true)
      return true
    },
    [commit, scheduleScanAdvance, setPhase]
  )

  const handleStepCompleted = useCallback(
    (run: ActiveRun): void => {
      run.complete = true
      if (autoRecordRun(run)) return
      setPhase('awaiting-user')
      commit(true)
    },
    [autoRecordRun, commit, setPhase]
  )

  const interruptActive = useCallback((allowBluetoothCheck = false): void => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded' || run.interrupted) return
    if (run.stepId === 'bluetooth-check' && !allowBluetoothCheck) return
    run.interrupted = true
    run.output.sending = null
    run.output.sendingTarget = null
    abortScan()
    if (phaseRef.current === 'running') {
      setPhase('awaiting-user')
    }
    commit(true)
  }, [abortScan, commit, setPhase])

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
        run.driftRestarted = false
        handleStepCompleted(run)
        return 'completed'
      }
      return 'sampling'
    },
    [commit, handleStepCompleted]
  )

  // Per-snapshot measurement in refs; commits React state only on real changes.
  useEffect(() => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded') return

    if (!snapshot.connected) {
      if (run.stepId === 'bluetooth-check') {
        // The BT check observes a link drop instead of interrupting: record
        // whether inputs cleared, keep the step (and any full scan) open.
        if (observeBluetoothDisconnect(run, snapshot.inputs)) commit(true)
        return
      }
      const outputStep =
        run.stepId === 'rumble' || run.stepId === 'lights'
      if (outputStep) stopOutput()
      interruptActive()
      return
    }

    if (run.stepId === 'bluetooth-check') {
      // Same-transport reconnect (including reportMode still null) keeps the
      // step open. A null transport while connected is unresolved, not a
      // transport change. Only a confirmed different transport interrupts.
      if (snapshot.transport === null) return
      if (snapshot.transport !== run.transport) {
        interruptActive(true)
        return
      }
      if (markBluetoothReconnected(run)) {
        // Same-transport reconnect clears the offline state.
        commit(true)
      }
    } else if (snapshot.transport !== run.transport) {
      // A reconnect on a different transport still interrupts (and aborts a scan).
      const outputStep =
        run.stepId === 'rumble' || run.stepId === 'lights'
      if (outputStep) stopOutput()
      interruptActive()
      return
    }

    // Bluetooth check keeps its last known report mode while a reconnect
    // report is still null; null is not a transport change.
    const nextReportMode = snapshot.inputs.reportMode
    const reportModeChanged =
      run.stepId === 'bluetooth-check' && nextReportMode === null
        ? false
        : run.reportMode !== nextReportMode
    if (reportModeChanged) run.reportMode = nextReportMode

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
      if (
        phaseRef.current === 'running' &&
        scanRef.current.active &&
        autoRecordRun(run)
      ) {
        return
      }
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
      handleStepCompleted(run)
      return
    }
    if (
      scanRef.current.active &&
      isAutoRecordStep(run.stepId) &&
      isFullScanStepComplete(run) &&
      autoRecordRun(run)
    ) {
      return
    }
    if (reportModeChanged) {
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
  }, [snapshot, autoRecordRun, commit, handleStepCompleted, interruptActive, sampleDrift, stopOutput])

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
          handleStepCompleted(run)
        } else if (changed || dirtyRef.current) {
          commit(true)
        }
      } else if (dirtyRef.current) {
        commit(true)
      }
    }, LIVE_COMMIT_MS)
    return () => window.clearInterval(id)
  }, [activeStep, phase, sampleDrift, commit, handleStepCompleted])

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
      // Choosing a single step manually leaves full-scan mode.
      abortScan()
      beginStepInternal(stepId)
    },
    [abortScan, beginStepInternal]
  )

  const recordStep = useCallback((): void => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded') return
    const unresolved =
      isBluetoothUnavailableStep(run.stepId) &&
      isReportModeUnresolved(run.transport, run.reportMode)
    const outputStep = run.stepId === 'rumble' || run.stepId === 'lights'
    // Manual panels: Record needs the send/checkbox gates (or a send failure).
    if (outputStep && !isOutputRecordable(run)) return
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
    if (scanRef.current.active) scheduleScanAdvance(run.stepId, outcome, false)
  }, [commit, scheduleScanAdvance, setPhase, stopOutput])

  const skipStep = useCallback((): void => {
    const run = runRef.current
    if (!run || phaseRef.current === 'recorded') return
    if (run.stepId === 'rumble' || run.stepId === 'lights') stopOutput()
    run.outcome = 'skipped'
    setStepResult(run.stepId, buildResult(run, 'skipped'))
    setPhase('recorded')
    commit(true)
    if (scanRef.current.active) scheduleScanAdvance(run.stepId, 'skipped', false)
  }, [commit, scheduleScanAdvance, setPhase, stopOutput])

  const redoStep = useCallback((): void => {
    const run = runRef.current
    if (!run) return
    if (run.stepId === 'rumble' || run.stepId === 'lights') stopOutput()
    startStep(run.stepId)
  }, [startStep, stopOutput])

  const closeStep = useCallback((): void => {
    if (scanRef.current.active) abortScan()
    const run = runRef.current
    if (run && (run.stepId === 'rumble' || run.stepId === 'lights')) stopOutput()
    runRef.current = null
    dirtyRef.current = false
    setActiveStep(null)
    setPhase('idle')
    setLive(null)
    setPartStates((prev) => (Object.keys(prev).length === 0 ? prev : {}))
  }, [abortScan, setPhase, stopOutput])

  const sendRumble = useCallback(
    (target: RumbleTarget, left: number, right: number, durationMs: number): void => {
      const run = runRef.current
      if (!run || run.stepId !== 'rumble') return
      if (phaseRef.current !== 'running' || run.interrupted) return
      const snap = latestSnapshotRef.current
      const api = outputApi()
      const payload = rumblePayloadFor(target, left, right, durationMs)
      const seq = ++outputSeqRef.current
      run.output.sending = 'rumble'
      run.output.sendingTarget = target
      run.output.errorReason = null
      commit(true)

      const fail = (reason: string): void => {
        run.output.sending = null
        run.output.sendingTarget = null
        run.output.errorReason = reason
        run.complete = isOutputRecordable(run)
        commit(true)
      }
      if (!snap.connected || !api) {
        fail('not-connected')
        return
      }
      const finish = (result: OutputResult | null): void => {
        const current = runRef.current
        if (!current || current !== run || seq !== outputSeqRef.current) return
        const ok = Boolean(result && result.ok)
        current.output.sending = null
        current.output.sendingTarget = null
        if (!ok) {
          current.output.errorReason = result?.reason ?? 'error'
          current.complete = isOutputRecordable(current)
          commit(true)
          return
        }
        current.output.rumbleSendCount += 1
        if (target === 'left' || target === 'both') current.output.rumbleLeftSends += 1
        if (target === 'right' || target === 'both') current.output.rumbleRightSends += 1
        current.output.lastRumble = payload
        current.complete = isOutputRecordable(current)
        commit(true)
      }
      void api
        .rumble(payload)
        .then((result) => finish(result))
        .catch(() => finish({ ok: false, reason: 'error' }))
    },
    [commit]
  )

  const setRumbleCheck = useCallback(
    (side: 'left' | 'right', check: MotorCheck): void => {
      const run = runRef.current
      if (!run || run.stepId !== 'rumble') return
      if (phaseRef.current === 'recorded') return
      const next: RumbleChecks = { ...run.output.rumbleChecks, [side]: check }
      run.output.rumbleChecks = next
      run.complete = isOutputRecordable(run)
      commit(true)
    },
    [commit]
  )

  const sendLightbar = useCallback(
    (r: number, g: number, b: number, durationMs: number): void => {
      const run = runRef.current
      if (!run || run.stepId !== 'lights') return
      if (phaseRef.current !== 'running' || run.interrupted) return
      const snap = latestSnapshotRef.current
      const api = outputApi()
      const payload = lightPayloadFor(r, g, b, durationMs)
      const seq = ++outputSeqRef.current
      run.output.sending = 'lightbar'
      run.output.errorReason = null
      clearRestoreTimer()
      commit(true)

      const fail = (reason: string): void => {
        run.output.sending = null
        run.output.errorReason = reason
        run.complete = isOutputRecordable(run)
        commit(true)
      }
      if (!snap.connected || !api) {
        fail('not-connected')
        return
      }
      const finish = (result: OutputResult | null): void => {
        const current = runRef.current
        if (!current || current !== run || seq !== outputSeqRef.current) return
        const ok = Boolean(result && result.ok)
        current.output.sending = null
        if (!ok) {
          current.output.errorReason = result?.reason ?? 'error'
          current.complete = isOutputRecordable(current)
          commit(true)
          return
        }
        current.output.lightSendCount += 1
        current.output.lastLight = payload
        current.complete = isOutputRecordable(current)
        // Restore-to-blue when the duration ends; Stop/Restore/exit paths also stopAll.
        restoreTimerRef.current = setTimeout(() => {
          restoreTimerRef.current = null
          const still = runRef.current
          if (!still || still !== run) return
          void restoreLightbar(outputApi()).then((restoreResult) => {
            const after = runRef.current
            if (!after || after !== run) return
            after.output.restoreOk = Boolean(restoreResult && restoreResult.ok)
            commit(true)
          })
        }, payload.durationMs + 50)
        commit(true)
      }
      void api
        .lightbar(payload)
        .then((result) => finish(result))
        .catch(() => finish({ ok: false, reason: 'error' }))
    },
    [clearRestoreTimer, commit]
  )

  const setLightCheck = useCallback(
    (key: keyof LightChecks, value: boolean): void => {
      const run = runRef.current
      if (!run || run.stepId !== 'lights') return
      if (phaseRef.current === 'recorded') return
      run.output.lightChecks = { ...run.output.lightChecks, [key]: value }
      run.complete = isOutputRecordable(run)
      commit(true)
    },
    [commit]
  )

  const restoreBlue = useCallback((): void => {
    const run = runRef.current
    if (!run || (run.stepId !== 'rumble' && run.stepId !== 'lights')) return
    if (phaseRef.current === 'recorded') return
    stopOutput()
  }, [stopOutput])

  const stopOutputNow = useCallback((): void => {
    const run = runRef.current
    if (!run || (run.stepId !== 'rumble' && run.stepId !== 'lights')) return
    stopOutput()
  }, [stopOutput])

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

  const startFullScan = useCallback((): void => {
    const snap = latestSnapshotRef.current
    if (!snap.connected || !snap.transport) return
    if (runRef.current) {
      if (runRef.current.stepId === 'rumble' || runRef.current.stepId === 'lights') stopOutput()
      runRef.current = null
    }
    setLive(null)
    setPartStates((prev) => (Object.keys(prev).length === 0 ? prev : {}))
    const steps = fullScanSteps(snap.transport)
    if (steps.length === 0) return
    clearScanTimer()
    scanRef.current = {
      active: true,
      paused: false,
      steps,
      index: 0,
      waitingNext: false,
      banner: null,
      done: false
    }
    syncScan()
    if (!beginStepInternal(steps[0])) abortScan()
  }, [abortScan, beginStepInternal, clearScanTimer, stopOutput, syncScan])

  const pauseFullScan = useCallback((): void => {
    if (!scanRef.current.active) return
    scanRef.current.paused = true
    syncScan()
  }, [syncScan])

  const resumeFullScan = useCallback((): void => {
    const s = scanRef.current
    if (!s.active) return
    s.paused = false
    if (s.waitingNext) {
      s.waitingNext = false
      syncScan()
      scanAdvance()
      return
    }
    syncScan()
  }, [scanAdvance, syncScan])

  const stopFullScan = useCallback((): void => {
    if (!scanRef.current.active) return
    clearScanTimer()
    const s = scanRef.current
    s.active = false
    s.paused = false
    s.waitingNext = false
    s.banner = null
    s.done = false
    returnToIdle()
    syncScan()
  }, [clearScanTimer, returnToIdle, syncScan])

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
      clearScanTimer()
      scanRef.current = {
        active: false,
        paused: false,
        steps: [],
        index: 0,
        waitingNext: false,
        banner: null,
        done: false
      }
      runRef.current = null
      phaseRef.current = 'idle'
    }
  }, [stopOutput, clearRestoreTimer, clearScanTimer])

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
    sendRumble,
    setRumbleCheck,
    sendLightbar,
    setLightCheck,
    restoreBlue,
    stopOutputNow,
    toggleBluetoothItem,
    fullScan,
    startFullScan,
    pauseFullScan,
    resumeFullScan,
    stopFullScan
  }
}

export { evaluateBluetoothCheck, BLUETOOTH_CHECK_ITEMS }
export type { OutputStepId }

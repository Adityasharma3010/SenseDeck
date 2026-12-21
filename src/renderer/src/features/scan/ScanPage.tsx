import { useCallback, useEffect, useRef, useState } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { canRecordStep } from './measurements'
import { FocusStage } from './FocusStage'
import { ManualOutputControls } from './ManualOutputControls'
import { MissionRail } from './MissionRail'
import { SummarySheet } from './SummarySheet'
import { useGuidedTest } from './useGuidedTest'
import '../../styles/hangar-panels.css'
import './scan.css'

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

export function ScanPage({ snapshot }: { snapshot: ControllerSnapshot }) {
  const transport = snapshot.transport
  const reportMode = snapshot.inputs.reportMode
  const test = useGuidedTest(snapshot)
  const [showSummary, setShowSummary] = useState(false)
  const [infoOpen, setInfoOpen] = useState(false)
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
  const recordedCount = Object.keys(test.results).length

  const toggleInfo = useCallback(() => setInfoOpen((value) => !value), [])
  const closeSummary = useCallback(() => setShowSummary(false), [])

  // Auto-open the debrief when the full scan finishes.
  useEffect(() => {
    if (test.fullScan?.done) setShowSummary(true)
  }, [test.fullScan?.done])

  return (
    <div className="hangar-page scan-page">
      <header className="scan-head">
        <div className="scan-title">
          <p className="hud-label">Hangar / Scan</p>
          <h1>Guided Full Test</h1>
          <p className="scan-system-line" data-online={snapshot.connected ? 'true' : 'false'}>
            SYSTEM DIAGNOSTIC — {snapshot.connected ? 'UNIT ONLINE' : 'UNIT OFFLINE'}
          </p>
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
        <MissionRail
          activeStep={test.activeStep}
          phase={test.phase}
          results={test.results}
          connected={snapshot.connected}
          transport={transport}
          onSelect={test.startStep}
          scanProgress={test.fullScan}
        />
        <FocusStage
          snapshot={snapshot}
          partStates={test.partStates}
          graphicHostRef={scanHostRef}
          live={test.live}
          results={test.results}
          phase={test.phase}
          activeStep={test.activeStep}
          onSelect={test.startStep}
          onStartFullScan={test.startFullScan}
          fullScan={test.fullScan}
        />
      </div>

      <ManualOutputControls
        live={test.live}
        recordedResult={recordedResult}
        canRecord={canRecord}
        connected={snapshot.connected}
        infoOpen={infoOpen}
        onToggleInfo={toggleInfo}
        onSendRumble={test.sendRumble}
        onSetRumbleCheck={test.setRumbleCheck}
        onSendLightbar={test.sendLightbar}
        onSetLightCheck={test.setLightCheck}
        onRestoreBlue={test.restoreBlue}
        onStopOutput={test.stopOutputNow}
        onToggleBluetooth={test.toggleBluetoothItem}
        onRecord={test.recordStep}
        onSkip={test.skipStep}
        onRedo={test.redoStep}
        onClose={test.closeStep}
        onSummary={() => setShowSummary((value) => !value)}
        fullScan={test.fullScan}
        onPauseScan={test.pauseFullScan}
        onResumeScan={test.resumeFullScan}
        onStopScan={test.stopFullScan}
      />

      {showSummary && <SummarySheet results={test.results} onClose={closeSummary} />}
    </div>
  )
}

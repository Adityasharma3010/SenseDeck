import { memo, useEffect, useMemo, useRef, type RefObject } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { ControllerGraphic } from '../../components/controller/ControllerGraphic'
import { FeelHud } from './FeelHud'
import { PresetBar } from './PresetBar'
import { TriggerControls } from './TriggerControls'
import { useFeelOutput } from './useFeelOutput'
import type { PartStateMap } from '../scan/partStates'
import '../../styles/hangar-panels.css'
import './feel.css'

function transportLabel(transport: ControllerSnapshot['transport']): string {
  if (transport === 'usb') return 'USB'
  if (transport === 'bluetooth') return 'Bluetooth'
  return 'No link'
}

function clampPull(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
}

/**
 * Static X-ray shell; re-renders only when the link state, artwork, part
 * states or host ref change, not on every 16 ms snapshot tick.
 */
const FeelStage = memo(
  function FeelStage({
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
        aria-label="Controller view"
      >
        <div className="scan-stage-head">
          <span className="hud-label">Feel</span>
          <span className="scan-stage-note">Trigger pull preview</span>
        </div>
        <div className="scan-viewport">
          <ControllerGraphic
            snapshot={snapshot}
            variant="scan"
            partStates={partStates}
            graphicHostRef={graphicHostRef}
          />
        </div>
      </section>
    )
  },
  (prev, next) =>
    prev.snapshot.connected === next.snapshot.connected &&
    prev.snapshot.bodyColor === next.snapshot.bodyColor &&
    prev.partStates === next.partStates &&
    prev.graphicHostRef === next.graphicHostRef
)

export function FeelPage({ snapshot }: { snapshot: ControllerSnapshot }) {
  const connected = snapshot.connected
  const transport = snapshot.transport
  const output = useFeelOutput(connected)
  const hostRef = useRef<HTMLDivElement | null>(null)
  const l2PctRef = useRef<HTMLSpanElement | null>(null)
  const r2PctRef = useRef<HTMLSpanElement | null>(null)
  const lastPullRef = useRef({ l2: -1, r2: -1, l2Pct: -1, r2Pct: -1 })

  // Live L2/R2 pull on the X-ray: CSS custom properties written straight to
  // the SVG host (same mechanism as Bay/Scan), only when the value changes.
  // Pull % spans are updated through refs, never React state.
  useEffect(() => {
    const host = hostRef.current
    const raw = snapshot.connected ? snapshot.inputs.triggers : { l2: 0, r2: 0 }
    const l2 = clampPull(raw.l2)
    const r2 = clampPull(raw.r2)
    const l2Pct = Math.round(l2 * 100)
    const r2Pct = Math.round(r2 * 100)
    const prev = lastPullRef.current
    if (host && prev.l2 !== l2) {
      host.style.setProperty('--l2-pull', String(l2))
      prev.l2 = l2
    }
    if (host && prev.r2 !== r2) {
      host.style.setProperty('--r2-pull', String(r2))
      prev.r2 = r2
    }
    if (prev.l2Pct !== l2Pct && l2PctRef.current) {
      l2PctRef.current.textContent = `${l2Pct}%`
      prev.l2Pct = l2Pct
    }
    if (prev.r2Pct !== r2Pct && r2PctRef.current) {
      r2PctRef.current.textContent = `${r2Pct}%`
      prev.r2Pct = r2Pct
    }
  }, [snapshot.connected, snapshot.inputs.triggers])

  // Outline a trigger only while that side has a non-off effect sent; clears
  // with the readout (reset, Stop all, blur, hide, disconnect).
  const partStates = useMemo<PartStateMap>(() => {
    const states: PartStateMap = {}
    if (output.sent.left && !output.sent.left.failed && output.sent.left.mode !== 'off') {
      states.l2 = 'active'
    }
    if (output.sent.right && !output.sent.right.failed && output.sent.right.mode !== 'off') {
      states.r2 = 'active'
    }
    return states
  }, [output.sent])

  return (
    <div className="hangar-page feel-page">
      <header className="scan-head">
        <div className="scan-title">
          <p className="hud-label">Hangar / Feel</p>
          <h1>Feel</h1>
          <p className="scan-system-line" data-online={connected ? 'true' : 'false'}>
            TRIGGER OUTPUT — {connected ? 'UNIT ONLINE' : 'UNIT OFFLINE'}
          </p>
        </div>

        <div className="scan-link" aria-live="polite">
          <div className="scan-link-chip">
            <span className="scan-link-key">Transport</span>
            <strong className="scan-link-val" data-mode={transport ?? 'offline'}>
              {transportLabel(transport)}
            </strong>
          </div>
        </div>
      </header>

      <div className="feel-layout">
        <FeelStage
          snapshot={snapshot}
          partStates={partStates}
          graphicHostRef={hostRef}
        />
        <FeelHud
          modes={output.modes}
          sent={output.sent}
          l2PctRef={l2PctRef}
          r2PctRef={r2PctRef}
          output={output}
        />
      </div>

      <PresetBar output={output} />

      <section className="hangar-panel feel-bar" aria-label="Trigger controls">
        <TriggerControls output={output} />
      </section>
    </div>
  )
}

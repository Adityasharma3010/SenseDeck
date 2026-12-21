import { memo, type RefObject } from 'react'
import type { TriggerEffectMode, TriggerSide } from '../../../../shared/output'
import { MODE_LABEL } from './triggerConfig'
import { HapticsControls } from './HapticsControls'
import type { FeelOutput, SentReadout } from './useFeelOutput'

const SIDE_LABEL: Record<TriggerSide, string> = { left: 'L2', right: 'R2' }

function ReadoutSide({
  side,
  mode,
  sent,
  pctRef
}: {
  side: TriggerSide
  mode: TriggerEffectMode
  sent: SentReadout | null
  pctRef: RefObject<HTMLSpanElement | null>
}) {
  const applied = sent !== null && !sent.failed && sent.mode !== 'off'
  return (
    <div className="feel-readout" data-side={side} data-applied={applied ? 'true' : 'false'}>
      <div className="feel-readout-head">
        <span className="feel-readout-side">{SIDE_LABEL[side]}</span>
        <span className="feel-readout-pull-label">Pull</span>
        <span className="feel-readout-pct" ref={pctRef}>
          0%
        </span>
      </div>
      <div className="feel-readout-row">
        <span className="feel-readout-key">Mode</span>
        <span className="feel-readout-val">{MODE_LABEL[mode]}</span>
      </div>
      <div className="feel-readout-row">
        <span className="feel-readout-key">Sent</span>
        <span className="feel-readout-val" data-state={sent ? (sent.failed ? 'fail' : 'ok') : 'none'}>
          {sent
            ? sent.failed
              ? `Not applied · ${sent.failed}`
              : sent.text
            : '—'}
        </span>
      </div>
    </div>
  )
}

function FeelHudView({
  modes,
  sent,
  l2PctRef,
  r2PctRef,
  output
}: {
  modes: Record<TriggerSide, TriggerEffectMode>
  sent: Record<TriggerSide, SentReadout | null>
  l2PctRef: RefObject<HTMLSpanElement | null>
  r2PctRef: RefObject<HTMLSpanElement | null>
  output: FeelOutput
}) {
  return (
    <aside className="hangar-panel feel-hud" aria-label="Trigger and haptics readouts">
      <div className="feel-hud-scroll">
        <span className="hud-label">Readouts</span>
        <ReadoutSide side="left" mode={modes.left} sent={sent.left} pctRef={l2PctRef} />
        <ReadoutSide side="right" mode={modes.right} sent={sent.right} pctRef={r2PctRef} />
        <HapticsControls output={output} />
      </div>
    </aside>
  )
}

/**
 * Pull percentages are written straight into the pct spans via refs, so this
 * panel only re-renders when a mode or the sent readout changes.
 */
export const FeelHud = memo(FeelHudView, (prev, next) => {
  return (
    prev.modes.left === next.modes.left &&
    prev.modes.right === next.modes.right &&
    prev.sent.left === next.sent.left &&
    prev.sent.right === next.sent.right &&
    prev.output === next.output &&
    prev.l2PctRef === next.l2PctRef &&
    prev.r2PctRef === next.r2PctRef
  )
})

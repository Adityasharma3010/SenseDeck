import type { ReactNode } from 'react'
import { useEffect, useState } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { batteryPercent, transportLabel } from '../../lib/battery'
import { ScrambleValue } from '../motion/ScrambleValue'
import { StickScope } from '../input/StickScope'

const CHARGE_LABEL: Record<ControllerSnapshot['battery']['charge'], string> = {
  charging: 'Charging',
  discharging: 'Discharging',
  full: 'Full',
  'abnormal-voltage': 'Voltage warning',
  'abnormal-temperature': 'Temperature warning',
  'charging-error': 'Charge error',
  unknown: 'Unknown'
}

function useNow(): number {
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [])

  return now
}

function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const seconds = total % 60

  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
}

function formatAge(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  if (total < 60) return `${total} s`
  const minutes = Math.floor(total / 60)
  if (minutes < 60) return `${minutes} m ${String(total % 60).padStart(2, '0')} s`
  const hours = Math.floor(minutes / 60)
  return `${hours} h ${String(minutes % 60).padStart(2, '0')} m`
}

// Reports stream at hundreds per second; a whole-second reading would sawtooth
// between heartbeats, so keep sub-second ages coarse and honest.
function formatReportAge(ms: number): string {
  return ms < 1000 ? '<1 s' : `${Math.floor(ms / 1000)} s`
}

function HudPanel({
  index,
  title,
  live,
  children
}: {
  index: string
  title: string
  live: boolean
  children: ReactNode
}) {
  return (
    <section className={`hud-panel ${live ? '' : 'is-idle'}`} aria-label={title}>
      <header className="hud-panel-head">
        <span className="hud-panel-id">{index}</span>
        <h2>{title}</h2>
        <span className="hud-panel-state">
          <span className="hud-panel-dot" aria-hidden="true" />
          {live ? 'Online' : 'No link'}
        </span>
      </header>
      <div className="hud-panel-rule" aria-hidden="true" />
      {children}
    </section>
  )
}

function HudRows({ children }: { children: ReactNode }) {
  return <dl className="hud-rows">{children}</dl>
}

function HudRow({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="hud-row">
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  )
}

function LinkPanel({ snapshot }: { snapshot: ControllerSnapshot }) {
  const now = useNow()
  const connected = snapshot.connected

  const uptime = snapshot.connectedAt === null ? null : now - snapshot.connectedAt
  const reportAge = snapshot.lastReportAt === null ? null : now - snapshot.lastReportAt

  return (
    <HudPanel index="01" title="Link" live={connected}>
      <HudRows>
        <HudRow label="Transport" value={connected ? transportLabel(snapshot.transport) : '--'} />
        <HudRow label="Uptime" value={uptime === null ? '--' : formatDuration(uptime)} />
        <HudRow
          label="Last report"
          value={reportAge === null ? '--' : formatReportAge(reportAge)}
        />
        <HudRow
          label="Reports"
          value={
            snapshot.reportRate === null ? (
              '--'
            ) : (
              <>
                <ScrambleValue value={snapshot.reportRate} scramble={false} duration={0.45} />/s
              </>
            )
          }
        />
      </HudRows>
    </HudPanel>
  )
}

function PowerPanel({ snapshot }: { snapshot: ControllerSnapshot }) {
  const now = useNow()
  const connected = snapshot.connected
  const known = connected && snapshot.battery.known
  const percent = connected ? batteryPercent(snapshot.battery.level) : null
  const fullPercent = connected ? batteryPercent(snapshot.battery.fullAtLevel) : null
  const changedAgo =
    snapshot.battery.changedAt === null ? null : now - snapshot.battery.changedAt

  const charge = !connected
    ? '--'
    : known
      ? CHARGE_LABEL[snapshot.battery.charge]
      : 'Reading…'

  return (
    <HudPanel index="02" title="Power" live={connected}>
      <HudRows>
        <HudRow label="Charge" value={charge} />
        <HudRow
          label="Level"
          value={
            percent === null ? (
              '--'
            ) : (
              <>
                <ScrambleValue value={percent} scramble={false} />%
              </>
            )
          }
        />
        <HudRow
          label="Full reported at"
          value={
            snapshot.battery.charge === 'full' && fullPercent !== null ? `${fullPercent}%` : '--'
          }
        />
        <HudRow
          label="Last change"
          value={changedAgo === null ? '--' : `${formatAge(changedAgo)} ago`}
        />
      </HudRows>
    </HudPanel>
  )
}

function StickPanel({
  index,
  title,
  side,
  pressed
}: {
  index: string
  title: string
  side: 'left' | 'right'
  pressed: boolean
}) {
  return (
    <HudPanel index={index} title={title} live>
      <StickScope side={side} pressed={pressed} />
    </HudPanel>
  )
}

export function BayTelemetry({ snapshot }: { snapshot: ControllerSnapshot }) {
  const connected = snapshot.connected
  const buttons = snapshot.inputs.buttons
  return (
    <>
      <div className="bay-telemetry bay-telemetry--left">
        <LinkPanel snapshot={snapshot} />
        {connected && (
          <StickPanel index="03" title="Stick L" side="left" pressed={buttons.l3} />
        )}
      </div>
      <div className="bay-telemetry bay-telemetry--right">
        <PowerPanel snapshot={snapshot} />
        {connected && (
          <StickPanel index="04" title="Stick R" side="right" pressed={buttons.r3} />
        )}
      </div>
    </>
  )
}

import { useEffect, useState, type CSSProperties } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { ControllerGraphic } from '../../components/controller/ControllerGraphic'
import { usePresence } from '../../lib/usePresence'
import { lightbarState } from '../../lib/lightbar'
import { ConnectionBeam } from './ConnectionBeam'
import { EnergyBlade } from './EnergyBlade'
import { BayTelemetry } from './HudPanels'
import { PowerReadout } from './PowerReadout'
import { ReactorRing } from './ReactorRing'
import { TriggerHud } from './TriggerHud'

export function BayPage({ snapshot }: { snapshot: ControllerSnapshot }) {
  const connected = snapshot.connected
  const charging = connected && snapshot.battery.charge === 'charging'
  const controller = usePresence(connected, 1100)
  const empty = usePresence(!connected)
  const [canvasHost, setCanvasHost] = useState<HTMLDivElement | null>(null)
  const [windowFocused, setWindowFocused] = useState(true)
  const bar = lightbarState(snapshot)
  const triggers = windowFocused ? snapshot.inputs.triggers : { l2: 0, r2: 0 }
  const sceneStyle = {
    ['--l2-pull' as string]: triggers.l2,
    ['--r2-pull' as string]: triggers.r2,
    ...(bar ? { ['--lightbar' as string]: bar.color } : {})
  } as CSSProperties

  useEffect(() => {
    const onBlur = (): void => setWindowFocused(false)
    const onFocus = (): void => setWindowFocused(true)
    window.addEventListener('blur', onBlur)
    window.addEventListener('focus', onFocus)
    return () => {
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('focus', onFocus)
    }
  }, [])

  return (
    <>
      <div className="blade-backdrop" ref={setCanvasHost} aria-hidden="true" />
      <div className="ring-stack">
        {empty.mounted && (
          <div className={`scene-layer scene-empty ${empty.visible ? 'is-visible' : ''}`}>
            <div className="dock-pad" aria-hidden="true" />
            <div className="pairing pairing--center">
              <p className="hud-label">Link procedure</p>
              <div className="pairing-rule" aria-hidden="true" />
              <h2>Awaiting link</h2>
              <ol>
                <li>
                  <span className="step">01</span>
                  <span>Connect a USB-C cable.</span>
                </li>
                <li>
                  <span className="step">02</span>
                  <span>
                    Or hold <kbd>PS</kbd> + <kbd>Create</kbd> until the lightbar flashes twice.
                  </span>
                </li>
              </ol>
              <p className="waiting">
                <span className="wait-dot" aria-hidden="true" /> Waiting for controller
              </p>
            </div>
          </div>
        )}

        {controller.mounted && (
          <div
            className={`scene-layer scene-connected ${controller.visible ? 'is-visible' : ''}`}
            style={sceneStyle}
          >
            <div className="floor-shadow" aria-hidden="true" />
            {connected && snapshot.transport && <ConnectionBeam transport={snapshot.transport} />}
            <TriggerHud snapshot={snapshot} focused={windowFocused} />
            <ControllerGraphic snapshot={snapshot} />
          </div>
        )}

        <ReactorRing level={connected ? snapshot.battery.level : null} charging={charging} />
        <PowerReadout snapshot={snapshot} emptyLabel={connected ? undefined : 'No controller'} />
        <BayTelemetry snapshot={snapshot} />
        <EnergyBlade snapshot={snapshot} canvasHost={canvasHost} />
      </div>
    </>
  )
}

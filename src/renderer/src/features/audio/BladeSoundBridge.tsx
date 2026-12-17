import { useEffect } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { useBladeDisplay } from '../../lib/bladeDisplay'
import { onBladeCue } from '../motion/bladeCues'
import { bladeSound } from './bladeSound'

/**
 * Wires the presentation-only blade display state and the connect/disconnect
 * cues into the Web Audio engine. Ignite/retract play on any page; the idle
 * hum and red-state layers are only active on the Bay. Never writes to the
 * snapshot or any controller logic.
 */
export function BladeSoundBridge({
  snapshot,
  onBay
}: {
  snapshot: ControllerSnapshot
  onBay: boolean
}) {
  const display = useBladeDisplay(snapshot)

  useEffect(() => {
    return onBladeCue((cue, detail) => {
      if (detail?.silent) return
      if (cue === 'ignite') bladeSound.ignite()
      else bladeSound.retract()
    })
  }, [])

  useEffect(() => {
    bladeSound.setState(display, onBay)
  }, [display, onBay])

  useEffect(() => {
    const apply = (): void => bladeSound.setHidden(document.hidden)
    document.addEventListener('visibilitychange', apply)
    apply()
    return () => document.removeEventListener('visibilitychange', apply)
  }, [])

  return null
}

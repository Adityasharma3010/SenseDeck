import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useMotion } from './MotionProvider'
import { bladeSound } from '../audio/bladeSound'
import {
  hasBooted,
  markBooted,
  playBootIntro,
  type BootIntroHandle
} from './timelines/boot'

/**
 * Full-window boot veil. It is purely visual: the live app renders and keeps
 * receiving snapshot updates underneath it, so nothing shown after the intro
 * can be stale and the connection pipeline is never gated by it.
 */
export function BootLayer() {
  const { fx, reducedMotion, bootToken } = useMotion()
  const [visible, setVisible] = useState(true)
  const startedFor = useRef(-1)
  const handle = useRef<BootIntroHandle | null>(null)
  const veilRef = useRef<HTMLDivElement>(null)
  const flashRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    // Nothing plays during the boot intro, including the idle hum/red layers.
    if (visible) {
      bladeSound.setBootActive(true)
    } else {
      bladeSound.setBootActive(false)
    }
  }, [visible])

  useEffect(() => {
    if (bootToken > 0) setVisible(true)
  }, [bootToken])

  useLayoutEffect(() => {
    if (!visible) return
    if (startedFor.current === bootToken) return

    if (bootToken === 0) {
      if (hasBooted()) {
        setVisible(false)
        return
      }
      markBooted()
    }

    const veil = veilRef.current
    const flash = flashRef.current
    const root = document.querySelector<HTMLElement>('.app')
    if (!veil || !flash || !root) {
      setVisible(false)
      return
    }

    const token = bootToken
    startedFor.current = token

    // A replay while a boot is already running: finish the old one without
    // letting its onDone hide the veil the new run is about to use.
    handle.current?.skip()

    handle.current = playBootIntro({
      root,
      veil,
      flash,
      fx,
      reduced: reducedMotion,
      onDone: () => {
        if (startedFor.current === token) setVisible(false)
      }
    })
  }, [visible, bootToken, fx, reducedMotion])

  if (!visible) return null

  return (
    <>
      <div ref={veilRef} className="boot-veil" aria-hidden="true">
        <span className="boot-word">SENSEDECK</span>
        <span className="boot-skip">Press any key to skip</span>
      </div>
      <div ref={flashRef} className="boot-flash" aria-hidden="true" />
    </>
  )
}

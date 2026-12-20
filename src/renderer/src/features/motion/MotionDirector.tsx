import { useEffect, useRef } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { useMotion } from './MotionProvider'
import { emitBladeCue } from './bladeCues'
import { playConnect } from './timelines/connect'
import { playDisconnect } from './timelines/disconnect'
import { consumeLaunchConnected } from '../../lib/controllerStore'

/**
 * Watches only the presentation-level connection flag. It never writes to the
 * snapshot, battery or IPC; every timeline is a reaction to state the main
 * process already owns.
 */
export function MotionDirector({ snapshot }: { snapshot: ControllerSnapshot }) {
  const { fx, reducedMotion } = useMotion()
  const previousConnected = useRef(snapshot.connected)
  const levelRef = useRef<number | null>(snapshot.battery.level)
  const connectHandle = useRef<{ setLevel: (level: number) => void } | null>(null)
  const launchHandled = useRef(false)

  levelRef.current = snapshot.battery.level

  useEffect(() => {
    const wasConnected = previousConnected.current
    previousConnected.current = snapshot.connected
    if (wasConnected === snapshot.connected) return

    // Connect/disconnect burst frames must never count toward the tier drop.
    fx.warmupLink()

    // Launch with the controller already connected: no ignite sound.
    let silent = false
    if (!launchHandled.current) {
      launchHandled.current = true
      silent = snapshot.connected && consumeLaunchConnected()
    }

    const root = document.querySelector<HTMLElement>('.app')
    if (!root) return

    let firstFrame = 0
    let secondFrame = 0

    if (snapshot.connected) {
      // Let the scene mount and the ring re-render before animating them.
      firstFrame = requestAnimationFrame(() => {
        secondFrame = requestAnimationFrame(() => {
          const handle = playConnect({
            root,
            fx,
            reduced: reducedMotion,
            level: levelRef.current,
            silent
          })
          connectHandle.current = handle
          if (levelRef.current !== null) handle.setLevel(levelRef.current)
        })
      })
    } else {
      connectHandle.current = null
      // One frame lets the ring keep its last level for the drain-down.
      firstFrame = requestAnimationFrame(() => {
        playDisconnect({ root, fx, reduced: reducedMotion })
      })
    }

    return () => {
      cancelAnimationFrame(firstFrame)
      cancelAnimationFrame(secondFrame)
    }
  }, [snapshot.connected, fx, reducedMotion])

  useEffect(() => {
    if (!snapshot.connected || snapshot.battery.level === null) return
    connectHandle.current?.setLevel(snapshot.battery.level)
  }, [snapshot.connected, snapshot.battery.level])

  return null
}

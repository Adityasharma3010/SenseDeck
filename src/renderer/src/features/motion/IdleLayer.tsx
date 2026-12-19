import { useEffect } from 'react'
import gsap from 'gsap'
import { useMotion } from './MotionProvider'

/**
 * Bay idle layer presentation: ambient drifting motes on the effects canvas
 * and a subtle mouse parallax on the controller and ring. The controller
 * float lives on ControllerGraphic itself, and the ring scan is a CSS/SVG
 * loop. Everything here is skipped under reduced motion and pauses while the
 * window is hidden (GSAP global timeline, effects engine, `.is-paused`).
 */
export function IdleLayer({ active }: { active: boolean }) {
  const { fx, reducedMotion } = useMotion()

  useEffect(() => {
    if (!active) {
      fx.setAmbient(false)
      return
    }
    fx.setAmbient(true)
    return () => fx.setAmbient(false)
  }, [active, fx])

  useEffect(() => {
    const root = document.querySelector<HTMLElement>('.app')
    if (!root) return

    const reset = (): void => {
      root.style.removeProperty('--parallax-x')
      root.style.removeProperty('--parallax-y')
      root.style.removeProperty('--parallax-ring-x')
      root.style.removeProperty('--parallax-ring-y')
    }

    if (!active || reducedMotion) {
      reset()
      return
    }

    const state = { x: 0, y: 0 }

    const apply = (): void => {
      root.style.setProperty('--parallax-x', `${state.x.toFixed(2)}px`)
      root.style.setProperty('--parallax-y', `${state.y.toFixed(2)}px`)
      root.style.setProperty('--parallax-ring-x', `${(state.x * -0.35).toFixed(2)}px`)
      root.style.setProperty('--parallax-ring-y', `${(state.y * -0.35).toFixed(2)}px`)
    }

    const onMove = (event: PointerEvent): void => {
      if (event.pointerType !== 'mouse') return
      const nx = (event.clientX / Math.max(1, window.innerWidth) - 0.5) * 2
      const ny = (event.clientY / Math.max(1, window.innerHeight) - 0.5) * 2
      gsap.to(state, {
        x: nx * 5,
        y: ny * 4,
        duration: 0.75,
        ease: 'power2.out',
        overwrite: true,
        onUpdate: apply
      })
    }

    const onLeave = (): void => {
      gsap.to(state, {
        x: 0,
        y: 0,
        duration: 0.9,
        ease: 'power2.out',
        overwrite: true,
        onUpdate: apply
      })
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    document.documentElement.addEventListener('pointerleave', onLeave)
    window.addEventListener('blur', onLeave)

    return () => {
      window.removeEventListener('pointermove', onMove)
      document.documentElement.removeEventListener('pointerleave', onLeave)
      window.removeEventListener('blur', onLeave)
      gsap.killTweensOf(state)
      reset()
    }
  }, [active, reducedMotion])

  return null
}

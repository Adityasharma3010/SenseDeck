import { useEffect, useRef, type RefObject } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { useMotion } from '../motion/MotionProvider'

// Hardware sign corrections: flip either to -1 if a tilt runs opposite to the controller.
export const TILT_ROLL_SIGN = -1
export const TILT_PITCH_SIGN = -1

export const TILT_MAX_DEG = 16
/** Ignore tiny gravity changes around the baseline (about 1.5 degrees). */
export const TILT_DEADBAND_RAD = (1.5 * Math.PI) / 180
/** Exponential follow time constant. */
export const TILT_SMOOTH_TAU_S = 0.09
const TILT_SETTLE_DEG = 0.05
const TILT_WRITE_ZERO_DEG = 0.005
const RAD_TO_DEG = 180 / Math.PI

interface TiltAngles {
  /** CSS rotateX, forward/back tilt. */
  pitch: number
  /** CSS rotateZ, side-to-side tilt. */
  roll: number
}

interface TiltSource extends TiltAngles {
  available: boolean
}

let baseline: TiltAngles = { pitch: 0, roll: 0 }
const baselineListeners = new Set<() => void>()

function notifyBaseline(): void {
  for (const listener of baselineListeners) listener()
}

/**
 * Renderer-side pose zero for the gravity-referenced tilt. The current raw
 * gravity tilt becomes neutral; no main-process state or IPC is involved.
 */
export function recenterTilt(pitch: number, roll: number): void {
  if (!Number.isFinite(pitch) || !Number.isFinite(roll)) return
  baseline = { pitch, roll }
  notifyBaseline()
}

function resetTiltBaseline(): void {
  if (baseline.pitch === 0 && baseline.roll === 0) return
  baseline = { pitch: 0, roll: 0 }
  notifyBaseline()
}

/** Read-only current recenter baseline; readouts subtract it to show recentered tilt. */
export function getTiltBaseline(): { pitch: number; roll: number } {
  return baseline
}

/** Subscribe to baseline changes (Recenter or disconnect reset). */
export function subscribeTiltBaseline(listener: () => void): () => void {
  baselineListeners.add(listener)
  return () => {
    baselineListeners.delete(listener)
  }
}

function tiltToDegrees(radians: number, sign: number): number {
  if (!Number.isFinite(radians) || Math.abs(radians) < TILT_DEADBAND_RAD) return 0
  const degrees = radians * RAD_TO_DEG * sign
  return Math.min(TILT_MAX_DEG, Math.max(-TILT_MAX_DEG, degrees))
}

/**
 * Presentation-only tilt for `.controller-media`. Reads gravity-referenced
 * `tiltPitch`/`tiltRoll` from the snapshot, smooths in a rAF loop that only
 * runs while moving, and writes the transform to `.controller-media` only.
 * The GSAP float (`.controller-float`), boot/connect/disconnect camera
 * (`.controller-camera`) and mouse parallax (`.controller-position`) stay on
 * separate elements.
 */
export function useControllerTilt(
  mediaRef: RefObject<HTMLDivElement | null>,
  snapshot: ControllerSnapshot
): void {
  const { reducedMotion } = useMotion()
  const currentRef = useRef<TiltAngles>({ pitch: 0, roll: 0 })
  const targetRef = useRef<TiltAngles>({ pitch: 0, roll: 0 })
  const latestRef = useRef<TiltSource>({ available: false, pitch: 0, roll: 0 })
  const rafRef = useRef(0)
  const lastRef = useRef(0)
  const reducedRef = useRef(reducedMotion)
  reducedRef.current = reducedMotion
  const startLoopRef = useRef<() => void>(() => {})
  const recomputeRef = useRef<() => void>(() => {})

  const clearTilt = (): void => {
    const element = mediaRef.current
    if (!element) return
    element.classList.remove('is-tilted')
    element.style.removeProperty('--tilt-x')
    element.style.removeProperty('--tilt-z')
  }

  const recompute = (): void => {
    const target = targetRef.current
    const latest = latestRef.current
    if (reducedRef.current || !latest.available) {
      target.pitch = 0
      target.roll = 0
    } else {
      target.roll = tiltToDegrees(latest.roll - baseline.roll, TILT_ROLL_SIGN)
      target.pitch = tiltToDegrees(latest.pitch - baseline.pitch, TILT_PITCH_SIGN)
    }
    startLoopRef.current()
  }
  recomputeRef.current = recompute

  useEffect(() => {
    if (!mediaRef.current) return

    const stopLoop = (): void => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      lastRef.current = 0
    }

    const write = (angles: TiltAngles): void => {
      const element = mediaRef.current
      if (!element) return
      if (
        Math.abs(angles.pitch) < TILT_WRITE_ZERO_DEG &&
        Math.abs(angles.roll) < TILT_WRITE_ZERO_DEG
      ) {
        element.classList.remove('is-tilted')
        element.style.removeProperty('--tilt-x')
        element.style.removeProperty('--tilt-z')
        return
      }
      element.style.setProperty('--tilt-x', `${angles.pitch.toFixed(2)}deg`)
      element.style.setProperty('--tilt-z', `${angles.roll.toFixed(2)}deg`)
      element.classList.add('is-tilted')
    }

    const step = (now: number): void => {
      rafRef.current = 0
      if (reducedRef.current || document.hidden || !mediaRef.current) {
        lastRef.current = 0
        return
      }

      const dt = lastRef.current
        ? Math.min(0.05, (now - lastRef.current) / 1000)
        : 1 / 60
      lastRef.current = now
      const current = currentRef.current
      const target = targetRef.current
      const alpha = 1 - Math.exp(-dt / TILT_SMOOTH_TAU_S)
      let settled = true

      for (const key of ['pitch', 'roll'] as const) {
        const delta = target[key] - current[key]
        if (Math.abs(delta) <= TILT_SETTLE_DEG) {
          current[key] = target[key]
          continue
        }
        current[key] += delta * alpha
        settled = false
      }

      write(current)
      if (!settled) {
        rafRef.current = requestAnimationFrame(step)
      } else {
        lastRef.current = 0
      }
    }

    const start = (): void => {
      if (rafRef.current || reducedRef.current || document.hidden) return
      const current = currentRef.current
      const target = targetRef.current
      if (
        Math.abs(target.pitch - current.pitch) <= TILT_SETTLE_DEG &&
        Math.abs(target.roll - current.roll) <= TILT_SETTLE_DEG
      ) {
        current.pitch = target.pitch
        current.roll = target.roll
        write(current)
        return
      }
      lastRef.current = 0
      rafRef.current = requestAnimationFrame(step)
    }

    startLoopRef.current = start

    const onVisibility = (): void => {
      if (document.hidden) stopLoop()
      else start()
    }

    document.addEventListener('visibilitychange', onVisibility)
    start()

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stopLoop()
      startLoopRef.current = () => {}
      clearTilt()
    }
  }, [mediaRef, reducedMotion])

  useEffect(() => {
    if (reducedMotion) {
      latestRef.current = { available: false, pitch: 0, roll: 0 }
      targetRef.current = { pitch: 0, roll: 0 }
      currentRef.current = { pitch: 0, roll: 0 }
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      lastRef.current = 0
      clearTilt()
      return
    }

    if (!snapshot.connected) {
      latestRef.current = { available: false, pitch: 0, roll: 0 }
      targetRef.current = { pitch: 0, roll: 0 }
      currentRef.current = { pitch: 0, roll: 0 }
      if (rafRef.current) cancelAnimationFrame(rafRef.current)
      rafRef.current = 0
      lastRef.current = 0
      clearTilt()
      resetTiltBaseline()
      return
    }

    const motion = snapshot.inputs?.motion
    const available = Boolean(motion?.available)
    const pitch = available ? Number(motion.orientation?.tiltPitch) : 0
    const roll = available ? Number(motion.orientation?.tiltRoll) : 0
    latestRef.current =
      available && Number.isFinite(pitch) && Number.isFinite(roll)
        ? { available: true, pitch, roll }
        : { available: false, pitch: 0, roll: 0 }
    recompute()
  }, [snapshot.connected, snapshot.inputs.motion, reducedMotion, mediaRef])

  useEffect(() => {
    const listener = (): void => recomputeRef.current()
    baselineListeners.add(listener)
    return () => {
      baselineListeners.delete(listener)
    }
  }, [])
}

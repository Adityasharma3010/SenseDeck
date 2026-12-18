import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import gsap from 'gsap'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { useBladeDisplay, type BladeDisplayState, type BladeTone } from '../../lib/bladeDisplay'
import { useMotion } from '../motion/MotionProvider'
import { onBladeCue } from '../motion/bladeCues'
import { BladeCanvas, type BladeRuntime } from './BladeCanvas'

type Mode = 'off' | 'igniting' | 'lit' | 'retracting'
type BaseTone = 'off' | 'blue' | 'amber' | 'charge'

const HILT_HEIGHT = 92

const TONE_COLOR: Record<BladeTone, string> = {
  off: '#5b6678',
  blue: '#2d7dff',
  amber: '#ffb020',
  red: '#ff5a5f',
  charge: '#ff7a00'
}

// Scene lighting follows the base colour only — never red.
const BASE_CSS: Record<BaseTone, string> = {
  off: '#5b6678',
  blue: '#2d7dff',
  amber: '#ffb020',
  charge: '#ff7a00'
}

// Mockup colours: Blue, Amber, Orange (charging); muted grey when unlit.
const BASE_RGB: Record<BaseTone, readonly [number, number, number]> = {
  off: [0.36, 0.4, 0.47],
  blue: [0.12, 0.45, 1.0],
  amber: [1.0, 0.55, 0.08],
  charge: [1.0, 0.35, 0.04]
}

const BLEED_IN_RATE = 0.26
const BLEED_OUT_RATE = 0.8
const RED_SPAWN_INTERVAL = 340

function baseToneFromDisplay(display: BladeDisplayState): BaseTone {
  if (!display.lit) return 'off'
  if (display.charging) return 'charge'
  return (display.level ?? 0) > 0.5 ? 'blue' : 'amber'
}

function crackWidth(level: number | null): number {
  if (level === null) return 0.8
  // Thin at 20%, widens as the level drops towards 10%.
  const t = Math.min(1, Math.max(0, (0.2 - level) / 0.1))
  return 0.8 + t * 1.3
}

/**
 * Presentation-only energy blade. The WebGL canvas draws the blade (with the
 * CSS blade kept only as a fallback when WebGL is unavailable or lost). Length
 * follows the battery level (10% hardware steps, smoothly interpolated), colour
 * follows the same thresholds as the ring, connect/disconnect cues drive
 * ignite/retract, and a low-battery red bleed climbs the blade. It never writes
 * to the snapshot or any controller logic.
 */
export function EnergyBlade({
  snapshot,
  canvasHost
}: {
  snapshot: ControllerSnapshot
  canvasHost: HTMLElement | null
}) {
  const display = useBladeDisplay(snapshot)
  const { fx, reducedMotion, tier } = useMotion()

  const rootRef = useRef<HTMLDivElement>(null)
  const shaftRef = useRef<HTMLDivElement>(null)
  const bloomRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const flashRef = useRef<HTMLDivElement>(null)
  const heightRef = useRef(0)
  const fillTweenRef = useRef<gsap.core.Tween | null>(null)
  const fadeTweenRef = useRef<gsap.core.Tween | null>(null)
  const bleedTweenRef = useRef<gsap.core.Tween | null>(null)
  const igniteTimelineRef = useRef<gsap.core.Timeline | null>(null)
  const failTweenRef = useRef<gsap.core.Animation | null>(null)
  const failTimerRef = useRef(0)
  const modeRef = useRef<Mode>('off')
  const lastToneRef = useRef<BladeTone>('off')
  const lastLevelRef = useRef<number | null>(null)

  const [fallback, setFallback] = useState(false)
  const [mode, setMode] = useState<Mode>(() => (display.lit ? 'lit' : 'off'))
  const [lastTone, setLastTone] = useState<BladeTone>(display.lit ? display.tone : 'off')
  modeRef.current = mode

  const initialBase = baseToneFromDisplay(display)
  const runtimeRef = useRef<BladeRuntime>({
    fill: 0,
    fade: 1,
    flash: 0,
    bleed: 0,
    base: BASE_RGB[initialBase],
    redGoal: false,
    burst: 1,
    failing: false,
    dirty: true
  })

  const applyFill = useCallback((fill: number): void => {
    const clamped = Math.min(1, Math.max(0, fill))
    const runtime = runtimeRef.current
    runtime.fill = clamped
    runtime.dirty = true
    const height = heightRef.current
    const visible = clamped > 0.001

    if (rootRef.current) rootRef.current.style.setProperty('--fill', String(clamped))
    if (shaftRef.current) {
      gsap.set(shaftRef.current, { scaleY: Math.max(0.0001, clamped), autoAlpha: visible ? 1 : 0 })
    }
    if (bloomRef.current) {
      gsap.set(bloomRef.current, { scaleY: Math.max(0.0001, clamped), autoAlpha: visible ? 1 : 0 })
    }
    if (tipRef.current) {
      gsap.set(tipRef.current, {
        y: -(clamped * height),
        autoAlpha: visible ? 1 : 0
      })
    }
  }, [])

  const applyFade = useCallback((value: number): void => {
    const runtime = runtimeRef.current
    runtime.fade = Math.min(1, Math.max(0, value))
    runtime.dirty = true
  }, [])

  const applyFlash = useCallback((value: number): void => {
    const runtime = runtimeRef.current
    runtime.flash = Math.min(1, Math.max(0, value))
    runtime.dirty = true
    if (flashRef.current) gsap.set(flashRef.current, { opacity: runtime.flash })
  }, [])

  const applyBleed = useCallback((value: number): void => {
    const runtime = runtimeRef.current
    const clamped = Math.min(1, Math.max(0, value))
    if (runtime.bleed !== clamped) {
      runtime.bleed = clamped
      runtime.dirty = true
    }
  }, [])

  const animateFill = useCallback(
    (target: number, duration: number, ease: string, onDone?: () => void): void => {
      fillTweenRef.current?.kill()
      if (reducedMotion || duration <= 0) {
        applyFill(target)
        onDone?.()
        return
      }
      const proxy = { value: runtimeRef.current.fill }
      fillTweenRef.current = gsap.to(proxy, {
        value: target,
        duration,
        ease,
        onUpdate: () => applyFill(proxy.value),
        onComplete: () => {
          applyFill(target)
          onDone?.()
        }
      })
    },
    [applyFill, reducedMotion]
  )

  const animateFade = useCallback(
    (target: number, duration: number, ease: string, onDone?: () => void): void => {
      fadeTweenRef.current?.kill()
      if (reducedMotion || duration <= 0) {
        applyFade(target)
        onDone?.()
        return
      }
      const proxy = { value: runtimeRef.current.fade }
      fadeTweenRef.current = gsap.to(proxy, {
        value: target,
        duration,
        ease,
        onUpdate: () => applyFade(proxy.value),
        onComplete: () => {
          applyFade(target)
          onDone?.()
        }
      })
    },
    [applyFade, reducedMotion]
  )

  const tipPoint = (): { x: number; y: number } | null => {
    const root = rootRef.current
    if (!root) return null
    const rect = root.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const hiltTop = rect.bottom - HILT_HEIGHT
    const y = hiltTop - runtimeRef.current.fill * heightRef.current
    return { x, y }
  }

  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return

    const measure = (): void => {
      // Wrapper height is --blade-max + --hilt-h, in both renderers.
      heightRef.current = Math.max(0, root.getBoundingClientRect().height - HILT_HEIGHT)
      applyFill(runtimeRef.current.fill)
    }
    measure()

    const observer = new ResizeObserver(measure)
    observer.observe(root)
    return () => observer.disconnect()
  }, [applyFill])

  // When the CSS fallback mounts after a context loss, sync it to the current
  // display values immediately.
  useLayoutEffect(() => {
    if (!fallback) return
    applyFill(runtimeRef.current.fill)
    if (flashRef.current) gsap.set(flashRef.current, { opacity: runtimeRef.current.flash })
  }, [fallback, applyFill])

  // Connect/disconnect cues drive ignite and retract, in time with the
  // existing timelines.
  useEffect(() => {
    return onBladeCue((cue) => {
      const runtime = runtimeRef.current
      if (cue === 'ignite') {
        const target = display.lit ? (display.level ?? 0) : 0
        igniteTimelineRef.current?.kill()
        bleedTweenRef.current?.kill()
        applyBleed(0)
        applyFade(1)

        if (reducedMotion) {
          setMode('lit')
          modeRef.current = 'lit'
          animateFill(target, 0, 'none')
          applyFlash(0)
          return
        }
        setMode('igniting')
        modeRef.current = 'igniting'
        fillTweenRef.current?.kill()
        applyFill(0)
        applyFlash(0)

        const flashProxy = { value: 0 }
        const fillProxy = { value: 0 }
        const timeline = gsap.timeline({
          onComplete: () => {
            applyFlash(0)
            applyFill(target)
            setMode('lit')
            modeRef.current = 'lit'
          }
        })
        igniteTimelineRef.current = timeline
        timeline
          .to(
            flashProxy,
            {
              value: 1,
              duration: 0.07,
              ease: 'power1.out',
              onUpdate: () => applyFlash(flashProxy.value)
            },
            0
          )
          .to(
            flashProxy,
            {
              value: 0,
              duration: 0.26,
              ease: 'power2.out',
              onUpdate: () => applyFlash(flashProxy.value)
            },
            0.07
          )
          .to(
            fillProxy,
            {
              value: target,
              duration: 0.46,
              ease: 'power3.out',
              onUpdate: () => applyFill(fillProxy.value)
            },
            0
          )
        timeline.call(
          () => {
            const point = tipPoint()
            if (point) {
              fx.burst(point.x, point.y, {
                count: 18,
                color: '#ffffff',
                speed: 150,
                gravity: 60,
                life: 0.5,
                size: 1.4
              })
            }
          },
          undefined,
          0.3
        )
      } else {
        igniteTimelineRef.current?.kill()
        igniteTimelineRef.current = null
        applyFlash(0)
        if (reducedMotion) {
          applyFill(0)
          applyFade(1)
          setMode('off')
          modeRef.current = 'off'
          return
        }
        setMode('retracting')
        modeRef.current = 'retracting'
        animateFade(0, 0.38, 'power2.in')
        animateFill(0, 0.38, 'power2.in', () => {
          setMode('off')
          modeRef.current = 'off'
          applyFade(1)
        })
      }
      runtime.dirty = true
    })
  }, [display, fx, reducedMotion, animateFill, animateFade, applyBleed, applyFade, applyFill, applyFlash])

  // Follow the displayed level and state outside of ignite/retract.
  useEffect(() => {
    if (display.lit) {
      lastToneRef.current = display.tone
      setLastTone(display.tone)
    }

    if (modeRef.current === 'igniting' || modeRef.current === 'retracting') return

    if (!display.lit) {
      lastLevelRef.current = null
      setMode('off')
      modeRef.current = 'off'
      animateFill(0, reducedMotion ? 0 : 0.3, 'power2.in')
      applyFade(1)
      return
    }

    const target = display.level ?? 0
    const previous = lastLevelRef.current
    lastLevelRef.current = target

    setMode('lit')
    modeRef.current = 'lit'
    applyFade(1)

    if (previous !== null && target < previous - 0.001 && !reducedMotion) {
      const point = tipPoint()
      if (point) {
        fx.sparks(point.x, point.y, {
          count: 8,
          color: TONE_COLOR[display.tone],
          speed: 70,
          gravity: 380,
          life: 0.6,
          size: 1.4,
          spread: Math.PI
        })
      }
    }

    // 10% hardware steps: ease between them so no extra precision is implied.
    animateFill(target, reducedMotion ? 0 : 0.85, 'power2.out')
  }, [display, mode, fx, reducedMotion, animateFill, applyFade])

  const redGoal =
    mode === 'lit' && display.lit && !display.charging && display.level !== null && display.level <= 0.2
  // 1-9%: failing ignition (visual only). 10%+ stays the steady red bleed.
  const failing =
    mode === 'lit' &&
    display.lit &&
    !display.charging &&
    display.level !== null &&
    display.level > 0 &&
    display.level < 0.1

  // Keep the shader's base colour and red-state flag in sync with display state.
  const baseTone = baseToneFromDisplay(display)
  const runtime = runtimeRef.current
  const baseRgb = BASE_RGB[baseTone]
  if (runtime.base !== baseRgb) {
    runtime.base = baseRgb
    runtime.dirty = true
  }
  if (runtime.redGoal !== redGoal) {
    runtime.redGoal = redGoal
    runtime.dirty = true
  }
  if (runtime.failing !== failing) {
    runtime.failing = failing
    runtime.dirty = true
  }

  // Bleed: climbs at 0.26/s when lit, non-charging and ≤ 20%; drains at 0.8/s
  // otherwise. Reduced motion jumps straight to the final state.
  useEffect(() => {
    bleedTweenRef.current?.kill()
    const current = runtimeRef.current.bleed
    if (failing) {
      // Failing bursts use the same full red as the 10% state immediately.
      applyBleed(1)
      return
    }
    const target = redGoal ? 1 : 0

    if (reducedMotion) {
      applyBleed(target)
      return
    }
    if (Math.abs(target - current) < 0.0005) {
      applyBleed(target)
      return
    }

    const rate = target > current ? BLEED_IN_RATE : BLEED_OUT_RATE
    const proxy = { value: current }
    bleedTweenRef.current = gsap.to(proxy, {
      value: target,
      duration: Math.abs(target - current) / rate,
      ease: 'none',
      onUpdate: () => applyBleed(proxy.value),
      onComplete: () => applyBleed(target)
    })

    return () => {
      bleedTweenRef.current?.kill()
    }
  }, [redGoal, failing, reducedMotion, applyBleed])

  // Failing ignition (1-9%): irregular red/white-hot bursts with emitter
  // sparks; gaps are fully dark. Reduced motion shows a static dim stub.
  useEffect(() => {
    const runtime = runtimeRef.current
    if (!failing) {
      if (failTimerRef.current) {
        window.clearTimeout(failTimerRef.current)
        failTimerRef.current = 0
      }
      failTweenRef.current?.kill()
      failTweenRef.current = null
      if (runtime.burst !== 1) {
        // Smooth hand-off into the steady 10% stub (or off state).
        if (reducedMotion || modeRef.current !== 'lit') {
          runtime.burst = 1
          runtime.dirty = true
        } else {
          const proxy = { value: runtime.burst }
          failTweenRef.current = gsap.to(proxy, {
            value: 1,
            duration: 0.2,
            ease: 'power2.out',
            onUpdate: () => {
              runtime.burst = proxy.value
              runtime.dirty = true
            },
            onComplete: () => {
              runtime.burst = 1
              runtime.dirty = true
            }
          })
        }
      }
      return
    }

    const level = display.level ?? 0
    const u = Math.min(1, Math.max(0, (level - 0.01) / 0.08))

    failTweenRef.current?.kill()
    failTweenRef.current = null
    if (failTimerRef.current) {
      window.clearTimeout(failTimerRef.current)
      failTimerRef.current = 0
    }

    if (reducedMotion) {
      // Static dim stub, no flicker.
      runtime.burst = 0.08
      runtime.dirty = true
      return
    }

    let disposed = false
    const clearTimer = (): void => {
      if (failTimerRef.current) {
        window.clearTimeout(failTimerRef.current)
        failTimerRef.current = 0
      }
    }

    const spawnSparks = (): void => {
      const root = rootRef.current
      if (!root || document.hidden) return
      const rect = root.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const y = rect.bottom - HILT_HEIGHT
      const count = 2 + Math.round(u * 2 + Math.random())
      fx.sparks(x + (Math.random() - 0.5) * 5, y, {
        count,
        color: Math.random() > 0.45 ? '#ff6b6b' : '#ffd0c4',
        speed: 38 + u * 46 + Math.random() * 20,
        spread: Math.PI * 1.3,
        angle: -Math.PI / 2,
        gravity: 260,
        life: 0.34 + Math.random() * 0.25,
        size: 1 + Math.random() * 0.5
      })
    }

    const schedule = (): void => {
      clearTimer()
      if (disposed || document.hidden) return
      const gap = (0.15 + (1 - u) * 0.75) * (0.6 + Math.random() * 0.8)
      failTimerRef.current = window.setTimeout(startBurst, Math.max(0.05, gap) * 1000)
    }

    const startBurst = (): void => {
      failTimerRef.current = 0
      if (disposed || document.hidden) return
      const dur = Math.max(0.055, (0.09 + u * 0.23) * (0.75 + Math.random() * 0.5))
      const rise = Math.min(0.04, dur * 0.3)
      const peak = 0.78 + Math.random() * 0.22
      spawnSparks()
      failTweenRef.current?.kill()
      const proxy = { value: runtime.burst }
      const timeline = gsap.timeline({
        onUpdate: () => {
          runtime.burst = proxy.value
          runtime.dirty = true
        },
        onComplete: () => {
          runtime.burst = 0
          runtime.dirty = true
          failTweenRef.current = null
          schedule()
        }
      })
      timeline.to(proxy, { value: peak, duration: rise, ease: 'power2.out' }, 0)
      const rest = dur - rise
      if (rest > 0.11 && Math.random() < 0.6) {
        const t1 = rise + rest * 0.14
        const dip = 0.03
        const rec = 0.035
        const tail = rest - rest * 0.14 - dip - rec
        timeline.to(proxy, { value: peak * (0.18 + Math.random() * 0.2), duration: dip, ease: 'power1.in' }, t1)
        timeline.to(proxy, { value: peak * (0.75 + Math.random() * 0.2), duration: rec, ease: 'power1.out' }, t1 + dip)
        timeline.to(proxy, { value: 0, duration: tail, ease: 'power2.in' }, t1 + dip + rec)
      } else {
        timeline.to(proxy, { value: 0, duration: Math.max(0.035, rest), ease: 'power2.in' }, rise)
      }
      failTweenRef.current = timeline
    }

    const onVisibility = (): void => {
      if (document.hidden) {
        clearTimer()
        failTweenRef.current?.kill()
        failTweenRef.current = null
        runtime.burst = 0
        runtime.dirty = true
      } else {
        runtime.burst = 0
        runtime.dirty = true
        schedule()
      }
    }

    runtime.burst = 0
    runtime.dirty = true
    document.addEventListener('visibilitychange', onVisibility)
    if (!document.hidden) {
      failTimerRef.current = window.setTimeout(startBurst, 70 + Math.random() * 110)
    }

    return () => {
      disposed = true
      clearTimer()
      document.removeEventListener('visibilitychange', onVisibility)
      failTweenRef.current?.kill()
      failTweenRef.current = null
    }
  }, [failing, reducedMotion, display.level, fx])

  // Red state: falling light drops from the tip and hilt, plus edge crackle
  // sparks, on the existing effects canvas — only once the bleed is complete.
  // Paused while hidden or reduced.
  const redSparks = redGoal && !reducedMotion
  useEffect(() => {
    if (!redSparks) return
    const spawn = (): void => {
      if (document.hidden) return
      if (runtimeRef.current.bleed < 0.999) return
      const root = rootRef.current
      if (!root) return
      const rect = root.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const tip = tipPoint()
      const hiltY = rect.bottom - 82
      if (tip && runtimeRef.current.fill > 0.05) {
        fx.burst(tip.x + (Math.random() - 0.5) * 6, tip.y, {
          count: 1,
          color: Math.random() > 0.5 ? '#ff8a80' : '#ffd0c4',
          speed: 14,
          gravity: 150,
          drag: 0.9,
          life: 1.1,
          size: 1.6,
          spread: Math.PI * 0.5,
          angle: Math.PI / 2
        })
      }
      fx.burst(x + (Math.random() - 0.5) * 12, hiltY, {
        count: 1,
        color: '#ff6b6b',
        speed: 10,
        gravity: 140,
        drag: 0.9,
        life: 0.95,
        size: 1.3,
        spread: Math.PI * 0.5,
        angle: Math.PI / 2
      })
      if (Math.random() > 0.55) {
        const edgeY = hiltY - Math.random() * runtimeRef.current.fill * heightRef.current
        fx.sparks(x + (Math.random() > 0.5 ? 9 : -9), edgeY, {
          count: 2,
          color: '#ffb3a8',
          speed: 45,
          gravity: 260,
          life: 0.35,
          size: 1.1,
          spread: Math.PI * 0.6,
          angle: Math.random() > 0.5 ? 0 : Math.PI
        })
      }
    }
    const timer = window.setInterval(spawn, RED_SPAWN_INTERVAL)
    return () => window.clearInterval(timer)
  }, [redSparks, fx])

  useEffect(() => {
    return () => {
      fillTweenRef.current?.kill()
      fadeTweenRef.current?.kill()
      bleedTweenRef.current?.kill()
      igniteTimelineRef.current?.kill()
      failTweenRef.current?.kill()
      if (failTimerRef.current) window.clearTimeout(failTimerRef.current)
    }
  }, [])

  const handleUnavailable = useCallback(() => setFallback(true), [])
  const handleLost = useCallback(() => setFallback(true), [])
  const handleRestored = useCallback(() => setFallback(false), [])

  const visualTone: BladeTone = mode === 'retracting' ? lastTone : display.tone
  const lit = mode === 'igniting' || mode === 'lit' || mode === 'retracting'
  const style = {
    ['--blade-color' as string]: TONE_COLOR[visualTone],
    ['--blade-light-color' as string]: BASE_CSS[baseTone],
    ['--crack-w' as string]: String(crackWidth(display.level))
  }

  return (
    <div
      ref={rootRef}
      className="energy-blade"
      data-renderer={fallback ? 'css' : 'webgl'}
      data-tone={visualTone}
      data-mode={mode}
      data-lit={lit ? 'true' : 'false'}
      data-reduced={reducedMotion ? 'true' : 'false'}
      data-tier={tier}
      style={style}
      aria-hidden="true"
    >
      <div className="blade-floor-glow" />

      {canvasHost &&
        createPortal(
          <BladeCanvas
            runtime={runtimeRef}
            reducedMotion={reducedMotion}
            tier={tier}
            hidden={fallback}
            onUnavailable={handleUnavailable}
            onLost={handleLost}
            onRestored={handleRestored}
            anchorRef={rootRef}
          />,
          canvasHost
        )}

      {fallback && (
        <>
          <div className="blade-flash" ref={flashRef} />
          <div className="blade-track">
            <div className="blade-bloom" ref={bloomRef}>
              <div className="blade-halo blade-halo--outer" />
              <div className="blade-halo blade-halo--mid" />
            </div>
            <div className="blade-emitter">
              <div className="blade-shaft" ref={shaftRef}>
                <div className="blade-glow blade-glow--wide" />
                <div className="blade-glow blade-glow--near" />
                <div className="blade-body" />
                <div className="blade-core" />
                <div className="blade-interior">
                  <div className="blade-flow" />
                  <div className="blade-streaks">
                    <i />
                    <i />
                    <i />
                  </div>
                </div>
                <svg className="blade-crack" viewBox="0 0 12 240" preserveAspectRatio="none">
                  <path d="M6 240 L4 214 L8.5 190 L3.5 168 L7.5 146 L4 124 L8 102 L4.5 80 L7 58 L5 36 L6 14 L5.5 0" />
                </svg>
              </div>
              <div className="blade-tip" ref={tipRef}>
                <span className="blade-tip-glow" />
                <span className="blade-tip-hot" />
              </div>
            </div>
          </div>

          <svg
            className="blade-hilt-svg"
            viewBox="0 0 44 92"
            width="44"
            height="92"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="hiltBody" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#141922" />
                <stop offset="0.16" stopColor="#3d4859" />
                <stop offset="0.34" stopColor="#7c8ba1" />
                <stop offset="0.5" stopColor="#aeb9c9" />
                <stop offset="0.66" stopColor="#5c6a7e" />
                <stop offset="0.86" stopColor="#2a3342" />
                <stop offset="1" stopColor="#10141b" />
              </linearGradient>
              <linearGradient id="hiltDark" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#0b0f15" />
                <stop offset="0.28" stopColor="#2d3644" />
                <stop offset="0.52" stopColor="#4c586b" />
                <stop offset="0.76" stopColor="#232b37" />
                <stop offset="1" stopColor="#090c11" />
              </linearGradient>
              <linearGradient id="hiltGroove" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="#070a0f" />
                <stop offset="0.5" stopColor="#1b222d" />
                <stop offset="1" stopColor="#070a0f" />
              </linearGradient>
              <linearGradient id="hiltRim" x1="0" y1="0" x2="1" y2="0">
                <stop offset="0" stopColor="var(--blade-color)" stopOpacity="0" />
                <stop offset="0.5" stopColor="var(--blade-color)" stopOpacity="0.5" />
                <stop offset="1" stopColor="var(--blade-color)" stopOpacity="0" />
              </linearGradient>
              <radialGradient id="emitterGlow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
                <stop offset="0.45" stopColor="var(--blade-color)" stopOpacity="0.9" />
                <stop offset="1" stopColor="var(--blade-color)" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="hiltShadow" cx="0.5" cy="0.5" r="0.5">
                <stop offset="0" stopColor="#000000" stopOpacity="0.75" />
                <stop offset="0.55" stopColor="#000000" stopOpacity="0.35" />
                <stop offset="1" stopColor="#000000" stopOpacity="0" />
              </radialGradient>
              <linearGradient id="hiltSheen" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#ffffff" stopOpacity="0.22" />
                <stop offset="0.5" stopColor="#ffffff" stopOpacity="0.02" />
                <stop offset="1" stopColor="#ffffff" stopOpacity="0.12" />
              </linearGradient>
            </defs>

            {/* soft contact shadow */}
            <ellipse cx="22" cy="88" rx="20" ry="5" fill="url(#hiltShadow)" />

            {/* pommel */}
            <path d="M13 84 L31 84 L34 88 L10 88 Z" fill="url(#hiltBody)" />
            <rect x="11" y="83" width="22" height="2.2" rx="1" fill="#0a0d13" />

            {/* grip with grooved rings */}
            <rect x="13" y="34" width="18" height="49" rx="2.5" fill="url(#hiltDark)" />
            <g>
              <rect x="12.4" y="39" width="19.2" height="2.4" rx="1.2" fill="url(#hiltGroove)" />
              <rect x="12.4" y="45" width="19.2" height="2.4" rx="1.2" fill="url(#hiltGroove)" />
              <rect x="12.4" y="51" width="19.2" height="2.4" rx="1.2" fill="url(#hiltGroove)" />
              <rect x="12.4" y="57" width="19.2" height="2.4" rx="1.2" fill="url(#hiltGroove)" />
              <rect x="12.4" y="63" width="19.2" height="2.4" rx="1.2" fill="url(#hiltGroove)" />
              <rect x="12.4" y="69" width="19.2" height="2.4" rx="1.2" fill="url(#hiltGroove)" />
              <rect x="12.4" y="75" width="19.2" height="2.4" rx="1.2" fill="url(#hiltGroove)" />
            </g>
            <rect x="13" y="34" width="18" height="49" rx="2.5" fill="url(#hiltSheen)" />

            {/* upper body / neck */}
            <rect x="11" y="16" width="22" height="18" rx="2" fill="url(#hiltBody)" />
            <rect x="11" y="16" width="22" height="18" rx="2" fill="url(#hiltSheen)" />
            <rect x="11" y="30" width="22" height="2.6" rx="1" fill="#0b0f16" />

            {/* activation button */}
            <rect x="25.5" y="21" width="5" height="8" rx="2" fill="#1a212c" />
            <rect x="26.3" y="21.8" width="3.4" height="6.4" rx="1.6" fill="#8fa0b8" />
            <rect x="26.6" y="22.2" width="1.2" height="5.6" rx="0.6" fill="#dfe8f5" opacity="0.75" />

            {/* emitter ring */}
            <rect x="8.5" y="8" width="27" height="9" rx="3" fill="url(#hiltBody)" />
            <rect x="8.5" y="8" width="27" height="9" rx="3" fill="url(#hiltSheen)" />
            <rect x="11" y="10" width="22" height="5" rx="2.5" fill="url(#hiltGroove)" />
            <ellipse cx="22" cy="12.5" rx="9" ry="2.2" fill="url(#emitterGlow)" opacity="0.9" />

            {/* rim light in the blade colour, scaled with level */}
            <rect
              x="11"
              y="16"
              width="22"
              height="67"
              rx="3"
              fill="url(#hiltRim)"
              style={{ opacity: 'calc(var(--fill, 0) * 0.55 + 0.08)' }}
            />
            <rect x="8.5" y="7.4" width="27" height="1.6" rx="0.8" fill="url(#hiltRim)" />
          </svg>
        </>
      )}
    </div>
  )
}

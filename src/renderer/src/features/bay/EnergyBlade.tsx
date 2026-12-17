import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import gsap from 'gsap'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { useBladeDisplay, type BladeTone } from '../../lib/bladeDisplay'
import { useMotion } from '../motion/MotionProvider'
import { onBladeCue } from '../motion/bladeCues'

type Mode = 'off' | 'igniting' | 'lit' | 'retracting'

const HILT_HEIGHT = 92

const TONE_COLOR: Record<BladeTone, string> = {
  off: '#5b6678',
  blue: '#2d7dff',
  amber: '#ffb020',
  red: '#ff5a5f',
  charge: '#ff7a00'
}

function crackWidth(level: number | null): number {
  if (level === null) return 0.8
  // Thin at 20%, widens as the level drops towards 10%.
  const t = Math.min(1, Math.max(0, (0.2 - level) / 0.1))
  return 0.8 + t * 1.3
}

/**
 * Presentation-only energy blade. Its length follows the battery level
 * (10% hardware steps, smoothly interpolated), its colour follows the same
 * thresholds as the ring, and connect/disconnect cues drive ignite/retract.
 * It never writes to the snapshot or any controller logic.
 */
export function EnergyBlade({ snapshot }: { snapshot: ControllerSnapshot }) {
  const display = useBladeDisplay(snapshot)
  const { fx, reducedMotion, tier } = useMotion()

  const rootRef = useRef<HTMLDivElement>(null)
  const trackRef = useRef<HTMLDivElement>(null)
  const shaftRef = useRef<HTMLDivElement>(null)
  const bloomRef = useRef<HTMLDivElement>(null)
  const tipRef = useRef<HTMLDivElement>(null)
  const flashRef = useRef<HTMLDivElement>(null)
  const heightRef = useRef(0)
  const fillRef = useRef(0)
  const modeRef = useRef<Mode>('off')
  const lastToneRef = useRef<BladeTone>('off')
  const lastLevelRef = useRef<number | null>(null)
  const tweenRef = useRef<gsap.core.Tween | null>(null)

  const [mode, setMode] = useState<Mode>(() => (display.lit ? 'lit' : 'off'))
  const [lastTone, setLastTone] = useState<BladeTone>(display.lit ? display.tone : 'off')

  modeRef.current = mode

  const applyFill = (fill: number): void => {
    const clamped = Math.min(1, Math.max(0, fill))
    fillRef.current = clamped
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
  }

  const animateFill = (target: number, duration: number, ease: string, onDone?: () => void): void => {
    tweenRef.current?.kill()
    const reduced = reducedMotion
    if (reduced || duration <= 0) {
      applyFill(target)
      onDone?.()
      return
    }
    const proxy = { value: fillRef.current }
    tweenRef.current = gsap.to(proxy, {
      value: target,
      duration,
      ease,
      onUpdate: () => applyFill(proxy.value),
      onComplete: () => {
        applyFill(target)
        onDone?.()
      }
    })
  }

  const tipPoint = (): { x: number; y: number } | null => {
    const root = rootRef.current
    if (!root) return null
    const rect = root.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const hiltTop = rect.bottom - HILT_HEIGHT
    const y = hiltTop - fillRef.current * heightRef.current
    return { x, y }
  }

  useLayoutEffect(() => {
    const track = trackRef.current
    if (!track) return

    const measure = (): void => {
      heightRef.current = track.getBoundingClientRect().height
      applyFill(fillRef.current)
    }
    measure()

    const observer = new ResizeObserver(measure)
    observer.observe(track)
    return () => observer.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Connect/disconnect cues drive ignite and retract, in time with the
  // existing timelines.
  useEffect(() => {
    return onBladeCue((cue) => {
      if (cue === 'ignite') {
        const target = display.lit ? (display.level ?? 0) : 0
        if (reducedMotion) {
          setMode('lit')
          modeRef.current = 'lit'
          animateFill(target, 0, 'none')
          return
        }
        setMode('igniting')
        modeRef.current = 'igniting'
        tweenRef.current?.kill()
        applyFill(0)

        const flash = flashRef.current
        const timeline = gsap.timeline({
          onComplete: () => {
            setMode('lit')
            modeRef.current = 'lit'
          }
        })
        if (flash) {
          timeline
            .fromTo(flash, { opacity: 0 }, { opacity: 1, duration: 0.07, ease: 'power1.out' }, 0)
            .to(flash, { opacity: 0, duration: 0.26, ease: 'power2.out' }, 0.07)
        }
        const proxy = { value: 0 }
        timeline.to(
          proxy,
          {
            value: target,
            duration: 0.46,
            ease: 'power3.out',
            onUpdate: () => applyFill(proxy.value)
          },
          0
        )
        timeline.call(() => {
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
        }, undefined, 0.3)
      } else {
        if (reducedMotion) {
          applyFill(0)
          setMode('off')
          modeRef.current = 'off'
          return
        }
        setMode('retracting')
        modeRef.current = 'retracting'
        animateFill(0, 0.38, 'power2.in', () => {
          setMode('off')
          modeRef.current = 'off'
        })
      }
    })
  }, [display, fx, reducedMotion])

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
      return
    }

    const target = display.level ?? 0
    const previous = lastLevelRef.current
    lastLevelRef.current = target

    setMode('lit')
    modeRef.current = 'lit'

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
  }, [display, mode, fx, reducedMotion])

  // Red state: falling light drops from the tip and hilt, plus edge crackle
  // sparks, on the existing effects canvas. Paused while hidden or reduced.
  const red = display.lit && display.tone === 'red' && mode !== 'retracting'
  useEffect(() => {
    if (!red || reducedMotion) return
    const spawn = (): void => {
      if (document.hidden) return
      const root = rootRef.current
      if (!root) return
      const rect = root.getBoundingClientRect()
      const x = rect.left + rect.width / 2
      const tip = tipPoint()
      const hiltY = rect.bottom - 82
      if (tip && fillRef.current > 0.05) {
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
        const edgeY = hiltY - Math.random() * fillRef.current * heightRef.current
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
    const timer = window.setInterval(spawn, 340)
    return () => window.clearInterval(timer)
  }, [red, reducedMotion, fx])

  const visualTone: BladeTone = mode === 'retracting' ? lastTone : display.tone
  const lit = mode === 'igniting' || mode === 'lit' || mode === 'retracting'
  const level = display.level
  const style = {
    ['--blade-color' as string]: TONE_COLOR[visualTone],
    ['--crack-w' as string]: String(crackWidth(level))
  }

  return (
    <div
      ref={rootRef}
      className="energy-blade"
      data-tone={visualTone}
      data-mode={mode}
      data-lit={lit ? 'true' : 'false'}
      data-reduced={reducedMotion ? 'true' : 'false'}
      data-tier={tier}
      style={style}
      aria-hidden="true"
    >
      <div className="blade-panel-wash" />
      <div className="blade-floor-glow" />
      <div className="blade-flash" ref={flashRef} />
      <div className="blade-track" ref={trackRef}>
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
    </div>
  )
}

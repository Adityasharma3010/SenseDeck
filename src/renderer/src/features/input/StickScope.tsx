import { useEffect, useRef, type RefObject } from 'react'
import {
  STICK_DEADZONE,
  STICK_TRAVEL,
  getStickMotion,
  subscribeStickMotion
} from './stickMotion'

const VIEW = 64
const CENTER = VIEW / 2
const SCOPE_RADIUS = 27
const DEADZONE_RADIUS = Math.max(1.5, SCOPE_RADIUS * STICK_DEADZONE)

function formatSigned(value: number): string {
  if (!Number.isFinite(value)) return '0.00'
  const normalized = Math.abs(value) < 0.005 ? 0 : value
  const text = Math.abs(normalized).toFixed(2)
  return normalized > 0.005 ? `+${text}` : normalized < -0.005 ? `-${text}` : text
}

function clampMagnitude(x: number, y: number): { x: number; y: number; magnitude: number } {
  const magnitude = Math.hypot(x, y)
  if (magnitude <= 1) return { x, y, magnitude }
  return { x: x / magnitude, y: y / magnitude, magnitude: 1 }
}

/**
 * Mini stick scope + X/Y/MAG rows. The dot and numbers read the shared smoothed
 * stick offset (same values as the controller cap) and update the DOM directly
 * so per-frame stick movement never re-renders React.
 */
export function StickScope({ side, pressed }: { side: 'left' | 'right'; pressed: boolean }) {
  const dotRef = useRef<SVGCircleElement>(null)
  const lineRef = useRef<SVGLineElement>(null)
  const xRef = useRef<HTMLElement>(null)
  const yRef = useRef<HTMLElement>(null)
  const magRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const apply = (): void => {
      const motion = getStickMotion()
      const dx = (side === 'left' ? motion.lx : motion.rx) / STICK_TRAVEL
      const dy = (side === 'left' ? motion.ly : motion.ry) / STICK_TRAVEL
      const clamped = clampMagnitude(dx, -dy)
      const dotX = CENTER + clamped.x * SCOPE_RADIUS
      const dotY = CENTER - clamped.y * SCOPE_RADIUS

      if (dotRef.current) {
        dotRef.current.setAttribute('cx', dotX.toFixed(2))
        dotRef.current.setAttribute('cy', dotY.toFixed(2))
      }
      if (lineRef.current) {
        lineRef.current.setAttribute('x2', dotX.toFixed(2))
        lineRef.current.setAttribute('y2', dotY.toFixed(2))
        lineRef.current.setAttribute('opacity', Math.hypot(clamped.x, clamped.y) < 0.03 ? '0' : '1')
      }
      if (xRef.current) xRef.current.textContent = formatSigned(clamped.x)
      if (yRef.current) yRef.current.textContent = formatSigned(clamped.y)
      if (magRef.current) magRef.current.textContent = clamped.magnitude.toFixed(2)
    }

    apply()
    return subscribeStickMotion(apply)
  }, [side])

  return (
    <>
      <div className="stick-scope-wrap">
        <svg
          className={`stick-scope${pressed ? ' is-pressed' : ''}`}
          viewBox={`0 0 ${VIEW} ${VIEW}`}
          width={VIEW}
          height={VIEW}
          aria-hidden="true"
          focusable="false"
        >
          <circle className="stick-scope-ring" cx={CENTER} cy={CENTER} r={SCOPE_RADIUS} />
          <circle
            className="stick-scope-deadzone"
            cx={CENTER}
            cy={CENTER}
            r={DEADZONE_RADIUS}
          />
          <line
            className="stick-scope-cross"
            x1={CENTER - SCOPE_RADIUS}
            y1={CENTER}
            x2={CENTER + SCOPE_RADIUS}
            y2={CENTER}
          />
          <line
            className="stick-scope-cross"
            x1={CENTER}
            y1={CENTER - SCOPE_RADIUS}
            x2={CENTER}
            y2={CENTER + SCOPE_RADIUS}
          />
          <line
            ref={lineRef}
            className="stick-scope-line"
            x1={CENTER}
            y1={CENTER}
            x2={CENTER}
            y2={CENTER}
            opacity={0}
          />
          <circle ref={dotRef} className="stick-scope-dot" cx={CENTER} cy={CENTER} r={3.4} />
        </svg>
      </div>
      <dl className="hud-rows stick-rows">
        <div className="hud-row">
          <dt>X</dt>
          <dd ref={xRef as RefObject<HTMLElement>}>0.00</dd>
        </div>
        <div className="hud-row">
          <dt>Y</dt>
          <dd ref={yRef as RefObject<HTMLElement>}>0.00</dd>
        </div>
        <div className="hud-row">
          <dt>Mag</dt>
          <dd ref={magRef as RefObject<HTMLElement>}>0.00</dd>
        </div>
      </dl>
    </>
  )
}

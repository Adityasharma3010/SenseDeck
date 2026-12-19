import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { powerTheme } from '../../lib/battery'

const SEGMENTS = [
  'M 308.5 30.1 A 270 270 0 0 1 451.8 76.7',
  'M 465.5 86.7 A 270 270 0 0 1 554.0 208.5',
  'M 559.3 224.7 A 270 270 0 0 1 559.3 375.3',
  'M 554.0 391.5 A 270 270 0 0 1 465.5 513.3',
  'M 451.8 523.3 A 270 270 0 0 1 308.5 569.9',
  'M 291.5 569.9 A 270 270 0 0 1 148.2 523.3',
  'M 134.5 513.3 A 270 270 0 0 1 46.0 391.5',
  'M 40.7 375.3 A 270 270 0 0 1 40.7 224.7',
  'M 46.0 208.5 A 270 270 0 0 1 134.5 86.7',
  'M 148.2 76.7 A 270 270 0 0 1 291.5 30.1'
]

interface ReactorRingProps {
  level: number | null
  charging: boolean
}

export function ReactorRing({ level, charging }: ReactorRingProps) {
  // Presentation only: hold the last level briefly so the disconnect timeline
  // can drain the lit segments instead of them vanishing in one frame.
  const [drainLevel, setDrainLevel] = useState<number | null>(null)
  const previousLevel = useRef<number | null>(level)

  useEffect(() => {
    const previous = previousLevel.current
    previousLevel.current = level

    if (level === null && previous !== null) {
      setDrainLevel(previous)
      const timer = window.setTimeout(() => setDrainLevel(null), 900)
      return () => window.clearTimeout(timer)
    }

    if (level !== null) setDrainLevel(null)
  }, [level])

  const shownLevel = level ?? drainLevel
  const theme = powerTheme(shownLevel)
  const units = shownLevel === null ? 0 : Math.max(0, Math.min(10, shownLevel * 10))
  const full = Math.floor(units + 1e-6)
  const partial = units - full
  const style = {
    ['--power' as string]: theme.color,
    ['--power-glow' as string]: theme.glow
  } as CSSProperties

  return (
    <svg className="reactor-ring" viewBox="0 0 600 600" style={style} aria-hidden="true" focusable="false">
      <circle className="ring-inner" cx="300" cy="300" r="246" />
      <circle className="ring-ticks" cx="300" cy="300" r="288" />
      <circle
        className="ring-scan"
        cx="300"
        cy="300"
        r="270"
        pathLength={100}
        strokeDasharray="7 93"
      />
      {SEGMENTS.map((path, index) => {
        const isFull = shownLevel !== null && index < full
        const isPartial = shownLevel !== null && index === full && partial > 0.015
        return (
          <path
            key={path}
            className={['ring-seg', isFull ? 'lit' : '', isPartial ? 'lit partial' : ''].filter(Boolean).join(' ')}
            pathLength={100}
            style={isPartial ? { strokeDasharray: `${partial * 100} 100` } : undefined}
            d={path}
          />
        )
      })}
      {charging && (
        <circle
          className="charge-sweep"
          cx="300"
          cy="300"
          r="270"
          pathLength={100}
          strokeDasharray="5 95"
        />
      )}
    </svg>
  )
}

import { useEffect, useRef, useState } from 'react'
import gsap from 'gsap'

interface ScrambleValueProps {
  value: number | null
  /** Count up only; skip the random digit flicker. */
  scramble?: boolean
  duration?: number
}

/**
 * Presentation-only animated number. Reads a snapshot-derived value and
 * counts towards it; it never feeds state back into any controller logic.
 */
export function ScrambleValue({ value, scramble = true, duration = 1.05 }: ScrambleValueProps) {
  const [text, setText] = useState(() => (value === null ? '—' : '0'))
  const displayed = useRef<number | null>(null)
  const lastFlicker = useRef(0)

  useEffect(() => {
    if (value === null) {
      displayed.current = null
      setText('—')
      return
    }

    const from = displayed.current ?? 0
    if (from === value) {
      displayed.current = value
      setText(String(value))
      return
    }

    if (!scramble) {
      const counter = { value: from }
      const tween = gsap.to(counter, {
        value,
        duration: Math.min(duration, 0.7),
        ease: 'power2.out',
        onUpdate: () => {
          displayed.current = Math.round(counter.value)
          setText(String(Math.round(counter.value)))
        },
        onComplete: () => {
          displayed.current = value
          setText(String(value))
        }
      })
      return () => {
        tween.kill()
      }
    }

    const counter = { value: from }
    const started = performance.now()
    const total = duration * 1000
    const digits = String(value).split('')

    const tween = gsap.to(counter, {
      value,
      duration,
      ease: 'power2.out',
      onUpdate: () => {
        const elapsed = performance.now() - started
        const progress = Math.min(1, elapsed / total)
        let next = Math.round(counter.value)
        displayed.current = next

        // Flicker individual digits early, then settle on the real number.
        if (progress < 0.72 && value >= 10 && performance.now() - lastFlicker.current > 55) {
          lastFlicker.current = performance.now()
          const index = Math.floor(Math.random() * digits.length)
          const randomDigit = String(Math.floor(Math.random() * 10))
          const mixed = [...String(Math.round(counter.value)).padStart(digits.length, '0')]
          mixed[index] = randomDigit
          next = Number(mixed.join(''))
        }

        setText(String(next))
      },
      onComplete: () => {
        displayed.current = value
        setText(String(value))
      }
    })

    return () => {
      tween.kill()
    }
  }, [value, duration, scramble])

  return (
    <span>
      <span aria-hidden="true">{text}</span>
      <span className="sr-only">{value === null ? 'unknown' : value}</span>
    </span>
  )
}

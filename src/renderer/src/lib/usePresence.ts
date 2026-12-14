import { useEffect, useRef, useState } from 'react'

/**
 * Keeps a scene mounted long enough to fade out, and fades new scenes in.
 * Initial presence is shown immediately; only changes animate.
 */
export function usePresence(present: boolean, duration = 260) {
  const [mounted, setMounted] = useState(present)
  const [visible, setVisible] = useState(present)
  const wasPresent = useRef(present)

  useEffect(() => {
    let raf = 0
    let timer = 0

    if (present) {
      if (!wasPresent.current) {
        setMounted(true)
        setVisible(false)
        raf = requestAnimationFrame(() => setVisible(true))
      } else {
        setVisible(true)
      }
    } else {
      if (wasPresent.current) setVisible(false)
      timer = window.setTimeout(() => setMounted(false), duration)
    }

    wasPresent.current = present

    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(timer)
    }
  }, [present, duration])

  return { mounted, visible }
}

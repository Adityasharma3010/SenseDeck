import { useLayoutEffect, useRef } from 'react'
import type { EffectsLayer } from './effectsCanvas'

export function FxCanvas({ engine }: { engine: EffectsLayer }) {
  const ref = useRef<HTMLCanvasElement>(null)

  useLayoutEffect(() => {
    const canvas = ref.current
    if (!canvas) return

    engine.attach(canvas)
    return () => engine.detach()
  }, [engine])

  return <canvas ref={ref} className="fx-canvas" aria-hidden="true" />
}

import gsap from 'gsap'
import type { EffectsLayer } from '../effectsCanvas'
import { emitBladeCue } from '../bladeCues'

export interface ConnectOptions {
  root: HTMLElement
  fx: EffectsLayer
  reduced: boolean
  level: number | null
  /** Suppress the ignite sound (controller already connected at launch). */
  silent?: boolean
}

export interface ConnectHandle {
  /** Adds the ring sweep once the battery level becomes readable. */
  setLevel: (level: number) => void
}

export function playConnect({
  root,
  fx,
  reduced,
  level,
  silent = false
}: ConnectOptions): ConnectHandle {
  const scene = root.querySelector<HTMLElement>('.scene-connected')
  const media = root.querySelector<HTMLElement>('.controller-camera')
  const ring = root.querySelector<SVGSVGElement>('.reactor-ring')
  const panels = [
    root.querySelector<HTMLElement>('.bay-telemetry--left'),
    root.querySelector<HTMLElement>('.bay-telemetry--right')
  ].filter((element): element is HTMLElement => element !== null)
  const litSegments = Array.from(root.querySelectorAll<SVGPathElement>('.ring-seg.lit'))

  fx.markActivity('connect')
  emitBladeCue('ignite', { silent })

  gsap.killTweensOf([scene, media, ...litSegments, ...panels].filter(Boolean))
  gsap.set([media, ...panels].filter(Boolean), {
    clearProps: 'opacity,visibility,transform,filter'
  })

  let swept = false

  const sweepRing = (value: number): void => {
    if (swept) return
    swept = true

    const segmentsNow = Array.from(root.querySelectorAll<SVGPathElement>('.ring-seg.lit'))
    gsap.killTweensOf(segmentsNow)
    gsap.fromTo(
      segmentsNow,
      { opacity: 0 },
      {
        opacity: 1,
        duration: 0.42,
        stagger: 0.055,
        ease: 'power1.out',
        clearProps: 'opacity'
      }
    )

    const rect = ring?.getBoundingClientRect()
    if (!rect) return

    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const radius = rect.width * 0.45

    fx.arc(cx, cy, radius, value, { duration: 1.05, width: 3, color: '#a9dcff' })
    fx.arc(cx, cy, radius * 0.93, value, { duration: 0.9, width: 1.2, color: '#2d7dff' })
  }

  if (reduced) {
    if (scene ?? media) gsap.fromTo(scene ?? media, { opacity: 0 }, { opacity: 1, duration: 0.3 })
    gsap.set(panels, { clearProps: 'opacity' })
    return { setLevel: () => undefined }
  }

  const rect = (media ?? ring)?.getBoundingClientRect()
  const x = rect ? rect.left + rect.width / 2 : window.innerWidth / 2
  const y = rect ? rect.top + rect.height / 2 : window.innerHeight / 2

  const timeline = gsap.timeline({ defaults: { ease: 'power2.out' } })

  timeline.call(() => {
    fx.shockwave(x, y, { maxR: 230, duration: 0.85, width: 2.5, color: '#9fd0ff' })
    fx.shockwave(x, y, { maxR: 140, duration: 0.65, width: 2, color: '#2d7dff' })
    fx.burst(x, y, {
      count: 90,
      color: '#9fd0ff',
      speed: 330,
      gravity: 150,
      life: 1.15,
      size: 2
    })
    fx.burst(x, y, {
      count: 26,
      color: '#ffffff',
      speed: 520,
      gravity: 40,
      life: 0.7,
      size: 1.2
    })
  })

  if (scene) {
    timeline.fromTo(
      scene,
      { filter: 'brightness(1.35)' },
      { filter: 'brightness(1)', duration: 0.7, clearProps: 'filter' },
      0
    )
  }

  if (media) {
    timeline.fromTo(
      media,
      { scale: 0.95, y: 8 },
      { scale: 1, y: 0, duration: 0.8, clearProps: 'transform' },
      0
    )
  }

  if (panels.length) {
    timeline.fromTo(
      panels,
      { filter: 'brightness(1.35)' },
      { filter: 'brightness(1)', duration: 0.65, clearProps: 'filter' },
      0.08
    )
  }

  if (level !== null) {
    timeline.call(() => sweepRing(level), undefined, 0.14)
  }

  return { setLevel: sweepRing }
}

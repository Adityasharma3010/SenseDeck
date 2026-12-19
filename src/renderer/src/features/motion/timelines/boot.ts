import gsap from 'gsap'
import type { EffectsLayer } from '../effectsCanvas'

/** Boot plays once per renderer launch; dev replay bypasses this flag. */
let booted = false

export function hasBooted(): boolean {
  return booted
}

export function markBooted(): void {
  booted = true
}

export interface BootIntroOptions {
  root: HTMLElement | null
  veil: HTMLElement
  flash: HTMLElement
  fx: EffectsLayer
  reduced: boolean
  onDone: () => void
}

export interface BootIntroHandle {
  skip: () => void
}

interface SegmentStyle {
  element: SVGPathElement
  dasharray: string
  dashoffset: string
}

function first<T extends Element>(root: ParentNode | null, selector: string): T | null {
  return root?.querySelector<T>(selector) ?? null
}

function all<T extends Element>(root: ParentNode | null, selector: string): T[] {
  return root ? Array.from(root.querySelectorAll<T>(selector)) : []
}

function isPresent<T>(value: T | null): value is T {
  return value !== null
}

function pathStartPoint(path: SVGPathElement): { x: number; y: number } | null {
  const matrix = path.getScreenCTM()
  if (!matrix) return null

  const point = path.getPointAtLength(0)
  const screen = new DOMPoint(point.x, point.y).matrixTransform(matrix)
  return { x: screen.x, y: screen.y }
}

export function playBootIntro({
  root,
  veil,
  flash,
  fx,
  reduced,
  onDone
}: BootIntroOptions): BootIntroHandle {
  let finished = false
  let timeline: gsap.core.Timeline | null = null

  const segments = all<SVGPathElement>(root, '.ring-seg')
  const ringInner = all<SVGCircleElement>(root, '.ring-inner, .ring-ticks')
  const floor = first<HTMLElement>(root, '.floor-grid')
  const topbar = first<HTMLElement>(root, '.topbar')
  const dock = first<HTMLElement>(root, '.dock-wrap')
  const readout = first<HTMLElement>(root, '.power-readout')
  const panels = [
    first<HTMLElement>(root, '.bay-telemetry--left'),
    first<HTMLElement>(root, '.bay-telemetry--right')
  ]
  const scenes = [
    first<HTMLElement>(root, '.scene-connected'),
    first<HTMLElement>(root, '.scene-empty')
  ]
  const media = first<HTMLElement>(root, '.controller-camera')
  const ring = first<SVGSVGElement>(root, '.reactor-ring')

  const segmentStyles: SegmentStyle[] = segments.map((element) => ({
    element,
    dasharray: element.style.strokeDasharray,
    dashoffset: element.style.strokeDashoffset
  }))

  const animated = [...segments, ...ringInner, floor, topbar, dock, readout, ...panels, ...scenes, media]
    .filter(isPresent)

  const removeListeners = (): void => {
    window.removeEventListener('keydown', onKey)
    window.removeEventListener('pointerdown', onPointer)
  }

  const restore = (): void => {
    for (const saved of segmentStyles) {
      saved.element.style.strokeDasharray = saved.dasharray
      saved.element.style.strokeDashoffset = saved.dashoffset
    }

    gsap.set(animated, { clearProps: 'opacity,visibility,transform,filter,clipPath' })
    gsap.set(flash, { clearProps: 'opacity,visibility' })
    fx.stopHyperspace()
  }

  const finish = (): void => {
    if (finished) return
    finished = true
    removeListeners()
    restore()
    onDone()
  }

  const skip = (): void => {
    if (finished) return
    timeline?.kill()
    timeline = null
    gsap.set(veil, { autoAlpha: 0 })
    finish()
  }

  const onKey = (): void => skip()
  const onPointer = (): void => skip()

  window.addEventListener('keydown', onKey)
  window.addEventListener('pointerdown', onPointer)
  fx.markActivity('boot')

  if (reduced) {
    // Simple fade: no streaks, no ring draw, no controller rise.
    gsap.set(veil, { autoAlpha: 1 })
    timeline = gsap.timeline({
      onComplete: () => {
        gsap.set(veil, { autoAlpha: 0 })
        finish()
      }
    })
    timeline.to(veil, { autoAlpha: 0, duration: 0.4, ease: 'power1.out' })

    return { skip }
  }

  // Hide everything the intro will bring in, under the opaque veil.
  gsap.set(segments, { strokeDasharray: '100 100', strokeDashoffset: 100 })
  gsap.set(ringInner, { autoAlpha: 0 })
  gsap.set([topbar, dock, readout, ...panels, ...scenes].filter(Boolean), { autoAlpha: 0 })
  if (media) gsap.set(media, { autoAlpha: 0, y: 34, scale: 0.95, filter: 'blur(10px)' })
  if (panels[0]) gsap.set(panels[0], { x: -28, yPercent: -50 })
  if (panels[1]) gsap.set(panels[1], { x: 28, yPercent: -50 })
  if (floor) {
    gsap.set(floor, { autoAlpha: 0, clipPath: 'inset(0 0 100% 0)' })
  }

  const ringRect = ring?.getBoundingClientRect()
  const centre = {
    x: ringRect ? ringRect.left + ringRect.width / 2 : window.innerWidth / 2,
    y: ringRect ? ringRect.top + ringRect.height / 2 : window.innerHeight / 2
  }

  timeline = gsap.timeline({
    defaults: { ease: 'power2.out' },
    onComplete: finish,
    onInterrupt: finish
  })

  timeline.call(() => fx.hyperspace(1150, '#dcefff'), undefined, 0.32)

  // White flash, then reveal the stage while the ring is still drawing.
  timeline
    .to(flash, { autoAlpha: 1, duration: 0.09, ease: 'power1.in' }, 0.9)
    .to(flash, { autoAlpha: 0, duration: 0.5, ease: 'power2.out' }, 0.99)
    .to(veil, { autoAlpha: 0, duration: 0.45, ease: 'power2.inOut' }, 0.99)

  // Ring draws itself segment by segment, sparks at each stroke head.
  timeline.to(
    segments,
    { strokeDashoffset: 0, duration: 0.5, stagger: 0.078, ease: 'none' },
    1.02
  )
  timeline.to(ringInner, { autoAlpha: 1, duration: 0.7, ease: 'power1.out' }, 1.1)

  segments.forEach((segment, index) => {
    const point = pathStartPoint(segment)
    if (!point) return
    timeline?.call(
      () => fx.sparks(point.x, point.y, { count: 9, speed: 95, gravity: 380, life: 0.85 }),
      undefined,
      1.05 + index * 0.078
    )
  })

  // Floor grid sweeps upward into place.
  if (floor) {
    timeline.to(
      floor,
      { clipPath: 'inset(0 0 0% 0)', autoAlpha: 1, duration: 0.95, ease: 'power2.inOut' },
      1.08
    )
  }

  timeline.to([topbar, dock].filter(Boolean), { autoAlpha: 1, duration: 0.55 }, 1.2)

  if (readout) timeline.to(readout, { autoAlpha: 1, duration: 0.5 }, 1.85)

  if (panels[0]) {
    timeline.to(panels[0], { x: 0, autoAlpha: 1, duration: 0.62 }, 1.62)
  }
  if (panels[1]) {
    timeline.to(panels[1], { x: 0, autoAlpha: 1, duration: 0.62 }, 1.68)
  }

  // Controller rises through light, then settles with a shockwave. The scene
  // is resolved at reveal time so a connection that lands mid-boot is shown,
  // not a stale empty bay.
  timeline.call(
    () => {
      const current =
        root?.querySelector<HTMLElement>('.scene-connected') ??
        root?.querySelector<HTMLElement>('.scene-empty')
      if (!current) return
      gsap.set(current, { clearProps: 'opacity,visibility' })
    },
    undefined,
    1.5
  )

  if (media) {
    timeline.call(
      () => fx.column(centre.x, centre.y - 40, centre.y + 260, { duration: 1.3, width: 58 }),
      undefined,
      1.5
    )
    timeline.to(
      media,
      {
        autoAlpha: 1,
        y: 0,
        scale: 1,
        filter: 'blur(0px)',
        duration: 1.05,
        ease: 'power3.out'
      },
      1.56
    )
    timeline.call(
      () => {
        const rect = media.getBoundingClientRect()
        const x = rect.left + rect.width / 2
        const y = rect.top + rect.height * 0.6
        fx.shockwave(x, y, { maxR: 260, duration: 0.95, width: 3, color: '#bfe2ff' })
        fx.shockwave(x, y, { maxR: 150, duration: 0.7, width: 2, color: '#2d7dff' })
        fx.sparks(x, y, { count: 22, speed: 140, gravity: 460, life: 1 })
      },
      undefined,
      2.55
    )
  } else {
    timeline.call(
      () => {
        fx.column(centre.x, centre.y - 40, centre.y + 240, { duration: 1.1, width: 44 })
        fx.shockwave(centre.x, centre.y, {
          maxR: 220,
          duration: 0.9,
          width: 2.5,
          color: '#7fc8ff'
        })
      },
      undefined,
      1.9
    )
  }

  // Hold the final beat so the intro lands at roughly 3.5 s.
  timeline.to({}, { duration: 0.001 }, 3.5)

  return { skip }
}

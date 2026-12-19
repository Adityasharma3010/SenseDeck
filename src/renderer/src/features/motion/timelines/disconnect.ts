import gsap from 'gsap'
import type { EffectsLayer } from '../effectsCanvas'
import { emitBladeCue } from '../bladeCues'

export interface DisconnectOptions {
  root: HTMLElement
  fx: EffectsLayer
  reduced: boolean
}

export function playDisconnect({ root, fx, reduced }: DisconnectOptions): void {
  const scene = root.querySelector<HTMLElement>('.scene-connected')
  const media = root.querySelector<HTMLElement>('.controller-camera')
  const litSegments = Array.from(root.querySelectorAll<SVGPathElement>('.ring-seg.lit'))
  const panels = [
    root.querySelector<HTMLElement>('.bay-telemetry--left'),
    root.querySelector<HTMLElement>('.bay-telemetry--right')
  ].filter((element): element is HTMLElement => element !== null)

  fx.markActivity('disconnect')
  emitBladeCue('retract')

  gsap.killTweensOf([scene, media, ...litSegments, ...panels].filter(Boolean))

  const dimPanels = (): void => {
    if (panels.length) gsap.to(panels, { opacity: 0.5, duration: 0.4, ease: 'power1.out' })
  }

  if (reduced) {
    if (media) gsap.to(media, { opacity: 0, duration: 0.3 })
    dimPanels()
    return
  }

  const timeline = gsap.timeline()

  // Drain from the far end of the ring back towards zero.
  if (litSegments.length) {
    timeline.to(
      [...litSegments].reverse(),
      { opacity: 0, duration: 0.2, stagger: 0.04, ease: 'power1.in' },
      0
    )
  }

  if (media) {
    const rect = media.getBoundingClientRect()
    const x = rect.left + rect.width / 2
    const bottom = rect.top + rect.height * 0.68

    timeline
      .to(media, { filter: 'brightness(1.5) saturate(1.8)', duration: 0.06, ease: 'none' }, 0.08)
      .to(media, { x: 4, duration: 0.04, repeat: 5, yoyo: true, ease: 'none' }, 0.08)
      .to(media, { x: -2, duration: 0.05, repeat: 3, yoyo: true, ease: 'none' }, 0.38)
      .to(
        media,
        {
          opacity: 0,
          y: 18,
          scale: 0.97,
          filter: 'blur(5px) brightness(0.7)',
          duration: 0.55,
          ease: 'power2.in'
        },
        0.5
      )
      .call(
        () => {
          fx.sparks(x, bottom, {
            count: 48,
            color: '#9fd0ff',
            speed: 130,
            gravity: 640,
            life: 1.25
          })
          fx.sparks(x, bottom, {
            count: 16,
            color: '#ffd9a0',
            speed: 90,
            gravity: 600,
            life: 1.1
          })
        },
        undefined,
        0.55
      )
  }

  dimPanels()
}

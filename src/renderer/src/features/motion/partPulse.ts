import gsap from 'gsap'
import type { EffectsLayer } from './effectsCanvas'

export interface PartPulseOptions {
  root: ParentNode
  partId: string
  fx: EffectsLayer
  reduced: boolean
}

/**
 * Reusable button/part feedback for Phase 2 input: a shockwave from the SVG
 * part's centre plus a brief flash. Presentation only — it never touches the
 * snapshot, IPC or controller state. Unknown ids are a no-op.
 */
export function playPartPulse({
  root,
  partId,
  fx,
  reduced
}: PartPulseOptions): boolean {
  if (!partId) return false

  const part = root.querySelector<SVGGraphicsElement>(`#${CSS.escape(partId)}`)
  if (!part) return false

  const rect = part.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return false

  gsap.killTweensOf(part)

  if (reduced) {
    // No motion: a brief, stationary highlight fade only.
    gsap.fromTo(
      part,
      { filter: 'brightness(1.5)' },
      { filter: 'brightness(1)', duration: 0.25, ease: 'power1.out', clearProps: 'filter' }
    )
    return true
  }

  const host = root.querySelector<HTMLElement>('.controller-svg')
  const token = host ? getComputedStyle(host).getPropertyValue('--lightbar').trim() : ''
  const color = token || '#7fc8ff'
  const x = rect.left + rect.width / 2
  const y = rect.top + rect.height / 2
  const maxR = Math.min(160, Math.max(42, Math.hypot(rect.width, rect.height) * 0.78))

  fx.markActivity('pulse')
  fx.shockwave(x, y, { maxR, duration: 0.62, width: 2.2, color })
  fx.shockwave(x, y, { maxR: maxR * 0.58, duration: 0.46, width: 1.4, color: '#eaf6ff' })

  gsap.fromTo(
    part,
    { filter: 'brightness(2.2) drop-shadow(0 0 9px rgba(234,246,255,0.95))' },
    {
      filter: 'brightness(1) drop-shadow(0 0 0px rgba(234,246,255,0))',
      duration: 0.42,
      ease: 'power2.out',
      clearProps: 'filter'
    }
  )

  return true
}

import gsap from 'gsap'
import type { EffectsLayer } from './effectsCanvas'

export interface PartPulseOptions {
  root: ParentNode
  partId: string
  fx: EffectsLayer
  reduced: boolean
}

const activePulses = new WeakMap<Element, ReturnType<typeof gsap.to>>()

function finishPulse(part: Element): void {
  part.classList.remove('is-pulsing')
  if (part instanceof SVGElement) part.style.removeProperty('--part-pulse')
}

/**
 * Reusable button/part feedback for live input: a shockwave from the SVG
 * part's centre plus a brief flash. The flash drives a separate `--part-pulse`
 * variable + `.is-pulsing` class, so it never touches the held fill/stroke/
 * transform/filter style. Presentation only — unknown ids are a no-op.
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

  const existing = activePulses.get(part)
  if (existing) {
    existing.kill()
    activePulses.delete(part)
  }

  if (!reduced) {
    const host = root.querySelector<HTMLElement>('.controller-svg')
    const token = host ? getComputedStyle(host).getPropertyValue('--lightbar').trim() : ''
    const color = token || '#7fc8ff'
    const x = rect.left + rect.width / 2
    const y = rect.top + rect.height / 2
    const maxR = Math.min(160, Math.max(42, Math.hypot(rect.width, rect.height) * 0.78))

    fx.markActivity('pulse')
    fx.shockwave(x, y, { maxR, duration: 0.62, width: 2.2, color })
    fx.shockwave(x, y, { maxR: maxR * 0.58, duration: 0.46, width: 1.4, color: '#eaf6ff' })
  }

  const state = { value: 1 }
  part.classList.add('is-pulsing')
  part.style.setProperty('--part-pulse', '1')

  const tween = gsap.to(state, {
    value: 0,
    duration: reduced ? 0.25 : 0.42,
    ease: 'power2.out',
    onUpdate: () => {
      part.style.setProperty('--part-pulse', state.value.toFixed(3))
    },
    onComplete: () => {
      if (activePulses.get(part) === tween) activePulses.delete(part)
      finishPulse(part)
    }
  })
  activePulses.set(part, tween)

  return true
}

/** Stops an in-flight pulse; never touches held classes or held styling. */
export function clearPartPulse(root: ParentNode, partId: string): void {
  if (!partId) return
  const part = root.querySelector<SVGGraphicsElement>(`#${CSS.escape(partId)}`)
  if (!part) return
  const tween = activePulses.get(part)
  if (tween) {
    tween.kill()
    activePulses.delete(part)
  }
  finishPulse(part)
}

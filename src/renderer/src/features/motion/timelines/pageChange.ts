import gsap from 'gsap'
import type { EffectsLayer } from '../effectsCanvas'

export const JUMP_MS = 380
export const SWAP_AT_MS = 150
export const DOCK_BLIP_MS = 160
export const HARD_CAP_MS = 450

const SETTLE_MS = 220
const SETTLE_FROM = 1.03
const BLIP_CLASS = 'dock-blip'

interface SettleState {
  page: HTMLElement
  tween: gsap.core.Tween
}

let activeFx: EffectsLayer | null = null
let activeBlip: HTMLElement | null = null
let activeBlipTween: gsap.core.Tween | null = null
let activeSettle: SettleState | null = null

function clearSettleProps(page: HTMLElement): void {
  page.style.transform = ''
  page.style.transformOrigin = ''
  page.style.willChange = ''
}

/** Kills the current jump/settle/blip, clears props and removes overlays. */
export function cancelPageChange(): void {
  activeFx?.stopJump()
  activeFx = null

  activeBlipTween?.kill()
  activeBlipTween = null
  activeBlip?.remove()
  activeBlip = null

  if (activeSettle) {
    activeSettle.tween.kill()
    clearSettleProps(activeSettle.page)
    activeSettle = null
  }
}

export interface PageJumpOptions {
  root: HTMLElement
  fx: EffectsLayer
  /** Page id of the pressed dock item (matches its data-page attribute). */
  targetPage: string
}

/**
 * Starts the hyperspace canvas pass in the current --lightbar colour and the
 * dock item's HUD blip. Returns false if the effect cannot run (no canvas or
 * reduced motion), so the caller can swap instantly.
 */
export function startPageJump({ root, fx, targetPage }: PageJumpOptions): boolean {
  cancelPageChange()

  const host = root.querySelector<HTMLElement>('.controller-svg')
  const lightbar =
    (host ? getComputedStyle(host).getPropertyValue('--lightbar').trim() : '') ||
    getComputedStyle(root).getPropertyValue('--lightbar').trim() ||
    '#2d7dff'

  if (!fx.hyperspaceJump(JUMP_MS, SWAP_AT_MS, lightbar)) return false
  activeFx = fx

  const dockItem = root.querySelector<HTMLElement>(
    `.dock-item[data-page="${targetPage}"]`
  )
  if (dockItem) {
    const blip = document.createElement('span')
    blip.className = BLIP_CLASS
    blip.setAttribute('aria-hidden', 'true')
    blip.style.setProperty('--wipe-color', lightbar)
    blip.style.willChange = 'opacity, transform'
    dockItem.appendChild(blip)
    activeBlip = blip

    const state = { p: 0 }
    const apply = (): void => {
      const p = state.p
      blip.style.opacity = (0.55 * (1 - p)).toFixed(3)
      blip.style.transform = `scale(${(0.88 + 0.18 * p).toFixed(3)})`
    }
    apply()

    activeBlipTween = gsap.to(state, {
      p: 1,
      duration: DOCK_BLIP_MS / 1000,
      ease: 'power2.out',
      onUpdate: apply,
      onComplete: () => {
        blip.remove()
        if (activeBlip === blip) {
          activeBlip = null
          activeBlipTween = null
        }
      }
    })
  }

  return true
}

/**
 * Tiny transform-only settle on the incoming page after the swap: scale
 * 1.03 → 1 over 220 ms (power2.out), origin centre. No opacity/filter.
 * Never applied to the Bay page: the blade canvases mount inside it and a
 * scaled wrapper would make them measure scaled rects and render misaligned.
 */
export function settleIncomingPage({
  root,
  reduced,
  pageId
}: {
  root: HTMLElement
  reduced: boolean
  pageId?: string
}): void {
  const page = root.querySelector<HTMLElement>('.stage > .page-view')
  if (!page) return

  if (activeSettle) {
    activeSettle.tween.kill()
    clearSettleProps(activeSettle.page)
    activeSettle = null
  }

  if (reduced || pageId === 'bay') {
    clearSettleProps(page)
    return
  }

  page.style.transformOrigin = 'center'
  page.style.willChange = 'transform'

  const state = { scale: SETTLE_FROM }
  const apply = (): void => {
    page.style.transform = `scale(${state.scale.toFixed(4)})`
  }
  apply()

  const tween = gsap.to(state, {
    scale: 1,
    duration: SETTLE_MS / 1000,
    ease: 'power2.out',
    onUpdate: apply,
    onComplete: () => {
      clearSettleProps(page)
      if (activeSettle?.tween === tween) activeSettle = null
    }
  })

  activeSettle = { page, tween }
}

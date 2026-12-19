import { useEffect, useRef, useState, type RefObject } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { lightbarState } from '../../lib/lightbar'
import { useMotion } from '../motion/MotionProvider'
import type { TouchFingerFx } from '../motion/effectsCanvas'
import { STICK_TRAVEL, resetStickMotion, setStickMotion } from './stickMotion'

export interface StaticTouchDot {
  slot: number
  leftPct: number
  topPct: number
  color: string
}

type ButtonKey = keyof ControllerSnapshot['inputs']['buttons']

interface ButtonPart {
  key: ButtonKey
  partId: string
  extraIds?: string[]
}

interface StickVars {
  lx: number
  ly: number
  rx: number
  ry: number
}

const BUTTON_PARTS: ButtonPart[] = [
  { key: 'cross', partId: 'cross' },
  { key: 'circle', partId: 'circle' },
  { key: 'square', partId: 'square' },
  { key: 'triangle', partId: 'triangle' },
  { key: 'dpadUp', partId: 'dpad-up' },
  { key: 'dpadDown', partId: 'dpad-down' },
  { key: 'dpadLeft', partId: 'dpad-left' },
  { key: 'dpadRight', partId: 'dpad-right' },
  { key: 'l1', partId: 'l1' },
  { key: 'r1', partId: 'r1' },
  { key: 'l3', partId: 'l3', extraIds: ['l3-border'] },
  { key: 'r3', partId: 'r3', extraIds: ['r3-border'] },
  { key: 'create', partId: 'create' },
  { key: 'options', partId: 'options' },
  { key: 'ps', partId: 'ps' },
  { key: 'mute', partId: 'mute' },
  // Touchpad click only shows a steady pressed state; the dots/trail carry the rest.
  { key: 'touchpad', partId: 'touchpad' }
]

const ALL_BUTTONS_FALSE = Object.fromEntries(
  BUTTON_PARTS.map(({ key }) => [key, false])
) as Record<ButtonKey, boolean>

const ZERO_STICKS: StickVars = { lx: 0, ly: 0, rx: 0, ry: 0 }

function partElement(host: ParentNode, id: string): SVGGraphicsElement | null {
  return host.querySelector<SVGGraphicsElement>(`#${CSS.escape(id)}`)
}

function makeTriggerGlow(
  original: SVGPathElement,
  id: 'l2' | 'r2',
  variant: 'outer' | 'inner'
): SVGPathElement {
  const clone = original.cloneNode(false) as SVGPathElement
  clone.removeAttribute('id')
  clone.removeAttribute('fill')
  clone.removeAttribute('stroke')
  clone.removeAttribute('stroke-width')
  clone.removeAttribute('stroke-linejoin')
  clone.setAttribute('aria-hidden', 'true')
  clone.setAttribute('class', `trigger-glow trigger-glow--${variant} trigger-glow--${id}`)
  return clone
}

/** Adds two unfiltered halo copies behind each trigger path; they inherit the pull vars. */
function ensureTriggerGlow(host: HTMLElement): void {
  for (const id of ['l2', 'r2'] as const) {
    const original = host.querySelector<SVGPathElement>(`#${id}`)
    if (!original || !original.parentNode) continue
    if (host.querySelector(`.trigger-glow--${id}`)) continue

    const outer = makeTriggerGlow(original, id, 'outer')
    const inner = makeTriggerGlow(original, id, 'inner')
    original.parentNode.insertBefore(outer, original)
    original.parentNode.insertBefore(inner, original)
  }
}

function clampVector(x: number, y: number): { x: number; y: number } {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return { x: 0, y: 0 }
  const magnitude = Math.hypot(x, y)
  if (magnitude <= 1) return { x, y }
  return { x: x / magnitude, y: y / magnitude }
}

const SVG_NS = 'http://www.w3.org/2000/svg'
const MARKER_CROSS_RADIUS = 16

interface StickMarker {
  homeX: number
  homeY: number
  line: SVGLineElement
  dot: SVGCircleElement
}

interface StickMarkers {
  svg: SVGSVGElement
  left: StickMarker
  right: StickMarker
}

const MARKERS = new WeakMap<HTMLElement, StickMarkers>()

interface TouchProbes {
  svg: SVGSVGElement
  pad: SVGGraphicsElement
  group: SVGGElement
  probes: [SVGCircleElement, SVGCircleElement]
  bbox: { x: number; y: number; width: number; height: number }
}

const TOUCH_PROBES = new WeakMap<HTMLElement, TouchProbes>()

/**
 * Tiny invisible SVG circles placed at the mapped touch coordinates. Reading
 * their client rects lets CSS transforms on `.controller-media` (3D tilt,
 * perspective, GSAP float, parallax) place canvas touch dots exactly.
 */
function ensureTouchProbes(host: HTMLElement, pad: SVGGraphicsElement): TouchProbes | null {
  const svg = host.querySelector<SVGSVGElement>('svg')
  if (!svg) return null
  const cached = TOUCH_PROBES.get(host)
  if (cached && cached.svg === svg && cached.pad === pad && cached.group.isConnected) {
    return cached
  }
  try {
    const bbox = pad.getBBox()
    if (bbox.width <= 0 || bbox.height <= 0 || !pad.parentNode) return null
    const group = svgEl('g', { class: 'touch-probes', 'aria-hidden': 'true' })
    const probes: [SVGCircleElement, SVGCircleElement] = [
      svgEl('circle', { class: 'touch-probe', r: 0.5, fill: '#000', opacity: 0 }),
      svgEl('circle', { class: 'touch-probe', r: 0.5, fill: '#000', opacity: 0 })
    ]
    group.append(probes[0], probes[1])
    pad.parentNode.append(group)
    const next: TouchProbes = {
      svg,
      pad,
      group,
      probes,
      bbox: { x: bbox.x, y: bbox.y, width: bbox.width, height: bbox.height }
    }
    TOUCH_PROBES.set(host, next)
    return next
  } catch {
    return null
  }
}

function placeTouchProbe(
  probe: SVGCircleElement,
  bbox: TouchProbes['bbox'],
  nx: number,
  ny: number
): void {
  probe.setAttribute('cx', (bbox.x + nx * bbox.width).toFixed(2))
  probe.setAttribute('cy', (bbox.y + ny * bbox.height).toFixed(2))
}

function svgEl<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string | number>
): SVGElementTagNameMap[K] {
  const el = document.createElementNS(SVG_NS, tag)
  for (const [name, value] of Object.entries(attrs)) el.setAttribute(name, String(value))
  return el
}

function buildStickMarker(homeX: number, homeY: number, parent: SVGGElement): StickMarker {
  const r = MARKER_CROSS_RADIUS
  parent.append(
    svgEl('line', {
      class: 'stick-marker-cross-halo',
      x1: homeX - r,
      y1: homeY,
      x2: homeX + r,
      y2: homeY
    }),
    svgEl('line', {
      class: 'stick-marker-cross-halo',
      x1: homeX,
      y1: homeY - r,
      x2: homeX,
      y2: homeY + r
    }),
    svgEl('line', {
      class: 'stick-marker-cross',
      x1: homeX - r,
      y1: homeY,
      x2: homeX + r,
      y2: homeY
    }),
    svgEl('line', {
      class: 'stick-marker-cross',
      x1: homeX,
      y1: homeY - r,
      x2: homeX,
      y2: homeY + r
    })
  )
  const line = svgEl('line', {
    class: 'stick-marker-line',
    x1: homeX,
    y1: homeY,
    x2: homeX,
    y2: homeY,
    opacity: 0
  })
  const dot = svgEl('circle', {
    class: 'stick-marker-dot',
    cx: homeX,
    cy: homeY,
    r: 7
  })
  parent.append(line, dot)
  return { homeX, homeY, line, dot }
}

function ensureStickMarkers(host: HTMLElement): StickMarkers | null {
  const svg = host.querySelector<SVGSVGElement>('svg')
  if (!svg) return null
  const cached = MARKERS.get(host)
  if (cached && cached.svg === svg && cached.svg.isConnected) return cached
  if (cached && cached.svg !== svg) cached.svg.querySelector('.stick-marker')?.remove()

  const leftCap = svg.querySelector<SVGCircleElement>('#l3')
  const rightCap = svg.querySelector<SVGCircleElement>('#r3')
  if (!leftCap || !rightCap) return null
  const readHome = (cap: SVGCircleElement): [number, number] => [
    Number.parseFloat(cap.getAttribute('cx') ?? '0'),
    Number.parseFloat(cap.getAttribute('cy') ?? '0')
  ]
  const [lx, ly] = readHome(leftCap)
  const [rx, ry] = readHome(rightCap)

  const group = svgEl('g', { class: 'stick-marker', 'aria-hidden': 'true' })
  const left = buildStickMarker(lx, ly, group)
  const right = buildStickMarker(rx, ry, group)
  svg.append(group)
  const markers: StickMarkers = { svg, left, right }
  MARKERS.set(host, markers)
  return markers
}

function placeStickMarker(marker: StickMarker, dx: number, dy: number): void {
  const x = marker.homeX + dx
  const y = marker.homeY + dy
  marker.dot.setAttribute('cx', x.toFixed(2))
  marker.dot.setAttribute('cy', y.toFixed(2))
  marker.line.setAttribute('x2', x.toFixed(2))
  marker.line.setAttribute('y2', y.toFixed(2))
  marker.line.setAttribute('opacity', Math.hypot(dx, dy) < 1.5 ? '0' : '1')
}

function applyStickVars(host: HTMLElement, current: StickVars): void {
  host.style.setProperty('--l3-x', `${current.lx.toFixed(2)}px`)
  host.style.setProperty('--l3-y', `${current.ly.toFixed(2)}px`)
  host.style.setProperty('--r3-x', `${current.rx.toFixed(2)}px`)
  host.style.setProperty('--r3-y', `${current.ry.toFixed(2)}px`)
  const leftMag = Math.min(1, Math.hypot(current.lx, current.ly) / STICK_TRAVEL)
  const rightMag = Math.min(1, Math.hypot(current.rx, current.ry) / STICK_TRAVEL)
  host.style.setProperty('--l3-mag', leftMag.toFixed(3))
  host.style.setProperty('--r3-mag', rightMag.toFixed(3))

  const markers = ensureStickMarkers(host)
  if (markers) {
    placeStickMarker(markers.left, current.lx, current.ly)
    placeStickMarker(markers.right, current.rx, current.ry)
  }
  setStickMotion(current.lx, current.ly, current.rx, current.ry)
}

/**
 * Presentation-only bridge from live snapshot inputs to the controller SVG and
 * FX canvas: held states, trigger pull vars, stick offsets (clamped, smoothed),
 * touch dots/trails and reduced-motion static dots.
 */
export function useInputVisuals(
  hostRef: RefObject<HTMLDivElement | null>,
  snapshot: ControllerSnapshot
): StaticTouchDot[] {
  const { fx, reducedMotion } = useMotion()
  const prevButtonsRef = useRef<Record<ButtonKey, boolean> | null>(null)
  const suppressedRef = useRef(false)
  const reducedRef = useRef(reducedMotion)
  reducedRef.current = reducedMotion
  const staticDotsRef = useRef<StaticTouchDot[]>([])
  const [staticDots, setStaticDots] = useState<StaticTouchDot[]>([])
  const stickTargetRef = useRef<StickVars>({ ...ZERO_STICKS })
  const stickCurrentRef = useRef<StickVars>({ ...ZERO_STICKS })
  const stickRafRef = useRef(0)
  const stickLastRef = useRef(0)

  const updateStaticDots = (next: StaticTouchDot[]): void => {
    const prev = staticDotsRef.current
    const same =
      prev.length === next.length &&
      prev.every(
        (dot, index) =>
          dot.slot === next[index].slot &&
          dot.color === next[index].color &&
          Math.abs(dot.leftPct - next[index].leftPct) < 0.01 &&
          Math.abs(dot.topPct - next[index].topPct) < 0.01
      )
    if (same) return
    staticDotsRef.current = next
    setStaticDots(next)
  }

  // Runs after every render so late artwork swaps and input ticks both sync.
  useEffect(() => {
    const host = hostRef.current
    if (!host) {
      updateStaticDots([])
      return
    }

    const connected = snapshot.connected
    const inputs = snapshot.inputs
    const rawButtons: Record<ButtonKey, boolean> = connected
      ? inputs.buttons
      : ALL_BUTTONS_FALSE

    // After a window blur, keep held visuals off until every button is released.
    if (suppressedRef.current && !Object.values(rawButtons).some(Boolean)) {
      suppressedRef.current = false
    }
    const buttons = suppressedRef.current ? ALL_BUTTONS_FALSE : rawButtons

    ensureTriggerGlow(host)

    for (const mapping of BUTTON_PARTS) {
      const pressed = Boolean(buttons[mapping.key])
      const targets = [mapping.partId, ...(mapping.extraIds ?? [])]
      for (const id of targets) {
        partElement(host, id)?.classList.toggle('is-held', pressed)
      }
    }
    prevButtonsRef.current = { ...buttons }

    const pad = connected ? partElement(host, 'touchpad') : null
    const points = connected ? inputs.touchpad?.points : undefined
    const color = lightbarState(snapshot)?.color ?? '#7fc8ff'

    ensureStickMarkers(host)

    if (!pad || !points) {
      if (reducedMotion) fx.clearTouch()
      else fx.setTouchFingers([])
      updateStaticDots([])
      return
    }

    const padRect = pad.getBoundingClientRect()
    const hostRect = host.getBoundingClientRect()
    if (
      padRect.width <= 0 ||
      padRect.height <= 0 ||
      hostRect.width <= 0 ||
      hostRect.height <= 0
    ) {
      if (reducedMotion) fx.clearTouch()
      else fx.setTouchFingers([])
      updateStaticDots([])
      return
    }

    const entries = [0, 1].map((slot) => {
      const point = points[slot]
      const active =
        Boolean(point?.active) &&
        typeof point.x === 'number' &&
        typeof point.y === 'number' &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y)
      if (!active) return { slot, active: false, nx: 0, ny: 0 }
      return {
        slot,
        active: true,
        nx: (Math.min(1, Math.max(-1, point.x)) + 1) / 2,
        ny: (Math.min(1, Math.max(-1, point.y)) + 1) / 2
      }
    })

    const probes = ensureTouchProbes(host, pad)
    const screenPositions: Array<{ x: number; y: number } | null> = [null, null]
    if (probes) {
      for (const entry of entries) {
        if (entry.active) placeTouchProbe(probes.probes[entry.slot], probes.bbox, entry.nx, entry.ny)
      }
      for (const entry of entries) {
        if (!entry.active) continue
        const rect = probes.probes[entry.slot].getBoundingClientRect()
        if (rect.width > 0 && rect.height > 0) {
          screenPositions[entry.slot] = {
            x: rect.left + rect.width / 2,
            y: rect.top + rect.height / 2
          }
        }
      }
    }

    const fingers: TouchFingerFx[] = []
    const dots: StaticTouchDot[] = []

    for (const entry of entries) {
      if (!entry.active) {
        fingers.push({ slot: entry.slot, active: false, x: 0, y: 0, color })
        continue
      }

      const mapped = screenPositions[entry.slot]
      const screenX = mapped ? mapped.x : padRect.left + entry.nx * padRect.width
      const screenY = mapped ? mapped.y : padRect.top + entry.ny * padRect.height

      fingers.push({ slot: entry.slot, active: true, x: screenX, y: screenY, color })

      if (reducedMotion) {
        dots.push({
          slot: entry.slot,
          leftPct: ((screenX - hostRect.left) / hostRect.width) * 100,
          topPct: ((screenY - hostRect.top) / hostRect.height) * 100,
          color
        })
      }
    }

    if (reducedMotion) {
      fx.clearTouch()
      updateStaticDots(dots)
    } else {
      fx.setTouchFingers(fingers)
      updateStaticDots([])
    }
  })

  // Stick offset smoothing: unit-circle clamp, ~45 ms follow, faster return to centre.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    const sticks = snapshot.connected
      ? snapshot.inputs.sticks
      : { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }
    const left = clampVector(sticks.left.x, sticks.left.y)
    const right = clampVector(sticks.right.x, sticks.right.y)
    const target: StickVars = {
      lx: left.x * STICK_TRAVEL,
      ly: -left.y * STICK_TRAVEL,
      rx: right.x * STICK_TRAVEL,
      ry: -right.y * STICK_TRAVEL
    }
    stickTargetRef.current = target

    if (reducedMotion) {
      if (stickRafRef.current) cancelAnimationFrame(stickRafRef.current)
      stickRafRef.current = 0
      stickLastRef.current = 0
      stickCurrentRef.current = { ...target }
      applyStickVars(host, stickCurrentRef.current)
      return
    }

    const current = stickCurrentRef.current
    if (
      !stickRafRef.current &&
      current.lx === target.lx &&
      current.ly === target.ly &&
      current.rx === target.rx &&
      current.ry === target.ry
    ) {
      return
    }
    if (stickRafRef.current) return

    stickLastRef.current = 0
    const step = (now: number): void => {
      stickRafRef.current = 0
      const currentHost = hostRef.current
      if (!currentHost || reducedRef.current) return

      const dt = stickLastRef.current
        ? Math.min(0.05, (now - stickLastRef.current) / 1000)
        : 1 / 60
      stickLastRef.current = now
      const cur = stickCurrentRef.current
      const tgt = stickTargetRef.current
      const centered =
        tgt.lx === 0 && tgt.ly === 0 && tgt.rx === 0 && tgt.ry === 0
      const tau = centered ? 0.03 : 0.045
      const alpha = 1 - Math.exp(-dt / tau)
      let settled = true

      for (const key of ['lx', 'ly', 'rx', 'ry'] as const) {
        const delta = tgt[key] - cur[key]
        if (Math.abs(delta) <= 0.015) {
          cur[key] = tgt[key]
          continue
        }
        cur[key] += delta * alpha
        settled = false
      }

      applyStickVars(currentHost, cur)
      if (!settled) {
        stickRafRef.current = requestAnimationFrame(step)
      } else {
        stickLastRef.current = 0
      }
    }
    stickRafRef.current = requestAnimationFrame(step)
  }, [snapshot.connected, snapshot.inputs.sticks, reducedMotion, hostRef])

  useEffect(() => {
    const onBlur = (): void => {
      const host = hostRef.current
      const prev = prevButtonsRef.current
      if (prev && Object.values(prev).some(Boolean)) suppressedRef.current = true
      prevButtonsRef.current = { ...ALL_BUTTONS_FALSE }

      if (host) {
        for (const mapping of BUTTON_PARTS) {
          for (const id of [mapping.partId, ...(mapping.extraIds ?? [])]) {
            partElement(host, id)?.classList.remove('is-held')
          }
        }
        if (stickRafRef.current) cancelAnimationFrame(stickRafRef.current)
        stickRafRef.current = 0
        stickLastRef.current = 0
        stickTargetRef.current = { ...ZERO_STICKS }
        stickCurrentRef.current = { ...ZERO_STICKS }
        applyStickVars(host, stickCurrentRef.current)
      }
      resetStickMotion()

      fx.clearTouch()
      updateStaticDots([])
    }

    window.addEventListener('blur', onBlur)

    return () => {
      window.removeEventListener('blur', onBlur)
      const host = hostRef.current
      fx.clearTouch()
      if (stickRafRef.current) cancelAnimationFrame(stickRafRef.current)
      stickRafRef.current = 0
      resetStickMotion()
      if (!host) return
      for (const mapping of BUTTON_PARTS) {
        for (const id of [mapping.partId, ...(mapping.extraIds ?? [])]) {
          partElement(host, id)?.classList.remove('is-held')
        }
      }
      for (const name of [
        '--l3-x',
        '--l3-y',
        '--r3-x',
        '--r3-y',
        '--l3-mag',
        '--r3-mag'
      ]) {
        host.style.removeProperty(name)
      }
    }
  }, [fx, hostRef])

  return staticDots
}

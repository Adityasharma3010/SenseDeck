import { useEffect, useRef, type CSSProperties, type RefObject } from 'react'
import gsap from 'gsap'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { lightbarState } from '../../lib/lightbar'
import { resolveArt, useControllerArtwork } from '../../lib/controllerArt'
import { useControllerArtChoice } from '../../lib/bodyColorPreference'
import { useMotion } from '../../features/motion/MotionProvider'
import { useInputVisuals } from '../../features/input/useInputVisuals'
import { useControllerTilt } from '../../features/input/useControllerTilt'
import {
  CONTROLLER_PART_IDS,
  PART_STATE_ATTRIBUTE,
  mapPartStates,
  type PartStateMap
} from '../../features/scan/partStates'

export type ControllerGraphicVariant = 'bay' | 'scan'

interface ControllerGraphicProps {
  snapshot: ControllerSnapshot
  /** 'bay' keeps the live inputs/tilt/float; 'scan' is the static X-ray shell. */
  variant?: ControllerGraphicVariant
  /** Scan only: part outline states from partStates.ts. */
  partStates?: PartStateMap
  /** Scan only: host element for direct CSS-variable writes (e.g. --l2-pull). */
  graphicHostRef?: RefObject<HTMLDivElement | null>
}

/**
 * Renders the selected prepared controller SVG inline. Each colourway is its
 * own file, loaded lazily; the SVG's style block is scoped to `.ds-controller`
 * and only the lightbar takes a host variable (`--lightbar`, from the battery).
 */
export function ControllerGraphic({
  snapshot,
  variant = 'bay',
  partStates,
  graphicHostRef
}: ControllerGraphicProps) {
  if (variant === 'scan') {
    return (
      <ScanControllerGraphic
        snapshot={snapshot}
        partStates={partStates}
        graphicHostRef={graphicHostRef}
      />
    )
  }
  return <BayControllerGraphic snapshot={snapshot} />
}

function BayControllerGraphic({ snapshot }: { snapshot: ControllerSnapshot }) {
  const [choice] = useControllerArtChoice()
  const art = resolveArt(choice, snapshot.bodyColor)
  const svg = useControllerArtwork(art.id)
  const bar = lightbarState(snapshot)
  const { reducedMotion } = useMotion()
  const floatRef = useRef<HTMLDivElement>(null)
  const svgHostRef = useRef<HTMLDivElement>(null)
  const mediaRef = useRef<HTMLDivElement>(null)
  const staticTouchDots = useInputVisuals(svgHostRef, snapshot)
  useControllerTilt(mediaRef, snapshot)

  // Slow GSAP levitation; pauses with the hidden window via the global
  // timeline, and is skipped entirely under reduced motion.
  useEffect(() => {
    const element = floatRef.current
    if (!element) return

    if (reducedMotion) {
      gsap.killTweensOf(element)
      gsap.set(element, { clearProps: 'transform' })
      return
    }

    const tween = gsap.fromTo(
      element,
      { y: -4, rotation: -0.16 },
      { y: 6, rotation: 0.2, duration: 3.5, ease: 'sine.inOut', yoyo: true, repeat: -1 }
    )

    return () => {
      tween.kill()
      gsap.set(element, { clearProps: 'transform' })
    }
  }, [reducedMotion])

  const style = bar ? ({ ['--lightbar']: bar.color } as CSSProperties) : undefined

  return (
    <div className="controller-position">
      <div className="controller-float" ref={floatRef}>
        <div className="controller-camera">
          <div className="controller-media" ref={mediaRef}>
            <div
              ref={svgHostRef}
              className={`controller-svg${bar?.pulse ? ' is-charging' : ''}`}
              style={style}
              // Build-time asset from this repository, not user input.
              dangerouslySetInnerHTML={{ __html: svg ?? '' }}
            />
            {reducedMotion && staticTouchDots.length > 0 && (
              <div className="touch-static-layer" aria-hidden="true">
                {staticTouchDots.map((dot) => (
                  <span
                    key={dot.slot}
                    className="touch-dot-static"
                    style={
                      {
                        left: `${dot.leftPct}%`,
                        top: `${dot.topPct}%`,
                        ['--dot-color' as string]: dot.color
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Static X-ray shell: same inline artwork, no float, tilt, input visuals or
 * canvas. Part states are written as a data attribute with solid CSS classes.
 */
function ScanControllerGraphic({
  snapshot,
  partStates,
  graphicHostRef
}: {
  snapshot: ControllerSnapshot
  partStates?: PartStateMap
  graphicHostRef?: RefObject<HTMLDivElement | null>
}) {
  const [choice] = useControllerArtChoice()
  const art = resolveArt(choice, snapshot.bodyColor)
  const svg = useControllerArtwork(art.id)
  const hostRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const states = mapPartStates(partStates)
    for (const partId of CONTROLLER_PART_IDS) {
      const element = host.querySelector<Element>(`#${CSS.escape(partId)}`)
      if (!element) continue
      element.setAttribute(PART_STATE_ATTRIBUTE, states[partId])
    }
  }, [svg, partStates])

  return (
    <div className="scan-controller" ref={graphicHostRef}>
      <div
        ref={hostRef}
        className="controller-svg is-xray"
        // Build-time asset from this repository, not user input.
        dangerouslySetInnerHTML={{ __html: svg ?? '' }}
      />
    </div>
  )
}

import { useMemo } from 'react'
import type { CSSProperties } from 'react'
import controllerSvg from '../../assets/generated/controller.svg?raw'

/**
 * Renders the prepared controller SVG inline. The SVG's own style block is
 * scoped to `.ds-controller`, and colours come from CSS custom properties:
 * `--ds-stroke`, `--body-fill`, `--body-ink` and `--lightbar`.
 */
export function ControllerGraphic({ style }: { style?: CSSProperties }) {
  // The markup is a build-time asset from our own repository, not user input.
  const markup = useMemo(() => ({ __html: controllerSvg }), [])

  return (
    <div className="controller-position">
      <div className="controller-float">
        <div className="controller-media">
          <div
            className="controller-svg"
            style={style}
            dangerouslySetInnerHTML={markup}
          />
        </div>
      </div>
    </div>
  )
}

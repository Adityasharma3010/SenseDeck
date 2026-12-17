import type { CSSProperties } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { lightbarState } from '../../lib/lightbar'
import { resolveArt, useControllerArtwork } from '../../lib/controllerArt'
import { useControllerArtChoice } from '../../lib/bodyColorPreference'

/**
 * Renders the selected prepared controller SVG inline. Each colourway is its
 * own file, loaded lazily; the SVG's style block is scoped to `.ds-controller`
 * and only the lightbar takes a host variable (`--lightbar`, from the battery).
 */
export function ControllerGraphic({ snapshot }: { snapshot: ControllerSnapshot }) {
  const [choice] = useControllerArtChoice()
  const art = resolveArt(choice, snapshot.bodyColor)
  const svg = useControllerArtwork(art.id)
  const bar = lightbarState(snapshot)

  const style = bar ? ({ ['--lightbar']: bar.color } as CSSProperties) : undefined

  return (
    <div className="controller-position">
      <div className="controller-float">
        <div className="controller-media">
          <div
            className={`controller-svg${bar?.pulse ? ' is-charging' : ''}`}
            style={style}
            // Build-time asset from this repository, not user input.
            dangerouslySetInnerHTML={{ __html: svg ?? '' }}
          />
        </div>
      </div>
    </div>
  )
}

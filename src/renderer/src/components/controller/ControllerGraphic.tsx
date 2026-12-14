import type { CSSProperties } from 'react'
import type { ControllerSnapshot } from '../../../../shared/controller'
import { bodyFill, inkFor } from '../../lib/bodyColor'
import { lightbarState } from '../../lib/lightbar'
import { effectiveBodyColor, useBodyColorChoice } from '../../lib/bodyColorPreference'
import controllerSvg from '../../assets/generated/controller.svg?raw'

/**
 * Renders the prepared controller SVG inline. The SVG's own style block is
 * scoped to `.ds-controller`, and colours come from CSS custom properties:
 * `--ds-stroke`, `--body-fill`, `--body-ink` and `--lightbar`.
 */
export function ControllerGraphic({ snapshot }: { snapshot: ControllerSnapshot }) {
  const [choice] = useBodyColorChoice()

  const name = effectiveBodyColor(choice, snapshot.bodyColor)
  const fill = bodyFill(name)
  const ink = fill ? inkFor(fill) : null
  const bar = lightbarState(snapshot)

  const style = {
    ['--ds-stroke']: ink ?? 'var(--text)',
    ...(fill ? { ['--body-fill']: fill, ['--body-ink']: ink ?? '#e8eef7' } : {}),
    ...(bar ? { ['--lightbar']: bar.color } : {})
  } as CSSProperties

  return (
    <div className="controller-position">
      <div className="controller-float">
        <div className="controller-media">
          <div
            className={`controller-svg${bar?.pulse ? ' is-charging' : ''}`}
            style={style}
            // Build-time asset from this repository, not user input.
            dangerouslySetInnerHTML={{ __html: controllerSvg }}
          />
        </div>
      </div>
    </div>
  )
}

import type { CSSProperties } from 'react'
import controllerUrl from '../../assets/generated/controller.png'
import { lightbarMaskDataUrl } from '../../assets/generated/lightbar-mask'
import { HotspotLayer } from './HotspotLayer'

const maskStyle = {
  ['--lightbar-mask' as string]: `url("${lightbarMaskDataUrl}")`
} as CSSProperties

export function ControllerGraphic() {
  return (
    <div className="controller-position">
      <div className="controller-float">
        <div className="controller-media">
          <img
            className="controller-image"
            src={controllerUrl}
            width={2054}
            height={1601}
            alt="DualSense controller"
            draggable={false}
          />
          <div className="lightbar-color" style={maskStyle} aria-hidden="true" />
          <HotspotLayer />
        </div>
      </div>
    </div>
  )
}

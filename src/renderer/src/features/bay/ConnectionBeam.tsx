import type { Transport } from '../../../../shared/controller'

export function ConnectionBeam({ transport }: { transport: Transport }) {
  return (
    <div
      className={`link-beam ${transport === 'usb' ? 'is-usb' : 'is-bluetooth'}`}
      aria-hidden="true"
    >
      <span className="beam-node" />
      {transport === 'bluetooth' && (
        <span className="bt-waves">
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  )
}

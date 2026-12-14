const VERTICALS = [
  -900, -720, -540, -360, -180, 0, 180, 360, 540, 720, 900, 1080, 1260, 1440,
  1620, 1800, 1980, 2160, 2340, 2520, 2700, 2880, 3060, 3240
]

const HORIZONTALS = [4, 11, 19, 27, 35, 43, 51, 60, 70, 81, 93, 106, 121, 138, 157, 179, 204, 233, 266, 304, 348, 400, 460]

export function HangarFloor() {
  return (
    <div className="hangar-floor" aria-hidden="true">
      <svg className="floor-grid" viewBox="0 0 1440 460" preserveAspectRatio="none" focusable="false">
        <g fill="none" stroke="rgba(126, 190, 255, 0.13)" strokeWidth="1">
          {VERTICALS.map((x) => (
            <line key={`v${x}`} x1={720 + (x - 720) * 0.06} y1="0" x2={x} y2="460" />
          ))}
          {HORIZONTALS.map((y) => (
            <line key={`h${y}`} x1="0" y1={y} x2="1440" y2={y} />
          ))}
        </g>
      </svg>
    </div>
  )
}

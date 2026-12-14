export function HotspotLayer() {
  return (
    <svg
      className="hotspot-layer"
      viewBox="0 0 2054 1601"
      aria-hidden="true"
      focusable="false"
    >
      <path className="hotspot" data-part="l2" d="M 400 300 C 420 276 500 264 610 268 L 632 300 C 550 292 480 300 430 324 Z" />
      <path className="hotspot" data-part="l1" d="M 418 330 C 470 306 550 300 630 308 L 638 342 C 560 334 490 344 442 366 Z" />
      <path className="hotspot" data-part="r2" d="M 1700 300 C 1680 276 1600 264 1490 268 L 1468 300 C 1550 292 1620 300 1670 324 Z" />
      <path className="hotspot" data-part="r1" d="M 1682 330 C 1630 306 1550 300 1470 308 L 1462 342 C 1540 334 1610 344 1658 366 Z" />

      <rect className="hotspot" data-part="dpad-up" x="462" y="437" width="76" height="76" rx="21" />
      <rect className="hotspot" data-part="dpad-left" x="377" y="527" width="76" height="76" rx="21" />
      <rect className="hotspot" data-part="dpad-right" x="547" y="527" width="76" height="76" rx="21" />
      <rect className="hotspot" data-part="dpad-down" x="467" y="627" width="76" height="76" rx="21" />

      <rect className="hotspot" data-part="create" x="617" y="284" width="38" height="104" rx="19" />
      <rect className="hotspot" data-part="options" x="1445" y="284" width="38" height="104" rx="19" />

      <path
        className="hotspot"
        data-part="touchpad"
        d="M 758 270 C 850 254 1235 254 1327 270 C 1358 276 1374 300 1378 340 L 1372 570 C 1368 612 1346 636 1312 640 L 770 640 C 736 636 714 612 710 570 L 704 340 C 708 300 726 276 758 270 Z"
      />

      <circle className="hotspot" data-part="triangle" cx="1575" cy="445" r="48" />
      <circle className="hotspot" data-part="square" cx="1475" cy="565" r="48" />
      <circle className="hotspot" data-part="circle" cx="1705" cy="570" r="48" />
      <circle className="hotspot" data-part="cross" cx="1580" cy="690" r="48" />

      <circle className="hotspot" data-part="ps" cx="1055" cy="790" r="55" />
      <rect className="hotspot" data-part="mute" x="1022" y="898" width="66" height="24" rx="12" />
      <circle className="hotspot" data-part="left-stick" cx="770" cy="800" r="122" />
      <circle className="hotspot" data-part="right-stick" cx="1335" cy="805" r="122" />
    </svg>
  )
}

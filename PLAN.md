# SenseDeck — Build Plan

A Windows desktop app for the Sony DualSense controller: diagnostics, lighting,
and useful desktop features. Built phase by phase; nothing from a later phase
gets built early.

---

## Current status (Phases 1–3.5 done; UI redesign + PDF export; Phase 4 next)

**Done**
- Proof gate passed over USB and Bluetooth: Electron main loads node-hid and
  dualsense-ts, and reads connection, transport, battery and charge.
- Electron shell, typed preload/IPC, 60 Hz publisher, custom Windows title bar,
  floating dock, Bay and honest phase placeholders.
- Live USB/BT connection, real battery percentage, 10-segment threshold ring,
  charging sweep, `Full reported at N%` rule, empty docking bay and
  connect/disconnect crossfade.
- Controller shown as one of 16 installed pre-coloured inline SVGs (no PNG,
  mask, hotspot or body-fill layer). The reported colour (read in main, name
  only) picks the matching standard artwork; Core can override it, grouped by
  Standard / Edge. The 22 Limited Edition files stay tracked but are not
  installed; their colour names and anything unknown fall back to White, and
  Core says so. Only the selected artwork is loaded, as its own lazy chunk.
- Link detection is now based on HID report recency, not the library's handle
  state. Fixes: BT power-off left the Bay "connected at 0%"; the stale handle
  blocked a later USB reconnect. Verified on hardware across USB → off → BT →
  off → USB again.
- Body colour works over both transports: the White artwork shows over USB and
  over Bluetooth, matching each other. A second BT session keeps the artwork
  (factory info is not re-read there). Only the colour name is kept; the serial
  is never read.
- Bay side panels fill the space beside the ring without resizing the ring or
  controller: a slim glass **Link** panel (transport, connection uptime, last
  report age, reports/sec) and **Power** panel (charge state, level, `Full
  reported at N%`, time since last change). Read-only derived snapshot fields
  were added — `connectedAt`, `lastReportAt`, `reportRate`,
  `battery.changedAt`, `battery.fullAtLevel` — kept out of the change-detection
  key and delivered on the 1 s heartbeat. Main-process changes are additive
  counters only; connection, battery and lightbar logic are untouched. Panels
  are vertically centred beside the ring, hidden below 960 px (the window
  minimum is 1000 px), and keep `No link` / `--` placeholders when disconnected.
  Checked by eye in that disconnected state at 1000×660, 1200×780 and
  1920×1080, with both panels clear of the ring.
- Disconnected Bay: the link steps sit as one centred block on the ring's
  axis, balanced between the ring top and the dock-pad ellipse; checked at
  1000×660, 1200×780 and 1920×1080.
- Cinematic motion, stage 1 — done and tested (GSAP timelines + one full-window
  2D canvas effects layer; no Lenis, no other new dependency). Presentation
  only: snapshot, connection, battery, lightbar and IPC logic untouched.
  - Boot intro (~3.5 s, once per app launch, any key or click skips): black →
    hyperspace streaks → white flash → ring draws segment by segment with
    sparks → floor grid sweeps on → controller rises through light and settles
    with a shockwave; side panels slide in. Dev replay via `Ctrl+Shift+B` or
    the dev pill button.
  - Connect: pulse ring, particle burst, battery ring sweeps up to its level
    with a trailing glow, percentage counts up with a digit scramble, side
    panels count up.
  - Disconnect: ring drains down, controller glitches and fades, sparks fall
    into the empty bay, side panels dim.
  - FPS quality fallback fixed: the first 4 s after launch (covers the ~3.5 s
    boot intro) and the first second after hidden→visible are ignored, a step
    down needs ~1.5 s sustained below 45 fps (EMA-smoothed, so single frame
    spikes do not count), and the tier steps back up after ~3 s at 58+ fps.
    Dev builds log each tier change (frame time, slowest frame, window length,
    activity, launch/resume timing) and the dev pill shows fps, tier and last
    change. Profiled in the production build on this machine (software
    rendering, GPU disabled): tier stays 1 through boot, connect, bleed, 10%
    red, failing ignition levels, 0% and disconnect at ~60 fps steady (brief
    connect-burst dips recover inside the 1.5 s hold).
  - Reduced motion uses simple fades and hides the canvas; animations and
    canvas pause while the window is hidden. Checked with typecheck, production
    build, and headless renderer runs (boot, connect, disconnect, replay, no
    console errors).
- Cinematic motion, stage 2 — done on `feat/cinematic-motion` (typecheck,
  production build and visual checks pass). Presentation only: snapshot,
  connection, battery, lightbar, sound and IPC logic untouched.
  - `pulsePart(partId)` exposed via `useMotion()`: shockwave from the SVG
    part's centre plus a brief part flash; missing ids no-op; reduced motion
    shows only a stationary highlight fade. Not wired to input yet; DEV pill
    has a pulse button for eye checks.
  - Page change: hyperspace jump (~380 ms, 450 ms hard cap). Outgoing page
    stays visible until the swap at `SWAP_AT_MS` (150 ms), under the peak of a
    full-viewport additive canvas pass: ~90 star streaks (tier 1; 40 on lower
    tiers) radiate from the screen centre, starting as dots and accelerating
    outward (`u^2.3` travel, `u^2` length), lightbar colour mixed toward white
    with white heads and fading tails, plus a soft radial white-blue flash
    peaking at the swap and fading by the end. After the swap every incoming
    page except Bay gets only a transform settle (`scale 1.03 → 1`, 220 ms,
    `power2.out`, centre origin); Bay is never scaled (its blade canvases
    mount at swap and a scaled wrapper made them measure scaled rects and
    render misaligned — the blade-box regression); no opacity/filter, no
    clip-path/scanline/tint/bands.
    Dock blip kept (160 ms overlay, opacity/scale). Fast clicks cancel the
    previous jump, clear settle props/will-change, remove old blip and canvas
    pass, swap immediately and restart the jump; hard cap 450 ms. Reduced
    motion swaps instantly with no pass, scale or blip; unavailable canvas
    swaps instantly. `effectsCanvas` pauses the pass while hidden.
    Named constants `JUMP_MS`, `SWAP_AT_MS`, `DOCK_BLIP_MS`, `HARD_CAP_MS` at
    the top of `pageChange.ts`; hologram code fully removed.
  - Blade remount fix: after Bay → other page → Bay (or 10 fast page switches
    ending on Bay) the blade box was visible again. Cause: the incoming page's
    `scale 1.03 → 1` settle wrapped the Bay page while the blade canvases
    mounted, so `BladeCanvas.resize()` measured transform-scaled rects and
    computed wrong buffers/sharp box (glow 231×310 vs 228×307, sharp 408 vs
    402); the ResizeObserver never re-fired because the CSS size did not
    change. Fix: the settle is never applied to the Bay page (option c);
    verified at 1200×780 at 100% blue and 10% red across first load,
    Bay→Scan→Bay and 10 fast switches ending on Bay — page props clear,
    canvases identical (glow 228×307, sharp 80×402), no canvas-border edge
    pixels, no leftover overlays.
  - Idle layer: GSAP controller float (replaces CSS `controllerFloat`), slow
    rotating highlight arc on the reactor ring (hidden when disconnected or
    reduced motion, paused while hidden), sparse ambient drifting motes on the
    effects canvas (Bay only, tier-scaled), and subtle mouse parallax on the
    controller (~5 px) and ring (~1.75 px). All pause while the window is
    hidden; reduced motion skips float, scan, motes and parallax. FPS tier
    thresholds unchanged; confirm tier 1 in the dev pill.
- Energy blade (WebGL) and sound — done and tested. Presentation only:
  snapshot, connection, battery, lightbar, IPC and timing logic untouched.
  - Blade is a WebGL canvas ported from `design/energy-blade-mockup.html`
    (same shader maths/constants): white-hot core, coloured glow, haze,
    streaming, procedural chrome hilt, plus existing flash/extend ignite,
    retract/fade, smoothed 10% length steps and threshold colours. Sound is
    the synthesised Web Audio engine (commit 5f483f6).
  - Two-pass renderer: half-resolution glow canvas over the left 38% of the
    stage plus a small full-resolution sharp canvas over blade + hilt, cross-
    faded in the shader. One radial/elliptical falloff multiplies every light
    term (glow, haze, stream, core, edge, flash, hilt, floor pool) and is
    hard-zeroed on the outer canvas pixels; radii fit the canvas margins at
    every level; output is premultiplied (rgb <= alpha). The `.blade-backdrop`
    is isolated with `translateZ(0)` so toggling the canvases never changes
    page rasterisation. No rectangle: composite visible-vs-display:none diff is
    exactly 0 on every canvas boundary across the 1-100% sweep both directions
    plus mid-bleed, the state screenshots, viewports 1000×660-2560×1440 and DPR
    1-2. The old CSS `.blade-panel-wash` box was the rectangle behind the blade
    and was removed; CSS floor glow is fallback-only (WebGL draws the pool).
  - Low-battery bleed: red climbs the blade at 0.26 progress/s from the hilt,
    drains at 0.8/s when above 20% or charging. Colour at every pixel is the
    blade colour at the nearest point of the axis: halo/glow/haze blend from
    base colour to red over ~0.15 shader units (soft, no horizontal edge),
    while core/shell/front edge use a tight front. Glow size is unchanged at
    every bleed stage, the wide ambient term is gone, the floor pool takes the
    hilt-end colour with the same distance falloff, and the far field stays
    untinted. Full red keeps the crisp edge and cracked core. Haze/edge/crack
    gates blend smoothly across the hilt top (no blade-base line).
  - Off / failing ignition: at 0% (fill 0) blade, glow, haze and floor pool
    fade to exactly 0 via a smooth fill gate, leaving the hilt only with no
    leftover haze; 10%→0→10 shrinks/fades smoothly. 1-9% non-charging shows
    failing ignition: irregular red/white-hot bursts (longer and more frequent
    with higher charge, random sputter), emitter sparks and a faint floor-pool
    flicker; gaps have exactly 0 emission; 9→10% ramps smoothly into the steady
    cracked red stub. Reduced motion shows a static dim stub. Redraws only
    while bursting; nothing animates at 0% or while hidden. Dev pill has a
    1-9% stepper (plus a 0% button); real battery→blade mapping unchanged.
  - DPR capped at 2; renders only while Bay is mounted/visible; pauses while
    hidden; lower FX tiers disable haze/streaming via uniforms; WebGL loss or
    unavailability falls back to the old CSS blade (kept only for fallback).
  - Checked at 1200×780 and 1440×780 (100% blue, 50% amber, 30%/bleed front
    mid-blade, 20% mid-bleed, 10% full red, 0%, 3/6/9% mid-burst, reduced
    motion) with composite screenshots/diffs; typecheck and production build
    pass.
- Cinematic motion stage 2 (pulsePart, hyperspace page change, idle layer,
  blade remount fix) is complete on `feat/cinematic-motion`; not pushed.
- Blade rendering fixes (shared falloff/no rectangle, soft bleed, hilt-top
  blend, 0% off state, 1-9% failing ignition, FX launch warmup for tier 1)
  committed on `feat/cinematic-motion`; not pushed.
- Phase 2 live inputs — done on `feat/cinematic-motion` and verified on USB
  hardware (all controls, 2D gyro tilt with Recenter, stick and gyro/accel
  panels) and on Bluetooth hardware in full 0x31 report mode (buttons,
  touchpad, motion, rumble, lightbar; see Phase 3 and Untested below).
  Typecheck, production build and fake-snapshot renderer harness pass.
  Snapshot/parsing changes are additive and isolated to `src/shared` +
  `src/main`; preload/IPC, sound, lightbar, battery, connection, output and FPS
  tier logic untouched.
  - Snapshot gains `inputs`: 17 buttons, L2/R2 pressure, left/right stick axes,
    two touch slots and `motion` (calibrated gyro/accel X/Y/Z plus orientation
    pitch/yaw/roll/tiltPitch/tiltRoll). Main quantises triggers 1/64, sticks
    0.01, touch 1/32, motion axes 1/128 and angles 0.005 rad, so `snapshotKey`
    changes only on visible steps on the existing 16 ms tick. Motion is sampled
    on every second publish tick (30 Hz max) and cached between samples; it is
    neutral while disconnected, stale or `provider.limited`, and missing or
    malformed motion becomes `available: false` with zeros without throwing.
    Inputs are neutral while disconnected or stale; missing touchpad data
    yields inactive points without throwing.
  - Holds: cross, circle, square, triangle, d-pad, L1, R1, L3, R3, create,
    options, PS, mute and touchpad click fill solid with `--lightbar`, stroke
    `--lightbar`, press-in scale 0.94 and 12-unit lightbar drop-shadow glow;
    instant on press and instant off on release. Press feedback is the solid
    held state only; a press ripple was intentionally dropped (`pulsePart`
    stays available for the dev pill only). L3/R3 also light the stick ring;
    blur clears held visuals until buttons release. Shoulder HUD L1/R1 lamps
    and L2/R2 bars and percentages are live.
  - L2/R2: `--l2-pull` / `--r2-pull` on `.scene-connected` drive a linear
    `color-mix` fill/stroke plus two unfiltered halo copies behind each trigger
    and the existing HUD bars; 80 ms linear smoothing, no filters; 0% matches
    idle; release returns smoothly. Reduced motion drops the transition. On
    blur the pull vars, HUD bars and percentages clear; focus restores them.
  - Motion/tilt: `useControllerTilt.ts` uses gravity-referenced
    `tiltPitch`/`tiltRoll` (no drift, no yaw), clamps ±16°, deadband ~1.5°,
    ~90 ms exponential smoothing and a rAF loop that runs only while moving
    and pauses while hidden. `TILT_ROLL_SIGN` / `TILT_PITCH_SIGN` are named
    constants at the top of the file. Tilt is owned by `.controller-media`
    only; idle float (`.controller-float`) and mouse parallax
    (`.controller-position`) are untouched. Boot/connect/disconnect camera
    transforms target a `.controller-camera` wrapper so they cannot overwrite
    tilt. Reduced motion shows no tilt; disconnect clears tilt and resets the
    baseline; Recenter is renderer-side (no new IPC).
  - Gyro/Accel HUD: `05 GYRO` (X/Y/Z + Recenter button) sits under Stick L and
    `06 ACCEL` (X/Y/Z) under Stick R, in the HUD panel style. Unavailable
    motion shows `No data` and `--`; both are hidden when disconnected. Compact
    panel spacing plus a short-window rule keep all three panels per column
    inside the stage at 1000×660 and 1200×780.
  - Touchpad: up to two glowing lightbar-colour dots at their real touchpad
    position on the FX canvas; moving fingers leave a capped 24-point / ~0.22 s
    fading trail; hold keeps the dot; lift fades the trail; no touchpad data
    shows no dots. Reduced motion shows static dots via a DOM overlay, no trail.
    Touch dots map through invisible SVG probe circles so they follow the
    tilted/perspective controller; stick markers and trigger visuals are inside
    the SVG and transform with it.
  - Sticks: main reads the library's radial deadzone/unit-circle vector
    (`analog.vector`) and rounds stick axes to 0.01 (finer than the 1/64
    trigger steps, still low IPC); renderer clamps the offset by magnitude and
    smooths (~45 ms follow, faster return to centre, none under reduced
    motion). `#l3` / `#r3` caps travel ±28 SVG units (cap radius 57.193 inside
    the 87.347-unit ring, Y inverted for SVG) and `#l3-border` / `#r3-border`
    show a lit ring scaled by stick magnitude. L3/R3 press keeps the cap dark
    with a thick lightbar outline + glow + press-in (not a solid fill) so the
    offset stays visible. Each stick has a bright lightbar dot with thin dark
    outline (same smoothed offset) and a fixed centre crosshair + connecting
    line on its border ring, plus live X/Y/magnitude HUD panels `03 STICK L`
    and `04 STICK R` stacked under Link/Power (mini scope with 100% and
    deadzone rings, pressed outline; 2-decimal tabular rows; hidden when
    disconnected; scope hidden at 1000x660, numbers shown; static in reduced
    motion). Trails/dots clear on disconnect, hidden window, blur and reduced
    motion; effects pause while hidden.
  - Renderer harness checked tilt, Recenter, blur/focus trigger clear, `No data`,
    reduced motion, disconnect and both viewports (1000×660 / 1200×780) with no
    console errors. USB and Bluetooth full 0x31 paths verified; remaining
    unverified items are listed under Untested below.
- Phase 3 Guided Full Test — done and verified on hardware; on
  `feat/cinematic-motion` (committed; not pushed). Typecheck, production build,
  mock/hook suites and source-review checks pass.
  - Steps: Buttons, Stick range, Stick drift, Triggers, Touchpad, Gyro & tilt,
    Rumble, Lights, Bluetooth check. Explicit threshold constants, visible in
    the UI; nothing is auto-marked Pass. Part states stay memoised on the
    X-ray controller.
  - Verified on hardware: **USB** — all steps. **Bluetooth** — full 0x31
    report mode, buttons, touchpad, motion, rumble, lightbar, and Bluetooth
    check including disconnect/reconnect.
  - Changes from the original Phase 3 sketch:
    - Full-scan mode: ordered run over all steps; input steps auto-record when
      complete (never after interruption); rumble, lightbar and Bluetooth check
      wait for manual Record/Skip.
    - Rumble and lightbar are manual panels (send, confirm, Record). Blind /
      random output tests were built and then removed.
    - Bluetooth check runs inside Scan instead of switching to Bay: live touch
      dot panel, tilt/recenter readouts + Recenter button, observed
      disconnect/reconnect check (auto-suggested but never auto-ticked), and
      live fps/tier. A same-transport link drop/reconnect never interrupts or
      aborts the step or full scan; a different transport still does.
    - Summary debrief is a HUD sheet (not a modal) with overall Pass/Check/Fail
      rating and per-step details. PDF export is a deliberate change to the
      original Phase 3 scope: session results only, no persistence; main builds
      and escapes the print HTML and renders a hidden JS-disabled window before
      a save dialog.
    - Scan page redesigned into mission rail, focus stage with HUD readouts, and
      a mounted bottom controls bar containing the manual panels and Bluetooth
      check controls.
- Output service (`src/main/controller/output.ts`) — built beyond the Phase 3
  UI:
  - Rumble, lightbar and `stopAll` intents are used by the Scan manual panels.
  - Trigger-effect intents for all 7 library modes (`off`, `feedback`,
    `weapon`, `bow`, `galloping`, `vibration`, `machine`), per-trigger
    `triggerReset` (`left` / `right` / `both`) and `stopAll` resetting both
    triggers to Off are implemented, validated/clamped and exposed through
    typed preload/IPC (`triggerSet`, `triggerReset`, `stopAll`).
- Phase 3.5 Feel — done and verified on hardware; on `feat/cinematic-motion`
  (committed; not pushed). Typecheck and production build pass.
  - New Feel dock page (`features/feel/`) reusing the Scan hangar look; shared
    shell/head/buttons/stage/X-ray/HUD-slot CSS moved out of `scan.css` into
    `styles/hangar-panels.css` (Scan unchanged).
  - Trigger controls for L2 and R2: mode dropdown with all 7 modes, sliders
    only for the fields that mode uses (ranges from `src/shared/output.ts`),
    Apply, Reset, Reset both, Stop all. Sliders write to refs; Apply sends one
    intent. `triggerConfig.ts` mirrors main's clamping so the "sent" readout
    shows the values main applies (the IPC contract stays `{ ok, reason }`).
  - Live feedback: `--l2-pull` / `--r2-pull` written to the X-ray graphic host
    only when changed, pull % via refs, per-side readout (pull, mode, sent
    params labelled "sent") and a solid applied outline with no filter or
    transition.
  - Session-only presets (built-in trigger presets + Save current, in memory,
    cleared on quit) and built-in rumble presets; loading only fills controls
    and never sends.
  - Haptics panel: L/R intensity, duration (500–5000 ms), Play, Stop, and two
    main-owned pulse patterns (`triple-tap`, `heartbeat`) sent by pattern id
    over new `rumblePattern` / `rumbleStop` channels. Only one rumble runs at
    a time; Stop, Stop all, blur, hide, disconnect, leaving the page and async
    HID write errors cancel the pattern and invalidate late results.
  - Verified on hardware: **USB** and **Bluetooth** — trigger modes, rumble,
    both pulse patterns, Stop / Stop all, reset on leave/blur/hide/disconnect;
    **FPS tier 1** held while using the page; layout eye-checked at
    **1000×660** and **1200×780** (including Machine with 6 sliders).
  - Deliberately plain left/right rumble only; no audio-driven HD haptics
    (see Phase 11).
- Phase 11 HD haptics — USB feasibility test passed on hardware (plain node
  only; not yet in the app, no UI).
  - Probe `scripts/hd-haptics-probe.cjs` (`npm run probe:haptics`, `--list`
    for listing only) uses `naudiodon@2.3.6` (devDependency) native addon
    directly, under plain Node; no renderer/IPC or `src/` changes.
  - Verified over USB: endpoint **"Speakers (DualSense Wireless Controller)"**
    (WDM-KS, id 31 here, 4ch, 48 kHz; DualSense USB VID `0x054C`, PID `0x0CE6`),
    opened 4ch/48 kHz/S16_LE, 20% FS with 25 ms fades. Haptics are on
    **channels 3 and 4** (0-based 2/3): channel 3 = left actuator, channel 4 =
    right; channels 1–2 silent. Low 80 Hz, high 220 Hz, left-only and
    right-only all felt as labelled. `controller.hid.releaseRumble()` before
    opening; no rumble report during playback.
  - Stop: native `quit('ABORT')` (`Pa_AbortStream`) drops queued audio; never
    `quit('WAIT')` (drains) or `end()`. naudiodon's JS `ioStream.abort()` is
    broken (passes 2 args to a native 1-arg method), so the probe loads
    `build/Release/naudiodon.node` directly. Ctrl+C mid-tone aborts cleanly.
  - **Unplug hang:** on physical removal WDM-KS's processing thread exits on
    its render timeout and stops calling the callback; naudiodon's
    `PaContext::quit()` then blocks forever in `Chunks::waitDone()` waiting for
    `mCurChunk` to clear (only the next callback clears it), so
    `quit('ABORT')` never resolves, `Pa_AbortStream`/`Pa_CloseStream` are
    never reached, and the stuck libuv worker makes a normal `process.exit()`
    hang. The probe treats an abort timeout as "device removed, abort
    unconfirmed" (FAIL) when the controller HID is gone, plain "abort failed"
    (FAIL) when it is still present, and force-exits (flush + SIGKILL).
    Verified: unplug ends promptly with device-removed/abort-unconfirmed; a
    fresh run after replug passes.
  - **The app must not call naudiodon's `quit()` in the Electron main process
    without handling that hang** (do not block main on it; assume a physical
    unplug can leave it unresolved forever).
  - **Fresh `npm install` needs VS Build Tools + Windows SDK**:
    `naudiodon` (node-gyp rebuild) and `segfault-handler` (NAN) have no
    prebuilds. The probe was built with `npm install --ignore-scripts` then
    `npm rebuild naudiodon segfault-handler`. A clean install without the
    tools will fail unless the scripts are skipped (e.g. `.npmrc`
    `ignore-scripts=true`, not added).
  - Untested: running naudiodon inside Electron (N-API addon; NAN
    `segfault-handler` ABI-specific), Bluetooth audio (expected unavailable).

**Untested**
- Hover/focus/press and reduced-motion visuals are implemented but not
  screenshot-verified. Stage 2 was checked with harness screenshots/metrics
  (not hands-on by eye) at 1200×780; the dock blip and `pulsePart` were not
  screenshot-verified.
- Phase 2/3 hardware coverage: USB verified for all Phase 2 controls, 2D gyro
  tilt with Recenter, stick and gyro/accel panels, and all Phase 3 steps.
  Bluetooth verified in full 0x31 report mode for buttons, touchpad, motion,
  rumble, lightbar, and Bluetooth check with disconnect/reconnect. Still
  unverified:
  - BT output feel for Scan's rumble/lightbar panels (Feel haptics checked on
    both transports; Scan's panels still need the same eye/feel check).
  - Reset latency of trigger effects on a fast reconnect.
  - Tier 0.6 drop after a USB/BT switch, if it still happens.
  - Bluetooth limited 0x01 paths are not claimed as hardware-verified.
  - Visual check of the generated PDF (printToPDF output) by opening the file.
- Link/Power side panels: layout and the `No link` / `--` placeholders were
  checked at 1000×660 / 1200×780 / 1920×1080; live values are not yet checked
  on hardware or across USB/BT reconnects.
- 5 s silence window: a link that stalls longer than that during normal use
  would show as disconnected; not seen on hardware.
- `Unknown` body colour from a first-ever Bluetooth session (no earlier USB
  reading to reuse) — falls back to the White artwork and says so; not seen in
  practice.

**Known issues**
- **UI redesign**: cinematic motion stages 1 and 2, the energy blade plus
  sound, Phase 2 live inputs and Phase 3 Guided Full Test are done; Phase 2/3
  hardware coverage and remaining unverified items are listed under Untested.
- Battery is 10% granularity; no history, tray or alerts yet.
- Lightbar colour is inferred from battery state (the real colour is not
  readable); display only, never written to the controller.
- Session colour cache is single-controller (Phase 1); Phase 9 must key it per
  controller when `DualsenseManager` lands.

**Open issues**
- Lightbar output is capped at 3000 ms with no hold option.
- Tier governor behaviour after transport switches: a tier 0.6 drop after a
  USB/BT switch may still happen (unverified).
- Leftover unused CSS from the old Scan layout remains in `scan.css`
  (e.g. old `.scan-btn`, `.bluetooth-check-panel`, `.touchpad-panel`,
  `.gyro-panel` / `.output-effect` blocks) and can be pruned.
- `guidedStepLogic.ts` is large and could be split (e.g. Bluetooth-check
  state/observations, result/snapshot building, and full-scan helpers).

**Next step**
1. Phase 4 — Lights (lightbar colour picker and effects; see §8).
2. Phase 11 — HD haptics (audio-driven): USB feasibility test passed (see
   Phase 11); regroup before any UI/main-process work, incl. Electron
   runtime check. No UI until that is agreed.
3. Hands-on eye check of remaining unverified items above (PDF layout, Scan BT
   output feel, fast-reconnect trigger reset, transport-switch tier drop) and
   prune the leftover Scan CSS / split `guidedStepLogic.ts` if desired.

**Decisions**
- Custom title bar; idle trigger HUD in Phase 1; ring colour from battery, not
  the lightbar; `Full` below 99% shown as reported, never 100%; serial never
  shown, logged or sent; flat floating dock with one sliding indicator;
  controller and HUD stay inside the ring at 1000×660 and 1200×780; artwork
  from `controller.color` with a Core override; lightbar colour from battery;
  link state from report recency (5 s silence = gone); keep the UI redesign
  ahead of Phase 2.

---

## 1. Intent

A premium-feeling desktop utility for one (later several) DualSense controllers.
The controller is the subject of the app, not a footnote: a large controller
render reacts to real input, and the accent color follows the lightbar.

**Who it's for:** the owner, on their own Windows 11 machine, using the controller
at a desk and in games. Not a website, not a kiosk, not a shareable web app.

**Success looks like:** plug in or pair the controller, open the app, and see
honest live state within a second — battery, charging, every button, stick,
trigger, touchpad point and gyro axis — with a UI that feels like a hangar bay
built around the controller rather than a form.

**Why now:** Sony's own tooling on Windows is thin. `dualsense-ts` now exposes
the full input/output surface, so a real desktop app is a weekend-per-phase job
instead of a protocol project.

## 2. Goals, non-goals, anti-goals

**Goals**
- Accurate, live controller state from the main process, displayed at a smooth
  60 fps.
- Battery, charging, and (Phase 5) learned time-to-empty / time-to-full
  estimates.
- Full lighting control, including a lightsaber ignition driven by real gyro
  motion.
- Small, genuinely useful desktop extras: shortcuts, mouse mode, tray,
  mini-game, health history.
- A polished, dark, animated UI with clear disconnected states.

**Non-goals**
- No Xbox/PlayStation emulation. **ViGEmBus is explicitly excluded** — retired,
  and Xbox emulation is not planned.
- No cloud, accounts, telemetry, or paid services.
- No macOS/Linux build in this plan (architecture stays portable; testing is
  Windows).
- No audio streaming/playback features, with one exception: Phase 11 (HD
  haptics) may play audio to the controller's USB audio device as a haptics
  signal, gated on a USB feasibility test first; it is not a music/speaker
  feature and is not available over Bluetooth.
- No DualSense Edge / FlexStrike support (not supported by the library yet).

**Anti-goals** (a failure even if it "works")
- Fake or placeholder sensor values. Unknown state shows as unknown.
- UI stutter or dropped frames caused by controller polling.
- A renderer that can touch Node, HID, or the filesystem directly.
- Feature creep: shipping Phase 3 pieces while building Phase 1.
- Hidden background behaviour (mouse mode, shortcuts) with no obvious off
  switch.

---

## 3. Constraints and working rules

- **Stack:** electron-vite, React, TypeScript, Tailwind CSS, dualsense-ts,
  node-hid.
- **All controller access in the Electron main process.** The UI only sees a
  typed preload/IPC bridge.
- `contextIsolation: true`, `nodeIntegration: false` (and `sandbox: true`).
- **Throttle UI input updates to ~60/sec** (one 16 ms publish loop in main).
- **One folder per feature.**
- Before each phase: show a short plan, wait for OK. Build only that phase.
- Read library docs/types before using an API. Never guess.
- If something isn't possible: say so. Never invent data.
- Check USB vs Bluetooth behaviour for every controller feature.
- Install packages only when the phase needs them, and say why.
- Never `git push` or delete files without asking.
- Never display or log the controller serial number.
- After changes: run type check and build; fix errors.
- End each phase with: what changed, how to test it, known limits. Then stop.

**Licensing note:** `dualsense-ts` is LGPL-3.0 — usable as a dependency.
Reference projects (`daidr/dualsense-tester`, `hammadxcm/playstation-controller-tester`)
are for reading/protocol insight only; no code copied, no licence assumed.
Sony/DualSense are named only for compatibility; no Sony branding or logos.
The controller artworks (`design/colors/**`) are supplied by the owner and
tracked in git. `npm run prepare:assets` prepares them into the renderer's
generated assets with stable ids and a scoped lightbar rule. The original
`design/my-controller.svg` / `design/controller.svg` pair is kept for
reference but is no longer rendered.

---

## 4. Verified library facts (checked 2026-12-13; rumble and trigger feedback re-checked 2026-12-19 against dualsense-ts 6.16.1)

From the dualsense-ts 6.16.1 `dist/` type definitions and JS, its README
and the npm registry:

| Fact | Detail |
|---|---|
| Version in repo | `dualsense-ts` **6.16.1** (exact pin in `package.json`). |
| Node usage | `const controller = new Dualsense()` auto-connects and auto-reconnects. |
| Transport | `controller.wireless` → `true` on Bluetooth. Reports survive USB↔BT switches (same device). |
| Connection events | `controller.connection.on("change", ({ active }) => …)` |
| Battery | `controller.battery.level.state` (0–1, **10% hardware steps**, buffered/normalized by the lib). May take ~1 s after connect. |
| Charging | `controller.battery.status.state` → `ChargeStatus.Charging / Discharging / Full`. |
| Input volume | "over 250 `input` events per second" — must throttle in main. |
| Sticks | `controller.left.analog` → `.x.state`, `.y.state` (−1…1), `.magnitude`, `.direction` (radians). |
| Triggers | `.trigger.pressure` (0–1) and `.trigger.active`. |
| Touchpad | Two touch points, each with `.contact`, `.x.state`, `.y.state`; `.tracker` for touch IDs; `.button` for the physical click. |
| Motion | `gyroscope` / `accelerometer` with factory calibration applied; `orientation` gives fused pitch/yaw/roll + quaternion + `tiltRoll`; `shake` detector built in. |
| Outputs | `lightbar.set({r,g,b})`, `playerLeds`, `mute.setLed()`, `rumble` (see below), `trigger.feedback` (see below), audio controls, power-save flags. |
| Rumble | `controller.rumble(intensity)` sets both sides; `controller.left.rumble(intensity)` / `controller.right.rumble(intensity)` set one side; calling with no argument reads the current 0–1 value. `intensity` is 0–1, clamped; `true` = 1, `false` = 0. README: left = strong, low-frequency (heavy); right = lighter, high-frequency (soft). No separate "heavy" or "soft" method names. |
| Trigger feedback | `controller.left.trigger.feedback` / `controller.right.trigger.feedback` (`TriggerFeedback`): `.set(config)`, `.reset()`, `.config`, `.effect`, `.toBytes()`. `controller.resetTriggerFeedback()` resets both. `TriggerEffect` is a string enum: `Off` "off", `Feedback` "feedback", `Weapon` "weapon", `Bow` "bow", `Galloping` "galloping", `Vibration` "vibration", `Machine` "machine". |
| Module format | CommonJS (`dist/index.js`, no `"type": "module"`), peer dep `node-hid ^3`, N-API. |
| Licence | LGPL-3.0. |

**Rumble and trigger feedback API (re-checked 2026-12-19, dualsense-ts 6.16.1):**

- **Rumble:**
  - Methods: `controller.rumble(intensity?)`, `controller.left.rumble(intensity?)`,
    `controller.right.rumble(intensity?)`; no argument returns the stored value.
  - Range: `Intensity` is a number 0–1, clamped to 0–1; `true` = 1, `false` = 0.
  - Motor mapping (README): left = stronger, lower-frequency (heavy); right =
    lighter, higher-frequency (soft). The library does not use the words
    "heavy" or "soft".
  - Output path: the library's 30 Hz command loop calls
    `controller.hid.setRumble(left, right)` (0–255 each, scaled from 0–1) and
    writes HID report bytes 3 = right, 4 = left with
    `PrimaryRumble | HapticRumble` + `MotorPower`. `controller.hid.setRumble`
    and `controller.hid.releaseRumble()` are public. `setRumble(0, 0)` fades
    out and holds rumble mode for 15 ticks (~0.5 s); `releaseRumble()` stops at
    once. Firmware stops rumble by itself 5 s after the last rumble report.
- **Adaptive triggers:**
  - `controller.left.trigger.feedback` (L2) and
    `controller.right.trigger.feedback` (R2) expose `.set(config)`,
    `.reset()`, `.config`, `.effect`, `.toBytes()`.
    `controller.resetTriggerFeedback()` resets both.
  - `TriggerEffect` modes (string enum): `Off` (`"off"`), `Feedback`
    (`"feedback"`), `Weapon` (`"weapon"`), `Bow` (`"bow"`), `Galloping`
    (`"galloping"`), `Vibration` (`"vibration"`), `Machine` (`"machine"`).
  - Config fields and ranges:
    - `Off`: `{ effect: TriggerEffect.Off }` — no fields.
    - `Feedback`: `position` 0–1, `strength` 0–1.
    - `Weapon`: `start` 0–1, `end` 0–1 (must be after `start`), `strength` 0–1.
    - `Bow`: `start` 0–1, `end` 0–1 (after `start`), `strength` 0–1,
      `snapForce` 0–1.
    - `Galloping`: `start` 0–1, `end` 0–1, `firstFoot` 0–1, `secondFoot` 0–1
      (after `firstFoot`), `frequency` Hz 1–255.
    - `Vibration`: `position` 0–1, `amplitude` 0–1, `frequency` Hz 1–255.
    - `Machine`: `start` 0–1, `end` 0–1, `amplitudeA` 0–1, `amplitudeB` 0–1,
      `frequency` Hz 1–255, `period` in tenths of a second.
  - Output path: the 30 Hz command loop sends the 11-byte effect block with
    `setLeftTriggerFeedback` / `setRightTriggerFeedback` when `toKey()` changes.
    README: feedback settings are restored automatically after a reconnect
    (the desired config is re-pushed on connect).
- **Unverified (do not assume until checked on hardware):**
  - No library mode is literally named "click" or "automatic trigger". Closest
    candidates are `Weapon` (start/end snap release) for Trigger and
    `Vibration` (repeating oscillation with frequency) for Automatic Trigger;
    whether they feel like the planned modes is unverified.
  - Whether `Vibration` alone covers the "Automatic Trigger" feel, or
    `Galloping` / `Machine` fit better.
  - Whether rumble and trigger effects behave identically on Bluetooth vs USB
    (README notes slower BT writes; no measured latencies or steadiness).
  - Whether trigger feedback persists indefinitely (no timeout is documented
    in the library; assume it persists until reset or disconnect).
  - Exact feel/linearity of the 0–1 intensity sliders and the `Weapon` snap
    point on real triggers.

**WebHID is not used** — this is a Node/Electron app; node-hid only.

**Battery decoding:** dualsense-ts reads one HID byte: the low nibble / 10 is
the level, the high nibble is `ChargeStatus`. A controller can therefore report
`Full` while its level is below 100% (observed: 80% + Full over USB). The UI
shows the real level and `Full reported at N%`, never "Fully charged" or 100%
unless the level is actually 99–100%.

See §10 for the per-feature USB/Bluetooth matrix.

---

## 5. Architecture

```
┌──────────────────────── Electron main ────────────────────────┐
│  controller service (only place that touches Dualsense)        │
│    Dualsense instance → raw events ─┐                         │
│    snapshot builder                 ├─ 16 ms publish loop     │
│    change detection                 │   → webContents.send    │
│  window + app lifecycle            ─┘                         │
└───────────────────────────────┬───────────────────────────────┘
                                │ typed IPC (contextBridge)
┌───────────────────────────────┴───────────────────────────────┐
│  preload: window.senseDeck.controller.{getState,onState}       │
├───────────────────────────────────────────────────────────────┤
│  renderer (React): store + useSyncExternalStore → feature UI   │
└───────────────────────────────────────────────────────────────┘
```

**Why push, not pull:** one 16 ms timer in main builds a single flat snapshot
and sends it only when values changed (plus a 1 s heartbeat). The renderer never
invokes at 60 Hz, so IPC cost stays flat and a busy UI can't starve the
controller. Publishing pauses while the window is minimized/hidden.

**Snapshot contract** (shared between main, preload, renderer — `src/shared/`):

```ts
type Transport = 'usb' | 'bluetooth'
type ChargeState = 'charging' | 'discharging' | 'full' | 'unknown'

interface ControllerSnapshot {
  connected: boolean
  transport: Transport | null
  battery: { level: number | null; charge: ChargeState; known: boolean } // level 0..1, null = not read yet
  bodyColor: string | null // DualsenseColor name, null = unknown/disconnected. Never the serial.
  updatedAt: number
}
```

Phase 2 extends this with `buttons`, `sticks`, `triggers`, `touchpad`, `motion`
— additive fields, same pipeline.

**Process boundaries**
- Main: app lifecycle, window, tray (later), Dualsense, all OS actions.
- Preload: `contextBridge.exposeInMainWorld('senseDeck', …)` only. No Node
  modules leaked. Channel names live in `src/shared/`.
- Renderer: React + Tailwind. No `require`, no `node-hid`, no direct IPC channel
  strings.

**Security**
- `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`,
  `webSecurity: true`.
- `setWindowOpenHandler(() => ({ action: 'deny' }))`; block `will-navigate`.
- CSP meta in `index.html`: `default-src 'self'; script-src 'self';
  style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'`
  (dev adds the Vite websocket origin).
- No remote content is ever loaded.

**Folder layout**

```
src/
  main/
    index.ts                 app lifecycle, window, security handlers
    ipc.ts                   typed IPC handlers
    controller/
      service.ts             Dualsense lifecycle, event wiring
      snapshot.ts            raw controller → ControllerSnapshot (pure)
      output.ts              single output service (rumble, patterns, lightbar, triggers, stopAll)
    report.ts                Scan summary PDF validation, HTML template, hidden-window print/save
  preload/
    index.ts                 contextBridge API
    index.d.ts               window.senseDeck types
  shared/
    controller.ts            DTOs + channel constants
    report.ts                PDF export payload types + report:export-pdf channel
  renderer/
    index.html
    src/
      main.tsx
      app/                   HangarShell, Dock, HangarStage, nav model
      features/
        bay/                 Phase 1 (Dashboard)
        scan/                Phase 2+ (Test), Phase 3 Guided Full Test
        feel/                Phase 3.5 (Feel) — triggers, haptics, session presets
        forge/               Phase 4 (Lights)
        tools/               Phase 6+
        core/                Phase 9 (Settings)
      components/hud/        HUD surfaces, readouts, status pill
      components/controller/ ControllerGraphic (inline SVG)
      lib/                   controller store/hooks, body colour + lightbar rules
      styles/index.css       Tailwind + design tokens
design/
  colors/                    38 SVGs tracked: 16 installed (13 Standard +
                             3 Edge), 22 Limited kept but not prepared
  my-controller.svg          first single-colour artwork (kept, unused)
  controller.svg             its prepared form (kept, unused)
  hangar-mockup.html         static design reference
  controller-preview.html    id/state inspection sheet
scripts/
  prepare-assets.mjs         design/colors/** → prepared colourways + manifest
  read-color.cjs             prints the body colour name only
```

**Multi-controller:** Phase 1 uses a single `new Dualsense()`, isolated behind
`controller/service.ts`. Phase 9 swaps that service to `DualsenseManager` (the
library says not to mix the two); the IPC contract only grows (controllers keyed
by slot), so the UI change is contained. No preemptive complexity now.

---

## 6. UI design plan — "The Hangar"

**Concept.** The app is a hangar bay for the controller, not a screen that
happens to contain one. A full-bleed deep-space field with a faint perspective
grid floor. The controller floats in the centre of the stage, casting a soft
glow in the lightbar colour. The stage is continuous: state lives in HUD
readouts around the airframe, and navigation is a floating dock bar at the bottom.
Quiet, engineered, cinematic.

**Stage**
- Window 1200 × 780 default, min 1000 × 660, painted `#04060A` before first
  paint. Hidden native title bar with Windows overlay; the top strip is the drag
  region.
- One full-bleed stage; scenes (Bay, Scan, Forge, Tools, Core) replace each
  other in place. No page chrome, no route bar.
- Top strip: small hexagon mark + SENSEDECK wordmark left; current bay and link
  chip right.
- The hangar floor: perspective grid anchored at the lower third, fading to the
  horizon; a soft radial pool of light under the controller.
- Decorative HUD brackets and hairlines frame the stage corners — structure,
  not noise.

```
┌ SENSEDECK ────────────────────────── BAY 01 ──── ● USB · 87% ┐
│                  L1   L2━━        R1   R2━━                 │
│                    ╭───── 10-segment ring ─────╮             │
│                    │                            │             │
│                    │    floating controller     │             │
│                    │      inline controller     │             │
│                    ╰────────────────────────────╯             │
│                        87%  (green > 50%)                   │
│                        CHARGING · USB                        │
│                              │ beam                          │
│          ╭────── Bay   Scan   Forge   Tools   Core ──────╮   │
└──────────────────────────────────────────────────────────────┘
```

**Navigation: floating dock bar.** A centred translucent bar at the bottom with
five equal-width items — Bay (Dashboard), Scan (Test), Forge (Lights), Tools,
Core (Settings). Icons and labels share one baseline, with no arc offsets. A
single sliding indicator marks the active item. Hover lifts the icon glow,
focus-visible draws a clear ring, and press gives a small scale response. All
five exist from day one; unfinished scenes show an honest "Phase N" placeholder
inside the stage.

**Controller.** The controller is one of 16 installed pre-coloured inline SVGs
in `design/colors/` (Standard 13, DualSense Edge 3). The 22 Limited Edition
files stay tracked in `design/colors/limited-edition` but `prepare-assets.mjs`
skips that folder; re-enabling it is adding the group back to its `GROUPS`
list (the name table already covers them).
`scripts/prepare-assets.mjs` keeps the part ids stable (`r2/l2/r1/l1`,
`dpad-*`, `create/options`, `touchpad`, `triangle/circle/cross/square`, `ps`,
`mute`, `left-stick/right-stick`, `speaker`, `lightbar-left/lightbar-right`),
scopes one generated rule to `.ds-controller`, and exposes the two lightbar
paths to `--lightbar`. The artwork keeps its own colours: there is no body
fill, body ink or central patch. The script fails if a core id is missing, so
new artwork cannot silently lose a part handle. The Edge 30th Anniversary file
exposes the classic PS mark as `ps` after preparation.

Main sends only the controller colour name. The UI maps the 13 standard
`DualsenseColor` names to files. The other 11 known names — 30th Anniversary,
God of War Ragnarok, Spider-Man 2, Astro Bot, Fortnite, The Last of Us, Icon
Blue Limited Edition, Genshin Impact, Monster Hunter Wilds, Ghost of Yotei,
Astro Bot Joyful Edition — and anything unknown fall back to White, and Core
says so. Core lets any of the 16 installed artworks be picked by hand, grouped
by Standard / Edge; the choice is persisted in `localStorage`, old stored
colour names are migrated, and a stored choice for a removed Limited Edition
resolves to Auto. Only the selected file loads — each artwork is its own lazy
chunk. The body-colour choice no longer controls a fill; it picks the artwork.

There is no separate hotspot layer and no PNG render; the SVG is the single
artwork source. On connect the controller fades in over ~450 ms; there is no
controller in the disconnected bay to fade out.

**Lightbar colour.** The SVG has two lightbar paths (`lightbar-left`,
`lightbar-right`). The app cannot read the real lightbar colour, so it is
derived from battery state for display only and is never written to the
controller: charging (any level) is `#ff7a00` with a slow pulse and takes
priority; ≤ 20% is `#ff5a5f`; 21–50% is `#ffb020`; above 50% is `#2d7dff`.
Disconnected or an unread battery leaves the lightbar unlit. The only glow is a
small `drop-shadow` on those two strokes — no radial bloom behind the
controller.

**Shoulder/trigger HUD.** Above the controller, inside the top of the ring: L1
and R1 as digital lamps, L2 and R2 with 0–100% fill bars. Live in Phase 2; idle
and empty in Phase 1. In the disconnected state the strip is absent — no fake
input. The HUD is 62% of the ring width and sits deep enough that its corners
stay inside the ring at 1000×660 and 1200×780. The controller canvas is 0.85 of
the ring width; the HUD sits in the gap between L2 and R2. The ring's size is
height-bound (topbar + dock + readout), so widening the window adds side space,
not a bigger ring.

**Battery: reactor ring.** Ten segments around the controller, one per hardware
10% step. Colour comes from the battery, never the lightbar: green above 50%,
amber 21–50%, red at 20% or below. The current partial step fades at its true
fraction. Charging keeps the current colour and adds a slow sweep around the
ring. Unknown or disconnected: all segments unlit. The percentage and state text
stay below the ring (`Charging · USB`, `On battery · Bluetooth`, `Fully
charged`); before the first reading, `Reading battery…` — never a placeholder
number. If the status is `Full` below 99%, show the real level and
`Full reported at N%`; never imply 100%. The ring stays clear of the visible
controller body. `dualsense-ts` defaults status to `Discharging` and may not
emit a change when it stays that way; seed the current status when the first
real level reading arrives, so Bluetooth shows `On battery`, not `Charge status
unknown`.

**Connection beam.** A vertical beam from the floor to the controller
underside. USB = a solid bright cable with a small travelling pulse;
Bluetooth = three expanding wave arcs pulsing outward. Disconnected = the beam
breaks and dims, with `NO LINK` where the transport label would be.

**Disconnected: empty docking bay.** No controller image, no silhouette, no
hotspots, no lightbar layer and no trigger HUD. The floor grid stays. Inside the
unlit battery ring is a faint pulsing docking ring on the floor, with
`AWAITING LINK`, the two pairing steps and a waiting dot centred above it. The
readout below the ring shows `—` and `No controller`. On connect the controller
fades in over ~450 ms.

**Scan mode.** Scan (Phase 3) swaps the stage to an X-ray treatment: the
controller stays visible as a translucent shell, and the SVG's part ids carry
Pass / Check / Fail outline states as the user works through it. The summary
report appears as a HUD sheet, not a modal. The lightbar strokes can take the
same pass/check/fail tint.

**Tokens** (CSS variables, consumed by Tailwind v4 `@theme`)

| Token | Value | Use |
|---|---|---|
| `--bg-deep` | `#04060A` | space beyond the floor |
| `--bg-stage` | `#070B12` | stage falloff |
| `--hud` | `rgba(12,18,28,0.55)` | translucent HUD surfaces, backdrop blur |
| `--hud-line` | `rgba(126,190,255,0.14)` | HUD hairlines/brackets |
| `--text` | `#E8EEF7` | primary |
| `--muted` | `#8794A8` | secondary |
| `--accent` | `#2D7DFF` | follows the lightbar from Phase 4; DualSense blue by default |
| `--accent-soft` | `rgba(45,125,255,0.35)` | glows, beams, ripples |
| `--lightbar` | follows the actual lightbar; `#2D7DFF` default | the masked lightbar recolour only |
| `--power-good` | `#3DDC97` | battery above 50% |
| `--power-warn` | `#FFB020` | battery 21–50% |
| `--power-low` | `#FF5A5F` | battery 20% or below |
| `--ok` | `#3DDC97` | connected transport/full charge |
| `--warn` | `#FFB020` | low battery alerts |
| `--danger` | `#FF5A5F` | disconnected/error |
| `--grid` | `rgba(110,160,220,0.08)` | perspective floor |
| `--wire` | `#7FC8FF` | Scan marks and cyan accents |

**Type.** Segoe UI Variable (system, Windows 11) for prose and labels; Cascadia
Mono → Consolas for readouts, percentages, HUD tags and dock micro-labels so
live numbers don't jiggle. Same fonts as before; no webfont dependency.

**Motion.**
- Ambient: 6–8 s float/bob on the controller, 10 s beam pulse, 6–8 s charging
  sweep around the battery ring. Subtle enough to read as levitation, not
  animation.
- Screen changes: outgoing scene fades and lifts 4 px while the incoming scene
  fades and rises 8 px; ~250 ms. The dock indicator slides between equal-width
  items (~230 ms). Dock hover/focus/press feedback is immediate.
- Connect/disconnect: controller and empty-bay scenes crossfade over ~250 ms;
  the ring/readout update with the connection state.
- Button press: solid held state via the SVG's id + press-in scale/glow
  (Phase 2); a ripple was intentionally dropped. Dock change uses the same
  transition.
- All loops pause when the window is hidden/minimized (renderer visibility
  listener) and when `prefers-reduced-motion: reduce`: float, charging sweep,
  lightbar pulse, pad pulse, beam and page/scene transitions become immediate.
- No animation library in Phase 1; gsap enters only for Phase 4 ignition
  timelines.

**Accessibility.** The inline SVG carries `role="img"` and an aria label and
sits behind the Bay's real readouts. Real text for all readouts, live region
for connection/battery changes, ≥ 4.5:1 contrast on translucent HUD surfaces
(solid backing under small text), visible keyboard focus on every dock item, no
colour-only meaning (battery state has percentage + words; charging has icon +
words; Pass/Check/Fail has text). Reduced motion and hidden-window pausing are
required, not optional.

**Static design reference.** `design/hangar-mockup.html` — Bay (connected, USB,
87% charging) and the empty docking bay. `design/controller-preview.html` is the
id/state inspection sheet for the SVG; `design/my-controller.svg` (source) and
`design/controller.svg` (generated) are both tracked.

---

## 7. Packages by phase

Install only when the phase starts; state the reason each time.

| Phase | Package | Why |
|---|---|---|
| 1 | electron, electron-vite, vite | app shell + build |
| 1 | react, react-dom | UI |
| 1 | typescript, @types/* | types |
| 1 | tailwindcss + @tailwindcss/vite | styling |
| 1 | dualsense-ts, node-hid | controller HID |
| 1 (fallback) | @electron/rebuild | only if node-hid's N-API prebuild fails |
| 3 | — | test logic in-app; no package |
| 3.5 | — (electron-store only if already installed for Phase 5) | Feel effects use dualsense-ts; presets stay in memory until electron-store is present |
| 4 | gsap | lightsaber ignition / effect timelines |
| 5 | electron-store | battery history persistence |
| 6 | electron-store, @jitsi/robotjs | profiles; mouse mode + shortcuts |
| 7 | — (built-in Notification) | coding companion |
| 8 | matter-js | tilt maze |
| 9 | electron-store | health history, presets |
| 10 | electron-builder | Windows installer |
| 11 | naudiodon 2.3.6 (devDependency, probe only; native build needs VS Build Tools) | HD haptics audio streaming over USB; feasibility test passed on plain Node, not yet in the app |

Deliberately absent: react-router (five fixed bays, ~40-line nav model),
icon library (hand-drawn inline SVG set), date/color/state libraries.

`electron-store` v12 is ESM-only and needs Node ≥22 — confirm bundling strategy
when Phase 5 lands, don't assume.

---

## 8. Build phases

Each phase: short plan → OK → build → typecheck + build → report. Scope is a
hard fence.

### Phase 1 — Foundation, connection, battery
Scaffold; main/preload/renderer split; shared DTOs; typed IPC; Dualsense
service; 60 Hz publisher with change detection; Hangar shell + floating dock bar;
Bay with a per-colour inline controller SVG, battery-driven lightbar,
reactor ring with battery thresholds and charging sweep, idle shoulder/trigger
HUD, connection beam, empty docking bay disconnected state and connect/disconnect
crossfades; page transitions; security baseline.
**Prove node-hid works in Electron before any UI work.**
*Done when:* USB and BT both connect, battery/charging show correctly, pulling
the cable updates state within ~1 s, no renderer Node access.

### Phase 2 — Live inputs
Extend snapshot: face buttons, dpad, bumpers, triggers (pressure), sticks
(x/y + magnitude), touchpad points + click, gyro/accel + orientation. The
floating controller reacts, tilts with gyro/accel orientation, and shows a
solid held state on each press (a ripple was intentionally dropped); the
L1/R1/L2/R2 HUD comes alive with fill bars; live Gyro/Accel readouts sit
beside it. Calibration-aware values straight from the library. No recording,
no tests yet.
*Check:* every control individually over USB and BT; 60 fps with stick circles.

### Phase 3 — Guided Full Test — done and verified
Scan mode: an X-ray view of the controller marks each tested part pass or fail
on the SVG's part ids as you go. Step-by-step flows: Buttons, stick range, stick
drift, triggers, touchpad, gyro, rumble, lights, and Bluetooth check. Per-step
Pass/Check/Skipped; summary debrief. Judgement thresholds are explicit
constants, visible in the UI. Nothing is auto-marked Pass.
*As built:* full-scan mode with auto-record for input steps; manual rumble and
lightbar panels (blind/random tests were built then removed); Bluetooth check
inside Scan (dot panel, tilt/recenter, disconnect observation, fps/tier;
survives same-transport link drops in single-step and full-scan); summary
debrief HUD sheet + PDF export (deliberate scope change, session-only, no
persistence); redesigned Scan layout (mission rail, focus stage, HUD readouts,
mounted bottom controls bar).
*Verified:* USB all steps; Bluetooth full 0x31 report mode, buttons, touchpad,
motion, rumble, lightbar, and Bluetooth check with disconnect/reconnect.
*Unverified:* BT output feel, trigger-effect reset latency on fast reconnect,
transport-switch tier 0.6 drop if it still happens, BT limited 0x01 hardware
paths, and opening the generated PDF. See Current status → Untested / Open
issues.
*Note:* rumble + lights make this the first phase that writes output reports,
through the single output service in `src/main/controller/` that Phase 3.5
reuses.

### Phase 3.5 — Feel — done and verified
Controller output effects, all manual and user-triggered from the Feel dock
page (no auto-start, no launch default). **All output goes through one
main-process service in `src/main/controller/`** (the service owns the
`Dualsense` output calls). The renderer sends only typed high-level intents
over preload/IPC (rumble, rumble pattern by id, rumble stop, trigger mode/params,
trigger reset, stop all); it never sends raw report bytes or HID values. The
service validates and clamps every value.

**Built:**
- Single output service with validation/clamping and typed preload/IPC:
  rumble, rumble pulse patterns (main-owned, started by id), rumble stop,
  lightbar (duration cap + restore blue), trigger effects for all 7 library
  modes (`off`, `feedback`, `weapon`, `bow`, `galloping`, `vibration`,
  `machine`), per-trigger reset (`left` / `right` / `both`) and `stopAll`
  (resets both triggers to Off, zeroes and releases rumble, restores blue).
- Feel page (`features/feel/`): trigger controls (L2/R2 mode dropdown, only
  the active mode's sliders, Apply, Reset, Reset both, Stop all); live
  `--l2-pull` / `--r2-pull` preview and sent-params readout; session-only
  presets (built-in trigger presets, Save current, built-in rumble presets;
  loading only fills controls and never sends); haptics panel (L/R intensity,
  duration, Play, Stop, Triple tap and Heartbeat patterns). Shared hangar CSS
  lives in `styles/hangar-panels.css`.
- Safety: effects persist until reset; Stop, Stop all, blur, hide, disconnect,
  leaving the page and app quit cancel rumble/patterns and reset triggers; a
  failed HID write cancels any pattern; late IPC results never revive a
  cleared readout. Only one rumble runs at a time, including Scan's rumble
  test.
- Verified on hardware: USB and Bluetooth (trigger modes, rumble, both
  patterns, Stop / Stop all, reset on leave/blur/hide/disconnect), FPS tier 1,
  and layout at 1000×660 and 1200×780.
- Not built here: audio-driven HD haptics — see Phase 11.

### Phase 4 — Lights
Lightbar color picker, static + software-driven effects (breathing, pulse,
rainbow — driven by our loop, since firmware effects are one-shot), player LED
patterns, mic LED modes, brightness; lightsaber ignition using gyro swing and
clash (shake detector), effect editor (save/edit custom effects). The mask
recolours the actual lightbar; accent color follows.
*Check:* how each output behaves over BT (slower writes) vs USB.

### Phase 5 — Battery estimates & alerts
Learn time per 10% step, draining and charging separately (electron-store).
Estimates shown as `~73%`; time-to-empty or time-to-full; `Learning…` + hardware
level until enough data. Recalculate on charging start/stop. Low/full
notifications; tray battery; finder (controller rumble/pulse while connected
only).
*Check:* estimates recover correctly across plug/unplug and app restart.

### Phase 6 — Desktop tools
Tray mode; profiles; mouse mode with a global off shortcut; button shortcuts;
radial menu (transparent overlay window). **Spike @jitsi/robotjs against our
Electron version first** — it's an unmaintained native module; if it fails, say
so before building mouse mode.

### Phase 7 — Coding companion
Build-status lights (from a local signal the user configures), git/dev
shortcuts, notifications. Exact integration decided with you at phase start.

### Phase 8 — Mini-game
Tilt maze with matter-js. Skill result and hardware result reported separately.

### Phase 9 — Health & extras
One at a time: health history, battery saver, multiple controllers
(DualsenseManager migration), idle reminder, PC lock on hold combo, meeting mic
mute, preset import/export. Mic mute timing on Windows needs evaluation — the
host sets mute, so this may require a per-app audio approach.

### Phase 10 — Windows installer
electron-builder NSIS; asar-unpack native `.node` files; verify on a clean
machine; code-signing decision left to you.

### Phase 11 — HD haptics (audio-driven)
Audio-driven haptics through the controller's USB audio device, separate from
Phase 3.5's plain left/right rumble. **dualsense-ts 6.16.1 does not send audio
data**: its `audio.js` only enumerates the audio devices and `elements/audio.js`
only sets volume/routing/mute flags. As far as we know this is **USB only**
(the DualSense registers as a USB Audio Class device only over USB; no audio
transport over Bluetooth) and it is **unverified** on Windows/Electron.

**Feasibility result — USB test passed (plain Node, no UI):** probe
`scripts/hd-haptics-probe.cjs` (`npm run probe:haptics`; `--list` lists only).
- Device: **"Speakers (DualSense Wireless Controller)"**, WDM-KS, **4ch,
  48 kHz**, S16_LE (USB VID `0x054C`, PID `0x0CE6`).
- Haptics on **channels 3 and 4** (0-based 2/3): channel 3 = left actuator,
  channel 4 = right; channels 1–2 silent. 20% FS with 25 ms fades; low 80 Hz,
  high 220 Hz, left-only and right-only all felt as labelled. `releaseRumble()`
  before opening audio; no rumble command during playback.
- Stop: native `quit('ABORT')` → `Pa_AbortStream` drops queued audio.
  Ctrl+C mid-tone aborts cleanly.
- **Unplug hang:** WDM-KS's processing thread exits on its render timeout, so
  naudiodon's output queue is never drained and `PaContext::quit()` blocks
  forever in `Chunks::waitDone()`; `quit('ABORT')` never resolves (no
  `Pa_AbortStream`/`Pa_CloseStream`), and the stuck libuv worker makes
  `process.exit()` hang. Probe reports "device removed, abort unconfirmed"
  (FAIL) when the controller HID is gone, plain "abort failed" (FAIL) when it
  is still present, and force-exits; a fresh run after replug passes.
- **App rule:** the app must not call naudiodon's `quit()` in the Electron
  main process without handling that hang (never block main on it).
- Build: **fresh `npm install` needs VS Build Tools + Windows SDK** (naudiodon
  node-gyp rebuild + segfault-handler NAN). Built with
  `npm install --ignore-scripts` then `npm rebuild naudiodon segfault-handler`.
- **Untested:** Electron runtime (N-API addon; NAN `segfault-handler` is
  ABI-specific), Bluetooth (expected unavailable).

**Original test sketch (for reference):**
1. Enumerates Windows audio output devices and finds the DualSense (USB VID
   `0x054C`, PID `0x0CE6`; label "Wireless Controller").
2. Opens it for raw PCM output and plays a short low-frequency tone, then a
   higher-frequency tone.
3. Checks whether left and right haptic actuators can be driven separately
   (e.g. left-only and right-only channel tones) and whether the firmware is
   in rumble mode or audio-haptic mode (a rumble command switches it to rumble
   and mutes audio haptics until a report without the rumble flags; see §4).
4. Records what was observed; passes only if device discovery, playback and
   separate L/R control are confirmed on hardware.

**Safety rules for the test and any later build:**
- Nothing plays until the user triggers it; no autoplay, no launch default.
- Fixed short duration cap (same 5 s ceiling as `RUMBLE_MAX_MS`); the stream
  stops itself at the cap.
- Stop, Stop all, window blur/hide, disconnect, leaving the page and app quit
  all stop the audio stream immediately and silence the device; a stream
  halfway through stops at once with no later buffer queued.
- The renderer never sends raw audio bytes or device ids; main owns device
  discovery, stream lifecycle and validation.
- One output at a time: starting HD haptics cancels any plain rumble/pattern
  and vice versa; `stopAll` covers both.
- If the feasibility test fails or is unstable on Windows, stop here and keep
  Phase 3.5's plain rumble only; do not ship a UI.

---

## 9. Battery estimate design (Phase 5)

- Hardware reports 10% steps. Store a timestamped sample on every level change.
- Per direction (draining, charging) keep a rolling average of seconds per 10%
  step, per local controller profile (opaque local id; never the serial);
  discard outliers (app closed, suspend).
- Remaining time = steps left × learned step duration. Display `~73%` and
  `about 3 h 10 m remaining` (or `until full`).
- Fewer than 2 completed steps in the current direction → `Learning…`, show the
  hardware level only.
- Charging start/stop: close the open segment and switch estimators immediately.
- Never show 0% or a time estimate when the level is unread.

---

## 10. USB vs Bluetooth matrix (start; verify each phase)

| Feature | USB | Bluetooth | Notes |
|---|---|---|---|
| Connect / reconnect | ✓ | ✓ | `controller.wireless` tells which |
| Battery + charge state | ✓ | ✓ | 10% steps, may lag ~1 s after connect |
| Buttons, sticks, triggers | ✓ | ✓ | same input reports |
| Touchpad, gyro, accel | ✓ | ✓ | |
| Lightbar, player LEDs, mic LED | ✓ | ✓ | BT output reports slower |
| Rumble (heavy/soft sliders, combined, pulse pattern) | ✓ | ✓ | manual only; auto-stops at `RUMBLE_MAX_MS`; BT writes slower and less steady; patterns cancel on every stop path |
| Adaptive triggers L2/R2 (Off, Resistance, Trigger, Automatic Trigger) | ✓ | ✓ | manual only; library 30 Hz output flush; BT writes slower and less steady; resets to Off on stop events |
| Feel live preview + Stop all | ✓ | ✓ | input snapshot unchanged; Stop all clears output; triggers reset to Off |
| Firmware / factory info | ✓ | ✓ | read after connect |
| Audio transport | ✓ | ✗ | USB only; Phase 11 USB probe passed on plain Node (WDM-KS 4ch 48 kHz, haptics on ch 3/4); not yet used in the app; Bluetooth untested (expected unavailable) |
| Mic mute button | ✓ | ✓ | Press is reported; Windows host doesn't auto-mute |

## 11. Risks and unknowns

1. **node-hid prebuild vs Electron 45** — highest Phase 1 risk. Prove first; fall
   back to `@electron/rebuild` + build tools if needed.
2. **Battery flapping** — library buffers/normalizes; still expect step noise.
   The UI shows steps honestly rather than inventing precision.
3. **Bluetooth output latency** — lights/rumble effects must tolerate slower BT
   writes; don't drive them above the link rate.
4. **robotjs** (Phase 6) — unmaintained, native; spike before building on it.
5. **Mic mute / PC lock** (Phase 9) — Windows has no simple per-app mic mute;
   evaluate before promising.
6. **electron-store ESM** (Phase 5+) — bundling strategy must be checked.
7. **Native modules + installer** (Phase 10) — must unpack `.node` from asar.
8. **SVG id alignment** — the inline SVGs' ids are the app's part handles.
   `prepare:assets` fails if a colourway loses a core id, so new artwork cannot
   ship silently; `design/colors/index.html` is the visual preview.
9. **Controller body colour** — `controller.color` comes from firmware-gated
   factory info and may be `Unknown`, especially over Bluetooth. Unknown or an
   unmapped name falls back to the White artwork and says so in Core; it is
   never guessed. The serial number is never read, so the colour must come from
   `controller.color` — not from parsing the serial.

## 12. Decisions (my calls, correct me)

| # | Decision | Why |
|---|---|---|
| D1 | Single `Dualsense` in Phase 1, swap service to `DualsenseManager` in Phase 9 | Less complexity now; swap is contained behind one module |
| D2 | Main-process 60 Hz push with change detection, pause when hidden | Meets throttle rule without renderer load |
| D3 | Custom state-based dock, no react-router | Five fixed bays; one less dependency |
| D4 | Hand-drawn inline SVG icons, no icon package | Small set, consistent stroke, no dep |
| D5 | Default accent = DualSense blue until Phase 4 ties it to the lightbar | Honest, and matches the eventual behaviour |
| D6 | Bottom dock shows all five bays; unfinished ones show a "Phase N" placeholder | Product shape visible, nothing faked |
| D7 | No test framework in Phase 1; introduce one when Phase 5 estimator logic arrives | Typecheck/build + hardware testing cover this phase |
| D8 | Custom title bar with Windows overlay | Premium desktop feel |
| D9 | ~~Transparent PNG render + separate hotspot SVG layer~~ — replaced by D16 | The PNG could not be filled per body colour and doubled the alignment work |
| D10 | Battery ring colour comes from the level thresholds, not the lightbar accent | Power state stays readable even when the lightbar is red/rainbow |
| D11 | Disconnected is an empty docking bay — no controller image, silhouette or hit layer | Keeps the empty state honest and removes a misleading pressable shape |
| D12 | ~~Lightbar recoloured via a generated alpha mask~~ — superseded by D17 | The SVG has real lightbar paths, so the mask is unnecessary |
| D13 | `Full` below 99% is shown as `Full reported at N%` with the real level | The controller's own status nibble can disagree with its level; never imply 100% |
| D14 | Dock is a flat, centred floating bar with equal-width items and one sliding indicator | Clearer hit targets, stable baselines, and a single unambiguous active state |
| D15 | Controller canvas must fit inside the ring; HUD is sized as a percentage of the ring | Guarantees the ring never hides behind the controller and the HUD never crosses it at 1000×660 |
| D16 | Inline the owner's pre-coloured SVGs (13 Standard + 3 Edge installed; 22 Limited Edition kept but not prepared); Auto from `controller.color`, manual in Core, only the selected file loaded | Artwork is honest per colour, drops the body-fill patch and `border1` slab, and lazy chunks keep the bundle small; dropping the Limited group keeps the picker focused without deleting the artwork |
| D17 | Lightbar colour inferred from battery state for display only, never written to the controller | The real colour cannot be read; display-only keeps the app honest and firmware untouched |
| D18 | Body colour crosses IPC as its name only; the serial is never read | The colour is the only thing the UI needs, and the serial stays private |

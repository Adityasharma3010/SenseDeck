# Energy blade + synthesised sound — design (2026-12-17)

Presentation only: no changes to `src/main`, preload, IPC, snapshot, connection,
battery or lightbar logic.

## Blade
- `features/bay/EnergyBlade.tsx` mounted inside `.ring-stack` on the Bay page.
- Position: absolute, vertically centred on the ring, immediately left of the
  Link panel (`right: calc(100% + 2.4cqw + clamp(150px,16cqw,210px) + 1.2cqw)`).
  Clear of ring, readout, panels and dock at 1000×660, 1200×780, 1920×1080.
- Length: `--blade-max: calc(var(--ring-size) * 0.6)`; `--fill` 0..1 driven by
  GSAP (transform scaleY on the blade body/bloom; tip translated to the top).
- States: off (retracted, dark hilt), charging (orange, upward flow), blue
  (>50%), amber (21–50%, slight flicker), red (≤20%, heartbeat 1.15 s, dark
  streaks, jagged crack widening as level falls, sputtering tip, length jitter,
  falling drops + crackle sparks emitted on the existing effects canvas).
- Reduced motion: static blade, still crack, no pulse/crawl/flow/drops.
- CSS animations use transform/opacity only; no heavy filters; paused by the
  existing `.is-paused` hidden-window rule and reduced-motion rule.

## Sound
- `features/audio/bladeSound.ts`: Web Audio singleton. Lazy `AudioContext` →
  master gain (volume) → `DynamicsCompressorNode` limiter → destination.
  All noise from a generated buffer; all tones oscillators; no files/samples.
- Ignite: rising saw zap + noise crackle + low sine thump, then two-tone hum
  (110 Hz + 165 Hz) fading in and settling to idle level only if idle hum is on.
- Retract: falling sweep + crackle, hum cut at hilt, short fade to zero.
- Idle hum: very quiet, only while lit, Bay page only, off by default.
- Red: faint 46 Hz throb on the 1.15 s heartbeat plus random low crackle;
  Bay page only; stops on retract, level rise, hide, disable or boot.
- Hidden window suspends context and stops hum/red; boot intro suppresses all
  sound; launch with an already-connected controller emits no ignite.
- Core settings (`lib/soundPreference.ts`, localStorage): sound on/off (on),
  volume (0.3), idle hum (off).

## Hooks into existing timelines
- `timelines/connect.ts` emits `ignite` at timeline t=0 (skipped for the first
  already-connected snapshot at launch).
- `timelines/disconnect.ts` emits `retract` at t=0.
- Blade and sound both subscribe to the cue; ignite/retract sounds play on any
  page, hum/red only on the Bay.
- Dev-only override (`lib/bladeDisplay.ts`) replaces the display state for the
  blade and sound only; never writes the snapshot. Control lives in
  `DevFxBadge` (DEV builds only).

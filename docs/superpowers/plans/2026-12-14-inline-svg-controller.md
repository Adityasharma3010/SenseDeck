# Inline SVG Controller Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the PNG controller render, lightbar mask and hotspot overlay with the approved inline SVG, filled from the real controller body colour (with a Core override), and with the lightbar driven by battery state.

**Architecture:** A build-time script prepares `design/my-controller.svg` into a tokenised SVG, emitted as a raw-imported asset. The renderer inlines it and sets CSS custom properties (`--ds-stroke`, `--body-fill`, `--body-ink`, `--lightbar`). The main process reads `controller.color` and adds only that name to the snapshot. No HID output is written.

**Tech Stack:** electron-vite, React 19, TypeScript, Tailwind v4, dualsense-ts 6.16.1.

**Spec:** Approved preview `design/controller-preview.html` + PLAN.md §6.

## Global Constraints

- Never read, print, or send the controller serial number. Only `controller.color` (a colour name) may cross IPC.
- Display-only: never write lightbar or body colour to the controller.
- No new artwork; only transform `design/my-controller.svg`.
- Keep existing animations (`controllerFloat`, charge sweep, beam, page/dock transitions) and the pause / reduced-motion rules.
- Only closed shapes receive the body fill; the body silhouette stays outline-only.
- Outlines must stay legible when the fill is light **and** when it is dark.
- Battery lightbar: charging `#ff7a00` pulsing (priority); ≤20% `#ff5a5f`; 21–50% `#ffb020`; >50% `#2d7dff`.
- No test framework in the project (PLAN D7): verification is `npm run typecheck`, `npm run build`, and the runtime check named in each task.
- Don't `git push`; ask before deleting local files.

## Review Focus

1. **Unknown body colour over Bluetooth** — factory info is firmware-gated; over BT it may stay `Unknown`. The UI must show outlines only, not a guessed fill.
2. **Light controller (White)** — the approved preview darkened ink so seams read on a pale fill; that must hold in the app.
3. **Dark controller (Midnight Black)** — dark fill on a near-black stage must still show a visible outline.
4. **Override vs live data** — changing the override must win immediately and survive an app restart; disconnecting must not wipe it.
5. **Charging** — the lightbar must pulse orange at any level and never show the level colour at the same time.

## File Structure

- `scripts/prepare-assets.mjs` — source → prepared SVG (renames, tokens, body classes).
- `scripts/read-color.cjs` — diagnostic that prints `COLOR=<name>` only.
- `src/renderer/src/assets/generated/controller.svg` — prepared asset (gitignored output dir).
- `src/renderer/src/components/controller/ControllerGraphic.tsx` — inline SVG + tokens.
- `src/renderer/src/lib/bodyColor.ts` — colour map, fill, luminance-based ink.
- `src/renderer/src/lib/lightbar.ts` — battery → lightbar colour.
- `src/renderer/src/lib/bodyColorPreference.ts` — persisted override store/hook.
- `src/renderer/src/features/core/CorePage.tsx` — minimal Settings surface.

---

### Task 1: Asset pipeline

**Files:**
- Rewrite: `scripts/prepare-assets.mjs`
- Generate: `design/controller.svg`, `src/renderer/src/assets/generated/controller.svg`

**Interfaces:**
- Produces: both SVGs, deterministically from `design/my-controller.svg`.

- [ ] **Step 1:** Port the preparation logic (renames `left-hat`/`right-hat` → `left-grip`/`right-grip`, `l3group`/`r3group` → `left-stick`/`right-stick`; token CSS; `ds-body` on closed shapes; root `class="ds-controller"`; aria-label `DualSense controller`) into `scripts/prepare-assets.mjs`.
- [ ] **Step 2:** Prefix every embedded CSS selector with `.ds-controller` so inlining cannot style the app; include the lightbar `drop-shadow` and `--body-ink` rules.
- [ ] **Step 3:** Error clearly if `design/my-controller.svg` is missing; delete all PNG/mask logic.
- [ ] **Step 4:** Run `npm run prepare:assets` twice; the generated file must be byte-identical and no PNG/mask output may exist.
- [ ] **Step 5:** Commit.

### Task 2: Repository state

**Files:**
- Track: `design/my-controller.svg`, `design/controller.svg`
- Leave `.gitignore` untouched for the SVGs.

- [ ] **Step 1:** `git add design/my-controller.svg design/controller.svg` (source and generated copy both tracked; no ignore entries for either).
- [ ] **Step 2:** Confirm `git status` shows both tracked and `npm run typecheck` passes.
- [ ] **Step 3:** Commit.

Fresh clone: both SVGs are present, `prepare:assets` regenerates the copy, the app renders the controller with no extra setup.

### Task 3: Renderer inline SVG

**Files:**
- Modify: `src/renderer/src/components/controller/ControllerGraphic.tsx`
- Delete: `src/renderer/src/components/controller/HotspotLayer.tsx`
- Modify: `src/renderer/src/features/bay/BayPage.tsx`, `src/renderer/src/styles/index.css`

**Interfaces:**
- Produces: `<ControllerGraphic snapshot={snapshot} />`, rendering tokens `--ds-stroke`, `--body-fill`, `--body-ink`, `--lightbar` and class `is-charging`.

- [ ] **Step 1:** Import the generated SVG with `?raw` and inline it inside `.controller-media`; keep the existing `drop-shadow` on the image container.
- [ ] **Step 2:** Delete `HotspotLayer` + import, `.hotspot-layer`/`.hotspot` CSS, `.lightbar-color` CSS, and the `.controller-glow` div and rule (the approved preview has no radial bloom).
- [ ] **Step 3:** Add `.controller-svg svg { width: 100%; height: auto; }`, `barPulse` keyframes scoped to `.controller-svg.is-charging .ds-lightbar`, `prefers-reduced-motion` off-switch; `.is-paused` already freezes it.
- [ ] **Step 4:** Run `npm run typecheck && npm run build`.
- [ ] **Step 5:** Commit.

### Task 4: Body colour in the snapshot (main → UI)

**Files:**
- Modify: `src/shared/controller.ts`, `src/main/controller/snapshot.ts`, `src/main/controller/service.ts`
- Create: `src/renderer/src/lib/bodyColor.ts`

**Interfaces:**
- `ControllerSnapshot.bodyColor: string | null` — the `DualsenseColor` name only; `null` when disconnected or `Unknown`. No `FactoryInfo`, no serial, ever.
- `bodyFill(name: string | null): string | null`; `inkFor(fill: string): string`; `bodySurface(fill: string): 'light' | 'dark'`.

- [ ] **Step 1:** Add `bodyColor` to `ControllerSnapshot`, `INITIAL_CONTROLLER_SNAPSHOT`, `buildControllerSnapshot` and `snapshotKey`.
- [ ] **Step 2:** In `service.ts` add `syncBodyColor()` called from `publish()` at most once per second while connected; store `controller.color`, treat `Unknown` as `null`, `refresh()` on change, clear on disconnect. Never log the value's source object.
- [ ] **Step 3:** In `lib/bodyColor.ts` add the approved 24-entry map (White → `#dbe3ed`, etc.). `inkFor` picks ink by relative luminance: `≥0.45` → darkened body tone (mix 60% toward `#0b1220`), else `#e8eef7`; `bodySurface` returns which halo class to apply.
- [ ] **Step 4:** Add a `drop-shadow(0 0 1px …)` halo in CSS: dark halo under light-body outlines, light halo under dark-body outlines, so edges read on `#04060a` either way.
- [ ] **Step 5:** Run `npm run typecheck`; commit.

### Task 5: Lightbar from battery state

**Files:**
- Create: `src/renderer/src/lib/lightbar.ts`
- Modify: `ControllerGraphic.tsx`

**Interfaces:**
- `lightbarState(snapshot): { color: string; pulse: boolean } | null`.

- [ ] **Step 1:** Charging → `#ff7a00`, `pulse: true`. Else, if battery unknown → `null`. Else level >0.5 → `#2d7dff`; >0.2 → `#ffb020`; else `#ff5a5f`; disconnected → `null`.
- [ ] **Step 2:** Apply `--lightbar` and `is-charging`; `null` removes `--lightbar` (unlit).
- [ ] **Step 3:** Apply body tokens from `bodyFill`/`inkFor`; when the fill is `null` leave `--body-fill` unset and ink at the light default (outlines only).
- [ ] **Step 4:** Run `npm run typecheck && npm run build`; commit.

### Task 6: Manual override in Core (Settings)

**Files:**
- Create: `src/renderer/src/lib/bodyColorPreference.ts`
- Rewrite: `src/renderer/src/features/core/CorePage.tsx`
- Modify: `src/renderer/src/app/HangarShell.tsx` (pass `snapshot` to `CorePage`), `ControllerGraphic.tsx`, `src/renderer/src/styles/index.css`

**Interfaces:**
- `type BodyColorChoice = 'auto' | 'none' | string` (a `DualsenseColor` name).
- `useBodyColorChoice(): [BodyColorChoice, (next: BodyColorChoice) => void]`.
- `effectiveBodyColor(choice, snapshotBodyColor): string | null`.

- [ ] **Step 1:** Store the choice in `localStorage` key `sensedeck.bodyColor`, every access in try/catch with `'auto'` as fallback; module-level store + listeners behind a `useSyncExternalStore` hook (same pattern as `controllerStore`).
- [ ] **Step 2:** `effectiveBodyColor`: `'auto'` → snapshot value; `'none'` → `null`; anything else → the chosen name.
- [ ] **Step 3:** Core page becomes a minimal Settings screen: "Body colour" swatch grid (Auto with the live colour, No fill, then the 24 known colours), each a real `<button aria-pressed>`, plus a one-line note showing the detected colour or "Unknown — outlines only". Keep the phase tag and honest copy for the rest.
- [ ] **Step 4:** `ControllerGraphic` uses `effectiveBodyColor` for the fill; the live snapshot never overrides an explicit choice.
- [ ] **Step 5:** Run `npm run typecheck && npm run build`; commit.

### Task 7: USB / Bluetooth test + PLAN.md

**Files:**
- Modify: `PLAN.md`

- [ ] **Step 1:** Over USB: `npx electron scripts/read-color.cjs` → expect `COLOR=White`; run `npm run dev`, confirm fill, ink halo, lightbar (plug in → pulsing orange; unplug → level colour).
- [ ] **Step 2:** Unplug, pair over Bluetooth, repeat. Record `controller.color` over BT; if `Unknown`, confirm outlines-only and report it as a known limit rather than guessing.
- [ ] **Step 3:** With the controller disconnected, set each Core override, restart the app, confirm it persists; confirm Auto follows the controller.
- [ ] **Step 4:** Check the ring, readouts, dock and animations are unchanged; no console errors; no serial anywhere in logs or IPC.
- [ ] **Step 5:** Update PLAN.md: status, architecture snapshot contract, folder layout, §6 lightbar/fill paragraphs, decisions (D9 superseded, D12 removed, D16 body fill), risks #8 rewritten, fresh-clone note.
- [ ] **Step 6:** Commit.

// Prepares the controller SVGs for the app.
//
// Sources of truth: design/colors/<group>/<file>.svg (the owner's artwork,
// fully coloured with inline fill/stroke attributes).
// Outputs:
//   src/renderer/src/assets/generated/colors/<group>/<file>.svg  prepared copies
//   src/renderer/src/assets/generated/colors/manifest.json       names, groups,
//                                                                colour mapping
//
// Preparation is deterministic and idempotent: the same sources always produce
// byte-identical output. Run with `npm run prepare:assets`.
//
// Each source is transformed the same way the old single-artwork pipeline did:
// stable part ids, CSS scoped to `.ds-controller`, and the two lightbar paths
// exposed to the battery-driven `--lightbar` token. The artwork itself keeps
// its own inline colours; there is no body-fill or body-ink model any more.

import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const colorsRoot = join(root, 'design', 'colors')
const outRoot = join(root, 'src', 'renderer', 'src', 'assets', 'generated', 'colors')

// Installed colourways. `design/colors/limited-edition` stays tracked on disk
// but is deliberately skipped: its 22 artworks are not prepared or bundled.
// Add it back here (and its entries are already in META) to re-enable it.
const GROUPS = [
  { key: 'standard', label: 'Standard' },
  { key: 'dualsense-edge', label: 'DualSense Edge' }
]

// Display name and the `dualsense-ts` DualsenseColor name each file answers to,
// when one exists. `null` = manual selection only (the library never reports
// it, e.g. Edge hardware, or editions the library has no name for).
// Limited-edition entries are kept for when that group is re-enabled.
const META = {
  'standard/01-white': ['White', 'White'],
  'standard/02-midnight-black': ['Midnight Black', 'Midnight Black'],
  'standard/03-cosmic-red': ['Cosmic Red', 'Cosmic Red'],
  'standard/04-starlight-blue': ['Starlight Blue', 'Starlight Blue'],
  'standard/05-nova-pink': ['Nova Pink', 'Nova Pink'],
  'standard/06-galactic-purple': ['Galactic Purple', 'Galactic Purple'],
  'standard/07-grey-camouflage': ['Grey Camouflage', 'Grey Camouflage'],
  'standard/08-volcanic-red': ['Volcanic Red', 'Volcanic Red'],
  'standard/09-cobalt-blue': ['Cobalt Blue', 'Cobalt Blue'],
  'standard/10-sterling-silver': ['Sterling Silver', 'Sterling Silver'],
  'standard/11-chroma-indigo': ['Chroma Indigo', 'Chroma Indigo'],
  'standard/12-chroma-teal': ['Chroma Teal', 'Chroma Teal'],
  'standard/13-chroma-pearl': ['Chroma Pearl', 'Chroma Pearl'],
  'limited-edition/01-astro-bot': ['Astro Bot', 'Astro Bot'],
  'limited-edition/02-astro-bot-joyful': ['Astro Bot Joyful', 'Astro Bot Joyful Edition'],
  'limited-edition/03-god-of-war-20th-anniversary': ['God of War 20th Anniversary', null],
  'limited-edition/04-god-of-war-ragnarok': ['God of War Ragnarök', 'God of War Ragnarok'],
  'limited-edition/05-ghost-of-yotei-gold': ['Ghost of Yōtei (Gold)', 'Ghost of Yotei'],
  'limited-edition/06-ghost-of-yotei-black': ['Ghost of Yōtei (Black)', null],
  'limited-edition/07-death-stranding-2-on-the-beach': ['Death Stranding 2: On the Beach', null],
  'limited-edition/08-the-last-of-us': ['The Last of Us', 'The Last of Us'],
  'limited-edition/09-helldivers-2': ['Helldivers 2', null],
  'limited-edition/10-hogwarts-legacy': ['Hogwarts Legacy', null],
  'limited-edition/11-lebron-james': ['LeBron James', null],
  'limited-edition/12-fortnite': ['Fortnite', 'Fortnite'],
  'limited-edition/13-concord': ['Concord', null],
  'limited-edition/14-spider-man-2': ['Spider-Man 2', 'Spider-Man 2'],
  'limited-edition/15-monster-hunter-wilds': ['Monster Hunter Wilds', 'Monster Hunter Wilds'],
  'limited-edition/16-30th-anniversary': ['30th Anniversary', '30th Anniversary'],
  'limited-edition/17-icon-blue': ['Icon Blue', 'Icon Blue Limited Edition'],
  'limited-edition/18-alpine-green-saudi-exclusive': ['Alpine Green (Saudi Exclusive)', null],
  'limited-edition/19-genshin-impact': ['Genshin Impact', 'Genshin Impact'],
  'limited-edition/20-play-has-no-limits-v1': ['Play Has No Limits (V1)', null],
  'limited-edition/21-play-has-no-limits-v2': ['Play Has No Limits (V2)', null],
  'limited-edition/22-final-fantasy-xvi': ['Final Fantasy XVI', null],
  'dualsense-edge/01-edge-white': ['Edge White', null],
  'dualsense-edge/02-edge-midnight-black': ['Edge Midnight Black', null],
  'dualsense-edge/03-edge-30th-anniversary': ['Edge 30th Anniversary', null]
}

// The grey-camouflage body is a pattern, not a flat colour; this is the tone
// used for its dot in Core.
const SWATCH_OVERRIDE = {
  'standard/07-grey-camouflage': '#7a7f72'
}

const REQUIRED_IDS = [
  'l1', 'l2', 'r1', 'r2',
  'triggers', 'chassis', 'wings', 'touchpad', 'touchpad-group',
  'lightbar', 'lightbar-left', 'lightbar-right',
  'left-hat', 'right-hat', 'l3group', 'r3group',
  'l3', 'r3', 'l3-border', 'r3-border',
  'dpad', 'dpad-up', 'dpad-down', 'dpad-left', 'dpad-right',
  'face-buttons', 'cross', 'square', 'circle', 'triangle',
  'center-controls', 'speaker', 'menu-buttons', 'create', 'options',
  'border1', 'border2', 'border3'
]

const STYLE = `<style>
    /* Generated by scripts/prepare-assets.mjs. Scoped to .ds-controller so the
       rules cannot leak into the app. The battery state drives --lightbar. */
    .ds-controller .ds-lightbar {
      fill: var(--lightbar, #2d7dff);
      stroke: var(--lightbar, #2d7dff);
      filter: drop-shadow(0 0 4px var(--lightbar, #2d7dff));
    }
  </style>`

function idsIn(svg) {
  return [...svg.matchAll(/id="([^"]+)"/g)].map((match) => match[1])
}

function swatchFor(svg, id) {
  if (SWATCH_OVERRIDE[id]) return SWATCH_OVERRIDE[id]
  const hat = svg.match(/id="left-hat"[^>]*?fill="([^"]+)"/)
  const paint = hat ? hat[1] : null
  if (paint && paint.startsWith('#')) return paint
  const gradient = paint && paint.match(/url\(#([^)]+)\)/)
  if (gradient) {
    const stop = svg.match(
      new RegExp(`id="${gradient[1]}"[\\s\\S]*?stop-color="(#[0-9a-fA-F]{6})"`)
    )
    if (stop) return stop[1]
  }
  return null
}

if (!existsSync(colorsRoot)) {
  throw new Error(`Missing artwork folder: ${colorsRoot}`)
}

rmSync(outRoot, { recursive: true, force: true })
mkdirSync(outRoot, { recursive: true })

const entries = []

for (const group of GROUPS) {
  const dir = join(colorsRoot, group.key)
  mkdirSync(join(outRoot, group.key), { recursive: true })

  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.svg'))
    .sort()

  for (const file of files) {
    const id = `${group.key}/${file.replace(/\.svg$/, '')}`
    const meta = META[id]
    if (!meta) throw new Error(`No display name registered for ${id}`)
    const [name, colorName] = meta

    let svg = readFileSync(join(dir, file), 'utf8')
    // Read the swatch before the id renames below.
    const swatch = swatchFor(svg, id)

    // --- 1. Validate the part ids the app relies on ------------------------
    const ids = new Set(idsIn(svg))
    if (!ids.has('ps') && !ids.has('ps-classic')) {
      throw new Error(`${id} is missing the PS button (id="ps")`)
    }
    const missing = REQUIRED_IDS.filter((part) => !ids.has(part))
    if (missing.length > 0) {
      throw new Error(`${id} is missing required ids: ${missing.join(', ')}`)
    }
    if (!svg.includes('id="lightbar-left"') || !svg.includes('id="lightbar-right"')) {
      throw new Error(`${id} is missing a lightbar path`)
    }
    if (!/<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/.test(svg)) {
      throw new Error(`${id} has an unexpected <svg> root`)
    }

    // --- 2. Stable ids (same renames as the old pipeline) ------------------
    svg = svg.replace(/id="left-hat"/g, 'id="left-grip"')
    svg = svg.replace(/id="right-hat"/g, 'id="right-grip"')
    svg = svg.replace(/<g id="l3group">/g, '<g id="left-stick">')
    svg = svg.replace(/<g id="r3group">/g, '<g id="right-stick">')
    // Two 30th Anniversary files draw the classic coloured PS mark.
    svg = svg.replace(/id="ps-classic"/g, 'id="ps"')

    // --- 3. Lightbar hook --------------------------------------------------
    svg = svg.replace(/id="lightbar-left"/g, 'id="lightbar-left" class="ds-lightbar"')
    svg = svg.replace(/id="lightbar-right"/g, 'id="lightbar-right" class="ds-lightbar"')

    // --- 4. Root element and scoped style ---------------------------------
    svg = svg.replace(
      /<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/,
      '<svg xmlns="http://www.w3.org/2000/svg" class="ds-controller"'
    )
    svg = svg.replace(
      /aria-label="[^"]*"/,
      `aria-label="DualSense controller (${name.replace(/"/g, '&quot;')})"`
    )
    svg = svg.replace(/(<svg\b[^>]*>)/, `$1\n  ${STYLE}`)

    // --- 5. Write ----------------------------------------------------------
    writeFileSync(join(outRoot, group.key, file), svg, 'utf8')

    entries.push({
      id,
      name,
      group: group.key,
      colorName,
      swatch
    })
  }
}

const manifest = {
  groups: GROUPS,
  entries
}
writeFileSync(join(outRoot, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`, 'utf8')

const bytes = entries.length
console.log(
  `Prepared ${bytes} controller artworks -> ${outRoot} (manifest + ${bytes} SVGs)`
)

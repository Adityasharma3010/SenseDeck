/**
 * Controller body colours known to dualsense-ts, with a representative fill.
 * Values match the approved preview. The map is the single source for the
 * fill, the Settings swatches and the fill detection.
 */

export interface BodyColorEntry {
  name: string
  fill: string
}

const ENTRIES: BodyColorEntry[] = [
  { name: 'White', fill: '#dbe3ed' },
  { name: 'Midnight Black', fill: '#2a3242' },
  { name: 'Cosmic Red', fill: '#b3323c' },
  { name: 'Nova Pink', fill: '#e08fae' },
  { name: 'Galactic Purple', fill: '#7b5ea7' },
  { name: 'Starlight Blue', fill: '#8fb8dc' },
  { name: 'Grey Camouflage', fill: '#7a7f72' },
  { name: 'Volcanic Red', fill: '#8f2429' },
  { name: 'Sterling Silver', fill: '#c3c9d2' },
  { name: 'Cobalt Blue', fill: '#2b5fa8' },
  { name: 'Chroma Teal', fill: '#3d8f8a' },
  { name: 'Chroma Indigo', fill: '#4b52a3' },
  { name: 'Chroma Pearl', fill: '#e6e2e9' },
  { name: '30th Anniversary', fill: '#c9ccd3' },
  { name: 'God of War Ragnarok', fill: '#9aa4ad' },
  { name: 'Spider-Man 2', fill: '#b03a41' },
  { name: 'Astro Bot', fill: '#dfe3ea' },
  { name: 'Fortnite', fill: '#4d5a8a' },
  { name: 'The Last of Us', fill: '#5d6357' },
  { name: 'Icon Blue Limited Edition', fill: '#2d7dff' },
  { name: 'Genshin Impact', fill: '#8b7fc4' },
  { name: 'Monster Hunter Wilds', fill: '#4f6b52' },
  { name: 'Ghost of Yotei', fill: '#c8c3b8' },
  { name: 'Astro Bot Joyful Edition', fill: '#e3e7ee' }
]

export const BODY_COLORS = ENTRIES

const FILL_BY_NAME = new Map(ENTRIES.map((entry) => [entry.name, entry.fill]))
const NAME_BY_FILL = new Map(ENTRIES.map((entry) => [entry.fill.toLowerCase(), entry.name]))

/** Fill colour for a controller colour name, or null when unknown. */
export function bodyFill(name: string | null): string | null {
  if (!name) return null
  return FILL_BY_NAME.get(name) ?? null
}

/** Human-readable name for a fill colour (used by the Settings swatches). */
export function bodyColorName(fill: string): string | null {
  return NAME_BY_FILL.get(fill.toLowerCase()) ?? null
}

/** Relative luminance (WCAG) of a #rrggbb fill, 0..1. */
export function luminance(fill: string): number {
  const channels = fill.replace('#', '').match(/../g) ?? []
  const [r, g, b] = channels.map((hex) => {
    const value = parseInt(hex, 16) / 255
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** True for pale fills that need darker ink to stay legible. */
export function isLightBody(fill: string): boolean {
  return luminance(fill) >= 0.45
}

function mix(hex: string, toward: string, amount: number): string {
  const a = hex.replace('#', '').match(/../g) ?? []
  const b = toward.replace('#', '').match(/../g) ?? []
  return (
    '#' +
    a
      .map((value, index) => {
        const channel = Math.round(
          parseInt(value, 16) + (parseInt(b[index], 16) - parseInt(value, 16)) * amount
        )
        return channel.toString(16).padStart(2, '0')
      })
      .join('')
  )
}

/**
 * Ink for outlines drawn on the body fill. Pale bodies get their own tone,
 * darkened, so the seams read without turning into black lines; dark bodies
 * keep the light UI ink.
 */
export function inkFor(fill: string): string {
  return isLightBody(fill) ? mix(fill, '#0b1220', 0.6) : '#e8eef7'
}

export type PageId = 'bay' | 'scan' | 'feel' | 'forge' | 'tools' | 'core'

export interface PageDefinition {
  id: PageId
  label: string
  bayLabel: string
  title: string
  phase: string
  description: string
}

export const PAGES: PageDefinition[] = [
  {
    id: 'bay',
    label: 'Bay',
    bayLabel: 'Hangar / Bay 01',
    title: 'Bay',
    phase: 'Phase 1',
    description: 'Connection, battery and the live controller bay.'
  },
  {
    id: 'scan',
    label: 'Scan',
    bayLabel: 'Hangar / Scan',
    title: 'Scan',
    phase: 'Phase 3',
    description:
      'Guided full test for stick drift, stick range, buttons, triggers, touchpad, motion, rumble and lights, with a Pass / Check / Skipped report.'
  },
  {
    id: 'feel',
    label: 'Feel',
    bayLabel: 'Hangar / Feel',
    title: 'Feel',
    phase: 'Phase 3.5',
    description:
      'Adaptive trigger effects for L2 and R2, live trigger pull preview and session-only presets.'
  },
  {
    id: 'forge',
    label: 'Forge',
    bayLabel: 'Hangar / Forge',
    title: 'Forge',
    phase: 'Phase 4',
    description:
      'Lightbar colours and effects, player and mic LEDs, lightsaber ignition and the effect editor.'
  },
  {
    id: 'tools',
    label: 'Tools',
    bayLabel: 'Hangar / Tools',
    title: 'Tools',
    phase: 'Phase 6',
    description:
      'Tray mode, profiles, mouse mode with an off shortcut, button shortcuts and the radial menu.'
  },
  {
    id: 'core',
    label: 'Core',
    bayLabel: 'Hangar / Core',
    title: 'Core',
    phase: 'Phase 9',
    description:
      'Health history, battery saver, multiple controllers, idle reminder, PC lock, meeting mic mute and presets.'
  }
]

export function getPage(id: PageId): PageDefinition {
  return PAGES.find((page) => page.id === id) ?? PAGES[0]
}

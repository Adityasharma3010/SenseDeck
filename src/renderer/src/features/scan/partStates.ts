/** Visual state of one controller part in the Scan X-ray view. */
export type PartState =
  | 'idle'
  | 'active'
  | 'pass'
  | 'check'
  | 'fail'
  | 'unavailable'
  | 'skipped'

/** Attribute written onto the inline SVG part element for styling. */
export const PART_STATE_ATTRIBUTE = 'data-part-state'

/** Stable part ids exposed by every prepared controller artwork. */
export const CONTROLLER_PART_IDS = [
  'cross',
  'circle',
  'square',
  'triangle',
  'dpad-up',
  'dpad-down',
  'dpad-left',
  'dpad-right',
  'l1',
  'r1',
  'l2',
  'r2',
  'l3',
  'r3',
  'left-stick',
  'right-stick',
  'create',
  'options',
  'ps',
  'mute',
  'touchpad',
  'lightbar',
  'lightbar-left',
  'lightbar-right',
  'left-grip',
  'right-grip'
] as const

export type ControllerPartId = (typeof CONTROLLER_PART_IDS)[number]

/** Partial map of part id → visual state; missing ids are idle. */
export type PartStateMap = Partial<Record<ControllerPartId, PartState>>

/** Pure mapping: one part id to its visual state (default idle). */
export function resolvePartState(
  partId: ControllerPartId,
  states?: PartStateMap
): PartState {
  return states?.[partId] ?? 'idle'
}

/** Pure mapping: every known part id to its visual state (default idle). */
export function mapPartStates(states?: PartStateMap): Record<ControllerPartId, PartState> {
  const result = {} as Record<ControllerPartId, PartState>
  for (const partId of CONTROLLER_PART_IDS) {
    result[partId] = resolvePartState(partId, states)
  }
  return result
}

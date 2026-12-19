import type { TestOutcome } from '../../../../shared/guidedTest'

export type BluetoothCheckItemId =
  | 'touch-trail'
  | 'tilt-recenter'
  | 'disconnect-clears'
  | 'fps-tier1'

export interface BluetoothCheckItem {
  id: BluetoothCheckItemId
  label: string
}

export const BLUETOOTH_CHECK_ITEMS: BluetoothCheckItem[] = [
  {
    id: 'touch-trail',
    label: 'Touch trail follows fingers on the touchpad'
  },
  {
    id: 'tilt-recenter',
    label: 'Tilt follows the controller and Recenter works on Bay'
  },
  {
    id: 'disconnect-clears',
    label: 'Disconnect clears held states, stick markers and touch dots'
  },
  {
    id: 'fps-tier1',
    label: '60 fps and tier 1 in the dev pill with sticks, touch and tilt'
  }
]

export type BluetoothCheckItems = Partial<Record<BluetoothCheckItemId, boolean>>

export function countChecked(items: BluetoothCheckItems): number {
  let count = 0
  for (const item of BLUETOOTH_CHECK_ITEMS) {
    if (items[item.id]) count += 1
  }
  return count
}

/** Pass only when every manual item is checked; otherwise Check. Skipped is set by the user. */
export function evaluateBluetoothCheck(items: BluetoothCheckItems): TestOutcome {
  return countChecked(items) === BLUETOOTH_CHECK_ITEMS.length ? 'pass' : 'check'
}

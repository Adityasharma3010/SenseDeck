/** l3-border radius is 87.347 SVG units and cap radius is 57.193. */
export const STICK_TRAVEL = 28
/** Library radial deadzone (analog.js). */
export const STICK_DEADZONE = 0.05

export interface StickMotionState {
  lx: number
  ly: number
  rx: number
  ry: number
}

const state: StickMotionState = { lx: 0, ly: 0, rx: 0, ry: 0 }
const listeners = new Set<() => void>()

export function getStickMotion(): StickMotionState {
  return state
}

export function setStickMotion(lx: number, ly: number, rx: number, ry: number): void {
  if (state.lx === lx && state.ly === ly && state.rx === rx && state.ry === ry) return
  state.lx = lx
  state.ly = ly
  state.rx = rx
  state.ry = ry
  for (const listener of listeners) listener()
}

export function resetStickMotion(): void {
  setStickMotion(0, 0, 0, 0)
}

export function subscribeStickMotion(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

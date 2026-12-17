export type BladeCue = 'ignite' | 'retract'

export interface BladeCueDetail {
  /** Launch with an already-connected controller: no sound. */
  silent?: boolean
}

type BladeCueListener = (cue: BladeCue, detail?: BladeCueDetail) => void

const listeners = new Set<BladeCueListener>()

export function onBladeCue(listener: BladeCueListener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function emitBladeCue(cue: BladeCue, detail?: BladeCueDetail): void {
  for (const listener of listeners) listener(cue, detail)
}

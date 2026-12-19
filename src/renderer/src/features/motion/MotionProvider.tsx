import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode
} from 'react'
import gsap from 'gsap'
import { EffectsLayer, type FxTier } from './effectsCanvas'
import { FxCanvas } from './FxCanvas'
import { DevFxBadge } from './DevFxBadge'
import { playPartPulse } from './partPulse'

interface MotionContextValue {
  fx: EffectsLayer
  reducedMotion: boolean
  /** Read-only view of the effects quality tier for render layers. */
  tier: FxTier
  /** 0 = initial launch; every bump replays the boot intro (dev testing). */
  bootToken: number
  replayBoot: () => void
  /** Reusable part highlight + shockwave for future live input. */
  pulsePart: (partId: string) => boolean
}

const MotionContext = createContext<MotionContextValue | null>(null)

export function useMotion(): MotionContextValue {
  const value = useContext(MotionContext)
  if (!value) throw new Error('useMotion must be used inside MotionProvider')
  return value
}

const REDUCED_QUERY = '(prefers-reduced-motion: reduce)'

export function MotionProvider({ children }: { children: ReactNode }) {
  const [engine] = useState(() => new EffectsLayer())
  const [reducedMotion, setReducedMotion] = useState(
    () => typeof window !== 'undefined' && window.matchMedia(REDUCED_QUERY).matches
  )
  const [bootToken, setBootToken] = useState(0)
  const [tier, setTier] = useState<FxTier>(() => engine.getTier())

  useEffect(() => engine.subscribeTier(setTier), [engine])

  const replayBoot = useCallback(() => setBootToken((token) => token + 1), [])

  const pulsePart = useCallback(
    (partId: string): boolean => {
      const root = document.querySelector<HTMLElement>('.app')
      if (!root) return false
      return playPartPulse({ root, partId, fx: engine, reduced: reducedMotion })
    },
    [engine, reducedMotion]
  )

  useEffect(() => {
    engine.setReduced(reducedMotion)
  }, [engine, reducedMotion])

  useEffect(() => {
    const query = window.matchMedia(REDUCED_QUERY)
    const onChange = (): void => setReducedMotion(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    const apply = (): void => {
      const hidden = document.hidden
      engine.setPaused(hidden)

      // GSAP keeps its own ticker; pause every timeline with the window.
      if (hidden) gsap.globalTimeline.pause()
      else gsap.globalTimeline.resume()
    }

    document.addEventListener('visibilitychange', apply)
    apply()

    return () => document.removeEventListener('visibilitychange', apply)
  }, [engine])

  useEffect(() => {
    if (!import.meta.env.DEV) return

    const onKey = (event: KeyboardEvent): void => {
      if (event.ctrlKey && event.shiftKey && event.code === 'KeyB') {
        event.preventDefault()
        replayBoot()
      }
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [replayBoot])

  const value = useMemo(
    () => ({ fx: engine, reducedMotion, tier, bootToken, replayBoot, pulsePart }),
    [engine, reducedMotion, tier, bootToken, replayBoot, pulsePart]
  )

  return (
    <MotionContext.Provider value={value}>
      {children}
      <FxCanvas engine={engine} />
      {import.meta.env.DEV && (
        <DevFxBadge engine={engine} onReplay={replayBoot} onPulsePart={pulsePart} />
      )}
    </MotionContext.Provider>
  )
}

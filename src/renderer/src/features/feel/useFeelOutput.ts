import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  RUMBLE_MAX_MS,
  RUMBLE_PATTERNS,
  type RumblePatternId,
  type TriggerEffectMode,
  type TriggerResetSide,
  type TriggerSide,
  type TriggerSetParams
} from '../../../../shared/output'
import {
  MODE_DEFAULTS,
  buildTriggerParams,
  describeTriggerParams,
  type FieldKey,
  type FieldValues
} from './triggerConfig'

export interface SentReadout {
  mode: TriggerEffectMode
  text: string
  failed?: string
}

export interface HapticStatus {
  text: string
  playing: string
}

export interface HapticValues {
  left: number
  right: number
  durationMs: number
}

export interface FeelOutput {
  connected: boolean
  modes: Record<TriggerSide, TriggerEffectMode>
  sent: Record<TriggerSide, SentReadout | null>
  setMode: (side: TriggerSide, mode: TriggerEffectMode) => void
  /** Slider input: writes straight to the ref, never sends. */
  writeValue: (side: TriggerSide, key: FieldKey, value: number) => void
  apply: (side: TriggerSide) => void
  reset: (side: TriggerSide) => void
  resetBoth: () => void
  stopAll: () => void
  /** Bumped when a preset fills the controls so sliders sync from the refs. */
  syncRev: number
  readValues: (side: TriggerSide) => FieldValues
  /** Fills modes and slider refs only; never sends and leaves sent untouched. */
  loadPreset: (left: { mode: TriggerEffectMode; values: FieldValues }, right: { mode: TriggerEffectMode; values: FieldValues }) => void
  /** Rumble status shown only after ok: true; cleared on timeout or any stop path. */
  haptics: HapticStatus | null
  hapticError: string | null
  writeHapticIntensity: (side: TriggerSide, value: number) => void
  setHapticDuration: (durationMs: number) => void
  readHaptics: () => HapticValues
  /** Bumped when a rumble preset fills the haptics controls. */
  hapticSyncRev: number
  /** Fills haptic refs only; never plays and leaves triggers/sent untouched. */
  loadHaptics: (values: HapticValues) => void
  playRumble: () => void
  playPattern: (patternId: RumblePatternId) => void
  /** Stops rumble only (rumbleStop); triggers and lightbar untouched. */
  stopRumble: () => void
}

const EMPTY_SENT: Record<TriggerSide, SentReadout | null> = { left: null, right: null }
const DEFAULT_HAPTIC: HapticValues = { left: 0.5, right: 0.5, durationMs: 1000 }

function clampHapticUnit(value: number): number {
  return Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0
}

/**
 * Feel output state. Sliders live in refs; Apply sends one intent per click.
 * A generation counter makes every Apply result stale after Reset, Reset both,
 * Stop all, blur, hide, disconnect or unmount, so a late result never brings
 * the "sent" readout back.
 */
export function useFeelOutput(connected: boolean): FeelOutput {
  const [modes, setModes] = useState<Record<TriggerSide, TriggerEffectMode>>({
    left: 'off',
    right: 'off'
  })
  const [sent, setSent] = useState<Record<TriggerSide, SentReadout | null>>(EMPTY_SENT)
  const [syncRev, setSyncRev] = useState(0)
  const [haptics, setHaptics] = useState<HapticStatus | null>(null)
  const [hapticError, setHapticError] = useState<string | null>(null)
  const [hapticSyncRev, setHapticSyncRev] = useState(0)
  const hapticRef = useRef<HapticValues>({ ...DEFAULT_HAPTIC })
  const hapticGenRef = useRef(0)
  const hapticTimerRef = useRef(0)

  const valuesRef = useRef<Record<TriggerSide, FieldValues>>({
    left: { ...MODE_DEFAULTS.off },
    right: { ...MODE_DEFAULTS.off }
  })
  const modesRef = useRef(modes)
  modesRef.current = modes
  // Per-side Apply tokens: a Reset on one side must not drop the other
  // side's in-flight Apply. Stop all, blur, hide, disconnect and unmount
  // invalidate both.
  const genRef = useRef<Record<TriggerSide, number>>({ left: 0, right: 0 })
  const mountedRef = useRef(true)

  const invalidate = useCallback((side?: TriggerSide): void => {
    if (side) {
      genRef.current = { ...genRef.current, [side]: genRef.current[side] + 1 }
    } else {
      genRef.current = {
        left: genRef.current.left + 1,
        right: genRef.current.right + 1
      }
    }
  }, [])

  const clearSent = useCallback((side?: TriggerSide): void => {
    setSent((prev) => {
      if (side) return prev[side] === null ? prev : { ...prev, [side]: null }
      return prev.left === null && prev.right === null ? prev : EMPTY_SENT
    })
  }, [])

  const outputApi = useCallback(() => window.senseDeck?.output, [])

  const clearHaptic = useCallback((): void => {
    hapticGenRef.current += 1
    if (hapticTimerRef.current !== 0) {
      window.clearTimeout(hapticTimerRef.current)
      hapticTimerRef.current = 0
    }
    setHaptics(null)
    setHapticError(null)
  }, [])

  // Leaving the Feel page resets both triggers and rumble; late results stale.
  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      invalidate()
      hapticGenRef.current += 1
      if (hapticTimerRef.current !== 0) {
        window.clearTimeout(hapticTimerRef.current)
        hapticTimerRef.current = 0
      }
      void outputApi()?.stopAll()
    }
  }, [invalidate, outputApi])

  // Blur and hidden window: main already stopAll; clear the readouts and any
  // in-flight result so the UI cannot claim an effect is live.
  useEffect(() => {
    const onBlur = (): void => {
      invalidate()
      clearSent()
      clearHaptic()
    }
    const onVisibility = (): void => {
      if (document.hidden) {
        invalidate()
        clearSent()
        clearHaptic()
      }
    }
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [invalidate, clearSent, clearHaptic])

  // Disconnect: main resets both triggers and rumble; clear readouts and any
  // in-flight result.
  useEffect(() => {
    if (connected) return
    invalidate()
    clearSent()
    clearHaptic()
  }, [connected, invalidate, clearSent, clearHaptic])

  const setMode = useCallback((side: TriggerSide, mode: TriggerEffectMode): void => {
    valuesRef.current[side] = { ...MODE_DEFAULTS[mode] }
    setModes((prev) => (prev[side] === mode ? prev : { ...prev, [side]: mode }))
  }, [])

  const writeValue = useCallback((side: TriggerSide, key: FieldKey, value: number): void => {
    valuesRef.current[side] = { ...valuesRef.current[side], [key]: value }
  }, [])

  const apply = useCallback(
    (side: TriggerSide): void => {
      const api = outputApi()
      if (!api) return
      const mode = modesRef.current[side]
      const params: TriggerSetParams = {
        side,
        ...buildTriggerParams(mode, valuesRef.current[side])
      }
      const token = genRef.current[side] + 1
      genRef.current = { ...genRef.current, [side]: token }
      void api
        .triggerSet(params)
        .then((result) => {
          if (!mountedRef.current || token !== genRef.current[side]) return
          if (result.ok) {
            setSent((prev) => ({
              ...prev,
              [side]: { mode: params.effect, text: describeTriggerParams(params) }
            }))
          } else {
            setSent((prev) => ({
              ...prev,
              [side]: {
                mode: params.effect,
                text: 'Not applied',
                failed: result.reason ?? 'error'
              }
            }))
          }
        })
        .catch(() => {
          if (!mountedRef.current || token !== genRef.current[side]) return
          setSent((prev) => ({
            ...prev,
            [side]: { mode: params.effect, text: 'Not applied', failed: 'error' }
          }))
        })
    },
    [outputApi]
  )

  const reset = useCallback(
    (side: TriggerSide): void => {
      invalidate(side)
      clearSent(side)
      void outputApi()?.triggerReset({ side })
    },
    [invalidate, clearSent, outputApi]
  )

  const resetBoth = useCallback((): void => {
    invalidate()
    clearSent()
    void outputApi()?.triggerReset({ side: 'both' satisfies TriggerResetSide })
  }, [invalidate, clearSent, outputApi])

  const stopAll = useCallback((): void => {
    invalidate()
    clearSent()
    clearHaptic()
    void outputApi()?.stopAll()
  }, [invalidate, clearSent, clearHaptic, outputApi])

  const writeHapticIntensity = useCallback((side: TriggerSide, value: number): void => {
    hapticRef.current = { ...hapticRef.current, [side]: clampHapticUnit(value) }
  }, [])

  const setHapticDuration = useCallback((durationMs: number): void => {
    if (!Number.isFinite(durationMs)) return
    hapticRef.current = {
      ...hapticRef.current,
      durationMs: Math.min(RUMBLE_MAX_MS, Math.max(1, Math.round(durationMs)))
    }
  }, [])

  const readHaptics = useCallback((): HapticValues => ({ ...hapticRef.current }), [])

  const loadHaptics = useCallback((values: HapticValues): void => {
    hapticRef.current = {
      left: clampHapticUnit(values.left),
      right: clampHapticUnit(values.right),
      durationMs: Math.min(RUMBLE_MAX_MS, Math.max(1, Math.round(values.durationMs)))
    }
    setHapticSyncRev((rev) => rev + 1)
  }, [])

  const finishHapticSend = useCallback(
    (token: number, request: Promise<{ ok: boolean; reason?: string }>, text: string, playing: string, displayMs: number): void => {
      const fail = (reason: string): void => {
        if (!mountedRef.current || token !== hapticGenRef.current) return
        setHaptics(null)
        setHapticError(reason)
      }
      void request
        .then((result) => {
          if (!mountedRef.current || token !== hapticGenRef.current) return
          if (!result.ok) {
            fail(result.reason ?? 'error')
            return
          }
          setHapticError(null)
          setHaptics({ text, playing })
          hapticTimerRef.current = window.setTimeout(() => {
            hapticTimerRef.current = 0
            if (!mountedRef.current || token !== hapticGenRef.current) return
            setHaptics(null)
          }, displayMs)
        })
        .catch(() => fail('error'))
    },
    []
  )

  const playRumble = useCallback((): void => {
    const api = outputApi()
    if (!api) return
    const values = hapticRef.current
    const token = ++hapticGenRef.current
    if (hapticTimerRef.current !== 0) {
      window.clearTimeout(hapticTimerRef.current)
      hapticTimerRef.current = 0
    }
    const left = clampHapticUnit(values.left)
    const right = clampHapticUnit(values.right)
    const text = `L ${Math.round(left * 100)}% · R ${Math.round(right * 100)}% · ${values.durationMs} ms`
    finishHapticSend(
      token,
      api.rumble({ left, right, durationMs: values.durationMs }),
      text,
      `Rumble · ${text}`,
      values.durationMs
    )
  }, [outputApi, finishHapticSend])

  const playPattern = useCallback(
    (patternId: RumblePatternId): void => {
      const api = outputApi()
      if (!api) return
      const spec = RUMBLE_PATTERNS[patternId]
      const token = ++hapticGenRef.current
      if (hapticTimerRef.current !== 0) {
        window.clearTimeout(hapticTimerRef.current)
        hapticTimerRef.current = 0
      }
      finishHapticSend(
        token,
        api.rumblePattern({ patternId }),
        spec.label,
        `Pattern · ${spec.label}`,
        spec.totalMs
      )
    },
    [outputApi, finishHapticSend]
  )

  const stopRumble = useCallback((): void => {
    clearHaptic()
    void outputApi()?.rumbleStop()
  }, [clearHaptic, outputApi])

  const readValues = useCallback((side: TriggerSide): FieldValues => {
    return { ...valuesRef.current[side] }
  }, [])

  const loadPreset = useCallback(
    (
      left: { mode: TriggerEffectMode; values: FieldValues },
      right: { mode: TriggerEffectMode; values: FieldValues }
    ): void => {
      valuesRef.current = {
        left: { ...MODE_DEFAULTS[left.mode], ...left.values },
        right: { ...MODE_DEFAULTS[right.mode], ...right.values }
      }
      setModes({ left: left.mode, right: right.mode })
      setSyncRev((rev) => rev + 1)
    },
    []
  )

  return useMemo(
    () => ({
      connected,
      modes,
      sent,
      setMode,
      writeValue,
      apply,
      reset,
      resetBoth,
      stopAll,
      syncRev,
      readValues,
      loadPreset,
      haptics,
      hapticError,
      writeHapticIntensity,
      setHapticDuration,
      readHaptics,
      hapticSyncRev,
      loadHaptics,
      playRumble,
      playPattern,
      stopRumble
    }),
    [
      connected,
      modes,
      sent,
      setMode,
      writeValue,
      apply,
      reset,
      resetBoth,
      stopAll,
      syncRev,
      readValues,
      loadPreset,
      haptics,
      hapticError,
      writeHapticIntensity,
      setHapticDuration,
      readHaptics,
      hapticSyncRev,
      loadHaptics,
      playRumble,
      playPattern,
      stopRumble
    ]
  )
}

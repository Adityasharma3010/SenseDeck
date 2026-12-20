import { memo, useEffect, useRef, useState } from 'react'
import type { TestStepResult, TestOutcome } from '../../../../shared/guidedTest'
import type { FullScanProgress, GuidedLiveView } from './guidedStepLogic'
import { LIGHTBAR_MAX_MS, RUMBLE_MAX_MS } from '../../../../shared/output'
import {
  BLUETOOTH_CHECK_ITEMS,
  describeBluetoothDisconnect,
  type BluetoothCheckItemId
} from './bluetoothCheck'
import { useMotion } from '../motion/MotionProvider'
import { recenterTilt } from '../input/useControllerTilt'
import {
  LIGHT_DEFAULT_DURATION_MS,
  LIGHT_DURATION_OPTIONS,
  LIGHT_PRESETS,
  RUMBLE_DEFAULT_DURATION_MS,
  RUMBLE_DURATION_OPTIONS,
  clampIntensity,
  clampRgbChannel,
  formatHexColour,
  parseHexColour,
  type LightChecks,
  type MotorCheck,
  type RumbleTarget
} from './outputTests'
import { RulesInfo } from './RulesInfo'

const OUTCOME_LABEL: Record<TestOutcome, string> = {
  pass: 'Pass',
  check: 'Check',
  fail: 'Fail',
  skipped: 'Skipped',
  'unavailable-bluetooth': 'Not available over Bluetooth'
}

export const ManualOutputControls = memo(function ManualOutputControls({
  live,
  recordedResult,
  canRecord,
  connected,
  infoOpen,
  onToggleInfo,
  onSendRumble,
  onSetRumbleCheck,
  onSendLightbar,
  onSetLightCheck,
  onRestoreBlue,
  onStopOutput,
  onToggleBluetooth,
  onRecord,
  onSkip,
  onRedo,
  onClose,
  onSummary,
  fullScan,
  onPauseScan,
  onResumeScan,
  onStopScan,
  showBluetoothChecklist = true
}: {
  live: GuidedLiveView | null
  recordedResult: TestStepResult | undefined
  canRecord: boolean
  connected: boolean
  infoOpen: boolean
  onToggleInfo: () => void
  onSendRumble: (target: RumbleTarget, left: number, right: number, durationMs: number) => void
  onSetRumbleCheck: (side: 'left' | 'right', check: MotorCheck) => void
  onSendLightbar: (r: number, g: number, b: number, durationMs: number) => void
  onSetLightCheck: (key: keyof LightChecks, value: boolean) => void
  onRestoreBlue: () => void
  onStopOutput: () => void
  onToggleBluetooth: (itemId: BluetoothCheckItemId) => void
  onRecord: () => void
  onSkip: () => void
  onRedo: () => void
  onClose: () => void
  onSummary: () => void
  fullScan?: FullScanProgress | null
  onPauseScan?: () => void
  onResumeScan?: () => void
  onStopScan?: () => void
  /** Bluetooth check: show the manual checklist (default shown). */
  showBluetoothChecklist?: boolean
}) {
  const stepId = live?.stepId ?? null
  const phase = live?.phase ?? 'idle'
  if (!live) {
    return (
      <section className="manual-controls is-idle" aria-label="Test controls">
        <div className="manual-controls-actions">
          <div className="scan-actions">
            <button type="button" className="scan-action scan-action--small" onClick={onSummary}>
              Summary
            </button>
            <button
              type="button"
              className="scan-action scan-action--small"
              data-selected={infoOpen ? 'true' : 'false'}
              onClick={onToggleInfo}
            >
              Info
            </button>
          </div>
          {infoOpen && (
            <p className="drift-note">Select a system to scan to see its rules.</p>
          )}
        </div>
      </section>
    )
  }
  return (
    <section className="manual-controls" aria-label="Test controls">
      <div className="manual-groups">
        {live && stepId === 'rumble' && live.outputs && (
          <RumblePanel
            live={live}
            onSend={onSendRumble}
            onCheck={onSetRumbleCheck}
            onStop={onStopOutput}
          />
        )}
        {live && stepId === 'lights' && live.outputs && (
          <LightsPanel
            live={live}
            onSend={onSendLightbar}
            onCheck={onSetLightCheck}
            onRestoreBlue={onRestoreBlue}
          />
        )}
        {live && stepId === 'bluetooth-check' && live.bluetooth && (
          <BluetoothChecks
            live={live}
            showChecklist={showBluetoothChecklist}
            onToggle={onToggleBluetooth}
          />
        )}
      <div className="manual-controls-actions">
        <div className="scan-actions">
          {fullScan && fullScan.active && (
            <>
              {fullScan.paused ? (
                <button
                  type="button"
                  className="scan-action scan-action--primary"
                  onClick={onResumeScan}
                >
                  Resume
                </button>
              ) : (
                <button type="button" className="scan-action" onClick={onPauseScan}>
                  Pause
                </button>
              )}
              <button type="button" className="scan-action" onClick={onStopScan}>
                Stop scan
              </button>
            </>
          )}
          <button
            type="button"
            className="scan-action scan-action--primary"
            disabled={!canRecord || (!connected && live?.stepId !== 'bluetooth-check')}
            onClick={onRecord}
          >
            Record
          </button>
          <button
            type="button"
            className="scan-action"
            disabled={!live || phase === 'recorded'}
            onClick={onSkip}
          >
            Skip
          </button>
          <button
            type="button"
            className="scan-action"
            disabled={!live || !connected}
            onClick={onRedo}
          >
            Redo
          </button>
          <button
            type="button"
            className="scan-action"
            disabled={!live}
            onClick={onClose}
          >
            Close
          </button>
          <button
            type="button"
            className="scan-action"
            data-selected={infoOpen ? 'true' : 'false'}
            onClick={onToggleInfo}
          >
            Info
          </button>
        </div>
        {fullScan && fullScan.paused && (
          <p className="scan-paused-note">Full scan paused — Resume to continue</p>
        )}
        {live && recordedResult && phase === 'recorded' && (
          <p className="scan-recorded">
            Recorded:{' '}
            <strong data-outcome={recordedResult.outcome}>
              {OUTCOME_LABEL[recordedResult.outcome]}
            </strong>
            {recordedResult.interrupted ? ' · interrupted' : ''}
          </p>
        )}
      </div>
      </div>
      {live && infoOpen && (
        <div className="rules-drawer">
          <RulesInfo live={live} open={infoOpen} />
        </div>
      )}
    </section>
  )
})

function BluetoothChecks({
  live,
  showChecklist,
  onToggle
}: {
  live: GuidedLiveView
  showChecklist: boolean
  onToggle: (itemId: BluetoothCheckItemId) => void
}) {
  const bluetooth = live.bluetooth
  const { fx } = useMotion()
  const [fxReadout, setFxReadout] = useState<{ fps: number; tier: number }>(() => {
    const stats = fx.getStats()
    return { fps: stats.fps, tier: stats.tier }
  })

  // Same source as the dev pill: EffectsLayer.getStats(), polled at its rate.
  useEffect(() => {
    const read = (): void => {
      const stats = fx.getStats()
      setFxReadout((prev) =>
        prev.fps === stats.fps && prev.tier === stats.tier
          ? prev
          : { fps: stats.fps, tier: stats.tier }
      )
    }
    read()
    const id = window.setInterval(read, 500)
    return () => window.clearInterval(id)
  }, [fx])

  if (!bluetooth) return null
  const locked = live.phase === 'recorded'
  const tilt = bluetooth.tilt
  const disconnect = bluetooth.disconnect

  return (
    <div className="manual-group manual-group--checks manual-group--bt-checks">
      <span className="manual-group-label">Checks</span>
      <div className="check-list">
        {showChecklist &&
          BLUETOOTH_CHECK_ITEMS.map((item) => {
            const checked = Boolean(bluetooth.items[item.id])
            const suggested = item.id === 'disconnect-clears' && disconnect.suggested
            return (
              <div key={item.id} className="check-row">
                <label
                  className="check-item"
                  data-checked={checked}
                  data-suggested={suggested ? 'true' : 'false'}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    disabled={locked}
                    onChange={() => onToggle(item.id)}
                  />
                  <span>{item.label}</span>
                  {suggested && !checked && <em className="check-suggested">Suggested</em>}
                </label>
                {item.id === 'tilt-recenter' && (
                  <button
                    type="button"
                    className="scan-action scan-action--small"
                    disabled={locked || !tilt.available}
                    onClick={() => recenterTilt(tilt.pitch, tilt.roll)}
                  >
                    Recenter
                  </button>
                )}
                {item.id === 'fps-tier1' && (
                  <span className="check-live-fps">
                    {fxReadout.fps} fps · tier {fxReadout.tier}
                  </span>
                )}
              </div>
            )
          })}
      </div>
      <p
        className="bt-disconnect-status"
        data-observed={disconnect.observed ? 'true' : 'false'}
      >
        {describeBluetoothDisconnect(disconnect)}
      </p>
    </div>
  )
}

function RumblePanel({
  live,
  onSend,
  onCheck,
  onStop
}: {
  live: GuidedLiveView
  onSend: (target: RumbleTarget, left: number, right: number, durationMs: number) => void
  onCheck: (side: 'left' | 'right', check: MotorCheck) => void
  onStop: () => void
}) {
  const outputs = live.outputs
  const rumble = outputs?.rumble
  const leftRef = useRef<HTMLInputElement>(null)
  const rightRef = useRef<HTMLInputElement>(null)
  const leftPctRef = useRef<HTMLSpanElement>(null)
  const rightPctRef = useRef<HTMLSpanElement>(null)
  const valuesRef = useRef({ left: 0.5, right: 0.5 })
  const lastPctRef = useRef({ left: -1, right: -1 })
  const lastFlushRef = useRef(0)
  const dirtyRef = useRef(false)

  // Slider values live in refs; readouts update on release or at most ~10 Hz.
  const flush = (force: boolean): void => {
    const now = Date.now()
    if (!force && now - lastFlushRef.current < 100) return
    lastFlushRef.current = now
    dirtyRef.current = false
    const l = Math.round(valuesRef.current.left * 100)
    const r = Math.round(valuesRef.current.right * 100)
    if (lastPctRef.current.left !== l && leftPctRef.current) {
      leftPctRef.current.textContent = `${l}%`
    }
    if (lastPctRef.current.right !== r && rightPctRef.current) {
      rightPctRef.current.textContent = `${r}%`
    }
    lastPctRef.current = { left: l, right: r }
  }
  useEffect(() => {
    const id = window.setInterval(() => {
      if (dirtyRef.current) flush(true)
    }, 100)
    return () => window.clearInterval(id)
  }, [])
  const readSlider = (side: 'left' | 'right', input: HTMLInputElement): void => {
    const value = clampIntensity(Number(input.value) / 100)
    valuesRef.current[side] = value
    dirtyRef.current = true
    flush(false)
  }

  if (!outputs || !rumble) return null
  const locked = live.phase === 'recorded'
  const disabled = locked || live.interrupted
  const durationRef = useRef(RUMBLE_DEFAULT_DURATION_MS)

  return (
    <div className="output-panel manual-panel">
      {outputs.bluetoothNote && (
        <p className="output-note">
          Output over Bluetooth is slower and hardware-unverified. Not a failure.
        </p>
      )}
      <div className="manual-group manual-group--controls">
      <span className="manual-group-label">Controls</span>
      <div className="manual-row">
        <label className="manual-slider">
          <span>Left motor</span>
          <input
            ref={leftRef}
            type="range"
            min={0}
            max={100}
            step={1}
            defaultValue={50}
            disabled={disabled}
            onChange={(event) => readSlider('left', event.currentTarget)}
            onPointerUp={() => flush(true)}
            onKeyUp={() => flush(true)}
            onBlur={() => flush(true)}
          />
          <span ref={leftPctRef} className="manual-pct">50%</span>
        </label>
        <label className="manual-slider">
          <span>Right motor</span>
          <input
            ref={rightRef}
            type="range"
            min={0}
            max={100}
            step={1}
            defaultValue={50}
            disabled={disabled}
            onChange={(event) => readSlider('right', event.currentTarget)}
            onPointerUp={() => flush(true)}
            onKeyUp={() => flush(true)}
            onBlur={() => flush(true)}
          />
          <span ref={rightPctRef} className="manual-pct">50%</span>
        </label>
      </div>
      <div className="manual-row">
        <label className="manual-field">
          <span>Duration</span>
          <select
            defaultValue={RUMBLE_DEFAULT_DURATION_MS}
            disabled={disabled}
            onChange={(event) => {
              durationRef.current = Number(event.currentTarget.value)
            }}
          >
            {RUMBLE_DURATION_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {ms} ms
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="confirm-row">
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={disabled}
          onClick={() => onSend('left', valuesRef.current.left, valuesRef.current.right, durationRef.current)}
        >
          Send left only
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={disabled}
          onClick={() => onSend('right', valuesRef.current.left, valuesRef.current.right, durationRef.current)}
        >
          Send right only
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={disabled}
          onClick={() => onSend('both', valuesRef.current.left, valuesRef.current.right, durationRef.current)}
        >
          Send both
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={locked}
          onClick={onStop}
        >
          Stop
        </button>
      </div>
      {outputs.errorReason && (
        <span className="output-error">Send failed: {outputs.errorReason}</span>
      )}
      </div>
      <div className="manual-group manual-group--checks">
      <span className="manual-group-label">Checks</span>
      <div className="manual-checks">
        {(['left', 'right'] as const).map((side) => (
          <div key={side} className="manual-check-row">
            <label className="check-item">
              <input
                type="checkbox"
                checked={rumble.checks[side] === 'felt'}
                disabled={locked}
                onChange={(event) =>
                  onCheck(side, event.currentTarget.checked ? 'felt' : 'not-felt')
                }
              />
              <span>{side === 'left' ? 'Left motor felt' : 'Right motor felt'}</span>
            </label>
            <button
              type="button"
              className="scan-action scan-action--small"
              data-selected={rumble.checks[side] === 'not-felt' ? 'true' : 'false'}
              disabled={locked}
              onClick={() => onCheck(side, 'not-felt')}
            >
              Not felt
            </button>
            <button
              type="button"
              className="scan-action scan-action--small"
              data-selected={rumble.checks[side] === 'unsure' ? 'true' : 'false'}
              disabled={locked}
              onClick={() => onCheck(side, rumble.checks[side] === 'unsure' ? 'not-felt' : 'unsure')}
            >
              Unsure
            </button>
          </div>
        ))}
      </div>
      </div>
    </div>
  )
}

function LightsPanel({
  live,
  onSend,
  onCheck,
  onRestoreBlue
}: {
  live: GuidedLiveView
  onSend: (r: number, g: number, b: number, durationMs: number) => void
  onCheck: (key: keyof LightChecks, value: boolean) => void
  onRestoreBlue: () => void
}) {
  const outputs = live.outputs
  const light = outputs?.light
  const rgbRef = useRef({ r: 255, g: 0, b: 0 })
  const hexRef = useRef<HTMLInputElement>(null)
  const swatchRef = useRef<HTMLSpanElement>(null)
  const durationRef = useRef(LIGHT_DEFAULT_DURATION_MS)
  const lastPctRef = useRef({ r: -1, g: -1, b: -1 })
  const dirtyRef = useRef(false)
  const lastFlushRef = useRef(0)

  const applyRgb = (r: number, g: number, b: number, force: boolean): void => {
    rgbRef.current = { r: clampRgbChannel(r), g: clampRgbChannel(g), b: clampRgbChannel(b) }
    const now = Date.now()
    if (!force && now - lastFlushRef.current < 100) return
    lastFlushRef.current = now
    dirtyRef.current = false
    const c = rgbRef.current
    if (swatchRef.current) {
      swatchRef.current.style.background = `rgb(${c.r}, ${c.g}, ${c.b})`
    }
    if (hexRef.current && document.activeElement !== hexRef.current) {
      hexRef.current.value = formatHexColour(c.r, c.g, c.b)
    }
    lastPctRef.current = { r: c.r, g: c.g, b: c.b }
  }
  useEffect(() => {
    const id = window.setInterval(() => {
      if (dirtyRef.current) applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)
    }, 100)
    return () => window.clearInterval(id)
  }, [])

  if (!outputs || !light) return null
  const locked = live.phase === 'recorded'
  const disabled = locked || live.interrupted

  return (
    <div className="output-panel manual-panel">
      {outputs.bluetoothNote && (
        <p className="output-note">
          Output over Bluetooth is slower and hardware-unverified. Not a failure.
        </p>
      )}
      <div className="manual-group manual-group--controls light-controls">
      <span className="manual-group-label">Controls</span>
      <div className="light-controls-body">
      <div className="light-controls-main">
      <div className="manual-row">
        <span ref={swatchRef} className="manual-swatch" style={{ background: 'rgb(255, 0, 0)' }} />
        <label className="manual-field">
          <span>Hex</span>
          <input
            ref={hexRef}
            type="text"
            defaultValue="#ff0000"
            maxLength={7}
            disabled={disabled}
            onChange={(event) => {
              const parsed = parseHexColour(event.currentTarget.value)
              if (parsed) {
                rgbRef.current = parsed
                if (swatchRef.current) {
                  swatchRef.current.style.background = `rgb(${parsed.r}, ${parsed.g}, ${parsed.b})`
                }
              }
            }}
          />
        </label>
        <label className="manual-field">
          <span>Duration</span>
          <select
            defaultValue={LIGHT_DEFAULT_DURATION_MS}
            disabled={disabled}
            onChange={(event) => {
              durationRef.current = Number(event.currentTarget.value)
            }}
          >
            {LIGHT_DURATION_OPTIONS.map((ms) => (
              <option key={ms} value={ms}>
                {ms} ms
              </option>
            ))}
          </select>
        </label>
      </div>
      {(['r', 'g', 'b'] as const).map((channel) => (
        <label key={channel} className="manual-slider">
          <span>{channel.toUpperCase()}</span>
          <input
            type="range"
            min={0}
            max={255}
            step={1}
            defaultValue={channel === 'r' ? 255 : 0}
            disabled={disabled}
            onChange={(event) => {
              const v = Number(event.currentTarget.value)
              const c = rgbRef.current
              applyRgb(
                channel === 'r' ? v : c.r,
                channel === 'g' ? v : c.g,
                channel === 'b' ? v : c.b,
                false
              )
              dirtyRef.current = true
            }}
            onPointerUp={() => applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)}
            onKeyUp={() => applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)}
            onBlur={() => applyRgb(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, true)}
          />
        </label>
      ))}
      </div>
      <div className="light-controls-side">
      <div className="preset-swatches">
        {LIGHT_PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className="preset-swatch"
            aria-label={preset.label}
            title={preset.label}
            disabled={disabled}
            style={{ background: `rgb(${preset.rgb.r}, ${preset.rgb.g}, ${preset.rgb.b})` }}
            onClick={() => applyRgb(preset.rgb.r, preset.rgb.g, preset.rgb.b, true)}
          />
        ))}
      </div>
      <div className="confirm-row">
        <button
          type="button"
          className="scan-action scan-action--primary scan-action--small"
          disabled={disabled}
          onClick={() =>
            onSend(rgbRef.current.r, rgbRef.current.g, rgbRef.current.b, durationRef.current)
          }
        >
          Send
        </button>
        <button
          type="button"
          className="scan-action scan-action--small"
          disabled={locked}
          onClick={onRestoreBlue}
        >
          Restore blue
        </button>
      </div>
      {outputs.errorReason && (
        <span className="output-error">Send failed: {outputs.errorReason}</span>
      )}
      </div>
      </div>
      </div>
      <div className="manual-group manual-group--checks">
      <span className="manual-group-label">Checks</span>
      <div className="manual-checks">
        <div className="manual-check-row">
          <label className="check-item">
            <input
              type="checkbox"
              checked={light.checks.colourMatched === true}
              disabled={locked}
              onChange={(event) => onCheck('colourMatched', event.currentTarget.checked)}
            />
            <span>Colour matched what I sent</span>
          </label>
          <button
            type="button"
            className="scan-action scan-action--small"
            data-selected={light.checks.colourMatched === false ? 'true' : 'false'}
            disabled={locked}
            onClick={() => onCheck('colourMatched', false)}
          >
            Not matched
          </button>
        </div>
        <div className="manual-check-row">
          <label className="check-item">
            <input
              type="checkbox"
              checked={light.checks.restoredBlue === true}
              disabled={locked}
              onChange={(event) => onCheck('restoredBlue', event.currentTarget.checked)}
            />
            <span>Restored to blue</span>
          </label>
          <button
            type="button"
            className="scan-action scan-action--small"
            data-selected={light.checks.restoredBlue === false ? 'true' : 'false'}
            disabled={locked}
            onClick={() => onCheck('restoredBlue', false)}
          >
            Not restored
          </button>
        </div>
      </div>
      </div>
    </div>
  )
}

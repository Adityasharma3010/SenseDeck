import {
  GYRO_THRESHOLDS,
  STICK_DRIFT_THRESHOLDS,
  STICK_RANGE_THRESHOLDS,
  TILT_RANGE_THRESHOLDS,
  TOUCHPAD_SPAN_THRESHOLDS,
  TRIGGER_RANGE_THRESHOLDS
} from '../../../../shared/guidedTest'
import { LIGHTBAR_MAX_MS, RUMBLE_MAX_MS } from '../../../../shared/output'
import { BUTTON_DEFINITIONS } from './measurements'
import type { GuidedLiveView, MeasuredStepId } from './guidedStepLogic'
import { BLUETOOTH_CHECK_ITEMS } from './bluetoothCheck'

export const STEP_COPY: Record<MeasuredStepId, { title: string; hint: string }> = {
  buttons: {
    title: 'Buttons',
    hint: 'Press and release each button shown. Mute is not available over Bluetooth in limited 0x01 mode.'
  },
  'stick-range': {
    title: 'Stick range',
    hint: 'Push each stick fully up, down, left and right. Each direction is checked separately using raw stick axes.'
  },
  'stick-drift': {
    title: 'Stick drift',
    hint: 'Leave both sticks untouched at rest for 2 s. Sampling restarts if either stick moves.'
  },
  triggers: {
    title: 'Trigger range',
    hint: 'Pull L2 fully to the stop, then release it completely. Repeat for R2.'
  },
  touchpad: {
    title: 'Touchpad',
    hint: 'Touch and slide across the touchpad surface horizontally and vertically.'
  },
  gyro: {
    title: 'Gyro & tilt',
    hint: 'Tilt and twist the controller so every gyro axis and both tilt directions respond.'
  },
  rumble: {
    title: 'Rumble',
    hint: 'Set each motor, choose a duration and send. Tick what you felt, then Record.'
  },
  lights: {
    title: 'Lightbar',
    hint: 'Pick a colour and duration, send, then Restore blue. Tick what you saw, then Record.'
  },
  'bluetooth-check': {
    title: 'Bluetooth check',
    hint: 'Observe which inputs stream over Bluetooth, then tick each manual check you verified.'
  }
}

export function RulesInfo({ live, open }: { live: GuidedLiveView; open: boolean }) {
  if (!open) return null
  return (
    <div className="rules-info">
      <p className="step-hint">{STEP_COPY[live.stepId].hint}</p>
      <dl className="step-rules">
        {live.stepId === 'stick-range' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>≥ {STICK_RANGE_THRESHOLDS.pass.minAxis.toFixed(2)} each direction</dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>≥ {STICK_RANGE_THRESHOLDS.check.minAxis.toFixed(2)} each direction</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>&lt; {STICK_RANGE_THRESHOLDS.check.minAxis.toFixed(2)} in any direction</dd>
            </div>
          </>
        )}
        {live.stepId === 'stick-drift' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>≤ {STICK_DRIFT_THRESHOLDS.pass.maxMagnitude.toFixed(2)} radial max</dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>≤ {STICK_DRIFT_THRESHOLDS.check.maxMagnitude.toFixed(2)} radial max</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>&gt; {STICK_DRIFT_THRESHOLDS.check.maxMagnitude.toFixed(2)} radial max</dd>
            </div>
          </>
        )}
        {live.stepId === 'buttons' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>All {live.buttons?.required ?? BUTTON_DEFINITIONS.length} required controls pressed and released</dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>Some controls seen, not all</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>No required control seen</dd>
            </div>
          </>
        )}
        {live.stepId === 'triggers' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>
                Peak ≥ {TRIGGER_RANGE_THRESHOLDS.pass.peakMin.toFixed(2)} and end ≤{' '}
                {TRIGGER_RANGE_THRESHOLDS.pass.endMax.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>
                Peak ≥ {TRIGGER_RANGE_THRESHOLDS.check.peakMin.toFixed(2)} and end ≤{' '}
                {TRIGGER_RANGE_THRESHOLDS.check.endMax.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>Below Check on either trigger</dd>
            </div>
          </>
        )}
        {live.stepId === 'touchpad' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>
                X span ≥ {TOUCHPAD_SPAN_THRESHOLDS.pass.xSpanMin.toFixed(2)} and Y span ≥{' '}
                {TOUCHPAD_SPAN_THRESHOLDS.pass.ySpanMin.toFixed(2)}
              </dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>Any contact below pass span</dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>No contact</dd>
            </div>
          </>
        )}
        {live.stepId === 'gyro' && (
          <>
            <div>
              <dt>Pass</dt>
              <dd>
                Every gyro axis ≥ {GYRO_THRESHOLDS.pass.axisPeakMin.toFixed(2)} and both tilt
                ranges ≥ {TILT_RANGE_THRESHOLDS.pass.rangeMin.toFixed(2)} rad
              </dd>
            </div>
            <div>
              <dt>Check</dt>
              <dd>
                Every gyro axis ≥ {GYRO_THRESHOLDS.check.axisPeakMin.toFixed(2)} and both tilt
                ranges ≥ {TILT_RANGE_THRESHOLDS.check.rangeMin.toFixed(2)} rad
              </dd>
            </div>
            <div>
              <dt>Fail</dt>
              <dd>Any axis or tilt below Check, or no motion data</dd>
            </div>
          </>
        )}
      </dl>

      {live.stepId === 'rumble' && (
        <dl className="step-rules">
          <div>
            <dt>Manual</dt>
            <dd>Left / right 0–100%, duration up to {RUMBLE_MAX_MS} ms; Stop always available</dd>
          </div>
          <div>
            <dt>Pass</dt>
            <dd>Both motors felt</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>One motor felt, or unsure</dd>
          </div>
          <div>
            <dt>Fail</dt>
            <dd>Neither felt, or send failed</dd>
          </div>
        </dl>
      )}
      {live.stepId === 'lights' && (
        <dl className="step-rules">
          <div>
            <dt>Manual</dt>
            <dd>RGB colour, duration up to {LIGHTBAR_MAX_MS} ms; Restore blue always available</dd>
          </div>
          <div>
            <dt>Pass</dt>
            <dd>Colour matched and restored to blue</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>One confirmed, or unsure</dd>
          </div>
          <div>
            <dt>Fail</dt>
            <dd>Neither confirmed, or send failed</dd>
          </div>
        </dl>
      )}
      {live.stepId === 'bluetooth-check' && (
        <dl className="step-rules">
          <div>
            <dt>Pass</dt>
            <dd>All {BLUETOOTH_CHECK_ITEMS.length} manual checks ticked</dd>
          </div>
          <div>
            <dt>Check</dt>
            <dd>Some checks not ticked</dd>
          </div>
          <div>
            <dt>Skipped</dt>
            <dd>Not verified right now</dd>
          </div>
        </dl>
      )}

    </div>
  )
}

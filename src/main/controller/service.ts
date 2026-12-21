import type { BrowserWindow } from 'electron'
import { ChargeStatus, Dualsense, NodeHIDProvider, type Touch } from 'dualsense-ts'
import {
  CONTROLLER_CHANNELS,
  INITIAL_CONTROLLER_SNAPSHOT,
  type ControllerInputs,
  type ControllerSnapshot,
  type InputReportMode,
  type MotionInputs,
  type TouchPoint
} from '../../shared/controller'
import { buildControllerSnapshot, neutralInputs, neutralMotion, snapshotKey } from './snapshot'
import { ControllerOutputService } from './output'

const TICK_MS = 16
const HEARTBEAT_MS = 1000
const COLOR_POLL_MS = 1000
// A controller switched off over Bluetooth can stay enumerated and just go
// silent: no error, no disconnect event. Report recency is the only reliable
// signal. A healthy link streams hundreds of reports a second.
const LINK_STALE_MS = 5000
// One stray report (e.g. a final buffered packet at unplug) must not count as
// a link. Only adopt a connection after a continuous burst.
const REPORT_BURST_GAP_MS = 250
const CONNECT_CONFIRM_MS = 400
// The library re-flushes its battery buffer on a 1 s timer, independent of
// reports, so its "changes" are only real if a report arrived just before.
const REPORT_GRACE_MS = 500

/** Raw library axis value (-1..1), without deadzone; malformed input becomes 0. */
function readRawAxis(axis: { state?: number } | undefined): number {
  const value = axis?.state
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

export class ControllerService {
  private window: BrowserWindow | null = null
  private controller: Dualsense | null = null
  private timer: ReturnType<typeof setInterval> | null = null
  private readonly output: ControllerOutputService

  constructor() {
    this.output = new ControllerOutputService({
      getController: () => this.controller,
      isLinkLive: () => this.linkFresh()
    })
  }

  private connected = false
  private wireless = false
  private level: number | null = null
  private charge: number | null = null
  private batteryKnown = false
  private bodyColor: string | null = null
  private lastColorRead = 0
  private lastReportAt = 0
  private burstStartAt = 0
  private lastReleaseAt = 0
  // Read-only telemetry for the Bay panels. None of it feeds link, battery or
  // lightbar decisions; it only records what already happened.
  private connectedAt: number | null = null
  private reportCount = 0
  private rateWindowStart = 0
  private measuredReportRate: number | null = null
  private telemetryLevel: number | null = null
  private telemetryCharge: number | null = null
  private batteryChangedAt: number | null = null
  private fullAtLevel: number | null = null
  // Last colour the controller reported this session. Factory info is often
  // not re-read over Bluetooth, so a later session can report Unknown; reusing
  // this value keeps the fill correct. Session-only, single controller (Phase 1).
  private sessionColor: string | null = null

  private current: ControllerSnapshot = {
    ...INITIAL_CONTROLLER_SNAPSHOT,
    updatedAt: Date.now()
  }

  // Motion is heavier/noisier than buttons, so it is sampled on every second
  // 16 ms publish tick (30 Hz max) and cached between samples.
  private motionTick = 0
  private motionCache: MotionInputs | null = null

  private lastKey = ''
  private lastSent = 0
  private stopped = false

  attach(window: BrowserWindow): void {
    this.window = window

    window.on('show', this.forcePublish)
    window.on('restore', this.forcePublish)
    window.on('focus', this.forcePublish)

    this.start()
  }

  getSnapshot(): ControllerSnapshot {
    return { ...this.current, updatedAt: Date.now() }
  }

  getOutputService(): ControllerOutputService {
    return this.output
  }

  /** Safety stop for main-process window lifecycle events (blur/hide/minimize/close). */
  stopOutput(): void {
    this.output.stopAll()
  }

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.output.stopAll()
    this.controller?.dispose()
    this.controller = null
  }

  private start(): void {
    try {
      const controller = new Dualsense()
      this.controller = controller
      // Trust nothing until reports arrive: an enumerated handle that never
      // sends data must not show as connected. reconcileLink() adopts it.
      this.connected = false
      this.wireless = false
      this.lastReportAt = 0
      this.burstStartAt = 0
      this.motionTick = 0
      this.motionCache = null
      this.refresh()

      // A failed HID write is reported asynchronously; drop any rumble or
      // pulse pattern so no later pattern step can be queued.
      controller.hid.on('error', () => {
        this.output.handleRumbleWriteError()
      })

      // Every HID report proves the link is alive. Timestamp it here and use
      // recency (not the handle) to decide whether the controller still is.
      // Ignore the library's synthetic reset state (it calls onData with the
      // default state on disconnect), which is not a report.
      controller.hid.register(() => {
        if (!controller.hid.provider.connected) return
        this.reportCount += 1
        const now = Date.now()
        if (this.lastReportAt === 0 || now - this.lastReportAt > REPORT_BURST_GAP_MS) {
          this.burstStartAt = now
        }
        this.lastReportAt = now
      })

      controller.connection.on('change', ({ active }) => {
        // A live link is only adopted once reports actually arrive (see
        // reconcileLink): the library's "connected" fires on an enumerated
        // handle that may never send data.
        if (!active) {
          const wasConnected = this.connected
          this.connected = false
          this.wireless = false
          this.level = null
          this.charge = null
          this.batteryKnown = false
          this.bodyColor = null
          this.lastReportAt = 0
          this.burstStartAt = 0
          this.motionTick = 0
          this.motionCache = null
          if (wasConnected) {
            this.output.stopAll()
            console.log('[controller] disconnected')
          }
        }
        this.lastColorRead = 0
        this.refresh()
      })

      controller.battery.level.on('change', ({ state }) => {
        if (!this.linkFresh()) return
        this.level = state
        this.charge = controller.battery.status.state
        this.batteryKnown = true
        this.refresh()
      })

      controller.battery.status.on('change', ({ state }) => {
        if (!this.linkFresh()) return
        this.charge = state
        this.level = controller.battery.level.state
        this.batteryKnown = true
        this.refresh()
      })
    } catch (error) {
      console.error('[controller] failed to start Dualsense', error)
    }

    if (!this.timer) {
      this.timer = setInterval(() => this.publish(), TICK_MS)
    }
  }

  private refresh(): void {
    this.current = buildControllerSnapshot({
      connected: this.connected,
      wireless: this.wireless,
      level: this.level,
      charge: this.charge,
      batteryKnown: this.batteryKnown,
      bodyColor: this.bodyColor,
      connectedAt: this.connected ? this.connectedAt : null,
      lastReportAt: this.connected ? this.lastReportAt : null,
      reportRate: this.connected ? this.measuredReportRate : null,
      batteryChangedAt: this.connected ? this.batteryChangedAt : null,
      fullAtLevel: this.connected ? this.fullAtLevel : null,
      inputs: this.readInputs(false)
    })
  }

  /**
   * Reads the library's current input state. Called from the existing 16 ms
   * publisher tick; never changes link, battery or output state. Missing or
   * malformed touchpad/motion data yields neutral values instead of throwing.
   * Motion is only refreshed when sampleMotion is true (every second tick).
   */
  private readInputs(sampleMotion = false): ControllerInputs {
    const controller = this.controller
    if (!controller || !this.connected || !this.linkFresh()) {
      this.motionTick = 0
      this.motionCache = null
      return neutralInputs()
    }

    const readTouch = (touch: Touch | undefined): TouchPoint => {
      try {
        if (!touch || !touch.contact?.state) return { active: false, x: 0, y: 0 }
        const x = Number(touch.x?.state ?? 0)
        const y = Number(touch.y?.state ?? 0)
        if (!Number.isFinite(x) || !Number.isFinite(y)) return { active: false, x: 0, y: 0 }
        return { active: true, x, y }
      } catch {
        return { active: false, x: 0, y: 0 }
      }
    }

    try {
      // Use the library's radial deadzone and unit-circle clamp so diagonals
      // cannot exceed the ring and the visual matches the reported magnitude.
      const readStick = (analog: {
        vector: { direction: number; magnitude: number }
      }): { x: number; y: number } => {
        const { direction, magnitude } = analog.vector
        const mag = Number.isFinite(magnitude) ? Math.min(1, Math.max(0, magnitude)) : 0
        if (mag === 0 || !Number.isFinite(direction)) return { x: 0, y: 0 }
        return { x: Math.cos(direction) * mag, y: Math.sin(direction) * mag }
      }

      return {
        buttons: {
          cross: Boolean(controller.cross.state),
          circle: Boolean(controller.circle.state),
          square: Boolean(controller.square.state),
          triangle: Boolean(controller.triangle.state),
          dpadUp: Boolean(controller.dpad.up.state),
          dpadDown: Boolean(controller.dpad.down.state),
          dpadLeft: Boolean(controller.dpad.left.state),
          dpadRight: Boolean(controller.dpad.right.state),
          l1: Boolean(controller.left.bumper.state),
          r1: Boolean(controller.right.bumper.state),
          l3: Boolean(controller.left.analog.button.state),
          r3: Boolean(controller.right.analog.button.state),
          create: Boolean(controller.create.state),
          options: Boolean(controller.options.state),
          ps: Boolean(controller.ps.state),
          mute: Boolean(controller.mute.state),
          touchpad: Boolean(controller.touchpad?.button?.state)
        },
        triggers: {
          l2: Number(controller.left.trigger.pressure),
          r2: Number(controller.right.trigger.pressure)
        },
        sticks: {
          left: readStick(controller.left.analog),
          right: readStick(controller.right.analog)
        },
        rawSticks: {
          left: {
            x: readRawAxis(controller.left.analog?.x),
            y: readRawAxis(controller.left.analog?.y)
          },
          right: {
            x: readRawAxis(controller.right.analog?.x),
            y: readRawAxis(controller.right.analog?.y)
          }
        },
        reportMode: this.readReportMode(controller),
        touchpad: {
          points: [
            readTouch(controller.touchpad?.left),
            readTouch(controller.touchpad?.right)
          ]
        },
        motion: this.readMotionForTick(controller, sampleMotion)
      }
    } catch (error) {
      console.error('[controller] failed to read inputs', error)
      return neutralInputs()
    }
  }

  /**
   * USB always reports full. Bluetooth is `limited` only while the library is
   * receiving 0x01 reports; before the first report sets `provider.limited`,
   * the mode is unknown (null), never guessed.
   */
  private readReportMode(controller: Dualsense): InputReportMode | null {
    if (!this.wireless) return 'full'
    const limited = controller.hid.provider.limited
    if (limited === true) return 'limited'
    if (limited === false) return 'full'
    return null
  }

  private readMotionForTick(controller: Dualsense, sample: boolean): MotionInputs {
    if (!sample && this.motionCache) return this.motionCache
    const motion = this.readMotion(controller)
    this.motionCache = motion
    return motion
  }

  /** Factory-calibrated library values; unavailable instead of guessed when absent. */
  private readMotion(controller: Dualsense): MotionInputs {
    try {
      if (controller.hid.provider.limited === true) return neutralMotion()

      const finite = (value: unknown): number | null =>
        typeof value === 'number' && Number.isFinite(value) ? value : null
      const readAxis = (axis: { state?: number } | undefined): number | null =>
        finite(axis?.state)

      const gx = readAxis(controller.gyroscope?.x)
      const gy = readAxis(controller.gyroscope?.y)
      const gz = readAxis(controller.gyroscope?.z)
      const ax = readAxis(controller.accelerometer?.x)
      const ay = readAxis(controller.accelerometer?.y)
      const az = readAxis(controller.accelerometer?.z)

      const orientation = controller.orientation as
        | {
            pitch?: number
            yaw?: number
            roll?: number
            tiltPitch?: number
            tiltRoll?: number
          }
        | undefined
      const pitch = finite(orientation?.pitch)
      const yaw = finite(orientation?.yaw)
      const roll = finite(orientation?.roll)
      const tiltPitch = finite(orientation?.tiltPitch)
      const tiltRoll = finite(orientation?.tiltRoll)

      if (
        gx === null ||
        gy === null ||
        gz === null ||
        ax === null ||
        ay === null ||
        az === null ||
        pitch === null ||
        yaw === null ||
        roll === null ||
        tiltPitch === null ||
        tiltRoll === null
      ) {
        return neutralMotion()
      }

      return {
        available: true,
        gyro: { x: gx, y: gy, z: gz },
        accel: { x: ax, y: ay, z: az },
        orientation: { pitch, yaw, roll, tiltPitch, tiltRoll }
      }
    } catch {
      return neutralMotion()
    }
  }

  private forcePublish = (): void => {
    this.lastKey = ''
    this.publish()
  }

  private publish(): void {
    if (!this.window || this.window.isDestroyed()) return

    this.reconcileLink()

    // Project the library's current battery state every tick rather than
    // relying on change events alone: after a reconnect the library can keep
    // the previous value and emit no change, leaving the UI stuck on
    // "Reading battery…".
    this.syncBatteryFromController()
    this.syncBodyColor()
    this.trackTelemetry(Date.now())

    if (!this.window.isVisible() || this.window.isMinimized()) return

    // Sample motion on the first tick and every second tick after it (30 Hz max).
    this.motionTick = (this.motionTick + 1) % 2
    const sampleMotion = this.motionTick === 1

    const snapshot: ControllerSnapshot = {
      ...this.current,
      connectedAt: this.connected ? this.connectedAt : null,
      lastReportAt: this.connected ? this.lastReportAt : null,
      reportRate: this.connected ? this.measuredReportRate : null,
      battery: {
        ...this.current.battery,
        changedAt: this.connected ? this.batteryChangedAt : null,
        fullAtLevel: this.connected ? this.fullAtLevel : null
      },
      inputs: this.readInputs(sampleMotion),
      updatedAt: Date.now()
    }
    const key = snapshotKey(snapshot)
    const now = Date.now()

    if (key === this.lastKey && now - this.lastSent < HEARTBEAT_MS) return

    this.lastKey = key
    this.lastSent = now
    this.current = snapshot
    this.window.webContents.send(CONTROLLER_CHANNELS.state, snapshot)
  }

  /** True while a report has arrived recently enough to trust battery data. */
  private linkFresh(): boolean {
    return this.connected && this.lastReportAt > 0 && Date.now() - this.lastReportAt < REPORT_GRACE_MS
  }

  /**
   * Report recency is the source of truth for the link. The library's own
   * "connected" fires on an enumerated handle and never on BT silence, so:
   *  - adopt a link only after a continuous burst of reports (a stray packet
   *    at unplug must not count);
   *  - drop it after LINK_STALE_MS with no reports.
   */
  private reconcileLink(): void {
    if (!this.controller) return

    const now = Date.now()
    const fresh = this.lastReportAt > 0 && now - this.lastReportAt < LINK_STALE_MS

    if (fresh !== this.connected) {
      if (fresh) {
        // Guard against a single late report: require an ongoing burst.
        if (now - this.burstStartAt < CONNECT_CONFIRM_MS) return
        this.connected = true
        this.wireless = this.controller.wireless
        this.lastColorRead = 0
        console.log(`[controller] connected via ${this.wireless ? 'Bluetooth' : 'USB'}`)
      } else {
        this.dropLink()
      }
      this.refresh()
      return
    }

    // The library reopens the last-known handle on its own 200 ms loop. While
    // the controller is off that handle can stay enumerated but silent, which
    // would block a later USB connection. Release such a handle periodically
    // so the next scan can find whichever transport the controller is on.
    if (!this.connected && this.controller.hid.provider.connected) {
      if (now - this.lastReleaseAt >= LINK_STALE_MS) this.releaseProvider()
    }
  }

  /** Clear the app's link state and release the HID handle. */
  private dropLink(): void {
    this.connected = false
    this.wireless = false
    this.level = null
    this.charge = null
    this.batteryKnown = false
    this.bodyColor = null
    this.lastReportAt = 0
    this.burstStartAt = 0
    this.lastColorRead = 0
    this.motionTick = 0
    this.motionCache = null
    this.output.stopAll()
    this.releaseProvider()
    console.log('[controller] disconnected (link went silent)')
  }

  /**
   * Release the HID handle and forget the remembered device path, so the
   * library's own reconnect loop re-enumerates instead of reopening a dead
   * handle (which would block a switch between Bluetooth and USB).
   */
  private releaseProvider(): void {
    if (!this.controller) return
    const provider = this.controller.hid.provider
    if (provider instanceof NodeHIDProvider) {
      provider.targetPath = undefined
      provider.targetSerial = undefined
    }
    try {
      provider.disconnect()
    } catch (error) {
      console.error('[controller] provider release failed', error)
    }
    this.lastReleaseAt = Date.now()
  }

  private syncBatteryFromController(): void {
    if (!this.controller || !this.connected) return
    // Only trust values while reports are actually flowing; the 1 s library
    // flush can otherwise publish a stale reset (0) after the link goes quiet.
    if (!this.linkFresh()) return

    const level = this.controller.battery.level.state
    const status = this.controller.battery.status.state

    // 0 is also the library's pre-report default. Wait for a positive level,
    // or a non-default charging/full status, before declaring the data known.
    if (level > 0 || status === ChargeStatus.Charging || status === ChargeStatus.Full) {
      if (level === this.level && status === this.charge && this.batteryKnown) return
      this.level = level
      this.charge = status
      this.batteryKnown = true
      this.refresh()
    }
  }

  /**
   * Read-only telemetry for the Bay side panels. It records what the existing
   * link and battery state already say; it never feeds those decisions.
   */
  private trackTelemetry(now: number): void {
    if (!this.connected) {
      this.connectedAt = null
      this.reportCount = 0
      this.rateWindowStart = 0
      this.measuredReportRate = null
      this.telemetryLevel = null
      this.telemetryCharge = null
      this.batteryChangedAt = null
      this.fullAtLevel = null
      return
    }

    if (this.connectedAt === null) {
      this.connectedAt = now
      this.reportCount = 0
      this.rateWindowStart = now
    }

    if (this.rateWindowStart === 0) this.rateWindowStart = now
    const elapsed = now - this.rateWindowStart
    if (elapsed >= 1000) {
      this.measuredReportRate = Math.round((this.reportCount * 1000) / elapsed)
      this.reportCount = 0
      this.rateWindowStart = now
    }

    if (!this.batteryKnown) return

    if (this.level !== this.telemetryLevel || this.charge !== this.telemetryCharge) {
      this.telemetryLevel = this.level
      this.telemetryCharge = this.charge
      this.batteryChangedAt = now
    }

    if (
      this.charge === ChargeStatus.Full &&
      this.fullAtLevel === null &&
      this.level !== null &&
      this.level > 0
    ) {
      this.fullAtLevel = this.level
    }
  }

  /**
   * Reads only the controller's body colour name. Factory info arrives late and
   * may stay Unknown — it is firmware-gated and commonly not re-read over
   * Bluetooth — so this polls at most once a second and remembers what it has
   * already learned this session.
   */
  private syncBodyColor(): void {
    if (!this.controller || !this.connected) return

    const now = Date.now()
    if (now - this.lastColorRead < COLOR_POLL_MS) return
    this.lastColorRead = now

    let color: string | null = null
    try {
      const value = this.controller.color
      color = typeof value === 'string' && value.length > 0 && value !== 'Unknown' ? value : null
    } catch {
      color = null
    }

    if (color) {
      this.sessionColor = color
    } else {
      // Unknown over Bluetooth: reuse the colour read earlier this session.
      color = this.sessionColor
    }

    if (color !== this.bodyColor) {
      this.bodyColor = color
      this.refresh()
    }
  }
}

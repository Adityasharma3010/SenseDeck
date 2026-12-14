import type { BrowserWindow } from 'electron'
import { ChargeStatus, Dualsense } from 'dualsense-ts'
import {
  CONTROLLER_CHANNELS,
  INITIAL_CONTROLLER_SNAPSHOT,
  type ControllerSnapshot
} from '../../shared/controller'
import { buildControllerSnapshot, snapshotKey } from './snapshot'

const TICK_MS = 16
const HEARTBEAT_MS = 1000
const COLOR_POLL_MS = 1000

export class ControllerService {
  private window: BrowserWindow | null = null
  private controller: Dualsense | null = null
  private timer: ReturnType<typeof setInterval> | null = null

  private connected = false
  private wireless = false
  private level: number | null = null
  private charge: number | null = null
  private batteryKnown = false
  private bodyColor: string | null = null
  private lastColorRead = 0

  private current: ControllerSnapshot = {
    ...INITIAL_CONTROLLER_SNAPSHOT,
    updatedAt: Date.now()
  }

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

  stop(): void {
    if (this.stopped) return
    this.stopped = true
    if (this.timer) clearInterval(this.timer)
    this.timer = null
    this.controller?.dispose()
    this.controller = null
  }

  private start(): void {
    try {
      const controller = new Dualsense()
      this.controller = controller
      this.connected = Boolean(controller.connection.active)
      this.wireless = this.connected ? controller.wireless : false
      this.refresh()

      controller.connection.on('change', ({ active }) => {
        this.connected = active
        this.wireless = active ? controller.wireless : false
        if (!active) {
          this.level = null
          this.charge = null
          this.batteryKnown = false
          this.bodyColor = null
        }
        this.lastColorRead = 0
        console.log(
          `[controller] ${active ? 'connected' : 'disconnected'}` +
            (active ? ` via ${controller.wireless ? 'Bluetooth' : 'USB'}` : '')
        )
        this.refresh()
      })

      controller.battery.level.on('change', ({ state }) => {
        this.level = state
        this.charge = controller.battery.status.state
        this.batteryKnown = true
        this.refresh()
      })

      controller.battery.status.on('change', ({ state }) => {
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
      bodyColor: this.bodyColor
    })
  }

  private forcePublish = (): void => {
    this.lastKey = ''
    this.publish()
  }

  private publish(): void {
    if (!this.window || this.window.isDestroyed()) return

    // The library's status starts as Discharging and only emits a change when
    // it differs. Once the first real level arrives, capture the current
    // status too so "On battery" is not left as unknown.
    if (!this.batteryKnown) this.syncBatteryFromController()
    this.syncBodyColor()

    if (!this.window.isVisible() || this.window.isMinimized()) return

    const snapshot: ControllerSnapshot = {
      ...this.current,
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

  private syncBatteryFromController(): void {
    if (!this.controller || !this.connected) return

    const level = this.controller.battery.level.state
    const status = this.controller.battery.status.state

    // 0 is also the library's pre-report default. Wait for a positive level,
    // or a non-default charging/full status, before declaring the data known.
    if (level > 0 || status === ChargeStatus.Charging || status === ChargeStatus.Full) {
      this.level = level
      this.charge = status
      this.batteryKnown = true
      this.refresh()
    }
  }

  /**
   * Reads only the controller's body colour name. Factory info arrives late and
   * may stay Unknown (it is firmware-gated, especially over Bluetooth), so this
   * is polled at most once a second rather than subscribed.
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
      return
    }

    if (color !== this.bodyColor) {
      this.bodyColor = color
      this.refresh()
    }
  }
}

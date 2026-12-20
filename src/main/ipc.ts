import { ipcMain } from 'electron'
import { CONTROLLER_CHANNELS } from '../shared/controller'
import { OUTPUT_CHANNELS } from '../shared/output'
import type { ControllerService } from './controller/service'

export function registerControllerIpc(service: ControllerService): void {
  const output = service.getOutputService()

  ipcMain.handle(CONTROLLER_CHANNELS.getState, () => service.getSnapshot())
  ipcMain.handle(OUTPUT_CHANNELS.rumble, (_event, payload: unknown) =>
    output.handleRumble(payload)
  )
  ipcMain.handle(OUTPUT_CHANNELS.lightbar, (_event, payload: unknown) =>
    output.handleLightbar(payload)
  )
  ipcMain.handle(OUTPUT_CHANNELS.triggerSet, (_event, payload: unknown) =>
    output.handleTriggerSet(payload)
  )
  ipcMain.handle(OUTPUT_CHANNELS.triggerReset, (_event, payload: unknown) =>
    output.handleTriggerReset(payload)
  )
  ipcMain.handle(OUTPUT_CHANNELS.stopAll, () => output.stopAll())
}

import { ipcMain } from 'electron'
import { CONTROLLER_CHANNELS } from '../shared/controller'
import type { ControllerService } from './controller/service'

export function registerControllerIpc(service: ControllerService): void {
  ipcMain.handle(CONTROLLER_CHANNELS.getState, () => service.getSnapshot())
}

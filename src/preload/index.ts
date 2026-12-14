import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  CONTROLLER_CHANNELS,
  type ControllerApi,
  type ControllerSnapshot
} from '../shared/controller'

const controller: ControllerApi = {
  getState: () => ipcRenderer.invoke(CONTROLLER_CHANNELS.getState),
  onState: (callback) => {
    const listener = (_event: IpcRendererEvent, snapshot: ControllerSnapshot): void => {
      callback(snapshot)
    }
    ipcRenderer.on(CONTROLLER_CHANNELS.state, listener)
    return () => {
      ipcRenderer.removeListener(CONTROLLER_CHANNELS.state, listener)
    }
  }
}

contextBridge.exposeInMainWorld('senseDeck', { controller })

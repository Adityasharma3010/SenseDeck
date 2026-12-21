import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import {
  CONTROLLER_CHANNELS,
  type ControllerApi,
  type ControllerSnapshot
} from '../shared/controller'
import { OUTPUT_CHANNELS, type OutputApi } from '../shared/output'
import { REPORT_CHANNELS, type ReportApi } from '../shared/report'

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

const output: OutputApi = {
  rumble: (params) => ipcRenderer.invoke(OUTPUT_CHANNELS.rumble, params),
  rumblePattern: (params) => ipcRenderer.invoke(OUTPUT_CHANNELS.rumblePattern, params),
  rumbleStop: () => ipcRenderer.invoke(OUTPUT_CHANNELS.rumbleStop),
  lightbar: (params) => ipcRenderer.invoke(OUTPUT_CHANNELS.lightbar, params),
  triggerSet: (params) => ipcRenderer.invoke(OUTPUT_CHANNELS.triggerSet, params),
  triggerReset: (params) => ipcRenderer.invoke(OUTPUT_CHANNELS.triggerReset, params),
  stopAll: () => ipcRenderer.invoke(OUTPUT_CHANNELS.stopAll)
}

const report: ReportApi = {
  exportPdf: (payload) => ipcRenderer.invoke(REPORT_CHANNELS.exportPdf, payload)
}

contextBridge.exposeInMainWorld('senseDeck', { controller, output, report })

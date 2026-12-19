import { app, BrowserWindow, Menu } from 'electron'
import { join } from 'node:path'
import { ControllerService } from './controller/service'
import { registerControllerIpc } from './ipc'

let mainWindow: BrowserWindow | null = null
const controllerService = new ControllerService()

function createWindow(): BrowserWindow {
  const window = new BrowserWindow({
    width: 1200,
    height: 780,
    minWidth: 1000,
    minHeight: 660,
    show: false,
    backgroundColor: '#04060a',
    title: 'SenseDeck',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: {
      color: '#04060a',
      symbolColor: '#e8eef7',
      height: 40
    },
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false
    }
  })

  window.once('ready-to-show', () => {
    window.show()
  })

  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  window.webContents.on('will-navigate', (event, url) => {
    if (url !== window.webContents.getURL()) event.preventDefault()
  })
  window.webContents.session.setPermissionRequestHandler((_contents, _permission, callback) => {
    callback(false)
  })

  // Output safety: any loss of the foreground window stops active output.
  const stopOutput = (): void => controllerService.stopOutput()
  window.on('blur', stopOutput)
  window.on('hide', stopOutput)
  window.on('minimize', stopOutput)
  window.on('close', stopOutput)

  const rendererUrl = process.env['ELECTRON_RENDERER_URL']
  if (rendererUrl) {
    void window.loadURL(rendererUrl)
  } else {
    void window.loadFile(join(__dirname, '../renderer/index.html'))
  }

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })

  return window
}

app.setName('SenseDeck')
app.setAppUserModelId('com.sensedeck.app')

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  registerControllerIpc(controllerService)

  mainWindow = createWindow()
  controllerService.attach(mainWindow)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
      controllerService.attach(mainWindow)
    }
  })
})

app.on('before-quit', () => {
  controllerService.stop()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

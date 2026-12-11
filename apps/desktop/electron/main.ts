import { app, BrowserWindow } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mainDirectory = path.dirname(fileURLToPath(import.meta.url))
const rendererPath = path.join(mainDirectory, '../dist/index.html')
const devServerUrl = process.env['VITE_DEV_SERVER_URL']

function createWindow() {
  const window = new BrowserWindow()

  if (devServerUrl) {
    return window.loadURL(devServerUrl)
  }

  return window.loadFile(rendererPath)
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit()
  }
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) {
    void createWindow()
  }
})

void app.whenReady().then(createWindow)

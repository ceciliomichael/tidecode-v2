import { app, BrowserWindow, ipcMain } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mainDirectory = path.dirname(fileURLToPath(import.meta.url))
const rendererPath = path.join(mainDirectory, '../dist/index.html')
const devServerUrl = process.env['VITE_DEV_SERVER_URL']

function createWindow() {
  const window = new BrowserWindow({
    title: 'TideCode',
    width: 1440,
    height: 900,
    minWidth: 420,
    minHeight: 480,
    backgroundColor: '#eef1ef',
    webPreferences: {
      preload: path.join(mainDirectory, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
    ...(process.platform === 'win32'
      ? {
          titleBarStyle: 'hidden' as const,
          titleBarOverlay: {
            color: '#eef1ef',
            symbolColor: '#202221',
            height: 36,
          },
        }
      : {}),
  })

  if (devServerUrl) return window.loadURL(devServerUrl)
  return window.loadFile(rendererPath)
}

ipcMain.on('tidecode:appearance', (event, theme: unknown) => {
  if (theme !== 'light' && theme !== 'dark') return
  if (event.senderFrame !== event.sender.mainFrame) return
  const window = BrowserWindow.fromWebContents(event.sender)
  if (!window) return
  const dark = theme === 'dark'
  window.setBackgroundColor(dark ? '#131314' : '#eef1ef')
  if (process.platform === 'win32') {
    window.setTitleBarOverlay({
      color: dark ? '#131314' : '#eef1ef',
      symbolColor: dark ? '#e9e9ea' : '#202221',
      height: 36,
    })
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow()
})

void app.whenReady().then(createWindow)

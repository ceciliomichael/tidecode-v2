import { app, BrowserWindow, ipcMain, nativeTheme } from 'electron'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const mainDirectory = path.dirname(fileURLToPath(import.meta.url))
const rendererPath = path.join(mainDirectory, '../dist/index.html')
const devServerUrl = process.env['VITE_DEV_SERVER_URL']

function windowColors() {
  const dark = nativeTheme.themeSource === 'dark' ||
    (nativeTheme.themeSource === 'system' && nativeTheme.shouldUseDarkColors)
  return dark
    ? { backgroundColor: '#131314', symbolColor: '#e9e9ea' }
    : { backgroundColor: '#eef1ef', symbolColor: '#202221' }
}

function applyWindowTheme(window: BrowserWindow) {
  const colors = windowColors()
  window.setBackgroundColor(colors.backgroundColor)
  if (process.platform === 'win32') {
    window.setTitleBarOverlay({ color: '#00000000', symbolColor: colors.symbolColor, height: 36 })
  }
}

function createWindow() {
  const colors = windowColors()
  const window = new BrowserWindow({
    title: 'TideCode',
    width: 1440,
    height: 900,
    minWidth: 420,
    minHeight: 480,
    backgroundColor: colors.backgroundColor,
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
            color: '#00000000',
            symbolColor: colors.symbolColor,
            height: 36,
          },
        }
      : {}),
  })

  if (devServerUrl) return window.loadURL(devServerUrl)
  return window.loadFile(rendererPath)
}

ipcMain.handle('tidecode:appearance', (event, theme: unknown) => {
  if (theme !== 'light' && theme !== 'dark' && theme !== 'system') return
  if (event.senderFrame !== event.sender.mainFrame) return
  const window = BrowserWindow.fromWebContents(event.sender)
  if (!window) return
  nativeTheme.themeSource = theme
  applyWindowTheme(window)
  return nativeTheme.shouldUseDarkColors ? 'dark' : 'light'
})

nativeTheme.on('updated', () => {
  if (nativeTheme.themeSource !== 'system') return
  for (const window of BrowserWindow.getAllWindows()) {
    applyWindowTheme(window)
  }
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('activate', () => {
  if (BrowserWindow.getAllWindows().length === 0) void createWindow()
})

void app.whenReady().then(createWindow)

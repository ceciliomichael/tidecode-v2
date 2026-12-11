import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('tidecodeAppearance', {
  setTheme: (theme: 'light' | 'dark') => ipcRenderer.send('tidecode:appearance', theme),
})

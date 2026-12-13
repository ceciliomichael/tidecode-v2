import { contextBridge, ipcRenderer } from 'electron'

contextBridge.exposeInMainWorld('tidecodeAppearance', {
  setTheme: (theme: 'light' | 'dark' | 'system') => ipcRenderer.invoke('tidecode:appearance', theme),
})

/// <reference types="vite/client" />
interface Window {
  tidecodeTerminal?: import('./shared/terminalWorkspace').TerminalWorkspaceBridge
  tidecodeProjects?: import('./shared/projectWorkspace').ProjectWorkspaceBridge
}

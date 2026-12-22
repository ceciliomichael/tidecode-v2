import { BrowserWindow, ipcMain, type IpcMainInvokeEvent } from 'electron'
import type { AiResult } from '../../src/shared/ai'
import type { ChatStore } from './chatStore'
import type { ChatThreadPatch } from '../../src/shared/chatHistory'
const validId = (id: unknown): id is string => typeof id === 'string' && !!id.length && id.length <= 200
export function registerChatIpc(rendererUrl: string, store: ChatStore) {
  const url = new URL(rendererUrl).href
  function handle<T>(name: string, action: (...args: unknown[]) => Promise<T>) {
    ipcMain.handle('tidecode:chat:' + name, async (event: IpcMainInvokeEvent,...args): Promise<AiResult<T>> => {
      try {
        if (!BrowserWindow.fromWebContents(event.sender) || event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== url) throw new Error('Untrusted chat history request.')
        return { ok: true, value: await action(...args) }
      } catch { return { ok: false, message: 'Chat history could not be updated or loaded. Please retry.' } }
    })
  }
  handle('list', () => store.list())
  handle('read', id => { if (!validId(id)) throw new Error('Invalid thread.'); return store.read(id) })
  handle('branch', (id, turnId) => { if (!validId(id) || !validId(turnId)) throw new Error('Invalid branch.'); return store.branch(id,turnId) })
  handle('update', (id, input) => {
    if (!validId(id) || !input || typeof input !== 'object' || Object.keys(input).length !== 1) throw new Error('Invalid thread update.')
    const patch = input as ChatThreadPatch
    if ('title' in patch && typeof patch.title === 'string' && patch.title.trim() && patch.title.length <= 500 || 'pinned' in patch && typeof patch.pinned === 'boolean' || 'archived' in patch && typeof patch.archived === 'boolean') return store.update(id,patch)
    throw new Error('Invalid thread update.')
  })
  handle('delete', id => { if (!validId(id)) throw new Error('Invalid thread.'); return store.deleteArchived(id) })
}

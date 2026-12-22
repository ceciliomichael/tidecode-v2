import { app, BrowserWindow, ipcMain, shell, type IpcMainInvokeEvent, type WebContents } from 'electron'
import { randomUUID } from 'node:crypto'
import type { AiModel, AiProviderState, AiResult, AiRunEvent, AiRunRequest, AiTextMessage } from '../../src/shared/ai'
import type { ChatStartRequest } from '../../src/shared/chatHistory'
import type { ChatStore } from '../chat/chatStore'
import { CredentialStore, type AccountData, type Profile } from './providers/chatgpt/credentials'
import { authorize, OAuthError, planEnabled, refresh, revoke } from './providers/chatgpt/oauth'
import { listModels, reconcileModels } from './providers/chatgpt/models'
import { absoluteMentionText } from './absoluteMentionText'

const invalidRefresh = new Set(['invalid_grant', 'invalid_refresh_token', 'token_expired', 'refresh_token_expired', 'refresh_token_invalidated', 'refresh_token_reused'])
const validId = (value: unknown): value is string => typeof value === 'string' && value.length > 0 && value.length <= 200

function safeError(error: unknown) {
  const message = error instanceof Error ? error.message : 'AI request could not complete.'
  // Browser-launch and HTTP errors can embed URLs, credentials or request data.
  return /https?:\/\/|Bearer\s|token=|access_token|refresh_token|id_token_hint/i.test(message) ? 'ChatGPT connection could not complete.' : message.slice(0, 300)
}

// A Stop click must not wait for unrelated account refresh/rotation. Let the
// serialized credential operation finish safely in the background; detach
// this run from its result, while still observing any rejection.
function untilCancelled<T>(operation: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    const abort = () => reject(signal.reason)
    const detach = () => signal.removeEventListener('abort', abort)
    signal.addEventListener('abort', abort, { once: true })
    if (signal.aborted) abort()
    void operation.then(value => { detach(); resolve(value) }, error => { detach(); reject(error) })
  })
}

export function registerAiIpc(rendererUrl: string, history: ChatStore, rootForProject: (id: string) => Promise<string>) {
  const url = new URL(rendererUrl).href
  const store = new CredentialStore(app.getPath('home'))
  let data: AccountData | undefined
  let catalog: Omit<AiModel, 'enabled'>[] = []
  let catalogProfile: string | undefined
  let pendingSignIn: AbortController | undefined
  let serial = Promise.resolve()
  const runs = new Map<string, { controller: AbortController; owner: WebContents; profileId: string; threadId: string; withdrawEmpty: boolean }>()
  const pendingStarts = new Set<Promise<AiTextMessage[]>>()
  const pendingRuns = new Set<Promise<void>>()
  const active = () => data?.profiles.find(p => p.id === data?.activeId)
  async function load() { if (!data) { data = await store.load(); restoreCatalog() }; return data }
  const snapshot = (): AiProviderState => ({ profiles: (data?.profiles ?? []).filter(p => p.subject || p.tokens).map(p => ({ id: p.id, label: p.label, email: p.email, connected: !!p.tokens, planEnabled: planEnabled(p.tokens) })), activeId: data?.activeId,
    models: catalogProfile === data?.activeId ? catalog.map(model => ({ ...model, enabled: active()?.enabledModels?.includes(model.id) ?? true })) : [] })
  // Serialize every credential-changing operation, including refresh rotation.
  function exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const perform = () => store.withLock(async () => {
      data = await store.load()
      restoreCatalog()
      return fn()
    })
    const next = serial.then(perform, perform); serial = next.then(() => undefined, () => undefined); return next
  }
  async function persist() { if (data) await store.save(data) }
  function stopRuns() { for (const run of runs.values()) run.controller.abort() }
  function clearCatalog() { catalog = []; catalogProfile = undefined }
  function restoreCatalog() { const profile = active(); if (profile && planEnabled(profile.tokens)) { catalog = profile.cachedModels ?? []; catalogProfile = profile.id } else clearCatalog() }
  async function access(profile: Profile) {
    if (!planEnabled(profile.tokens)) throw new Error('Connect ChatGPT and allow plan usage first.')
    const tokens = profile.tokens!
    if (tokens.expiresAt <= Date.now() + 60_000 && tokens.earliestRefreshAt <= Date.now()) {
      try { profile.tokens = await refresh(profile); await persist() }
      catch (error) {
        if (error instanceof OAuthError && invalidRefresh.has(error.code)) { delete profile.tokens; clearCatalog(); await persist(); throw new Error('Your ChatGPT session expired. Sign in again.') }
        throw error
      }
    }
    if (!planEnabled(profile.tokens) || profile.tokens!.expiresAt <= Date.now()) throw new Error('ChatGPT access needs renewal. Sign in again or retry shortly.')
    return profile.tokens!.access
  }
  async function refreshCatalog() {
    const profile = active()
    if (!profile || !planEnabled(profile.tokens)) { clearCatalog(); return snapshot() }
    const models = reconcileModels(profile.cachedModels ?? [], await listModels(await access(profile)))
    catalog = models; catalogProfile = profile.id; profile.cachedModels = models
    if (profile.enabledModels) {
      profile.enabledModels = profile.enabledModels.filter(id => models.some(model => model.id === id))
    }
    await persist()
    return snapshot()
  }
  function handle<T>(name: string, action: (event: IpcMainInvokeEvent, ...args: unknown[]) => Promise<T>) {
    ipcMain.handle(`tidecode:ai:${name}`, async (event, ...args): Promise<AiResult<T>> => {
      try {
        if (!BrowserWindow.fromWebContents(event.sender) || event.senderFrame !== event.sender.mainFrame || event.senderFrame.url !== url) throw new Error('AI is available only in TideCode.')
        return { ok: true, value: await action(event, ...args) }
      } catch (error) { return { ok: false, message: safeError(error) } }
    })
  }
  handle('state', async () => { await load(); return snapshot() })
  handle('sign-in', async (event, id) => exclusive(async () => {
    const db = await load()
    if (id !== undefined && (!validId(id) || !db.profiles.some(p => p.id === id))) throw new Error('Unknown connection.')
    const previous = db.profiles.find(p => id !== undefined ? p.id === id : !p.subject && !p.tokens)
    const profile: Profile = previous ?? { id: randomUUID(), label: `Connection ${db.profiles.length + 1}`, clientId: '' }
    if (pendingSignIn) throw new Error('Sign-in is already running.')
    stopRuns()
    const controller = new AbortController(); pendingSignIn = controller
    const owner = event.sender, stop = () => controller.abort()
    owner.once('destroyed', stop)
    try {
      await persist() // host identity exists before registration
      const result = await authorize(db.hostId, previous?.clientId ? previous : undefined, target => shell.openExternal(target), async issued => {
        profile.clientId = issued
        if (!db.profiles.includes(profile)) db.profiles.push(profile)
        await persist()
      }, controller.signal)
      Object.assign(profile, result); db.activeId = profile.id; await persist(); restoreCatalog()
      return snapshot()
    } finally { pendingSignIn = undefined; owner.removeListener('destroyed', stop) }
  }))
  handle('cancel-sign-in', async () => { pendingSignIn?.abort() })
  handle('select', async (_event, id) => exclusive(async () => {
    const db = await load(); if (!validId(id) || !db.profiles.some(p => p.id === id && (p.subject || p.tokens))) throw new Error('Unknown connection.')
    stopRuns(); db.activeId = id; restoreCatalog(); await persist(); return snapshot()
  }))
  handle('disconnect', async (_event, id) => exclusive(async () => {
    const db = await load(), profile = db.profiles.find(p => p.id === id); if (!profile) throw new Error('Unknown connection.')
    stopRuns(); let warning = false
    try { await revoke(profile) } catch { warning = true }
    delete profile.tokens; clearCatalog(); await persist()
    if (warning) throw new Error('Signed out locally. Remote revocation could not be confirmed; disconnect TideCode in ChatGPT Settings.')
    return snapshot()
  }))
  handle('refresh-models', async () => exclusive(async () => { await load(); return refreshCatalog() }))
  handle('set-model-enabled', async (_event, id, enabled) => exclusive(async () => {
    await load(); const profile = active()
    if (!profile || catalogProfile !== profile.id || typeof enabled !== 'boolean' || !catalog.some(m => m.id === id)) throw new Error('Model is unavailable.')
    const selected = new Set(profile.enabledModels ?? catalog.map(m => m.id))
    if (enabled) selected.add(id as string); else selected.delete(id as string)
    profile.enabledModels = [...selected]; await persist(); return snapshot()
  }))
  handle('manage-usage', async () => { await shell.openExternal('https://chatgpt.com/settings/usage') })
  handle('start', async (event, input) => {
    const start = input as ChatStartRequest
    if (!start || !validId(start.id) || !validId(start.threadId) || !validId(start.projectId) || !validId(start.profileId) || !validId(start.model) || typeof start.title !== 'string' || !start.title.trim() || start.title.length > 500 || typeof start.text !== 'string' || !start.text.trim() || start.text.length > 2_000_000 || (start.effort !== undefined && typeof start.effort !== 'string') || runs.has(start.id) || [...runs.values()].some(run => run.threadId === start.threadId)) throw new Error('Invalid chat request.')
    // Reserve synchronously: a Stop click can arrive while SQLite is opening,
    // and must be seen even before the user's turn has reached disk.
    const owner = event.sender, controller = new AbortController()
    const run = { owner, controller, profileId: start.profileId, threadId: start.threadId, withdrawEmpty: false }
    runs.set(start.id, run)
    const cancel = () => controller.abort()
    const navigation = (_event: unknown, _url: string, isInPlace: boolean, isMainFrame: boolean) => { if (isMainFrame && !isInPlace) cancel() }
    owner.once('destroyed', cancel); owner.once('render-process-gone', cancel); owner.on('did-start-navigation',navigation)
    if (owner.isDestroyed()) cancel()
    function cleanup() {
      runs.delete(start.id); owner.removeListener('destroyed', cancel); owner.removeListener('render-process-gone',cancel); owner.removeListener('did-start-navigation',navigation)
    }
    const getToken = () => exclusive(async () => {
      await load(); const profile = active()
      const model = snapshot().models.find(m => m.id === start.model && m.enabled)
      if (!profile || profile.id !== start.profileId || !model || (start.effort && !model.efforts.includes(start.effort))) throw new Error('Choose a model from your connected account.')
      return access(profile)
    })
    let tokenBeforeReplacement: string | undefined
    let canonicalText = start.text
    const prepare = (async () => {
      const canonical = await absoluteMentionText(start, rootForProject)
      canonicalText = canonical.text
      // Check account/model access before committing destructive conversation
      // replacement. Ordinary sends still persist immediately.
      if (start.replace) {
        tokenBeforeReplacement = await untilCancelled(getToken(), controller.signal)
        controller.signal.throwIfAborted()
      }
      return history.begin({ ...start, draft: canonical.draft }, start.replace ? controller.signal : undefined, canonicalText)
    })()
    pendingStarts.add(prepare)
    let messages: AiTextMessage[]
    try { messages = await prepare }
    catch (error) { cleanup(); throw error }
    finally { pendingStarts.delete(prepare) }
    const request: AiRunRequest = { id: start.id, profileId: start.profileId, model: start.model, effort: start.effort, messages }
    const deliver = (part: AiRunEvent) => { if (!owner.isDestroyed() && owner.mainFrame.url === url) owner.send('tidecode:ai:run-event', part) }
    let text = '', reasoning = '', textAt: number | null = null, thinkingAt: number | null = null
    let timer: ReturnType<typeof setTimeout> | undefined, checkpoint = Promise.resolve(), checkpointFailed = false
    let withdrawal: { removed: boolean; threadRemoved: boolean } | undefined
    function save(terminal?: Extract<AiRunEvent,{ type: 'completed' | 'cancelled' | 'error' }>) {
      const snapshot = { text, reasoning, textAt, thinkingAt }
      checkpoint = checkpoint.then(async () => {
        const result = await history.checkpoint(request.id,snapshot.text,snapshot.reasoning,snapshot.textAt,snapshot.thinkingAt,terminal,
          !checkpointFailed && terminal?.type === 'cancelled' && run.withdrawEmpty && !start.replace && !snapshot.text)
        if (result.removed) withdrawal = result
      }).catch(() => { checkpointFailed = true; controller.abort() })
      return checkpoint
    }
    function emit(part: AiRunEvent) {
      if (part.type === 'text') { text += part.delta; textAt ??= Date.now() }
      else if (part.type === 'reasoning') { reasoning += part.delta; thinkingAt ??= Date.now() }
      else return
      if (!timer) timer = setTimeout(() => { timer = undefined; void save() }, 1000)
      deliver(part)
    }
    const task = (async () => {
      let result: Extract<AiRunEvent,{ type: 'completed' | 'cancelled' | 'error' }>
      try {
        if (messages.length > 500 || messages.reduce((size,m) => size + m.content.length,0) > 2_000_000) throw new Error('Conversation is too large for the current request limit.')
        controller.signal.throwIfAborted()
        const token = tokenBeforeReplacement ?? await untilCancelled(getToken(), controller.signal)
        controller.signal.throwIfAborted()
        const { streamChat } = await import('./providers/chatgpt/client')
        const usage = await streamChat(token, request, controller.signal, emit)
        result = { id: request.id, type: 'completed', usage }
      } catch (error) {
        result = controller.signal.aborted ? { id: request.id, type: 'cancelled' } : { id: request.id, type: 'error', message: safeError(error) }
      } finally { if (timer) clearTimeout(timer) }
      if (checkpointFailed) result = { id: request.id, type: 'error', message: 'Chat history could not be saved.' }
      await save(result)
      if (checkpointFailed) result = { id: request.id, type: 'error', message: 'Chat history could not be saved.' }
      try {
        if (!checkpointFailed && withdrawal?.removed) deliver({ id: request.id, type: 'withdrawn', threadId: start.threadId, threadRemoved: withdrawal.threadRemoved })
        else deliver(result)
      } finally { cleanup() }
    })()
    pendingRuns.add(task); void task.finally(() => pendingRuns.delete(task)).catch(() => undefined)
    return { text: canonicalText }
  })
  handle('cancel', async (event, id, withdrawEmpty) => {
    if (withdrawEmpty !== undefined && typeof withdrawEmpty !== 'boolean') throw new Error('Invalid cancellation.')
    const run = typeof id === 'string' ? runs.get(id) : undefined
    if (!run || run.owner !== event.sender || run.controller.signal.aborted) return
    run.withdrawEmpty = withdrawEmpty !== false
    run.controller.abort()
  })
  return async () => { pendingSignIn?.abort(); stopRuns(); await serial; await Promise.allSettled([...pendingStarts]); await Promise.allSettled([...pendingRuns]) }
}

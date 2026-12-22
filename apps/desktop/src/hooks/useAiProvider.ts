import { useCallback, useEffect, useRef, useState } from 'react'
import type { AiProviderState, AiResult } from '../shared/ai'

const empty: AiProviderState = { profiles: [], models: [] }
export function useAiProvider() {
  const [state, setState] = useState<AiProviderState>(empty)
  const [busy, setBusy] = useState(false)
  const [signingIn, setSigningIn] = useState(false)
  const [error, setError] = useState('')
  const [welcome, setWelcome] = useState(false)
  const bridge = window.tidecodeAi
  const pendingModels = useRef(new Map<string, { enabled: boolean }>())
  const adoptState = useCallback((snapshot: AiProviderState) => {
    setState(previous => {
      const retained = previous.activeId === snapshot.activeId ? new Map(previous.models.map(model => [model.id, model])) : new Map()
      return { ...snapshot, models: snapshot.models.map(model => {
        const enabled = pendingModels.current.get(`${snapshot.activeId}:${model.id}`)?.enabled ?? model.enabled
        const old = retained.get(model.id)
        return old && old.enabled === enabled && old.name === model.name && old.efforts.join() === model.efforts.join() ? old : { ...model, enabled }
      }) }
    })
  }, [])
  const fetchState = useCallback(async () => {
    const result = await bridge?.state()
    if (result?.ok) adoptState(result.value)
    else if (result) setError(result.message)
    return result?.ok ? result.value : undefined
  }, [bridge, adoptState])
  useEffect(() => {
    let current = true
    void (async () => {
      const result = await bridge?.state()
      if (!current || !result) return
      if (!result.ok) { setError(result.message); return }
      adoptState(result.value)
      if (result.value.profiles.some(p => p.id === result.value.activeId && p.planEnabled)) {
        const models = await bridge?.refreshModels()
        if (!current || !models) return
        if (models.ok) adoptState(models.value); else { setError(models.message); await fetchState() }
      }
    })().catch(() => { if (current) setError('Could not load AI connections.') })
    return () => { current = false }
  }, [bridge, fetchState, adoptState])
  async function action(run: () => Promise<AiResult<AiProviderState>> | undefined, discover = false, login = false) {
    if (!bridge || busy) return
    setBusy(true); setSigningIn(login); setError('')
    try {
      const result = await run()
      if (!result) return
      if (!result.ok) { setError(result.message); await fetchState(); return }
      adoptState(result.value)
      if (login && result.value.profiles.some(p => p.id === result.value.activeId && p.planEnabled) && !localStorage.getItem('tidecode.chatgpt-welcome')) setWelcome(true)
      if (discover && result.value.profiles.some(p => p.id === result.value.activeId && p.planEnabled)) {
        const models = await bridge.refreshModels()
        if (models.ok) adoptState(models.value); else { setError(models.message); await fetchState() }
      }
    } catch { setError('Could not complete the ChatGPT request.') }
    finally { setBusy(false); setSigningIn(false) }
  }
  const setModelEnabled = useCallback(async (id: string, enabled: boolean) => {
    if (!bridge || busy || !state.activeId) return
    const profileId = state.activeId
    const key = `${profileId}:${id}`
    const operation = { enabled }
    pendingModels.current.set(key, operation)
    setState(previous => previous.activeId !== profileId ? previous : { ...previous, models: previous.models.map(model => model.id === id ? { ...model, enabled } : model) })
    try {
      const result = await bridge.setModelEnabled(id, enabled)
      if (pendingModels.current.get(key) !== operation) return
      pendingModels.current.delete(key)
      if (!result.ok) { setError(result.message); await fetchState(); return }
      // Other rows and their DOM remain unchanged; the successful write matches the optimistic toggle.
    } catch {
      if (pendingModels.current.get(key) === operation) { pendingModels.current.delete(key); setError('Could not save model selection.'); await fetchState() }
    }
  }, [bridge, busy, state.activeId, fetchState])
  return { state, busy, signingIn, error, welcome, dismissWelcome: () => { localStorage.setItem('tidecode.chatgpt-welcome', '1'); setWelcome(false) }, signIn: (id?: string) => action(() => bridge?.signIn(id), true, true), cancelSignIn: () => bridge?.cancelSignIn(),
    select: (id: string) => action(() => bridge?.select(id), true), disconnect: (id: string) => action(() => bridge?.disconnect(id)),
    refresh: () => action(() => bridge?.refreshModels()), manageUsage: () => bridge?.manageUsage(),
    setModelEnabled }
}
export type AiProviderController = ReturnType<typeof useAiProvider>

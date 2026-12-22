import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { AiRunEvent } from '../shared/ai'
import type { ChatThreadPatch } from '../shared/chatHistory'
import { useEditorChatTabs } from './useEditorChatTabs'
import type { ChatMessage } from '../components/chat/ChatMessages'
import type { ApprovalDecision, ApprovalMode } from '../components/chat/ChatApproval'

export interface Conversation {
  id: string
  title: string
  projectId: string
  updatedAt: number
  messages: ChatMessage[]
  providerProfileId?: string
  pinned: boolean
  archived: boolean
  loaded?: boolean
}

export type ChatProject = import('../shared/projectWorkspace').WorkspaceProject

export const ALL_PROJECTS = 'all'
// Internal conversation bucket; it never appears in the project list.
export const UNASSIGNED_PROJECT = 'chats'
export const ARCHIVED_PROJECT = 'archived'

export function useConversations(initialProjects: ChatProject[], initialProjectId: string | null, editorView = false) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const history = window.tidecodeChatHistory
  const [historyReady, setHistoryReady] = useState(!history)
  const [historyError, setHistoryError] = useState<string>()
  const [retryVersion, retryHistory] = useState(0)
  const activeRuns = useRef(new Map<string, string>())
  const accessed = useRef(new Map<string, number>())
  const [projects, setProjects] = useState(initialProjects)
  const [projectId, setProjectId] = useState(() =>
    initialProjectId && initialProjects.some(project => project.id === initialProjectId) ? initialProjectId : ALL_PROJECTS)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draftVersion, setDraftVersion] = useState(0)
  const [chatDraftTitle, setChatDraftTitle] = useState('')
  const editorTabs = useEditorChatTabs()
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>('Manual')

  const active = conversations.find((conversation) => conversation.id === activeId)
  const historyLoading = !historyReady || active?.loaded === false
  useEffect(() => {
    if (!history || historyReady) return
    let live = true
    void history.list().then(result => {
      if (!live) return
      if (!result.ok) { setHistoryError(result.message); return }
      setConversations(result.value.map(thread => ({ ...thread, messages: [], loaded: false })))
      setHistoryReady(true); setHistoryError(undefined)
    }).catch(() => { if (live) setHistoryError('Chat history could not be loaded.') })
    return () => { live = false }
  }, [history,historyReady,retryVersion])
  useEffect(() => {
    if (!history || !activeId || active?.loaded !== false) return
    let live = true
    void history.read(activeId).then(result => {
      if (!live) return
      if (!result.ok) { setHistoryError(result.message); return }
      accessed.current.set(activeId, Date.now())
      setConversations(previous => previous.map(thread => thread.id === activeId && thread.loaded === false ? { ...thread, messages: result.value.map(message => message.live?.status === 'running' && !activeRuns.current.has(activeId) ? { ...message, live: { ...message.live, status: 'cancelled' as const, finishedAt: Date.now() } } : message), loaded: true } : thread))
      setHistoryError(undefined)
    }).catch(() => { if (live) setHistoryError('Chat history could not be loaded.') })
    return () => { live = false }
  }, [history,activeId,active?.loaded,retryVersion])
  useEffect(() => {
    if (!activeId) return
    accessed.current.set(activeId,Date.now())
    return () => { accessed.current.set(activeId,Date.now()) }
  }, [activeId])
  // Keep warm histories for five minutes, but never evict the selected or running thread.
  useEffect(() => {
    if (!history) return
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 300_000
      setConversations(previous => {
        let changed = false
        const next = previous.map(thread => {
          if (thread.id === activeId || thread.loaded === false || activeRuns.current.has(thread.id) || (accessed.current.get(thread.id) ?? Date.now()) >= cutoff) return thread
          changed = true; accessed.current.delete(thread.id)
          return { ...thread, messages: [],loaded: false }
        })
        return changed ? next : previous
      })
    }, 30_000)
    return () => window.clearInterval(timer)
  }, [activeId,history])

  // Chat sidebar filters are not workspaces. An open thread owns its Editor context.
  const currentProjectId = active?.projectId ?? (
    projectId === ALL_PROJECTS || projectId === ARCHIVED_PROJECT ? UNASSIGNED_PROJECT : projectId
  )

  const deck = editorTabs.decks[currentProjectId]
  const editorDraft = activeId ? editorTabs.draftFor(activeId) : { text: '', title: '' }
  const draftTitle = editorView ? editorDraft.title : chatDraftTitle

  // Entering Editor from Chat opens the selected conversation, or restores
  // the project's last tab. Exiting with a blank tab keeps it in its deck.
  useLayoutEffect(() => {
    if (!editorView) {
      if (activeId && !active) setActiveId(null)
      return
    }
    if (activeId && (active || deck?.tabs.includes(activeId))) {
      editorTabs.open(currentProjectId, activeId)
      return
    }
    const id = deck?.active ?? crypto.randomUUID()
    editorTabs.open(currentProjectId, id)
    setActiveId(id)
  }, [editorView, activeId, active, currentProjectId, deck, editorTabs.open])

  function setDraftTitle(title: string) {
    if (editorView && activeId) editorTabs.updateDraft(activeId, { title })
    else setChatDraftTitle(title)
  }

  function activateEditorTab(id: string, targetProjectId = currentProjectId) {
    editorTabs.open(targetProjectId, id)
    setProjectId(targetProjectId === UNASSIGNED_PROJECT ? ALL_PROJECTS : targetProjectId)
    setActiveId(id)
  }

  function closeEditorTab(id: string) {
    const next = editorTabs.close(currentProjectId, id)
    if (activeId === id && next) setActiveId(next)
  }

  function switchProject(id: string) {
    if (id === currentProjectId) return
    const previous = editorTabs.decks[id]
    if (editorView && previous) {
      activateEditorTab(previous.active, id)
      return
    }
    const latest = conversations
      .filter(conversation => conversation.projectId === id && !conversation.archived)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0]
    if (latest) {
      setProjectId(id)
      selectChat(latest.id)
    } else {
      newChat(id)
    }
  }

  function newChat(targetProjectId: string) {
    if (editorView) {
      activateEditorTab(crypto.randomUUID(), targetProjectId)
      return
    }
    setProjectId(targetProjectId === UNASSIGNED_PROJECT ? ALL_PROJECTS : targetProjectId)
    setActiveId(null)
    setChatDraftTitle('')
    setDraftVersion((version) => version + 1)
  }

  function selectChat(id: string) {
    if (id === activeId) return
    if (editorView) {
      const conversation = conversations.find(item => item.id === id)
      if (conversation) activateEditorTab(id, conversation.projectId)
      else if (deck?.tabs.includes(id)) activateEditorTab(id)
      return
    }
    setActiveId(id)
    setChatDraftTitle('')
    setDraftVersion((version) => version + 1)
  }

  function rememberProject(project: ChatProject) {
    setProjects(previous => previous.some(item => item.id === project.id) ? previous : [...previous, project])
  }

  async function updateThread(id: string, patch: ChatThreadPatch) {
    if (!history) return false
    try {
      const result = await history.update(id,patch)
      if (!result.ok) { setHistoryError(result.message); return false }
      setConversations(previous => previous.map(thread => thread.id === id ? { ...thread,...result.value } : thread))
      setHistoryError(undefined); return true
    } catch { setHistoryError('Chat history could not be saved.'); return false }
  }
  function renameChat(id: string, title: string) {
    const name = title.trim().slice(0,500)
    if (name) void updateThread(id,{title:name})
  }
  function togglePin(id: string) {
    const thread = conversations.find(item => item.id === id)
    if (thread && !thread.archived) void updateThread(id,{pinned:!thread.pinned})
  }
  async function toggleArchive(id: string) {
    const thread = conversations.find(item => item.id === id)
    if (!thread || !await updateThread(id,{archived:!thread.archived})) return
    if (!thread.archived) {
      if (editorView && deck?.tabs.includes(id)) closeEditorTab(id)
      else if (activeId === id) { setActiveId(current => current === id ? null : current); setChatDraftTitle(''); setDraftVersion(version => version + 1) }
    }
  }
  async function deleteArchived(id: string) {
    if (!history || !conversations.some(item => item.id === id && item.archived) || activeRuns.current.has(id)) return false
    try {
      const result = await history.deleteArchived(id)
      if (!result.ok) { setHistoryError(result.message); return false }
      setConversations(previous => previous.filter(thread => thread.id !== id)); accessed.current.delete(id)
      if (editorView && deck?.tabs.includes(id)) closeEditorTab(id)
      else setActiveId(current => current === id ? null : current)
      setHistoryError(undefined); return true
    } catch { setHistoryError('Chat history could not be deleted.'); return false }
  }
  function applyEvent(event: AiRunEvent) {
    const conversationId = [...activeRuns.current].find(([, run]) => run === event.id)?.[0]
    if (!conversationId) return
    const now = Date.now()
    setConversations(previous => previous.map(conversation => conversation.id !== conversationId ? conversation : ({ ...conversation, messages: conversation.messages.map(message => {
      if (message.live?.id !== event.id) return message
      if (event.type === 'text') return { ...message, text: message.text + event.delta, live: { ...message.live, firstTextAt: message.live.firstTextAt ?? now } }
      if (event.type === 'reasoning') return { ...message, live: { ...message.live, reasoning: message.live.reasoning + event.delta, reasoningStartedAt: message.live.reasoningStartedAt ?? now } }
      return { ...message, live: { ...message.live, status: event.type, finishedAt: now, error: event.type === 'error' ? event.message : undefined, usage: event.type === 'completed' ? event.usage : undefined } }
    }) })))
    if (event.type !== 'text' && event.type !== 'reasoning') {
      for (const [id, run] of activeRuns.current) if (run === event.id) activeRuns.current.delete(id)
    }
  }
  useEffect(() => window.tidecodeAi?.onRunEvent(applyEvent), [])

  function send(text: string, profileId: string, model: string, effort?: string) {
    const bridge = window.tidecodeAi
    if (!bridge || !historyReady || active?.loaded === false || !model || active?.archived || (active?.providerProfileId && active.providerProfileId !== profileId) || (activeId && activeRuns.current.has(activeId))) return false
    const updatedAt = Date.now(), runId = crypto.randomUUID()
    const id = active?.id ?? (editorView && activeId ? activeId : crypto.randomUUID())
    const messages: ChatMessage[] = [{ role: 'user', text }, { role: 'assistant', text: '', live: { id: runId, status: 'running', reasoning: '', model, startedAt: updatedAt } }]
    const title = active?.title ?? (draftTitle.trim() || text.replace(/\s+/g, ' ').slice(0,100)).slice(0,500)
    accessed.current.set(id,updatedAt)
    activeRuns.current.set(id, runId)
    if (active) {
      setConversations(previous => previous.map(conversation => conversation.id === id ? { ...conversation, providerProfileId: profileId, updatedAt, messages: [...conversation.messages, ...messages] } : conversation))
    } else {
      const conversation: Conversation = { id, title, projectId: currentProjectId, providerProfileId: profileId, updatedAt, messages, loaded: true, pinned: false, archived: false }
      setConversations(previous => [conversation, ...previous])
      if (editorView) { editorTabs.open(currentProjectId, id); editorTabs.updateDraft(id, { title: '' }) }
      setActiveId(id)
      if (projectId === ARCHIVED_PROJECT) setProjectId(ALL_PROJECTS)
    }
    void bridge.start({ id: runId, profileId, model, effort, threadId: id, projectId: currentProjectId, title, text }).then(result => {
      if (!result.ok) applyEvent({ id: runId, type: 'error', message: result.message })
    }).catch(() => applyEvent({ id: runId, type: 'error', message: 'Could not start the ChatGPT request.' }))
    return true
  }
  function cancelActive() {
    const id = activeId ? activeRuns.current.get(activeId) : undefined
    if (id) void window.tidecodeAi?.cancel(id)
  }

  function decideMockAction(id: string, decision: ApprovalDecision) {
    const decidedAt = Date.now()
    setConversations(previous => previous.map(conversation => conversation.id !== activeId ? conversation : ({
      ...conversation,
      messages: conversation.messages.map(message => message.demo?.id === id && !message.demo.decision ?
        { ...message, demo: { ...message.demo, decision, decidedAt } } : message),
    })))
  }

  return {
    conversations,
    historyLoading, historyError, retryHistory: () => { setHistoryError(undefined); retryHistory(value => value + 1) }, deleteArchived,
    projects,
    projectId,
    currentProjectId,
    switchProject,
    setProjectId,
    active,
    editorTabs: {
      ids: deck?.tabs ?? [],
      activeId: editorView ? activeId ?? undefined : undefined,
      allIds: Object.values(editorTabs.decks).flatMap(deck => deck.tabs),
      projectFor: (id: string) => Object.entries(editorTabs.decks).find(([, deck]) => deck.tabs.includes(id))?.[0],
      draft: editorDraft,
      draftFor: editorTabs.draftFor,
      scrollFor: editorTabs.scrollFor,
      approvalFor: editorTabs.approvalFor,
      setDraftText: (text: string) => { if (activeId) editorTabs.updateDraft(activeId, { text }) },
      renameDraft: (id: string, title: string) => editorTabs.updateDraft(id, { title }),
      select: (id: string) => { if (deck?.tabs.includes(id)) activateEditorTab(id) },
      close: closeEditorTab,
    },
    draftVersion,
    draftTitle,
    setDraftTitle,
    newChat,
    selectChat,
    rememberProject,
    renameChat,
    togglePin,
    toggleArchive,
    send, cancelActive,
    approvalMode,
    setApprovalMode,
    decideMockAction,
  }
}

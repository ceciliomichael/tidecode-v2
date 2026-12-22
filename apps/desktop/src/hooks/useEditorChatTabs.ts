import { useCallback, useRef, useState } from 'react'
import { blankComposer, prependRecoveredDraft, type ComposerDraft } from '../shared/composerMentions'
import type { ChatApprovalState } from '../components/chat/ChatMessages'
import type { ChatScrollState } from '../components/chat/useChatFollowScroll'

interface EditorChatDeck {
  tabs: string[]
  active: string
}

interface EditorChatDraft extends ComposerDraft {
  title: string
}

const emptyDraft: EditorChatDraft = { ...blankComposer, title: '' }

function activate(deck: EditorChatDeck | undefined, id: string): EditorChatDeck {
  if (deck?.active === id) return deck
  return {
    tabs: deck?.tabs.includes(id) ? deck.tabs : [...(deck?.tabs ?? []), id],
    active: id,
  }
}

/** Session-only project decks. Blank tab IDs become conversation IDs on first send. */
export function useEditorChatTabs() {
  const [decks, setDecks] = useState<Record<string, EditorChatDeck>>({})
  const [drafts, setDrafts] = useState<Record<string, EditorChatDraft>>({})
  const scroll = useRef(new Map<string, ChatScrollState>())
  const approvals = useRef(new Map<string, ChatApprovalState>())

  const open = useCallback((project: string, id: string) => {
    setDecks(previous => {
      const next = activate(previous[project], id)
      return next === previous[project] ? previous : { ...previous, [project]: next }
    })
  }, [])

  function close(project: string, id: string) {
    const deck = decks[project]
    if (!deck?.tabs.includes(id)) return deck?.active
    const index = deck.tabs.indexOf(id)
    const tabs = deck.tabs.filter(tab => tab !== id)
    const active = deck.active !== id ? deck.active : tabs[index] ?? tabs[index - 1] ?? crypto.randomUUID()
    const next = {
      tabs: tabs.length ? tabs : [active],
      active,
    }
    setDecks(previous => ({ ...previous, [project]: next }))
    setDrafts(previous => {
      if (!previous[id]) return previous
      const rest = { ...previous }; delete rest[id]
      return rest
    })
    scroll.current.delete(id)
    approvals.current.delete(id)
    return active
  }

  const updateDraft = useCallback((id: string, patch: Partial<EditorChatDraft>) => {
    setDrafts(previous => {
      const next = { ...(previous[id] ?? emptyDraft), ...patch }
      if (next.text === previous[id]?.text && next.title === previous[id]?.title && next.mentions === previous[id]?.mentions) return previous
      if (!next.text && !next.title) {
        if (!previous[id]) return previous
        const rest = { ...previous }; delete rest[id]
        return rest
      }
      return { ...previous, [id]: next }
    })
  }, [])

  function scrollFor(id: string) {
    let saved = scroll.current.get(id)
    if (!saved) {
      saved = { top: 0, following: true }
      scroll.current.set(id, saved)
    }
    return saved
  }

  const recoverDraft = useCallback((id: string, original: ComposerDraft, title: string) => {
    setDrafts(previous => {
      const current = previous[id] ?? emptyDraft
      return { ...previous, [id]: { title: current.title || title, ...prependRecoveredDraft(original, current) } }
    })
  }, [])

  function approvalFor(id: string) {
    let saved = approvals.current.get(id)
    if (!saved) {
      saved = {}
      approvals.current.set(id, saved)
    }
    return saved
  }

  return { decks, open, close, draftFor: (id: string) => drafts[id] ?? emptyDraft, updateDraft, recoverDraft, scrollFor, approvalFor }
}

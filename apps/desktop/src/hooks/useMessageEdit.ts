import { useLayoutEffect, useRef, useState } from 'react'
import { messageWithFilePaths, type ComposerDraft } from '../shared/composerMentions'
import type { ChatMessage } from '../components/chat/ChatMessages'
import type { Conversation, useConversations } from './useConversations'

interface Session {
  threadId: string; turnId: string; tail: string; draft: ComposerDraft
  confirming: boolean; busy: boolean
}

export function useMessageEdit(active: Conversation | undefined, editor: boolean, cancel: ReturnType<typeof useConversations>['cancelThread']) {
  const [session, setSession] = useState<Session | null>(null)
  const epoch = useRef(0)
  const submitting = useRef(false)
  useLayoutEffect(() => {
    epoch.current++; submitting.current = false; setSession(null)
  }, [active?.id, active?.archived, editor])
  const edit = session && session.threadId === active?.id && !active.archived ? session : null

  async function begin(row: ChatMessage) {
    if (!row.turnId || !active || active.archived || active.loaded === false || submitting.current) return
    const index = active.messages.findIndex(message => message.turnId === row.turnId && message.role === 'user')
    const tail = active.messages.at(-1)
    if (index < 0 || !tail?.live) return
    const ticket = ++epoch.current
    if (tail.live.status === 'running') {
      const early = row.turnId === tail.live.id && !tail.text
      const result = await cancel(active.id, early)
      if (ticket !== epoch.current || result === 'withdrawn' || result === 'error') return
    }
    if (ticket !== epoch.current) return
    setSession({ threadId: active.id, turnId: row.turnId, tail: tail.live.id,
      draft: row.draft ?? { text: row.text, mentions: [] }, confirming: false, busy: false })
  }
  function patch(change: Partial<Session>) {
    setSession(current => current && current.threadId === active?.id ? { ...current, ...change } : current)
  }
  function dismiss() {
    if (submitting.current) return
    epoch.current++; setSession(null)
  }
  async function confirm(replace: (text: string, draft: ComposerDraft, guard: { turnId: string; expectedTailId: string }) => Promise<boolean>) {
    if (!edit?.confirming || submitting.current || active?.id !== edit.threadId || active.archived) return
    const ticket = epoch.current
    submitting.current = true; patch({ busy: true })
    try {
      const ok = await replace(messageWithFilePaths(edit.draft).trim(), edit.draft, { turnId: edit.turnId, expectedTailId: edit.tail })
      if (ticket === epoch.current) {
        if (ok) setSession(null)
        else patch({ busy: false, confirming: false })
      }
    } finally { if (ticket === epoch.current) submitting.current = false }
  }
  return { edit, begin, dismiss, confirm,
    change: (draft: ComposerDraft) => { if (!submitting.current) patch({ draft }) },
    request: () => { if (!edit || !edit.draft.text.trim() || submitting.current) return false; patch({ confirming: true }); return true },
    cancelConfirmation: () => { if (!submitting.current) patch({confirming:false}) },
  }
}

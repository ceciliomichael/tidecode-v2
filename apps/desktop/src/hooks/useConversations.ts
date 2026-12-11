import { useState } from 'react'
import type { ChatMessage } from '../components/chat/ChatMessages'

export interface Conversation {
  id: string
  title: string
  projectId: string
  updatedAt: number
  messages: ChatMessage[]
  pinned: boolean
  archived: boolean
}

export interface ChatProject {
  id: string
  name: string
}

export const ALL_PROJECTS = 'all'
export const CHATS_PROJECT = 'chats'
export const ARCHIVED_PROJECT = 'archived'

const mockResponse: ChatMessage = {
  role: 'assistant',
  text: 'This is a mock response. Once the coding agent is connected, I can inspect your project, explain the approach, and help implement your request.',
}

export function useConversations() {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [projects, setProjects] = useState<ChatProject[]>([])
  const [projectId, setProjectId] = useState(CHATS_PROJECT)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draftVersion, setDraftVersion] = useState(0)

  const active = conversations.find((conversation) => conversation.id === activeId)

  function newChat() {
    if (projectId === ARCHIVED_PROJECT) setProjectId(CHATS_PROJECT)
    setActiveId(null)
    setDraftVersion((version) => version + 1)
  }

  function selectChat(id: string) {
    if (id === activeId) return
    setActiveId(id)
    setDraftVersion((version) => version + 1)
  }

  function createProject(name: string) {
    const project = { id: crypto.randomUUID(), name }
    setProjects((previous) => [...previous, project])
    setProjectId(project.id)
    setActiveId(null)
    setDraftVersion((version) => version + 1)
  }

  function togglePin(id: string) {
    setConversations((previous) => previous.map((conversation) =>
      conversation.id === id && !conversation.archived
        ? { ...conversation, pinned: !conversation.pinned }
        : conversation,
    ))
  }

  function toggleArchive(id: string) {
    setConversations((previous) => previous.map((conversation) =>
      conversation.id === id
        ? { ...conversation, archived: !conversation.archived, pinned: false }
        : conversation,
    ))
    if (activeId === id) {
      setActiveId(null)
      setDraftVersion((version) => version + 1)
    }
  }

  function send(text: string) {
    if (active?.archived) return
    const messages: ChatMessage[] = [{ role: 'user', text }, mockResponse]
    const updatedAt = Date.now()

    if (activeId) {
      setConversations((previous) =>
        previous.map((conversation) => {
          if (conversation.id !== activeId) return conversation
          return {
            ...conversation,
            updatedAt,
            messages: [...conversation.messages, ...messages],
          }
        }),
      )
      return
    }

    const id = crypto.randomUUID()
    const title = text.replace(/\s+/g, ' ').slice(0, 100)
    const conversation: Conversation = {
      id,
      title,
      projectId: projectId === ALL_PROJECTS || projectId === ARCHIVED_PROJECT ? CHATS_PROJECT : projectId,
      updatedAt,
      messages,
      pinned: false,
      archived: false,
    }
    setConversations((previous) => [conversation, ...previous])
    setActiveId(id)
    if (projectId === ARCHIVED_PROJECT) setProjectId(CHATS_PROJECT)
  }

  return {
    conversations,
    projects,
    projectId,
    setProjectId,
    active,
    draftVersion,
    newChat,
    selectChat,
    createProject,
    togglePin,
    toggleArchive,
    send,
  }
}

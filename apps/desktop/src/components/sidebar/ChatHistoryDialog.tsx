import { MessageSquareText } from 'lucide-react'
import type { ChatProject, Conversation } from '../../hooks/useConversations'
import type { AppLanguage } from '../../hooks/useAppSettings'
import { CommandPalette } from '../ui/components/command-palette/CommandPalette'
import styles from './ChatDialogs.module.css'

interface Props {
  conversations: Conversation[]
  projects: ChatProject[]
  language: AppLanguage
  onSelectChat: (id: string) => void
  onClose: () => void
}

export function ChatHistoryDialog({ conversations, projects, language, onSelectChat, onClose }: Props) {
  const date = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric' })
  const items = [...conversations].sort((a, b) => Number(a.archived) - Number(b.archived) || b.updatedAt - a.updatedAt).map(thread => ({
    id: 'thread-' + thread.id,
    label: thread.title,
    description: projects.find(project => project.id === thread.projectId)?.name ?? 'Chats',
    trailingContent: date.format(thread.updatedAt),
    group: thread.archived ? 'Archived threads' : 'Recent threads',
    icon: <MessageSquareText />,
    onSelect: () => onSelectChat(thread.id),
  }))
  return <CommandPalette open title="Chat history" searchLabel="Search chat history" placeholder="Search threads and projects..." items={items} filter="substring" emptyContent="No matching threads." closeOnSelect={false} onOpenChange={open => { if (!open) onClose() }} className={`${styles.palette} ${styles.historyPalette}`} />
}

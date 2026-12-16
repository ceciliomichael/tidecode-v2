import { useState } from 'react'
import { ChevronRight, Folder, FolderPlus, MessageSquareText, Settings, SquarePen } from 'lucide-react'
import { ALL_PROJECTS, ARCHIVED_PROJECT, CHATS_PROJECT, type ChatProject, type Conversation } from '../../hooks/useConversations'
import type { AppLanguage } from '../../hooks/useAppSettings'
import { CommandPalette, type CommandItem } from '../ui/components/command-palette/CommandPalette'
import styles from './ChatDialogs.module.css'

interface NewChatDialogProps {
  conversations: Conversation[]
  projects: ChatProject[]
  projectId: string
  activeProjectId?: string
  language: AppLanguage
  onNewChat: (id: string) => void
  onSelectChat: (id: string) => void
  onAddProject: () => void
  onOpenSettings: () => void
  onClose: () => void
}

export function NewChatDialog({
  conversations, projects, projectId, activeProjectId, language,
  onNewChat, onSelectChat, onAddProject, onOpenSettings, onClose,
}: NewChatDialogProps) {
  const [choosingProject, setChoosingProject] = useState(false)
  const [query, setQuery] = useState('')
  const recent = conversations.filter((conversation) => !conversation.archived)
    .sort((a, b) => b.updatedAt - a.updatedAt)
  const targetId = projectId === ALL_PROJECTS
    ? activeProjectId ?? recent[0]?.projectId ?? CHATS_PROJECT
    : projectId === ARCHIVED_PROJECT ? CHATS_PROJECT : projectId
  const target = projects.find((project) => project.id === targetId) ?? { id: CHATS_PROJECT, name: 'Chats' }
  const dateFormat = new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric' })
  const relativeFormat = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
  function formatUpdatedAt(timestamp: number) {
    const minutes = Math.floor(Math.max(0, Date.now() - timestamp) / 60_000)
    if (minutes === 0) return 'Just now'
    if (minutes < 60) return relativeFormat.format(-minutes, 'minute')
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return relativeFormat.format(-hours, 'hour')
    const days = Math.floor(hours / 24)
    return days < 7 ? relativeFormat.format(-days, 'day') : dateFormat.format(timestamp)
  }
  const recentResults = query.trim() ? recent : recent.slice(0, 10)

  function chooseProject() {
    setQuery('')
    setChoosingProject(true)
  }

  const items: CommandItem[] = [
    {
      id: 'new-thread',
      label: 'New thread in ' + target.name,
      labelContent: <>New thread in <strong>{target.name}</strong></>,
      icon: <SquarePen />,
      group: 'Actions',
      onSelect: () => onNewChat(target.id),
    },
    {
      id: 'choose-project',
      label: 'New thread in...',
      trailingContent: <ChevronRight size={18} strokeWidth={2} />,
      icon: <SquarePen />,
      group: 'Actions',
      keywords: ['choose project'],
      onSelect: chooseProject,
    },
    { id: 'add-project', label: 'Add project', icon: <FolderPlus />, group: 'Actions', onSelect: onAddProject },
    { id: 'settings', label: 'Open settings', icon: <Settings />, group: 'Actions', onSelect: onOpenSettings },
    ...recentResults.map((conversation): CommandItem => ({
      id: 'thread-' + conversation.id,
      label: conversation.title,
      description: projects.find((project) => project.id === conversation.projectId)?.name ?? 'Chats',
      trailingContent: formatUpdatedAt(conversation.updatedAt),
      icon: <MessageSquareText />,
      group: 'Recent threads',
      onSelect: () => onSelectChat(conversation.id),
    })),
  ]

  const projectItems: CommandItem[] = [
    { id: CHATS_PROJECT, name: 'Chats', group: 'Projects' },
    ...projects.map((project) => ({ ...project, group: 'Your projects' })),
  ].map((project) => ({
    id: project.id,
    label: project.name,
    group: project.group,
    icon: <Folder />,
    onSelect: () => onNewChat(project.id),
  }))

  return (
    <CommandPalette
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      onCancel={(event) => {
        if (choosingProject) {
          event.preventDefault()
          setQuery('')
          setChoosingProject(false)
        }
      }}
      title={choosingProject ? 'New thread in project' : 'Commands, projects, and threads'}
      searchLabel={choosingProject ? 'Search projects' : 'Search commands, projects, and threads'}
      placeholder={choosingProject ? 'Search projects...' : 'Search commands, projects, and threads...'}
      value={query}
      onValueChange={setQuery}
      items={choosingProject ? projectItems : items}
      emptyContent={choosingProject ? 'No matching projects.' : 'No matching commands or threads.'}
      filter="substring"
      closeOnSelect={false}
      className={styles.palette}
    />
  )
}

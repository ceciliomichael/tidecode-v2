import { useState } from 'react'
import { Archive, ChevronDown, Folder, FolderPlus, ListFilter, MessageSquare, Search, Settings } from 'lucide-react'
import { Button, IconButton } from '../ui/components/button/Button'
import { DropdownMenu } from '../ui/components/dropdown-menu/DropdownMenu'
import { EmptyState } from '../ui/components/empty-state/EmptyState'
import { Input } from '../ui/components/input/Input'
import { SidebarContent, SidebarFooter, SidebarHeader, SidebarItem } from '../ui/components/sidebar/Sidebar'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import { ALL_PROJECTS, ARCHIVED_PROJECT, CHATS_PROJECT, type ChatProject, type Conversation } from '../../hooks/useConversations'
import type { AppLanguage } from '../../hooks/useAppSettings'
import { ThreadItem } from './ThreadItem'
import styles from './ChatSidebar.module.css'

interface ChatSidebarProps {
  conversations: Conversation[]
  projects: ChatProject[]
  projectId: string
  activeId: string | undefined
  language: AppLanguage
  onPin: (id: string) => void
  onArchive: (id: string) => void
  query: string
  onQueryChange: (query: string) => void
  onOpenProjects: () => void
  onSelectChat: (id: string) => void
  onAddProject: () => void
  onOpenSettings?: () => void
}

export function ChatSidebar({
  conversations, projects, projectId, activeId, language, onPin, onArchive,
  query, onQueryChange, onOpenProjects, onSelectChat, onAddProject, onOpenSettings,
}: ChatSidebarProps) {
  const [sortByTitle, setSortByTitle] = useState(false)

  const options = [
    { value: CHATS_PROJECT, label: 'Chats' },
    { value: ALL_PROJECTS, label: 'All threads' },
    { value: ARCHIVED_PROJECT, label: 'Archived' },
    ...projects.map((project) => ({ value: project.id, label: project.name })),
  ]
  const projectLabel = options.find((option) => option.value === projectId)?.label ?? 'Chats'
  const search = query.trim().toLowerCase()
  const visible = conversations
    .filter((conversation) => {
      const name = projects.find((project) => project.id === conversation.projectId)?.name ?? 'Chats'
      const matchesProject = projectId === ARCHIVED_PROJECT
        ? conversation.archived
        : !conversation.archived && (projectId === ALL_PROJECTS || conversation.projectId === projectId)
      const matchesQuery = !search || conversation.title.toLowerCase().includes(search) || name.toLowerCase().includes(search)
      return matchesProject && matchesQuery
    })
    .sort((a, b) => Number(b.pinned) - Number(a.pinned) || (sortByTitle ? a.title.localeCompare(b.title, language) : b.updatedAt - a.updatedAt))

  return (
    <>
      <SidebarHeader className={styles.header}>
        <Input
          aria-label="Search threads and projects"
          placeholder="Search threads and projects"
          leadingIcon={<Search size={16} />}
          value={query}
          onValueChange={onQueryChange}
          variant="outline"
          className={styles.search}
        />
        <div className={styles.projectRow}>
          <DropdownMenu
            label="Filter threads"
            iconOnly
            triggerContent={<ListFilter size={18} />}
            triggerProps={{ variant: 'ghost', size: 'md' }}
            items={[
              { id: 'recent', label: 'Most recent' + (sortByTitle ? '' : ' (selected)'), onSelect: () => setSortByTitle(false) },
              { id: 'title', label: 'Title' + (sortByTitle ? ' (selected)' : ''), onSelect: () => setSortByTitle(true) },
            ]}
          />
          <div className={styles.projectSelector}>
            <Button
              aria-label={'Select project: ' + projectLabel}
              aria-haspopup="dialog"
              leadingIcon={<Folder size={17} />}
              trailingIcon={<ChevronDown size={16} />}
              variant="ghost"
              align="start"
              onClick={onOpenProjects}
            >
              {projectLabel}
            </Button>
          </div>
          <Tooltip content="Add project" side="bottom">
            <IconButton
              variant="ghost"
              label="Add project"
              onClick={onAddProject}
            >
              <FolderPlus size={18} />
            </IconButton>
          </Tooltip>
        </div>
      </SidebarHeader>

      <SidebarContent aria-label="Conversation history" className={styles.history}>
        {visible.map((conversation) => (
          <ThreadItem
            key={conversation.id}
            conversation={conversation}
            active={conversation.id === activeId}
            language={language}
            onSelect={() => onSelectChat(conversation.id)}
            onPin={() => onPin(conversation.id)}
            onArchive={() => onArchive(conversation.id)}
          />
        ))}
        {visible.length === 0 && (
          <EmptyState
            size="compact"
            className={styles.empty}
            title={search ? 'No matching threads' : projectId === ARCHIVED_PROJECT ? 'No archived threads' : 'No conversations yet'}
            description={search ? 'Try a different search.' : projectId === ARCHIVED_PROJECT ? 'Archived threads appear here.' : 'Start a new chat to see it here.'}
            icon={search ? <Search size={16} /> : projectId === ARCHIVED_PROJECT ? <Archive size={16} /> : <MessageSquare size={16} />}
          />
        )}
      </SidebarContent>

      {onOpenSettings && <SidebarFooter className={styles.footer}>
        <SidebarItem icon={<Settings size={18} />} onClick={onOpenSettings}>
          Settings
        </SidebarItem>
      </SidebarFooter>}

    </>
  )
}

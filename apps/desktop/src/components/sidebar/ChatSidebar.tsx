import { useState, type FormEvent } from 'react'
import { Archive, Folder, FolderPlus, ListFilter, MessageSquare, Search, Settings } from 'lucide-react'
import { Button, IconButton } from '../ui/components/button/Button'
import { Dialog } from '../ui/components/dialog/Dialog'
import { DropdownMenu } from '../ui/components/dropdown-menu/DropdownMenu'
import { EmptyState } from '../ui/components/empty-state/EmptyState'
import { Input } from '../ui/components/input/Input'
import { Select } from '../ui/components/select/Select'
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
  onSelectProject: (id: string) => void
  onSelectChat: (id: string) => void
  onCreateProject: (name: string) => void
  onOpenSettings: () => void
}

export function ChatSidebar({
  conversations, projects, projectId, activeId, language, onPin, onArchive,
  onSelectProject, onSelectChat, onCreateProject, onOpenSettings,
}: ChatSidebarProps) {
  const [query, setQuery] = useState('')
  const [projectDialogOpen, setProjectDialogOpen] = useState(false)
  const [projectName, setProjectName] = useState('')
  const [sortByTitle, setSortByTitle] = useState(false)

  const options = [
    { value: CHATS_PROJECT, label: 'Chats' },
    { value: ALL_PROJECTS, label: 'All threads' },
    { value: ARCHIVED_PROJECT, label: 'Archived' },
    ...projects.map((project) => ({ value: project.id, label: project.name })),
  ]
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

  function createProject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = projectName.trim()
    if (!name) return
    onCreateProject(name)
    setProjectDialogOpen(false)
    setProjectName('')
    setQuery('')
  }

  return (
    <>
      <SidebarHeader className={styles.header}>
        <Input
          aria-label="Search threads and projects"
          placeholder="Search threads and projects"
          leadingIcon={<Search size={16} />}
          value={query}
          onValueChange={setQuery}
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
            <Select
              label="Project"
              leadingIcon={<Folder size={17} />}
              options={options}
              value={projectId}
              onValueChange={onSelectProject}
              variant="ghost"
            />
          </div>
          <Tooltip content="Add project" side="bottom">
            <IconButton
              variant="ghost"
              label="Add project"
              onClick={() => setProjectDialogOpen(true)}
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

      <SidebarFooter className={styles.footer}>
        <SidebarItem icon={<Settings size={18} />} onClick={onOpenSettings}>
          Settings
        </SidebarItem>
      </SidebarFooter>

      <Dialog
        title="New project"
        description="Create a local project group for organizing demo conversations."
        open={projectDialogOpen}
        onOpenChange={setProjectDialogOpen}
        size="sm"
      >
        <form className={styles.projectForm} onSubmit={createProject}>
          <Input
            aria-label="Project name"
            placeholder="Project name"
            value={projectName}
            onValueChange={setProjectName}
            autoFocus
          />
          <div className={styles.dialogActions}>
            <Button variant="ghost" onClick={() => setProjectDialogOpen(false)}>Cancel</Button>
            <Button type="submit" variant="primary" disabled={!projectName.trim()}>Create project</Button>
          </div>
        </form>
      </Dialog>
    </>
  )
}

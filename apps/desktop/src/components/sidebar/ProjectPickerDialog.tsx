import { useState, type FormEvent } from 'react'
import { Archive, Check, Folder, Layers } from 'lucide-react'
import { ALL_PROJECTS, ARCHIVED_PROJECT, CHATS_PROJECT, type ChatProject } from '../../hooks/useConversations'
import { Button } from '../ui/components/button/Button'
import { CommandPalette, type CommandItem } from '../ui/components/command-palette/CommandPalette'
import { Dialog } from '../ui/components/dialog/Dialog'
import { Input } from '../ui/components/input/Input'
import styles from './ChatDialogs.module.css'

interface ProjectPickerDialogProps {
  projects: ChatProject[]
  selectedId: string
  forNewChat?: boolean
  onSelect: (id: string) => void
  onClose: () => void
  onBack?: () => void
}

export function ProjectPickerDialog({
  projects, selectedId, forNewChat = false, onSelect, onClose, onBack,
}: ProjectPickerDialogProps) {
  const options = [
    { id: CHATS_PROJECT, name: 'Chats', icon: <Folder />, group: 'Projects' },
    ...(!forNewChat ? [
      { id: ALL_PROJECTS, name: 'All threads', icon: <Layers />, group: 'Projects' },
      { id: ARCHIVED_PROJECT, name: 'Archived', icon: <Archive />, group: 'Projects' },
    ] : []),
    ...projects.map((project) => ({ ...project, icon: <Folder />, group: 'Your projects' })),
  ]
  const items: CommandItem[] = options.map((option) => ({
    id: option.id,
    label: option.name,
    group: option.group,
    icon: !forNewChat && option.id === selectedId ? <Check /> : option.icon,
    onSelect: () => onSelect(option.id),
  }))

  return (
    <CommandPalette
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      onCancel={(event) => {
        if (onBack) {
          event.preventDefault()
          onBack()
        }
      }}
      title={forNewChat ? 'New thread in project' : 'Select project'}
      searchLabel="Search projects"
      placeholder="Search projects..."
      emptyContent="No matching projects."
      items={items}
      filter="substring"
      closeOnSelect={false}
      className={styles.palette}
    />
  )
}

interface CreateProjectDialogProps {
  onCreate: (name: string) => void
  onClose: () => void
}

export function CreateProjectDialog({ onCreate, onClose }: CreateProjectDialogProps) {
  const [name, setName] = useState('')

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = name.trim()
    if (trimmed) onCreate(trimmed)
  }

  return (
    <Dialog
      title="New project"
      description="Create a local project group for organizing demo conversations."
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      size="sm"
    >
      <form className={styles.projectForm} onSubmit={submit}>
        <Input aria-label="Project name" placeholder="Project name" value={name} onValueChange={setName} autoFocus />
        <div className={styles.dialogActions}>
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" disabled={!name.trim()}>Create project</Button>
        </div>
      </form>
    </Dialog>
  )
}

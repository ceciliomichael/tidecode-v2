import { useState, type FormEvent } from 'react'
import { Check, Folder, FolderPlus } from 'lucide-react'
import type { ChatProject } from '../../hooks/useConversations'
import { Button } from '../ui/components/button/Button'
import { CommandPalette, type CommandItem } from '../ui/components/command-palette/CommandPalette'
import { Dialog } from '../ui/components/dialog/Dialog'
import { Input } from '../ui/components/input/Input'
import styles from './ChatDialogs.module.css'

interface ProjectPickerDialogProps {
  projects: ChatProject[]
  selectedId: string | null
  onAddProject: () => void
  onSelect: (id: string) => void
  onClose: () => void
}

export function ProjectPickerDialog({
  projects, selectedId, onSelect, onClose, onAddProject,
}: ProjectPickerDialogProps) {
  const items: CommandItem[] = projects.map(project => ({
    id: project.id,
    label: project.name,
    group: 'Your projects',
    icon: project.id === selectedId ? <Check /> : <Folder />,
    trailingContent: project.id === selectedId ? 'Current project' : undefined,
    onSelect: () => onSelect(project.id),
  }))
  items.push({
    id: 'add-project',
    label: 'Add project',
    group: projects.length ? 'Actions' : 'No projects yet',
    icon: <FolderPlus />,
    onSelect: onAddProject,
  })

  return (
    <CommandPalette
      open
      onOpenChange={(open) => { if (!open) onClose() }}
      title="Select project"
      searchLabel="Search projects"
      placeholder="Search projects"
      emptyContent={projects.length ? 'No matching projects.' : 'No projects yet'}
      items={items}
      filter="substring"
      closeOnSelect={false}
      className={`${styles.palette} ${styles.projectPalette}`}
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

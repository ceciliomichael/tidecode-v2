import { GitBranch, GitCompareArrows, X } from 'lucide-react'
import { IconButton } from '../ui/components/button/Button'
import { EmptyState } from '../ui/components/empty-state/EmptyState'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import styles from './ChatWorkspacePanels.module.css'
import { SourceControlMock } from '../source-control/SourceControlMock'

const panels = {
  source: { title: 'Source Control', Icon: GitBranch },
  diff: { title: 'Diff', message: 'Workspace changes are not connected yet.', Icon: GitCompareArrows },
}

export type ChatWorkspaceTool = keyof typeof panels

export function ChatWorkspacePanelActions({ active, onToggle }: {
  active: ChatWorkspaceTool | null
  onToggle: (panel: ChatWorkspaceTool) => void
}) {
  return (Object.keys(panels) as ChatWorkspaceTool[]).map(id => {
    const { title, Icon } = panels[id]
    return <Tooltip key={id} content={title} side="bottom">
      <IconButton label={title} aria-pressed={active === id} size="sm" variant="ghost" onClick={() => onToggle(id)}>
        <Icon size={17} />
      </IconButton>
    </Tooltip>
  })
}

export function ChatWorkspacePanel({ tool, onClose }: { tool: ChatWorkspaceTool; onClose: () => void }) {
  if (tool === 'source') return <aside className={styles.panel} aria-label="Source Control panel" data-chat-workspace-panel="">
    <SourceControlMock onClose={onClose} />
  </aside>
  const { title, message, Icon } = panels[tool]
  return (
    <aside className={styles.panel} aria-label={title + ' panel'} data-chat-workspace-panel="">
      <header className={styles.header}>
        <span>{title}</span>
        <IconButton label={'Close ' + title + ' panel'} size="sm" variant="ghost" onClick={onClose}><X size={16} /></IconButton>
      </header>
      <div className={styles.empty}>
        <EmptyState size="compact" icon={<Icon size={24} />} title={title} description={message} />
      </div>
    </aside>
  )
}

import { Archive, ArchiveRestore, Pin, PinOff, Trash2 } from 'lucide-react'
import { IconButton } from '../ui/components/button/Button'
import { SidebarItem } from '../ui/components/sidebar/Sidebar'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import type { Conversation } from '../../hooks/useConversations'
import type { AppLanguage } from '../../hooks/useAppSettings'
import styles from './ThreadItem.module.css'

interface ThreadItemProps {
  conversation: Conversation
  active: boolean
  language: AppLanguage
  onSelect: () => void
  onPin: () => void
  onArchive: () => void
  onDelete: () => void
}

function updatedLabel(timestamp: number, language: AppLanguage) {
  const days = Math.max(0, Math.floor((Date.now() - timestamp) / 86_400_000))
  if (days < 7) return new Intl.RelativeTimeFormat(language, { numeric: 'auto' }).format(-days, 'day')
  return new Intl.DateTimeFormat(language, { month: 'short', day: 'numeric' }).format(timestamp)
}

export function ThreadItem({ conversation, active, language, onSelect, onPin, onArchive, onDelete }: ThreadItemProps) {
  const pinLabel = conversation.pinned ? 'Unpin thread' : 'Pin thread'
  const archiveLabel = conversation.archived ? 'Restore thread' : 'Archive thread'
  return (
    <div className={styles.row} data-active={active} data-pinned={conversation.pinned}>
      <SidebarItem className={styles.thread} active={active} onClick={onSelect}>
        {conversation.title}
      </SidebarItem>
      {!conversation.archived && <span className={styles.timestamp}>{updatedLabel(conversation.updatedAt, language)}</span>}
      <div className={styles.actions}>
        {!conversation.archived && (
          <Tooltip content={pinLabel}>
            <IconButton className={styles.pin} label={pinLabel + ' ' + conversation.title} size="sm" variant="ghost" shape="circle" onClick={onPin}>
              {conversation.pinned ? <PinOff size={14} /> : <Pin size={14} />}
            </IconButton>
          </Tooltip>
        )}
        <Tooltip content={archiveLabel}>
          <IconButton className={styles.archive} label={archiveLabel + ' ' + conversation.title} size="sm" variant="ghost" shape="circle" onClick={onArchive}>
            {conversation.archived ? <ArchiveRestore size={14} /> : <Archive size={14} />}
          </IconButton>
        </Tooltip>
        {conversation.archived && <Tooltip content="Delete permanently"><IconButton className={styles.archive} label={'Delete thread ' + conversation.title} size="sm" variant="ghost" shape="circle" onClick={onDelete}><Trash2 size={14} /></IconButton></Tooltip>}
      </div>
    </div>
  )
}

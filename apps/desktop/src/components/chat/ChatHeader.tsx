import { InlineEditableTitle } from './InlineEditableTitle'
import styles from './ChatHeader.module.css'

export function ChatHeader({ title, onRenameTitle }: { title: string; onRenameTitle?: (title: string) => void }) {
  return (
    <header className={styles.header}>
      {onRenameTitle ? (
        <InlineEditableTitle value={title} onSave={onRenameTitle} />
      ) : (
        <h1>{title}</h1>
      )}
    </header>
  )
}

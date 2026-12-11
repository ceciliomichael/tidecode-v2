import styles from './ChatHeader.module.css'

export function ChatHeader({ title }: { title: string }) {
  return (
    <header className={styles.header}>
      <h1 title={title}>{title}</h1>
    </header>
  )
}

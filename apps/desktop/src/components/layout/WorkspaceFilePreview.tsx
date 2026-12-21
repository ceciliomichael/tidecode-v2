import { useLayoutEffect, useRef } from 'react'
import { Markdown } from '../ui/components/markdown/Markdown'
import styles from './WorkspaceFilePreview.module.css'

export function WorkspaceFilePreview({ text }: { text: string }) {
  const preview = useRef<HTMLElement>(null)
  useLayoutEffect(() => { preview.current?.focus({ preventScroll: true }) }, [])
  return <div className={styles.frame}>
    <section ref={preview} className={styles.markdown} data-workspace-edge-fade aria-label="Markdown preview" tabIndex={0}>
    <Markdown content={text} extensions={{ directives: false, diagrams: false }}
      taskListMode="readonly"
      components={{
        a: ({ children }) => <span>{children}</span>,
        img: ({ alt }) => <span>{alt ?? 'Image'} (not loaded)</span>,
      }}
    />
    </section>
  </div>
}

import { createContext, useLayoutEffect, useRef, useState } from 'react'
import { DiffViewer } from '../ui/components/diff-viewer/DiffViewer'
import type { PreviewFileDiff } from './FileDiffPreview'
import styles from '../source-control/SourceControlPanel.module.css'

export const ChatDiffTabHost = createContext<((id: string, file: PreviewFileDiff, proposed?: boolean) => void) | null>(null)
export const ChatFolderRevealHost = createContext<((path: string) => void) | null>(null)

export function ChatDiffTab({ file, hideUnchanged, selected = true }: { file: PreviewFileDiff; hideUnchanged: boolean; selected?: boolean }) {
  const surface = useRef<HTMLElement>(null)
  const [height, setHeight] = useState(480)
  useLayoutEffect(() => {
    const body = surface.current
    if (!body) return
    const measure = () => { if (body.clientHeight > 0) setHeight(Math.max(100, body.clientHeight)) }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(body)
    return () => observer.disconnect()
  }, [])
  return <section ref={surface} aria-label="Chat change diff" data-editor-chat-diff={selected || undefined} className={styles.editorDiff}>
    <DiffViewer {...file} layout="stacked" mode="inline" hideUnchangedRegions={hideUnchanged} maxHeight={height}
      showHeader={false} copy={false} loadingFallback={null} />
  </section>
}

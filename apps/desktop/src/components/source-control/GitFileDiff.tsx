import { useEffect, useRef, useState } from 'react'
import type { GitDiff, GitDiffRequest } from '../../shared/projectGit'
import type { WorkspaceResult } from '../../shared/projectWorkspace'
import { DiffViewer } from '../ui/components/diff-viewer/DiffViewer'
import styles from './SourceControlPanel.module.css'

export function GitFileDiff({ projectId, request, inTab = false, hideUnchanged = true }: {
  projectId: string
  request: GitDiffRequest
  inTab?: boolean
  hideUnchanged?: boolean
}) {
  const [diff, setDiff] = useState<WorkspaceResult<GitDiff>>()
  const [maxHeight, setMaxHeight] = useState(480)
  const surface = useRef<HTMLElement>(null)
  useEffect(() => {
    let current = true
    const bridge = window.tidecodeProjects
    const remember = (result: WorkspaceResult<GitDiff>) => { if (current) setDiff(result) }
    if (bridge) void bridge.gitDiff(projectId, request).then(remember,
      () => remember({ ok: false, message: 'Could not load this diff.' }))
    return () => { current = false }
  }, [projectId, request])
  useEffect(() => {
    const body = surface.current
    if (!inTab || !body) return
    const measure = () => setMaxHeight(Math.max(100, body.clientHeight))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(body)
    return () => observer.disconnect()
  }, [inTab])
  return <section ref={surface} aria-label="Git file diff" aria-busy={!diff} className={inTab ? styles.editorDiff : undefined}>
    {diff?.ok ? <DiffViewer filename={request.path} oldContent={diff.value.before} newContent={diff.value.after}
      layout="stacked" mode={inTab ? 'inline' : 'compact'} hideUnchangedRegions={hideUnchanged} maxHeight={maxHeight}
      showHeader={false} copy={false} loadingFallback={null} />
      : diff && <p className={styles.clean} role="alert">{diff.message}</p>}
  </section>
}

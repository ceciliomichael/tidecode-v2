import { useEffect, useLayoutEffect, useState } from 'react'
import type { WorkspaceResult } from '../../shared/projectWorkspace'
import { sourcePreviewType } from '../../shared/projectPreview'
import { DiagramGalleryNavigation } from '../ui/components/diagram/DiagramGallery'
import { DiagramToolbar } from '../ui/components/diagram/DiagramToolbar'
import diagram from '../ui/components/diagram/Diagram.module.css'
import { useDiagramNavigation } from '../ui/components/diagram/viewer/useDiagramNavigation'
import type { ZoomMode } from '../ui/components/diagram/viewer/viewportGeometry'
import styles from './WorkspaceSvgPreview.module.css'

export function WorkspaceSvgPreview({ projectId, source, path, sourceText, onSelect }: {
  projectId: string
  source: string
  path: string
  sourceText?: string
  onSelect: (path: string) => void
}) {
  const folder = source.slice(0, Math.max(0, source.lastIndexOf('/')))
  const fileName = path.split('/').at(-1) ?? path
  const [entries, setEntries] = useState<string[]>([])
  const [folderNotice, setFolderNotice] = useState<string>()
  const [read, setRead] = useState<{ path: string; result: WorkspaceResult<string> }>()
  const [object, setObject] = useState<{ text: string; url: string }>()
  const [image, setImage] = useState<{ url: string; width: number; height: number }>()
  const [failed, setFailed] = useState<string>()
  const [zoom, setZoom] = useState<ZoomMode>('fit')
  const [resolvedZoom, setResolvedZoom] = useState(1)
  const [resetKey, setResetKey] = useState(0)

  useEffect(() => {
    let current = true
    const bridge = window.tidecodeProjects
    if (!bridge) return
    void bridge.listDirectory(projectId, folder).then(result => {
      if (!current) return
      if (!result.ok) { setFolderNotice('Other SVGs in this folder could not be listed.'); return }
      setEntries(result.value.entries
        .filter(item => item.kind === 'file' && sourcePreviewType(item.name) === 'svg')
        .map(item => folder ? folder + '/' + item.name : item.name))
      if (result.value.limited) setFolderNotice('This large folder is only partially listed.')
    }, () => { if (current) setFolderNotice('Other SVGs in this folder could not be listed.') })
    return () => { current = false }
  }, [folder, projectId])

  useEffect(() => {
    if (path === source) return
    let current = true
    const bridge = window.tidecodeProjects
    const remember = (result: WorkspaceResult<string>) => { if (current) setRead({ path, result }) }
    if (bridge) void bridge.readDocument(projectId, path).then(
      result => remember(result.ok ? { ok: true, value: result.value.text } : result),
      () => remember({ ok: false, message: 'The SVG could not be loaded.' }),
    )
    return () => { current = false }
  }, [path, projectId, source])

  const data = path === source ? undefined : read?.path === path ? read.result : undefined
  const text = path === source ? sourceText : data?.ok ? data.value : undefined
  useEffect(() => {
    if (text === undefined) return
    const url = URL.createObjectURL(new Blob([text], { type: 'image/svg+xml' }))
    setObject({ text, url })
    return () => URL.revokeObjectURL(url)
  }, [text])

  const url = object?.text === text ? object?.url : undefined
  const natural = image && image.url === url ? image : { width: 1, height: 1 }
  const ready = Boolean(image && image.url === url)
  const nav = useDiagramNavigation({
    natural, zoom, onZoomChange: setZoom, onResolvedZoom: setResolvedZoom, resetKey, gantt: false, active: true,
  })
  const viewport = nav.viewport
  useLayoutEffect(() => { viewport.current?.focus({ preventScroll: true }) }, [viewport])

  function fit() {
    setZoom('fit')
    setResetKey(value => value + 1)
  }
  function choose(next: string) {
    fit()
    onSelect(next)
  }

  const paths = entries.includes(source) ? entries : [source, ...entries]
  const index = paths.indexOf(path)
  const pageError = data && !data.ok ? data.message : failed && failed === url ? 'This SVG could not be displayed.' : undefined
  return <section className={diagram.expanded + ' ' + styles.preview} aria-label="SVG preview">
    <span className={styles.label}>SVG</span>
    <div ref={viewport} className={diagram.viewport} tabIndex={0} aria-label="SVG canvas; scroll to pan"
      aria-description="Drag or scroll to pan. Control and scroll to zoom. Left and Right switch SVGs; Shift and an arrow pans."
      data-space-held={nav.spaceHeld || undefined} data-dragging={nav.dragging || undefined}
      onPointerDown={nav.onPointerDown} onPointerMove={nav.onPointerMove} onPointerUp={nav.onPointerEnd}
      onPointerCancel={nav.onPointerEnd} onLostPointerCapture={nav.onPointerEnd}
      onPointerEnter={nav.onPointerEnter} onPointerLeave={nav.onPointerLeave}
      onKeyDown={event => {
        if (!event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey && index >= 0 &&
          paths.length > 1 && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
          event.preventDefault()
          const next = paths[index + (event.key === 'ArrowLeft' ? -1 : 1)]
          if (next) choose(next)
          return
        }
        nav.onKeyDown(event)
      }}>
      <div ref={nav.stage} className={diagram.stage}>
        {!pageError && url && <img className={diagram.canvas + ' ' + styles.svg} src={url} alt={fileName}
          draggable={false} style={{ width: ready ? natural.width * nav.scale : 1, height: ready ? natural.height * nav.scale : 1,
            visibility: ready ? 'visible' : 'hidden' }}
          onLoad={event => {
            const { naturalWidth, naturalHeight } = event.currentTarget
            if (!naturalWidth || !naturalHeight) { setFailed(url); return }
            setImage({ url, width: naturalWidth, height: naturalHeight })
          }}
          onError={() => setFailed(url)} />}
        {pageError ? <p className={styles.message} role="alert">{pageError}</p>
          : !ready && <p className={styles.message} role="status">Loading SVG.</p>}
      </div>
    </div>
    <div className={styles.controls} role="group" aria-label="SVG preview controls">
      <DiagramToolbar zoom={resolvedZoom} onZoomChange={setZoom} onFit={fit} disabled={!ready} />
      <DiagramGalleryNavigation itemLabel="SVG" activeId={path} onSelect={choose}
        entries={paths.map(id => ({ id, title: id.split('/').at(-1) ?? id }))} />
    </div>
    {folderNotice && <p className={styles.notice} role="status">{folderNotice}</p>}
  </section>
}

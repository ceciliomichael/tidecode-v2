import { Activity, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronRight, Code, Eye, Files, FolderOpen, GitBranch, History, Layers, PanelRight, Search, Settings, SquarePen, Terminal } from 'lucide-react'
import { useEditorProjectFiles } from '../../hooks/useEditorProjectFiles'
import { useExplorerSelection } from '../../hooks/useExplorerSelection'
import { useExplorerGrammarWarmup } from '../../hooks/useExplorerGrammarWarmup'
import { useProjectDocument } from '../../hooks/useProjectDocument'
import { useWorkspaceEditorModels } from '../../hooks/useWorkspaceEditorModels'
import { filePreviewTabId, useFilePreviewTabs } from '../../hooks/useFilePreviewTabs'
import { useTerminalDecks } from '../../hooks/useTerminalDecks'
import type { UpdateProjectTabs } from '../../hooks/useWorkspaceState'
import { projectAbsolutePath, type DirectoryListing, type WorkspaceProject, type WorkspaceResult } from '../../shared/projectWorkspace'
import { rasterMediaType, sourcePreviewType } from '../../shared/projectPreview'
import type { ProjectTabs, WorkspaceLayout } from '../../shared/workspaceState'
import { ActivityBar } from '../ui/components/activity-bar/ActivityBar'
import { EditorTabs } from '../ui/components/editor-tabs/EditorTabs'
import { FileExplorer, type FileExplorerHandle, type FileExplorerNode } from '../ui/components/file-explorer/FileExplorer'
import { WorkspaceCodeEditor } from './WorkspaceCodeEditor'
import { Button, IconButton } from '../ui/components/button/Button'
import { EmptyState } from '../ui/components/empty-state/EmptyState'
import { Dialog } from '../ui/components/dialog/Dialog'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import { SidebarResizeHandle } from './SidebarResizeHandle'
import { ExplorerFileActions } from './ExplorerFileActions'
import { WorkspaceFilePreview } from './WorkspaceFilePreview'
import { WorkspaceAssetPreview } from './WorkspaceAssetPreview'
import { DiagramTabHost } from '../ui/components/diagram/Diagram'
import { WorkspaceFileIcon } from './WorkspaceFileIcon'
import { WorkspaceSearchPanel } from './WorkspaceSearchPanel'
import { ProjectGitReader } from '../source-control/projectGitReader'
import { SourceControlPanel } from '../source-control/SourceControlPanel'
import { GitFileDiff } from '../source-control/GitFileDiff'
import type { GitDiffRequest } from '../../shared/projectGit'
import type { ProjectReplaceRequest, ProjectSearchMatch } from '../../shared/projectWorkspace'
import type { editor as Monaco, IPosition } from 'monaco-editor'
import { getCodeLanguageInfo, resolveCodeLanguage } from '../ui/components/markdown/code/language'
import { TerminalPanel } from './TerminalPanel'
import styles from './EditorWorkspace.module.css'

const sections = [
  { id: 'explorer', label: 'Explorer', icon: <Files size={20} /> },
  { id: 'search', label: 'Search', icon: <Search size={20} /> },
  { id: 'source-control', label: 'Source Control', icon: <GitBranch size={20} /> },
]

// Keep visited panel DOM (including scroll/selection) for this project. Activity
// disconnects effects while hidden: no Git polling, search work or tree observers.
function SidebarTab({ active, children }: { active: boolean; children: ReactNode }) {
  const [visited, setVisited] = useState(active)
  if (active && !visited) setVisited(true)
  if (!visited && !active) return null
  return <Activity mode={active ? 'visible' : 'hidden'}>{children}</Activity>
}

// Colons are not valid workspace segments, so continuation rows cannot collide with a file.
const morePrefix = ':more:'
function NextFolderPage({ folder, load }: { folder: string; load: (id: string) => void }) {
  const marker = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    const row = marker.current?.closest('button')
    if (!row) return
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) load(folder)
    }, { root: row.closest('[data-empty]'), rootMargin: '192px 0px' })
    observer.observe(row)
    return () => observer.disconnect()
  }, [load, folder])
  return <span ref={marker} />
}
function folderNode(id: string, label: string, directories: Record<string, WorkspaceResult<DirectoryListing>>, loadMore: (id: string) => void): FileExplorerNode {
  const listing = Object.hasOwn(directories, id) ? directories[id] : undefined
  const children: FileExplorerNode[] = []
  if (listing?.ok) {
    for (const entry of listing.value.entries) {
      const childId = id ? `${id}/${entry.name}` : entry.name
      children.push(entry.kind === 'directory'
        ? folderNode(childId, entry.name, directories, loadMore)
        : { id: childId, label: entry.name, get icon() { return <WorkspaceFileIcon filename={entry.name} /> } })
    }
    if (listing.value.limited) children.push({ id: morePrefix + id, label: 'Load more files', icon: <NextFolderPage key={listing.value.entries.length} folder={id} load={loadMore} /> })
  }
  return { id, label, children }
}

interface EditorWorkspaceProps {
  project?: WorkspaceProject
  hasProjects: boolean
  onProjects: () => void
  onAddProject: () => void
  enabled: boolean
  wordWrap: boolean
  hidden: boolean
  onNewChat: () => void
  onSettings: () => void
  onHistory: () => void
  renderHeader: (actions: ReactNode) => ReactNode
  children: ReactNode
  chatViewActions: ReactNode
  chatSidePanel: ((guard: (paths?: readonly string[]) => boolean, refresh: (paths?: string[]) => void) => ReactNode) | null
  layout: WorkspaceLayout
  onLayoutChange: (patch: Partial<WorkspaceLayout>) => void
  projectTabs: ProjectTabs[]
  onChangeProjectTabs: UpdateProjectTabs
}

const startPosition: IPosition = { lineNumber: 1, column: 1 }

function EditorDocumentStatus({ filename, editor, retained }: {
  filename?: string
  editor?: Monaco.IStandaloneCodeEditor
  retained?: IPosition
}) {
  const [live, setLive] = useState<{ editor: Monaco.IStandaloneCodeEditor; position: IPosition }>()
  useLayoutEffect(() => {
    if (!editor) {
      setLive(undefined)
      return
    }
    const update = () => {
      const position = editor.getPosition()
      if (position) setLive({ editor, position })
    }
    const cursor = editor.onDidChangeCursorPosition(update)
    update()
    return () => cursor.dispose()
  }, [editor])
  const position = (editor && live?.editor === editor ? live.position : retained) ?? startPosition
  return <div className={styles.documentStatus} aria-hidden={!filename || undefined}>
    <span>{filename && `Ln ${position.lineNumber}, Col ${position.column}`}</span>
    <span data-editor-status-language>{filename && getCodeLanguageInfo(undefined, filename).label}</span>
  </div>
}

export function EditorWorkspace({
  project, hasProjects, onProjects, onAddProject, enabled, wordWrap, hidden, onNewChat, onSettings, onHistory,
  children, renderHeader, chatViewActions, chatSidePanel,
  layout, onLayoutChange, projectTabs, onChangeProjectTabs,
}: EditorWorkspaceProps) {
  const { editorSection: section, editorChatOpen: chatOpen } = layout
  const [sidebarDragWidth, setSidebarDragWidth] = useState<number>()
  const sidebar = useRef<HTMLDivElement>(null)
  const sidebarId = useId()

  const [breadcrumbReveal, setBreadcrumbReveal] = useState<{ projectId: string; file: string; path: string }>()
  const chatPanel = useRef<HTMLElement>(null)
  const chatId = useId()
  const [chatDragWidth, setChatDragWidth] = useState<number>()
  const sidebarWidth = sidebarDragWidth ?? layout.editorSidebarWidth
  const chatWidth = chatDragWidth ?? layout.editorChatWidth
  const [confirmReload, setConfirmReload] = useState<{ projectId: string; relative: string }>()
  const workspaceLayout = useRef<HTMLDivElement>(null)
  const [renameLock, setRenameLock] = useState<{ projectId: string; paths: ReadonlySet<string>; descendants: boolean }>()
  const renameLockRef = useRef(renameLock)
  const [backgroundRenameErrors, setBackgroundRenameErrors] = useState<ReadonlyMap<string, string>>(() => new Map())
  const editorModels = useWorkspaceEditorModels(projectTabs)
  const terminals = useTerminalDecks(project)
  const terminalVisible = terminals.visible
  const terminalProject = project?.id
  const [maximizedFor, setMaximizedFor] = useState<string>()
  if (maximizedFor && (maximizedFor !== terminalProject || !terminalVisible)) setMaximizedFor(undefined)
  const maximized = maximizedFor !== undefined && maximizedFor === terminalProject && terminalVisible
  const [terminalHeight, setTerminalHeight] = useState(260)
  const [terminalBounds, setTerminalBounds] = useState({ minimum: 180, maximum: 620 })

  useLayoutEffect(() => {
    const frame = workspaceLayout.current
    if (!frame || !terminalVisible || hidden) return
    const stacked = window.matchMedia('(max-width: 820px)')
    const header = enabled ? null : frame.firstElementChild
    function measure() {
      if (!frame?.clientHeight) return
      const available = enabled
        ? frame.clientHeight / (chatOpen && stacked.matches ? 2 : 1)
        : frame.clientHeight - (header?.getBoundingClientRect().height ?? 0)
      const maximum = Math.max(0, Math.min(620, Math.floor(available * 0.78)))
      const minimum = Math.min(180, maximum)
      setTerminalBounds(previous => previous.minimum === minimum && previous.maximum === maximum ? previous : { minimum, maximum })
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(frame)
    if (header) observer.observe(header)
    stacked.addEventListener('change', measure)
    return () => { observer.disconnect(); stacked.removeEventListener('change', measure) }
  }, [chatOpen, enabled, hidden, terminalVisible])

  const resize = { ...terminalBounds, height: Math.min(terminalBounds.maximum, Math.max(terminalBounds.minimum, terminalHeight)),
    onHeight: setTerminalHeight }
  const toggleMaximize = () => setMaximizedFor(maximized ? undefined : terminalProject)
  const openProjectId = enabled && !hidden ? project?.id ?? null : null
  const gitReader = useMemo(() => openProjectId ? new ProjectGitReader(openProjectId) : undefined, [openProjectId])
  const [branchInfo, setBranchInfo] = useState<{ id: string; name: string | null }>()
  const acceptBranch = useCallback((id: string, name: string | null) => {
    setBranchInfo(previous => previous?.id === id && previous.name === name ? previous : { id, name })
  }, [])
  const branchFromPanel = section === 'source-control'
  useEffect(() => {
    const bridge = window.tidecodeProjects
    if (!openProjectId || !bridge || branchFromPanel) return
    let current = true
    let pending = false
    const update = () => {
      if (pending) return
      pending = true
      void bridge.gitBranch(openProjectId).then(result => {
        if (current) acceptBranch(openProjectId, result.ok ? result.value : null)
      }, () => {
        if (current) acceptBranch(openProjectId, null)
      }).finally(() => { pending = false })
    }
    update()
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') update() }, 8_000)
    window.addEventListener('focus', update)
    return () => { current = false; clearInterval(timer); window.removeEventListener('focus', update) }
  }, [openProjectId, branchFromPanel, acceptBranch])
  const branchName = branchInfo?.id === openProjectId ? branchInfo.name : null

  // Only the selected, confirmed repository gets one bounded idle snapshot.
  // No hidden panel is mounted or polled; opening early joins the same read.
  useEffect(() => {
    if (!gitReader || !branchName || branchFromPanel || gitReader.started) return
    const idle = window.requestIdleCallback(() => {
      if (!gitReader.started) void gitReader.read().catch(() => undefined)
    }, { timeout: 1_000 })
    return () => window.cancelIdleCallback(idle)
  }, [gitReader, branchName, branchFromPanel])

  function dismissRenameError() {
    if (!openProjectId) return
    setBackgroundRenameErrors(previous => {
      if (!previous.has(openProjectId)) return previous
      const remaining = new Map(previous)
      remaining.delete(openProjectId)
      return remaining
    })
  }
  function lockRename(source: string, destination: string, descendants = false) {
    if (!openProjectId || renameLockRef.current) return undefined
    const next = { projectId: openProjectId, paths: new Set([source, destination]), descendants }
    renameLockRef.current = next
    setRenameLock(next)
    dismissRenameError()
    return () => {
      if (renameLockRef.current !== next) return
      renameLockRef.current = undefined
      setRenameLock(undefined)
    }
  }
  const { directories, expanded, loadMore, tabs, active, content, image, openFile, closeFile, toggleFolder, expandFolder, expandToEntry, root, treeReady, retry, fileMoved, notice, watchError,
    entryCreated, fileRecycled, documentSaved, reloadDocument, invalidateDocuments } = useEditorProjectFiles(
    openProjectId, section === 'explorer', projectTabs, onChangeProjectTabs,
  )
  useExplorerGrammarWarmup(directories)
  const previews = useFilePreviewTabs(openProjectId, tabs, active)
  const [rasterPages, setRasterPages] = useState<ReadonlyMap<string, string>>(() => new Map())
  const rasterPageKey = (source: string) => JSON.stringify([openProjectId, source])
  const rasterPath = (source: string) => rasterPages.get(rasterPageKey(source)) ?? source
  function setRasterPage(source: string, path: string) {
    setRasterPages(previous => {
      const key = rasterPageKey(source)
      if (previous.get(key) === path || (path === source && !previous.has(key))) return previous
      const updated = new Map(previous)
      if (path === source) updated.delete(key)
      else updated.set(key, path)
      return updated
    })
  }
  const [diagramTabs, setDiagramTabs] = useState<{ id: string; label: string }[]>([])
  const [activeDiagram, setActiveDiagram] = useState<string>()
  const [gitDiffTabs, setGitDiffTabs] = useState<{ id: string; projectId: string; request: GitDiffRequest; hideUnchanged?: boolean }[]>([])
  const [activeGitDiff, setActiveGitDiff] = useState<string>()

  const gitTabs = gitDiffTabs.filter(tab => tab.projectId === openProjectId)
  const gitDiff = gitTabs.find(tab => tab.id === activeGitDiff)
  const foldGitContext = gitDiff?.hideUnchanged ?? true
  const breadcrumbFile = gitDiff?.request.path ?? active
  function openGitDiff(request: GitDiffRequest) {
    if (!openProjectId) return
    const id = 'git-diff:' + JSON.stringify([openProjectId, request])
    setGitDiffTabs(previous => previous.some(tab => tab.id === id) ? previous : [...previous, { id, projectId: openProjectId, request }])
    setActiveDiagram(undefined)
    previews.deselect()
    setActiveGitDiff(id)
  }
  const [diagramTarget, setDiagramTarget] = useState<HTMLDivElement | null>(null)
  const closeDiagram = useCallback((id: string) => {
    setDiagramTabs(current => current.some(tab => tab.id === id) ? current.filter(tab => tab.id !== id) : current)
    setActiveDiagram(current => current === id ? undefined : current)
  }, [])
  const openDiagram = useCallback((id: string, label: string) => {
    setDiagramTabs(current => current.some(tab => tab.id === id) ? current : [...current, { id, label }])
    setActiveDiagram(id)
    setActiveGitDiff(undefined)
  }, [])
  const diagramHost = useMemo(() => ({
    activeId: maximized ? undefined : activeDiagram,
    target: diagramTarget, open: openDiagram, close: closeDiagram,
  }), [activeDiagram, closeDiagram, diagramTarget, maximized, openDiagram])
  const explorerNavigation = useRef<FileExplorerHandle>(null)
  const revealEntry = (id: string, focus?: boolean) => explorerNavigation.current?.reveal(id, focus)
  const tree = useMemo(() => treeReady && project && root?.ok ? [folderNode('', project.name, directories, loadMore)] : [], [treeReady, project, root, directories, loadMore])
  const selection = useExplorerSelection({ projectId: openProjectId, tree, expanded, active, toggleFolder, revealEntry })
  function revealBreadcrumb(path: string, folder: boolean) {
    if (!openProjectId || !breadcrumbFile) return
    if (section !== 'explorer') onLayoutChange({ editorSection: 'explorer' })
    if (!expandToEntry(path, folder)) return
    selection.select(path)
    setBreadcrumbReveal({ projectId: openProjectId, file: breadcrumbFile, path })
  }
  useLayoutEffect(() => {
    if (!breadcrumbReveal) return
    if (breadcrumbReveal.projectId !== openProjectId || breadcrumbReveal.file !== breadcrumbFile || section !== 'explorer') {
      setBreadcrumbReveal(undefined)
      return
    }
    if (explorerNavigation.current?.reveal(breadcrumbReveal.path)) setBreadcrumbReveal(undefined)
  }, [breadcrumbFile, breadcrumbReveal, openProjectId, section, tree, expanded])

  function selectFile(id: string) {
    setSearchJump(undefined)
    setActiveDiagram(undefined)
    setActiveGitDiff(undefined)
    previews.deselect()
    selection.select(id)
    openFile(id)
  }
  function selectFolder(id: string) {
    selection.select(id)
    toggleFolder(id)
  }
  const file = useProjectDocument({ projectId: openProjectId, active, document: content?.ok ? content.value : undefined,
    onSaved: documentSaved, onClose: id => { previews.close(id); setRasterPage(id, id); selection.replace(id); closeFile(id) }, onOpen: selectFile, onReload: reloadDocument })
  const hasGitDraft = (paths?: readonly string[]) => !!project && file.hasProjectDraft(project.id, paths)
  function refreshAfterGit(paths?: string[]) {
    if (openProjectId) invalidateDocuments(openProjectId, paths ?? tabs)
    retry()
  }
  async function applyProjectReplace(request: ProjectReplaceRequest, paths: string[]) {
    const projectId = openProjectId
    const bridge = window.tidecodeProjects
    if (!projectId || !bridge) return { ok: false as const, message: 'Choose a project to replace text.' }
    if (renameLockRef.current) return { ok: false as const, message: 'Wait for the current file operation to finish.' }
    const dirty = paths.find(path => file.isDirty(path))
    if (dirty) return { ok: false as const, message: 'Save or resolve your edits in ' + dirty + ' before replacing.' }
    const lock = { projectId, paths: new Set(paths), descendants: false }
    renameLockRef.current = lock
    setRenameLock(lock)
    try {
      const result = await bridge.replaceProjectMatches(projectId, request)
      if (result.ok) invalidateDocuments(projectId, result.value.changed)
      return result
    } finally {
      if (renameLockRef.current === lock) {
        renameLockRef.current = undefined
        setRenameLock(undefined)
      }
    }
  }

  function fileLocked(relative: string, lock = renameLock) {
    return lock?.projectId === openProjectId && lock &&
      [...lock.paths].some(path => relative === path || (lock.descendants && relative.startsWith(path + '/')))
  }
  const [searchJump, setSearchJump] = useState<{ projectId: string; match: ProjectSearchMatch }>()
  const [searchEditor, setSearchEditor] = useState<{ projectId: string | null; path: string; editor: Monaco.IStandaloneCodeEditor }>()
  useEffect(() => {
    if (!searchJump || searchJump.projectId !== openProjectId || searchJump.match.path !== active ||
      searchEditor?.projectId !== openProjectId || searchEditor?.path !== active) return
    const editor = searchEditor.editor
    const model = editor.getModel()
    if (!model) return
    const { line, column, length } = searchJump.match
    const range = model.validateRange({ startLineNumber: line, endLineNumber: line, startColumn: column, endColumn: column + length })
    editor.setSelection(range)
    editor.revealRangeInCenterIfOutsideViewport(range)
    editor.focus()
    setSearchJump(undefined)
  }, [active, openProjectId, searchEditor, searchJump])
  function openSearchMatch(match: ProjectSearchMatch) {
    if (!openProjectId) return
    selectFile(match.path)
    setSearchJump({ projectId: openProjectId, match })
  }
  const renamingActive = Boolean(active && fileLocked(active))
  const isRaster = Boolean(active && rasterMediaType(active))
  const breadcrumbPath = gitDiff?.request.path ?? previews.active?.path ?? (active && isRaster ? rasterPath(active) : active)
  const largePreview = Boolean(content?.ok && content.value.largePreview && file.readOnlyReason)
  const previewKind = !largePreview && active && file.text !== undefined ? sourcePreviewType(active) : undefined
  const previewId = openProjectId && active ? openProjectId + ':' + active : undefined
  const knownSourceLanguage = active && resolveCodeLanguage(undefined, active) !== 'text'
  const statusFile = !isRaster && !previews.active && !activeDiagram && !gitDiff && !maximized &&
    (file.text !== undefined || (!content && knownSourceLanguage && (!root || root.ok))) ? active : undefined

  function toggleFilePreview(event: KeyboardEvent<HTMLElement>) {
    if (activeDiagram || gitDiff || !previewKind || !active) return
    if (event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || !event.ctrlKey || !event.shiftKey ||
        event.metaKey || event.altKey || event.key.toLowerCase() !== 'v') return
    event.preventDefault()
    event.stopPropagation()
    if (previews.active?.kind === 'markdown') {
      const pane = event.currentTarget
      previews.deselect()
      requestAnimationFrame(() => pane.querySelector<HTMLButtonElement>(
        '[aria-label="Open files"] [data-tab-id][aria-pressed="true"]',
      )?.focus({ preventScroll: true }))
    } else if (!previews.active) {
      previews.show(active, true)
    }
  }
  const pendingSource = <div className={styles.sourceLoading} data-source-loading role="status" aria-label="Opening file" />
  const hasOpenFiles = tabs.length > 0 || diagramTabs.length > 0 || gitTabs.length > 0
  function selectEditorTab(id: string) {
    if (id.startsWith('git-diff:')) {
      setActiveDiagram(undefined); previews.deselect(); setActiveGitDiff(id); return
    }
    setActiveGitDiff(undefined)
    if (id.startsWith('diagram-preview:')) { setActiveDiagram(id.slice('diagram-preview:'.length)); return }
    setActiveDiagram(undefined)
    const preview = previews.tabs.find(tab => filePreviewTabId(tab) === id)
    if (!preview) { selectFile(id); return }
    selection.select(preview.source)
    if (preview.source !== active) openFile(preview.source)
    previews.show(preview.source)
  }
  function closeEditorTab(id: string) {
    if (id.startsWith('git-diff:')) {
      setGitDiffTabs(current => current.filter(tab => tab.id !== id))
      setActiveGitDiff(current => current === id ? undefined : current)
      return
    }
    if (id.startsWith('diagram-preview:')) { closeDiagram(id.slice('diagram-preview:'.length)); return }
    const preview = previews.tabs.find(tab => filePreviewTabId(tab) === id)
    if (preview) previews.close(preview.source)
    else file.close(id)
  }
  const terminalLabel = terminalVisible ? 'Hide terminal' : 'Open terminal'
  const terminalToggle = <Tooltip content={terminalLabel} side="bottom">
    <IconButton label="Terminal" size="sm" variant="ghost" aria-pressed={terminalVisible}
      onClick={terminals.toggle}><Terminal size={17} /></IconButton>
  </Tooltip>
  const reopenChat = !chatOpen && <div className={hasOpenFiles ? styles.collapsedChatActions : styles.emptyEditorChatAction}>
    {terminalToggle}
    <IconButton label="Open AI chat" title="Open AI chat" size="sm" variant="ghost"
      onClick={() => onLayoutChange({ editorChatOpen: true })}><PanelRight size={17} /></IconButton>
  </div>
  const listingMessages = Object.entries(directories).filter(([id]) => id !== '')
  const nestedError = listingMessages.find(([, result]) => !result.ok)?.[1]
  const renameNotice = openProjectId ? backgroundRenameErrors.get(openProjectId) : undefined
  const explorerStatus = renameNotice || watchError || notice || (nestedError && !nestedError.ok ? nestedError.message : undefined) ||
    (root?.ok && root.value.entries.length === 0 ? 'This folder is empty.' : undefined)

  const editorActions = <>
    <IconButton label="New chat" title="New chat" size="sm" variant="ghost" onClick={onNewChat}><SquarePen size={17} /></IconButton>
    <IconButton label="Chat history" title="Chat history" size="sm" variant="ghost" aria-haspopup="dialog" onClick={onHistory}><History size={17} /></IconButton>
    {terminalToggle}
    <IconButton label="Collapse AI chat" title="Collapse AI chat" size="sm" variant="ghost" onClick={() => onLayoutChange({ editorChatOpen: false })}><PanelRight size={17} /></IconButton>
  </>

  return (<div className={enabled ? styles.editorFrame : styles.chatFrame} hidden={hidden}>
    <div ref={workspaceLayout} className={enabled ? styles.editorLayout : styles.chatLayout} hidden={hidden}
      data-chat-open={chatOpen} data-navigation-open={Boolean(section)}
      data-terminal-open={terminalVisible} data-terminal-maximized={maximized} data-chat-side-open={!enabled && Boolean(chatSidePanel)}
      style={{ '--editor-sidebar-width': sidebarWidth + 'px', '--editor-chat-width': chatWidth === null ? '36%' : chatWidth + 'px',
        '--terminal-height': resize.height + 'px' } as CSSProperties}>
      {enabled && <>
        <ActivityBar aria-label="Workspace activity" items={sections} value={section} onValueChange={next => {
          if (next === null || next === 'explorer' || next === 'search' || next === 'source-control') onLayoutChange({ editorSection: next })
        }}
          actions={[
            { id: 'projects', label: 'Projects', icon: <Layers size={20} />, onClick: onProjects },
            { id: 'settings', label: 'Settings', icon: <Settings size={20} />, onClick: onSettings },
          ]} />
        <div key={openProjectId} ref={sidebar} id={sidebarId} className={styles.navigation} hidden={!section}>
          <SidebarTab active={!hidden && section === 'explorer'}>
            <ExplorerFileActions key={project?.id} projectId={root?.ok ? project?.id : undefined} projectName={project?.name}
              expandFolder={expandFolder} onOpen={selectFile} onSelect={selection.select}
              onTreeKeyDown={selection.onKeyDown}
              getRowClass={(id, isDropTarget) => id === selection.selected && !isDropTarget
                ? styles.explorerRow + ' ' + styles.explorerSelected : styles.explorerRow}
              onMoved={(source, destination, folder) => { previews.close(source, folder); selection.replace(source, destination, folder); fileMoved(source, destination, folder) }}
              onCreated={(id, folder) => { selection.select(id); entryCreated(id, folder) }}
              onRemoved={id => { previews.close(id); selection.replace(id); fileRecycled(id) }} hasDraft={file.isDirty}
              lockRename={lockRename} renamePending={Boolean(renameLock)} onBackgroundRenameError={message => {
                if (openProjectId) setBackgroundRenameErrors(previous => new Map(previous).set(openProjectId, message))
              }}>
            {getRowProps => <FileExplorer className={styles.explorerTree} navigationRef={explorerNavigation} virtualRowHeight={32} aria-label="Project files" aria-busy={Boolean(project && !root) || undefined} heading={null} nodes={tree} expanded={expanded} selected={selection.selected}
              onToggleFolder={selectFolder} onSelectFile={id => id.startsWith(morePrefix) ? loadMore(id.slice(morePrefix.length)) : selectFile(id)}
              getRowProps={node => node.id.startsWith(morePrefix) ? { className: styles.explorerRow, onKeyDown: event => selection.onKeyDown(event, node.id) } : getRowProps(node)}
              empty={
                <div className={styles.emptyNavigation}>
                  {project ? (
                    root && !root.ok ? (
                      <EmptyState size="compact" icon={<FolderOpen size={24} />} title="Folder unavailable"
                        description={root.message} action={<div className={styles.explorerRecovery}>
                          <Button size="sm" onClick={retry}>Retry</Button>
                          <Button size="sm" variant="ghost" onClick={onAddProject}>Add project</Button>
                        </div>} />
                    ) : null
                  ) : (
                    <EmptyState size="compact" icon={<Layers size={24} />}
                      title={hasProjects ? 'No project selected' : 'No projects yet'}
                      description={hasProjects ? 'Choose a project to browse its files.' : 'Add a project to start browsing files.'}
                      action={hasProjects
                        ? <Button size="sm" onClick={onProjects}>Choose project</Button>
                        : <Button size="sm" onClick={onAddProject}>Add project</Button>} />
                  )}
                </div>
              }
            />}
            </ExplorerFileActions>
            {root?.ok && explorerStatus && <footer className={styles.folderActions}>
              <p className={styles.explorerStatus} role="status">{explorerStatus}</p>
              {renameNotice && <Button size="sm" variant="ghost" onClick={dismissRenameError}>Dismiss</Button>}
              {(watchError || nestedError) && <Button size="sm" variant="ghost" onClick={retry}>Retry live updates</Button>}
            </footer>}
          </SidebarTab>
          <SidebarTab active={!hidden && section === 'search'}>
            <WorkspaceSearchPanel projectId={openProjectId} onOpen={openSearchMatch} onReplace={applyProjectReplace} />
          </SidebarTab>
          <SidebarTab active={!hidden && section === 'source-control'}>
            <SourceControlPanel projectId={openProjectId ?? undefined} reader={gitReader} quietInitialRead
              hasDraft={hasGitDraft} onFilesChanged={refreshAfterGit} onOpenDiff={openGitDiff}
              onBranchRead={acceptBranch} />
          </SidebarTab>
        </div>
        <SidebarResizeHandle panel={sidebar} controlsId={sidebarId} minWidth={180} disabled={!section}
          onResizePreview={setSidebarDragWidth} onResize={width => {
            setSidebarDragWidth(undefined)
            onLayoutChange({ editorSidebarWidth: Math.round(width) })
          }} />
        <main className={styles.editor} data-empty={!hasOpenFiles} hidden={maximized} onKeyDownCapture={toggleFilePreview}>
          {hasOpenFiles ? <header className={styles.editorHeader}>
            <EditorTabs tabs={[...tabs.flatMap(id => {
              const shown = rasterMediaType(id) ? rasterPath(id) : id
              const label = shown.split('/').at(-1)!
              const sourceTab = { id, label, tooltip: projectAbsolutePath(project, shown), icon: <WorkspaceFileIcon filename={label} /> }
              const preview = previews.tabs.find(tab => tab.source === id)
              if (!preview) return [sourceTab]
              const previewLabel = preview.path.split('/').at(-1) ?? preview.path
              return [sourceTab, {
                id: filePreviewTabId(preview), label: previewLabel, accessibleLabel: previewLabel + ' (Preview)',
                tooltip: projectAbsolutePath(project, preview.path), icon: <Eye size={14} className={styles.svgPreviewTabIcon} aria-hidden="true" />,
              }]
            }), ...diagramTabs.map(({ id, label }) => ({
              id: 'diagram-preview:' + id, label, accessibleLabel: label + ' (Diagram preview)',
              icon: <Eye size={14} className={styles.svgPreviewTabIcon} aria-hidden="true" />,
            })), ...gitTabs.map(({ id, request }) => {
              const label = request.path.split('/').at(-1) ?? request.path
              const labelKind = request.kind === 'commit' ? request.commit.slice(0, 7) : request.kind
              return { id, label, accessibleLabel: label + ' (' + labelKind + ' diff)',
                tooltip: projectAbsolutePath(project, request.path) + ' (' + labelKind + ' diff)', icon: <WorkspaceFileIcon filename={label} /> }
            })]}
              value={gitDiff?.id ?? (activeDiagram ? 'diagram-preview:' + activeDiagram : previews.active ? filePreviewTabId(previews.active) : active)}
              onValueChange={selectEditorTab} onClose={closeEditorTab} />
            {reopenChat}
          </header> : reopenChat}
          {breadcrumbPath && !activeDiagram && <div className={styles.filePath} data-editor-breadcrumb>
              <div className={styles.breadcrumbs} aria-label="Current file path">
                {breadcrumbPath.split('/').map((part, index, parts) => {
                  const relative = parts.slice(0, index + 1).join('/')
                  return <span key={relative} className={styles.breadcrumbPart}>
                    {index > 0 && <ChevronRight size={14} aria-hidden="true" />}
                    <Tooltip content={projectAbsolutePath(project, relative)} side="bottom" className={styles.breadcrumbTip}>
                      <button type="button" className={styles.breadcrumbLabel}
                        onClick={() => revealBreadcrumb(relative, index < parts.length - 1)}>{part}</button>
                    </Tooltip>
                  </span>
                })}
              </div>
              {gitDiff && <button type="button" className={styles.gitFoldToggle} onClick={() => setGitDiffTabs(tabs =>
                tabs.map(tab => tab.id === gitDiff.id ? { ...tab, hideUnchanged: !foldGitContext } : tab))}>
                {foldGitContext ? 'Show unchanged lines' : 'Hide unchanged lines'}
              </button>}
            </div>}
          {active ? <div className={styles.fileBody} hidden={Boolean(previews.active || activeDiagram || gitDiff)}>
            {file.error && <div className={styles.documentIssue} role="alert">
              <span>{file.error}</span>
              {!file.conflict && <Button size="sm" variant="ghost" onClick={file.retrySave}>Retry save</Button>}
              <Button size="sm" variant="ghost" onClick={() => { if (openProjectId) setConfirmReload({ projectId: openProjectId, relative: active }) }}>Reload from disk</Button>
            </div>}
            {!file.error && file.readOnlyReason && <p className={styles.documentIssue} role="status">{file.readOnlyReason}</p>}
            {isRaster && openProjectId
              ? <WorkspaceAssetPreview key={openProjectId + ':' + active} kind="raster" projectId={openProjectId}
                source={active} path={rasterPath(active)} onSelect={path => setRasterPage(active, path)}
                image={root && !root.ok ? root : image} />
              : file.text !== undefined ? <>
                <div className={styles.sourcePane}>
                  <WorkspaceCodeEditor key={project?.id + ':' + active + (largePreview ? ':large-preview' : '')} value={file.text} filename={active}
                    onEditorMount={editor => {
                      setSearchEditor({ projectId: openProjectId, path: active, editor })
                      editor.onDidDispose(() => setSearchEditor(previous => previous?.editor === editor ? undefined : previous))
                    }}
                    syntaxHighlighting={!largePreview} modelRetention={!largePreview && previewId ? editorModels.forDocument(previewId) : undefined} loadingFallback={pendingSource}
                    readOnly={Boolean(file.readOnlyReason) || renamingActive} onValueChange={value => {
                      if (!renameLockRef.current || !fileLocked(active, renameLockRef.current)) file.edit(value)
                    }} wordWrap={!largePreview && wordWrap} showToolbar={false}
                    showStatusBar={false}
                    background="var(--workspace-document-surface)" height="100%" className={styles.codeEditor} />
                </div>
              </> : root && !root.ok ? <div className={styles.editorEmpty}>{root.message}</div> :
                !content ? pendingSource :
                !content.ok ? <div className={styles.editorEmpty}>{content.message}</div> : null}
          </div> : !activeDiagram && !gitDiff && <div className={styles.editorEmpty}><EmptyState title="No file open" description="Select a file from Explorer to view it." icon={<Code size={28} />} /></div>}
          {gitDiff && !maximized && <GitFileDiff key={gitDiff.id} projectId={gitDiff.projectId} request={gitDiff.request}
            inTab hideUnchanged={foldGitContext} />}
          {previews.active && largePreview && !activeDiagram && !gitDiff && !maximized && <div className={styles.editorEmpty}>Large files are available in the source tab as plain text.</div>}
          {previews.active?.kind === 'svg' && !largePreview && !activeDiagram && !gitDiff && !maximized && <WorkspaceAssetPreview
            key={previews.active.projectId + ':' + previews.active.source} kind="svg"
            projectId={previews.active.projectId} source={previews.active.source} path={previews.active.path}
            sourceText={file.text} onSelect={previews.page} />}
          {previews.active?.kind === 'markdown' && !largePreview && !activeDiagram && !gitDiff && !maximized && file.text !== undefined &&
            <WorkspaceFilePreview key={filePreviewTabId(previews.active)} text={file.text} />}
          {activeDiagram && !maximized && <div ref={setDiagramTarget} className={styles.diagramPreviewHost} />}
        </main>
        <SidebarResizeHandle panel={chatPanel} controlsId={chatId} minWidth={280} disabled={!chatOpen} reverse label="Resize AI chat"
          onResizePreview={setChatDragWidth} onResize={width => {
            setChatDragWidth(undefined)
            onLayoutChange({ editorChatWidth: Math.round(width) })
          }} />
      </>}
      {!enabled && <div className={styles.chatWorkspaceHeader}>{renderHeader(<>{terminalToggle}{chatViewActions}</>)}</div>}
      <section ref={chatPanel} id={chatId} className={enabled ? styles.chatPanel : styles.chatContent}
        hidden={enabled ? !chatOpen : maximized} data-editor-chat={enabled} aria-label="AI conversation">
        {enabled && renderHeader(editorActions)}
        <DiagramTabHost.Provider value={enabled ? diagramHost : null}>{children}</DiagramTabHost.Provider>
      </section>
      {!enabled && chatSidePanel?.(hasGitDraft, refreshAfterGit)}
      {terminals.decks.map(deck => {
        const current = terminalProject === deck.project.id && deck.visible
        return <div key={deck.project.id} className={styles.terminalSlot} hidden={!current}>
          <TerminalPanel deck={deck} terminals={terminals} visible={current && !hidden} maximized={current && maximized}
            resize={resize} hasProjects={hasProjects} onChoose={onProjects} onAdd={onAddProject} onToggleMaximize={toggleMaximize} />
        </div>
      })}
      {terminals.promptOpen && <div className={styles.terminalSlot} hidden={!terminalVisible}>
        <TerminalPanel terminals={terminals} visible={terminalVisible && !hidden} maximized={false} resize={resize}
          hasProjects={hasProjects} onChoose={onProjects} onAdd={onAddProject} onToggleMaximize={toggleMaximize} />
      </div>}
    </div>
    {enabled && <footer className={styles.workspaceStatus} aria-label="Editor status">
      {branchName && <span className={styles.gitBranch} title={branchName} aria-label={'Git branch: ' + branchName}>
        <GitBranch size={13} aria-hidden="true" /><span>{branchName}</span>
      </span>}
      <EditorDocumentStatus filename={statusFile}
        editor={statusFile && searchEditor?.projectId === openProjectId && searchEditor?.path === statusFile ? searchEditor.editor : undefined}
        retained={statusFile && previewId ? editorModels.position(previewId) : undefined} />
    </footer>}
      {confirmReload?.projectId === openProjectId && confirmReload?.relative === active && <Dialog open role="alertdialog" title="Discard local file edits?" size="sm" hideClose
        description="This reloads the current file from disk and discards your unsaved changes."
        onOpenChange={open => { if (!open) setConfirmReload(undefined) }}
        actions={<><Button autoFocus onClick={() => setConfirmReload(undefined)}>Keep my edits</Button>
          <Button variant="primary" onClick={() => { file.reloadDiscardingDraft(); setConfirmReload(undefined) }}>Discard and reload</Button></>} />}
      {file.closeBlocked && <Dialog open role="alertdialog" title="Unsaved file edits" size="sm" hideClose
        description="Keep TideCode open and finish saving or resolve your unsaved file edits before closing."
        onOpenChange={open => { if (!open) file.dismissCloseWarning() }}
        actions={<Button autoFocus onClick={file.dismissCloseWarning}>Keep TideCode open</Button>} />}
  </div>)
}

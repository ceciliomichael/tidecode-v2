import { Activity, useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type KeyboardEvent, type ReactNode } from 'react'
import { ChevronRight, Code, FileDiff, Eye, Files, FolderOpen, GitBranch, History, Layers, PanelRight, Search, Settings, SquarePen, Terminal } from 'lucide-react'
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
import { SourceControlPanel, type HistoryDiffLabel } from '../source-control/SourceControlPanel'
import { GitFileDiff } from '../source-control/GitFileDiff'
import { ChatDiffTab, ChatDiffTabHost, ChatFolderRevealHost } from '../chat/ChatDiffTab'
import { ChatWorkspacePanel, type ChatWorkspaceTool } from './ChatWorkspacePanels'
import type { PreviewFileDiff } from '../chat/FileDiffPreview'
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

const noGitSnapshot = () => undefined
const noGitSubscription = () => () => {}

function explorerGitLabels(snapshot: ReturnType<ProjectGitReader['getSnapshot']>) {
  const labels = new Map<string, 'modified' | 'untracked'>()
  if (snapshot?.kind !== 'repository') return labels
  for (const entries of [snapshot.staged, snapshot.unstaged]) {
    for (const file of entries) {
      const status = file.untracked ? 'untracked' : 'modified'
      let relative = file.path
      for (;;) {
        if (labels.get(relative) !== 'modified') labels.set(relative, status)
        if (!relative) break
        relative = relative.slice(0, Math.max(0, relative.lastIndexOf('/')))
      }
    }
  }
  return labels
}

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
function folderNode(id: string, label: string, directories: Record<string, WorkspaceResult<DirectoryListing>>, loadMore: (id: string) => void,
  leadingFiles: ReadonlyMap<string, string>, revealPath?: string,
): FileExplorerNode {
  const listing = Object.hasOwn(directories, id) ? directories[id] : undefined
  const children: FileExplorerNode[] = []
  if (listing?.ok) {
    for (const entry of listing.value.entries) {
      const childId = id ? `${id}/${entry.name}` : entry.name
      children.push(entry.kind === 'directory'
        ? folderNode(childId, entry.name, directories, loadMore, leadingFiles, revealPath)
        : { id: childId, label: entry.name, get icon() { return <WorkspaceFileIcon filename={entry.name} /> } })
    }
    const leading = leadingFiles.get(id)
    if (leading) {
      const index = children.findIndex(child => child.id === leading)
      const firstFile = children.findIndex(child => child.children === undefined)
      if (firstFile >= 0 && index > firstFile) children.splice(firstFile, 0, children.splice(index, 1)[0])
      else if (index < 0 && listing.value.limited && leading === revealPath) {
        // Show this confirmed file while its sorted page is fetched, without
        // changing the cursor or duplicating it when that page arrives.
        const label = leading.split('/').at(-1)!
        children.splice(firstFile < 0 ? children.length : firstFile, 0,
          { id: leading, label, get icon() { return <WorkspaceFileIcon filename={label} /> } })
      }
    }
    if (listing.value.limited) children.push({ id: morePrefix + id, label: 'Load more files', icon: <NextFolderPage key={listing.value.entries.length} folder={id} load={loadMore} /> })
  }
  return { id, label, children }
}

function insertCreationRow(nodes: FileExplorerNode[], draft?: { parent: string; row: FileExplorerNode }): FileExplorerNode[] {
  if (!draft) return nodes
  return nodes.map(node => {
    if (!node.children) return node
    if (node.id === draft.parent) {
      const firstFile = node.children.findIndex(child => child.children === undefined)
      const at = firstFile < 0 ? node.children.length : firstFile
      return { ...node, children: [...node.children.slice(0, at), draft.row, ...node.children.slice(at)] }
    }
    return !node.id || draft.parent.startsWith(node.id + '/')
      ? { ...node, children: insertCreationRow(node.children, draft) } : node
  })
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
  chatTool: ChatWorkspaceTool | null
  chatSourceOpen: boolean
  onOpenChatSourcePanel: () => void
  onCloseChatSourceTab: (hasDiff: boolean) => void
  onOpenChatDiffPanel: () => void
  onCloseChatDiffPanel: () => void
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
  children, renderHeader, chatViewActions, chatTool, chatSourceOpen, onOpenChatSourcePanel, onCloseChatSourceTab, onOpenChatDiffPanel, onCloseChatDiffPanel,
  layout, onLayoutChange, projectTabs, onChangeProjectTabs,
}: EditorWorkspaceProps) {
  const chatDiffOpen = chatTool === 'diff'
  const chatSideOpen = !enabled && chatTool !== null
  const { editorSection: section, editorChatOpen: chatOpen } = layout
  const [sidebarDragWidth, setSidebarDragWidth] = useState<number>()
  const sidebar = useRef<HTMLDivElement>(null)
  const sidebarId = useId()

  const [breadcrumbReveal, setBreadcrumbReveal] = useState<{ projectId: string; file: string; path: string }>()
  const chatPanel = useRef<HTMLElement>(null)
  const chatId = useId()
  const [chatDragWidth, setChatDragWidth] = useState<number>()
  const [chatSideWidth, setChatSideWidth] = useState<number>()
  const chatSideRef = useRef<HTMLDivElement>(null)
  const chatSideId = useId()
  const sidebarWidth = sidebarDragWidth ?? layout.editorSidebarWidth
  const chatWidth = chatDragWidth ?? layout.editorChatWidth
  const [confirmReload, setConfirmReload] = useState<{ projectId: string; relative: string }>()
  const workspaceLayout = useRef<HTMLDivElement>(null)
  const [renameLock, setRenameLock] = useState<{ projectId: string; paths: ReadonlySet<string>; descendants: boolean }>()
  const renameLockRef = useRef(renameLock)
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
  const diffProjectId = project?.id ?? null
  const gitReaderProjectId = !hidden ? diffProjectId : null
  const gitReader = useMemo(() => gitReaderProjectId ? new ProjectGitReader(gitReaderProjectId) : undefined, [gitReaderProjectId])
  const explorerGitSnapshot = useSyncExternalStore(
    gitReader?.subscribe ?? noGitSubscription, gitReader?.getSnapshot ?? noGitSnapshot,
  )
  const gitLabels = useMemo(() => explorerGitLabels(explorerGitSnapshot), [explorerGitSnapshot])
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
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') update() }, 8_000)
    window.addEventListener('focus', update)
    return () => { current = false; clearInterval(timer); window.removeEventListener('focus', update) }
  }, [openProjectId, branchFromPanel, acceptBranch])
  const branchName = branchInfo?.id === openProjectId ? branchInfo.name : null
  const [settledGitReader, setSettledGitReader] = useState<ProjectGitReader>()
  const gitPaintReady = !gitReader || !window.tidecodeProjects || Boolean(explorerGitSnapshot) ||
    settledGitReader === gitReader
  const gitLabelClass = (file: string) => {
    if (!gitPaintReady) return styles.gitPendingLabel
    const status = gitLabels.get(file)
    return status === 'modified' ? styles.gitModifiedLabel : status === 'untracked' ? styles.gitUntrackedLabel : undefined
  }
  const decorationTimeout = useRef<number | undefined>(undefined)
  const refreshExplorerGit = useCallback((confirmedCreation = false) => {
    if (section !== 'explorer' || !gitReader || !branchName) return
    window.clearTimeout(decorationTimeout.current)
    // Explicit creates have already reached disk. Don't wait for the watcher
    // batch before asking Git, and don't guess that an ignored file is new.
    decorationTimeout.current = window.setTimeout(() => { void gitReader.read().catch(() => undefined) }, confirmedCreation ? 0 : 350)
  }, [section, gitReader, branchName])
  useEffect(() => () => window.clearTimeout(decorationTimeout.current), [refreshExplorerGit])

  // Start one shared Git read in parallel with the folder and editor reads.
  useEffect(() => {
    if (!gitReader || !window.tidecodeProjects) return
    let active = true
    void gitReader.read(false, true).then(result => {
      if (active && result.ok) acceptBranch(gitReader.projectId,
        result.value.kind === 'repository' ? result.value.branch || 'Detached HEAD' : null)
    }).catch(() => undefined).finally(() => {
      if (active) setSettledGitReader(gitReader)
    })
    return () => { active = false }
  }, [gitReader, acceptBranch])

  function lockRename(source: string, destination: string, descendants = false) {
    if (!openProjectId || renameLockRef.current) return undefined
    const next = { projectId: openProjectId, paths: new Set([source, destination]), descendants }
    renameLockRef.current = next
    setRenameLock(next)
    return () => {
      if (renameLockRef.current !== next) return
      renameLockRef.current = undefined
      setRenameLock(undefined)
    }
  }
  const { directories, expanded, loadMore, tabs, active, content, image, openFile, closeFile, toggleFolder, expandFolder, expandToEntry, root, treeReady, revealPath, retry, fileMoved,
    entryCreated, fileRecycled, fileRestored, documentSaved, reloadDocument, invalidateDocuments, invalidateDirectories } = useEditorProjectFiles(
    openProjectId, section === 'explorer', projectTabs, onChangeProjectTabs, refreshExplorerGit,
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
  const [diffTabs, setDiffTabs] = useState<({ id: string; hideUnchanged?: boolean } & (
    { kind: 'git'; projectId: string; request: GitDiffRequest; historyLabel?: HistoryDiffLabel } |
    { kind: 'chat'; projectId: string | null; file: PreviewFileDiff; proposed?: boolean }
  ))[]>([])
  const [activeDiff, setActiveDiff] = useState<string>()
  const [warmDiffs, setWarmDiffs] = useState<{ projectId: string | null; ids: string[] }>({ projectId: diffProjectId, ids: [] })
  if (warmDiffs.projectId !== diffProjectId) setWarmDiffs({ projectId: diffProjectId, ids: [] })

  const visibleDiffTabs = diffTabs.filter(tab => tab.projectId === diffProjectId)
  const activeDiffTab = visibleDiffTabs.find(tab => tab.id === activeDiff) ?? (!enabled && chatDiffOpen ? visibleDiffTabs.at(-1) : undefined)
  const warmIds = warmDiffs.projectId === diffProjectId ? warmDiffs.ids : []
  const retainedIds = [...new Set([...(activeDiffTab ? [activeDiffTab.id] : []), ...warmIds])].slice(0, 3)
  const foldDiffContext = activeDiffTab?.hideUnchanged ?? true
  function activateDiff(id: string) {
    setActiveDiff(id)
    setWarmDiffs(current => ({
      projectId: diffProjectId,
      ids: [id, ...(current.projectId === diffProjectId ? current.ids.filter(other => other !== id) : [])].slice(0, 3),
    }))
  }
  const diffPath = activeDiffTab?.kind === 'git' ? activeDiffTab.request.path : activeDiffTab?.file.filename
  const breadcrumbFile = diffPath ?? active
  function openGitDiff(request: GitDiffRequest, historyLabel?: HistoryDiffLabel) {
    if (!diffProjectId) return
    const id = 'git-diff:' + JSON.stringify([diffProjectId, request])
    setDiffTabs(previous => previous.some(tab => tab.id === id) ? previous : [...previous, { kind: 'git', id, projectId: diffProjectId, request, historyLabel }])
    setActiveDiagram(undefined)
    previews.deselect()
    activateDiff(id)
    if (!enabled) onOpenChatDiffPanel()
  }
  function openChatDiff(callId: string, file: PreviewFileDiff, proposed = false) {
    const id = 'chat-diff:' + JSON.stringify([diffProjectId, callId])
    setDiffTabs(previous => previous.some(tab => tab.id === id) ? previous : [...previous, { kind: 'chat', id, projectId: diffProjectId, file, proposed }])
    setActiveDiagram(undefined)
    previews.deselect()
    activateDiff(id)
    if (!enabled) onOpenChatDiffPanel()
  }
  const [diagramTarget, setDiagramTarget] = useState<HTMLDivElement | null>(null)
  const closeDiagram = useCallback((id: string) => {
    setDiagramTabs(current => current.some(tab => tab.id === id) ? current.filter(tab => tab.id !== id) : current)
    setActiveDiagram(current => current === id ? undefined : current)
  }, [])
  const openDiagram = useCallback((id: string, label: string) => {
    setDiagramTabs(current => current.some(tab => tab.id === id) ? current : [...current, { id, label }])
    setActiveDiagram(id)
    setActiveDiff(undefined)
  }, [])
  const diagramHost = useMemo(() => ({
    activeId: maximized ? undefined : activeDiagram,
    target: diagramTarget, open: openDiagram, close: closeDiagram,
  }), [activeDiagram, closeDiagram, diagramTarget, maximized, openDiagram])
  const explorerNavigation = useRef<FileExplorerHandle>(null)
  const [editorFocusRequest, setEditorFocusRequest] = useState<{ projectId: string; path: string }>()
  const revealEntry = (id: string, focus?: boolean) => explorerNavigation.current?.reveal(id, focus)
  const [tabHighlight, setTabHighlight] = useState<{ projectId: string; path: string }>()
  const pendingTabReveal = useRef<typeof tabHighlight>(undefined)
  const [recentFiles, setRecentFiles] = useState<{ projectId: string; parent: string; relative: string }[]>([])
  const leadingFiles = useMemo(() => new Map(recentFiles.filter(file => file.projectId === openProjectId)
    .map(file => [file.parent, file.relative])), [recentFiles, openProjectId])
  const tree = useMemo(() => treeReady && project && root?.ok ? [folderNode('', project.name, directories, loadMore, leadingFiles, revealPath)] : [],
    [treeReady, project, root, directories, loadMore, leadingFiles, revealPath])
  const explorerStarting = Boolean(project && (!root || (root.ok && (!treeReady || !gitPaintReady))))
  const selection = useExplorerSelection({ projectId: openProjectId, tree, expanded, active, toggleFolder, revealEntry })
  useEffect(() => {
    if (!tabHighlight) return
    function clearAway(event: Event) {
      if (!(event.target instanceof Element) ||
          !event.target.closest('[data-workspace-editor]') || !workspaceLayout.current?.contains(event.target)) {
        pendingTabReveal.current = undefined
        setTabHighlight(undefined)
      }
    }
    document.addEventListener('pointerdown', clearAway, true)
    document.addEventListener('focusin', clearAway, true)
    return () => {
      document.removeEventListener('pointerdown', clearAway, true)
      document.removeEventListener('focusin', clearAway, true)
    }
  }, [tabHighlight])
  useLayoutEffect(() => {
    const target = pendingTabReveal.current
    if (!target || target.projectId !== openProjectId || section !== 'explorer' || explorerStarting) return
    if (explorerNavigation.current?.reveal(target.path)) pendingTabReveal.current = undefined
  }, [tree, expanded, explorerStarting, openProjectId, section, tabHighlight])

  function highlightTabFile(path: string) {
    if (!openProjectId || section !== 'explorer') return
    selection.select(path)
    if (!expandToEntry(path, false)) return
    const next = { projectId: openProjectId, path }
    pendingTabReveal.current = next
    setTabHighlight(next)
  }
  const [approvalFolderReveal, setApprovalFolderReveal] = useState<{ projectId: string; path: string }>()
  function revealApprovalFolder(path: string) {
    if (!openProjectId) return
    if (section !== 'explorer') onLayoutChange({ editorSection: 'explorer' })
    if (expandToEntry(path, true)) setApprovalFolderReveal({ projectId: openProjectId, path })
  }
  useLayoutEffect(() => {
    if (!approvalFolderReveal) return
    if (approvalFolderReveal.projectId !== openProjectId || section !== 'explorer') {
      setApprovalFolderReveal(undefined)
      return
    }
    if (explorerNavigation.current?.reveal(approvalFolderReveal.path, true)) {
      selection.select(approvalFolderReveal.path)
      setApprovalFolderReveal(undefined)
    }
  }, [approvalFolderReveal, openProjectId, section, tree, expanded])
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
    setActiveDiff(undefined)
    previews.deselect()
    selection.select(id)
    openFile(id)
  }
  function selectFolder(id: string) {
    selection.select(id)
    toggleFolder(id)
  }
  const file = useProjectDocument({ projectId: openProjectId, active, document: content?.ok ? content.value : undefined,
    onSaved: documentSaved, onClose: id => {
      const preview = previews.tabs.find(tab => tab.source === id)
      previews.close(id); setRasterPage(id, id); selection.replace(id); closeFile(id)
      selectNextAfterClose(preview ? [id, filePreviewTabId(preview)] : [id])
    }, onOpen: selectFile, onReload: reloadDocument })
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
  const sourceVisible = !previews.active && !activeDiagram && !activeDiffTab && !maximized && !hidden
  useLayoutEffect(() => {
    if (!editorFocusRequest) return
    if (editorFocusRequest.projectId !== openProjectId || editorFocusRequest.path !== active || !sourceVisible || isRaster) {
      setEditorFocusRequest(undefined)
    } else if (searchEditor?.projectId === openProjectId && searchEditor?.path === active) {
      searchEditor.editor.focus()
      setEditorFocusRequest(undefined)
    } else if (content && !content.ok) {
      setEditorFocusRequest(undefined)
    }
  }, [active, content, editorFocusRequest, isRaster, openProjectId, searchEditor, sourceVisible])
  const breadcrumbPath = diffPath ?? previews.active?.path ?? (active && isRaster ? rasterPath(active) : active)
  const largePreview = Boolean(content?.ok && content.value.largePreview && file.readOnlyReason)
  const previewKind = !largePreview && active && file.text !== undefined ? sourcePreviewType(active) : undefined
  const previewId = openProjectId && active ? openProjectId + ':' + active : undefined
  const knownSourceLanguage = active && resolveCodeLanguage(undefined, active) !== 'text'
  const statusFile = !isRaster && !previews.active && !activeDiagram && !activeDiffTab && !maximized &&
    (file.text !== undefined || (!content && knownSourceLanguage && (!root || root.ok))) ? active : undefined

  function toggleFilePreview(event: KeyboardEvent<HTMLElement>) {
    if (activeDiagram || activeDiffTab || !previewKind || !active) return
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
  const hasOpenFiles = tabs.length > 0 || diagramTabs.length > 0 || visibleDiffTabs.length > 0
  function selectEditorTab(id: string) {
    setEditorFocusRequest(undefined)
    if ((id.startsWith('git-diff:') || id.startsWith('chat-diff:'))) {
      setActiveDiagram(undefined); previews.deselect(); activateDiff(id); if (!enabled) onOpenChatDiffPanel(); return
    }
    setActiveDiff(undefined)
    if (id.startsWith('diagram-preview:')) {
      setTabHighlight(undefined); pendingTabReveal.current = undefined
      setActiveDiagram(id.slice('diagram-preview:'.length)); return
    }
    setActiveDiagram(undefined)
    const preview = previews.tabs.find(tab => filePreviewTabId(tab) === id)
    if (!preview) {
      selectFile(id)
      if (openProjectId && !rasterMediaType(id)) setEditorFocusRequest({ projectId: openProjectId, path: id })
      return
    }
    selection.select(preview.source)
    if (preview.source !== active) openFile(preview.source)
    previews.show(preview.source)
  }
  const diffTabItems = visibleDiffTabs.map(tab => {
              const path = tab.kind === 'git' ? tab.request.path : tab.file.filename
              const label = path.split('/').at(-1) ?? path
              const labelKind = tab.kind === 'chat' ? (tab.proposed ? 'proposed' : 'chat') : tab.request.kind === 'commit' ? tab.request.commit.slice(0, 7) : tab.request.kind
              const history = tab.kind === 'git' && tab.request.kind === 'commit' ? tab.historyLabel : undefined
              const beforeName = history?.beforePath.split('/').at(-1)
              const comparison = history ? `${beforeName} (${history.beforeCommit?.slice(0, 7) ?? 'Empty'}) ↔ ${label} (${labelKind})` : tab.kind === 'chat' && tab.proposed ? label + ' (proposed)' : label
              const fullComparison = history && tab.kind === 'git' && tab.request.kind === 'commit'
                ? `${history.beforePath} (${history.beforeCommit?.slice(0, 7) ?? 'Empty'}) ↔ ${path} (${tab.request.commit.slice(0, 7)})`
                : undefined
              return { id: tab.id, label: comparison, accessibleLabel: label + ' (' + labelKind + ' diff)',
                labelClassName: tab.kind === 'git' && tab.request.kind !== 'commit' ? gitLabelClass(path) : undefined,
                tooltip: fullComparison ?? (tab.kind === 'git' ? projectAbsolutePath(project, path) : path) + ' (' + labelKind + ' diff)', icon: <FileDiff size={14} aria-hidden="true" /> }
            })
  const selectedEditorTab = !enabled && chatTool === 'source' ? 'chat-source-control' : activeDiffTab?.id ?? (activeDiagram ? 'diagram-preview:' + activeDiagram : previews.active ? filePreviewTabId(previews.active) : active)
  function selectNextAfterClose(closed: string[]) {
    if (!selectedEditorTab || !closed.includes(selectedEditorTab)) return
    const order = [...tabs.flatMap(id => {
      const preview = previews.tabs.find(tab => tab.source === id)
      return preview ? [id, filePreviewTabId(preview)] : [id]
    }), ...diagramTabs.map(tab => 'diagram-preview:' + tab.id), ...visibleDiffTabs.map(tab => tab.id)]
    const index = order.indexOf(selectedEditorTab)
    const next = order.slice(index + 1).find(id => !closed.includes(id)) ?? order.slice(0, index).reverse().find(id => !closed.includes(id))
    if (next) selectEditorTab(next)
  }
  function closeEditorTab(id: string) {
    if ((id.startsWith('git-diff:') || id.startsWith('chat-diff:'))) {
      setDiffTabs(current => current.filter(tab => tab.id !== id))
      setWarmDiffs(current => ({ ...current, ids: current.ids.filter(other => other !== id) }))
      setActiveDiff(current => current === id ? undefined : current)
      selectNextAfterClose([id])
      if (!enabled && chatDiffOpen && visibleDiffTabs.length === 1) onCloseChatDiffPanel()
      return
    }
    if (id.startsWith('diagram-preview:')) { closeDiagram(id.slice('diagram-preview:'.length)); selectNextAfterClose([id]); return }
    const preview = previews.tabs.find(tab => filePreviewTabId(tab) === id)
    if (preview) { previews.close(preview.source); selectNextAfterClose([id]) }
    else void file.close(id)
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

  const editorActions = <>
    <IconButton label="New chat" title="New chat" size="sm" variant="ghost" onClick={onNewChat}><SquarePen size={17} /></IconButton>
    <IconButton label="Chat history" title="Chat history" size="sm" variant="ghost" aria-haspopup="dialog" onClick={onHistory}><History size={17} /></IconButton>
    {terminalToggle}
    <IconButton label="Collapse AI chat" title="Collapse AI chat" size="sm" variant="ghost" onClick={() => onLayoutChange({ editorChatOpen: false })}><PanelRight size={17} /></IconButton>
  </>

  return (<div className={enabled ? styles.editorFrame : styles.chatFrame} hidden={hidden}>
    <div ref={workspaceLayout} className={enabled ? styles.editorLayout : styles.chatLayout} hidden={hidden}
      data-chat-open={chatOpen} data-navigation-open={Boolean(section)}
      data-terminal-open={terminalVisible} data-terminal-maximized={maximized} data-chat-side-open={chatSideOpen}
      style={{ '--editor-sidebar-width': sidebarWidth + 'px', '--editor-chat-width': chatWidth === null ? '36%' : chatWidth + 'px',
        '--terminal-height': resize.height + 'px', '--chat-side-width': chatSideWidth === undefined ? 'min(37%, 340px)' : chatSideWidth + 'px' } as CSSProperties}>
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
              gitStatus={gitLabels}
              expandFolder={expandFolder} onOpen={selectFile} onSelect={selection.select}
              onTreeKeyDown={selection.onKeyDown}
              getRowClass={(id, isDropTarget) => id === selection.selected && !isDropTarget
                ? [styles.explorerRow, styles.explorerSelected,
                  tabHighlight?.projectId === openProjectId && tabHighlight?.path === id ? styles.explorerTabHighlight : ''].join(' ')
                : styles.explorerRow}
              onMoved={(source, destination, folder) => { previews.close(source, folder); selection.replace(source, destination, folder); fileMoved(source, destination, folder) }}
              onCreated={(id, folder) => {
                selection.select(id)
                if (!folder && openProjectId && !rasterMediaType(id)) setEditorFocusRequest({ projectId: openProjectId, path: id })
                entryCreated(id, folder)
                if (!folder && openProjectId) {
                  const parent = id.slice(0, Math.max(0, id.lastIndexOf('/')))
                  setRecentFiles(previous => [{ projectId: openProjectId, parent, relative: id },
                    ...previous.filter(file => file.projectId !== openProjectId || file.parent !== parent)].slice(0, 32))
                  refreshExplorerGit(true)
                }
              }}
              onImported={invalidateDirectories}
              onRemoved={id => {
                setRecentFiles(previous => previous.filter(file => file.projectId !== openProjectId || file.relative !== id))
                previews.close(id); selection.replace(id); fileRecycled(id)
              }} hasDraft={file.isDirty}
              onRestored={id => { fileRestored(id); refreshExplorerGit(true) }}
              lockRename={lockRename} renamePending={Boolean(renameLock)}>
            {(getRowProps, draft) => <FileExplorer className={styles.explorerTree} data-workspace-fade-tree navigationRef={explorerNavigation} virtualRowHeight={32} aria-label="Project files" aria-busy={explorerStarting || undefined} heading={null} nodes={explorerStarting ? [] : insertCreationRow(tree, draft)} expanded={expanded} selected={selection.selected}
              onToggleFolder={selectFolder} onSelectFile={id => id.startsWith(morePrefix) ? loadMore(id.slice(morePrefix.length)) : selectFile(id)}
              getRowProps={node => node.id.startsWith(morePrefix) ? { className: styles.explorerRow, onKeyDown: event => selection.onKeyDown(event, node.id) } : getRowProps(node)}
              empty={explorerStarting ? (
                <div className={styles.explorerSkeleton} data-explorer-skeleton aria-hidden="true">
                  <ChevronRight size={14} data-open={expanded.includes('')} />
                  <span />
                </div>
              ) : (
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
              )}
            />}
            </ExplorerFileActions>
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
        <main className={styles.editor} data-workspace-editor data-empty={!hasOpenFiles} hidden={maximized}
          onKeyDownCapture={toggleFilePreview} onFocusCapture={event => {
            if (active && sourceVisible && event.target instanceof Element && event.target.closest('[data-code-editor] .monaco-editor')) {
              highlightTabFile(active)
            }
          }} onBlurCapture={event => {
            if (event.target instanceof Element && event.target.closest('[data-code-editor] .monaco-editor') &&
                (!(event.relatedTarget instanceof Element) || !event.relatedTarget.closest('[data-code-editor] .monaco-editor'))) {
              pendingTabReveal.current = undefined
              setTabHighlight(undefined)
            }
          }}>
          {hasOpenFiles ? <header className={styles.editorHeader}>
            <EditorTabs tabs={[...tabs.flatMap(id => {
              const shown = rasterMediaType(id) ? rasterPath(id) : id
              const label = shown.split('/').at(-1)!
              const sourceTab = { id, label, labelClassName: gitLabelClass(shown), tooltip: projectAbsolutePath(project, shown), icon: <WorkspaceFileIcon filename={label} /> }
              const preview = previews.tabs.find(tab => tab.source === id)
              if (!preview) return [sourceTab]
              const previewLabel = preview.path.split('/').at(-1) ?? preview.path
              return [sourceTab, {
                id: filePreviewTabId(preview), label: previewLabel, accessibleLabel: previewLabel + ' (Preview)',
                labelClassName: gitLabelClass(preview.path),
                tooltip: projectAbsolutePath(project, preview.path), icon: <Eye size={14} className={styles.svgPreviewTabIcon} aria-hidden="true" />,
              }]
            }), ...diagramTabs.map(({ id, label }) => ({
              id: 'diagram-preview:' + id, label, accessibleLabel: label + ' (Diagram preview)',
              icon: <Eye size={14} className={styles.svgPreviewTabIcon} aria-hidden="true" />,
            })), ...diffTabItems]}
              value={selectedEditorTab}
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
              {activeDiffTab && <button type="button" className={styles.gitFoldToggle} onClick={() => setDiffTabs(tabs =>
                tabs.map(tab => tab.id === activeDiffTab.id ? { ...tab, hideUnchanged: !foldDiffContext } : tab))}>
                {foldDiffContext ? 'Show unchanged lines' : 'Hide unchanged lines'}
              </button>}
            </div>}
          {active ? <div className={styles.fileBody} hidden={Boolean(previews.active || activeDiagram || activeDiffTab)}>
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
          </div> : !activeDiagram && !activeDiffTab && <div className={styles.editorEmpty}><EmptyState title="No file open" description="Select a file from Explorer to view it." icon={<Code size={28} />} /></div>}
          {!hidden && visibleDiffTabs.filter(tab => retainedIds.includes(tab.id)).map(tab => {
            const selected = tab.id === activeDiffTab?.id && !maximized
            return <div key={tab.id} className={styles.warmDiffPane} data-warm-diff={tab.id} hidden={!selected}>
              {tab.kind === 'git'
                ? <GitFileDiff projectId={tab.projectId} request={tab.request} inTab selected={selected}
                    hideUnchanged={tab.hideUnchanged ?? true} />
                : <ChatDiffTab file={tab.file} selected={selected} hideUnchanged={tab.hideUnchanged ?? true} />}
            </div>
          })}
          {previews.active && largePreview && !activeDiagram && !activeDiffTab && !maximized && <div className={styles.editorEmpty}>Large files are available in the source tab as plain text.</div>}
          {previews.active?.kind === 'svg' && !largePreview && !activeDiagram && !activeDiffTab && !maximized && <WorkspaceAssetPreview
            key={previews.active.projectId + ':' + previews.active.source} kind="svg"
            projectId={previews.active.projectId} source={previews.active.source} path={previews.active.path}
            sourceText={file.text} onSelect={previews.page} />}
          {previews.active?.kind === 'markdown' && !largePreview && !activeDiagram && !activeDiffTab && !maximized && file.text !== undefined &&
            <WorkspaceFilePreview key={filePreviewTabId(previews.active)} text={file.text} />}
          {activeDiagram && !maximized && <div ref={setDiagramTarget} className={styles.diagramPreviewHost} />}
        </main>
        <SidebarResizeHandle panel={chatPanel} controlsId={chatId} minWidth={280} disabled={!chatOpen} reverse label="Resize AI chat"
          onResizePreview={setChatDragWidth} onResize={width => {
            setChatDragWidth(undefined)
            onLayoutChange({ editorChatWidth: Math.round(width) })
          }} />
      </>}
      {!enabled && <div className={styles.chatWorkspaceHeader}>{renderHeader(!chatSideOpen ? <>{terminalToggle}{chatViewActions}</> : undefined)}</div>}
      <section ref={chatPanel} id={chatId} className={enabled ? styles.chatPanel : styles.chatContent}
        hidden={enabled ? !chatOpen : maximized} data-editor-chat={enabled} aria-label="AI conversation">
        {enabled && renderHeader(editorActions)}
        <DiagramTabHost.Provider value={enabled ? diagramHost : null}>
          <ChatDiffTabHost.Provider value={openChatDiff}>
            <ChatFolderRevealHost.Provider value={enabled ? revealApprovalFolder : null}>{children}</ChatFolderRevealHost.Provider>
          </ChatDiffTabHost.Provider>
        </DiagramTabHost.Provider>
      </section>
      {chatSideOpen && chatTool && <>
        <SidebarResizeHandle panel={chatSideRef} controlsId={chatSideId} minWidth={260} disabled={false} reverse label="Resize Chat side panel"
          onResizePreview={setChatSideWidth} onResize={width => setChatSideWidth(Math.round(width))} />
        <div className={styles.chatSidePane} ref={chatSideRef} id={chatSideId}>
          <ChatWorkspacePanel tool={chatTool} sourceOpen={chatSourceOpen} projectId={diffProjectId ?? undefined}
            hasDraft={hasGitDraft} onFilesChanged={refreshAfterGit} onOpenDiff={openGitDiff} reader={gitReader}
            tabs={<div className={styles.editorHeader + ' ' + styles.chatDiffTabs}>
              <EditorTabs tabs={[...(chatSourceOpen ? [{ id: 'chat-source-control', label: 'Source Control', accessibleLabel: 'Source Control tab', icon: <GitBranch size={14} aria-hidden="true" /> }] : []), ...diffTabItems]}
                value={chatTool === 'source' ? 'chat-source-control' : activeDiffTab?.id}
                onValueChange={id => id === 'chat-source-control' ? onOpenChatSourcePanel() : selectEditorTab(id)}
                onClose={id => id === 'chat-source-control' ? onCloseChatSourceTab(visibleDiffTabs.length > 0) : closeEditorTab(id)} />
              <div className={styles.chatSideActions} data-compact-hover>{terminalToggle}{chatViewActions}</div>
            </div>}
            diffContent={chatDiffOpen && visibleDiffTabs.length > 0 ? <>
        {activeDiffTab && <div className={styles.chatDiffPath}>
          <span title={diffPath}>{diffPath}</span>
          <button type="button" className={styles.gitFoldToggle} onClick={() => setDiffTabs(tabs => tabs.map(tab =>
            tab.id === activeDiffTab.id ? { ...tab, hideUnchanged: !foldDiffContext } : tab))}>
            {foldDiffContext ? 'Show unchanged lines' : 'Hide unchanged lines'}
          </button>
        </div>}
        {!hidden && visibleDiffTabs.filter(tab => retainedIds.includes(tab.id)).map(tab => {
          const selected = tab.id === activeDiffTab?.id
          return <div key={tab.id} className={styles.warmDiffPane} data-warm-diff={tab.id} hidden={!selected}>
            {tab.kind === 'git' ? <GitFileDiff projectId={tab.projectId} request={tab.request} inTab selected={selected}
              hideUnchanged={tab.hideUnchanged ?? true} /> : <ChatDiffTab file={tab.file} selected={selected} hideUnchanged={tab.hideUnchanged ?? true} />}
          </div>
        })}
      </> : undefined} />
        </div>
      </>}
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

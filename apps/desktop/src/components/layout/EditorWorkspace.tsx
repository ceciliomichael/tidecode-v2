import { useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronRight, Code, File, FileCode, FileJson, FileText, Files, Folder, FolderOpen, GitBranch, History, Layers, PanelRight, Search, Settings, SquarePen } from 'lucide-react'
import { useEditorProjectFiles } from '../../hooks/useEditorProjectFiles'
import { ActivityBar } from '../ui/components/activity-bar/ActivityBar'
import { EditorTabs } from '../ui/components/editor-tabs/EditorTabs'
import { FileExplorer, type FileExplorerNode } from '../ui/components/file-explorer/FileExplorer'
import { CodeEditor } from '../ui/components/code-editor/CodeEditor'
import { Button, IconButton } from '../ui/components/button/Button'
import { EmptyState } from '../ui/components/empty-state/EmptyState'
import { SidebarResizeHandle } from './SidebarResizeHandle'
import styles from './EditorWorkspace.module.css'

const sections = [
  { id: 'explorer', label: 'Explorer', icon: <Files size={20} /> },
  { id: 'search', label: 'Search', icon: <Search size={20} /> },
  { id: 'source-control', label: 'Source Control', icon: <GitBranch size={20} /> },
]

const ignoredFolders = new Set(['node_modules', '.git', 'dist', 'dist-electron', '.next'])
function fileIcon(name: string) {
  const extension = name.split('.').at(-1)?.toLowerCase()
  if (extension === 'json') return <FileJson size={15} color="#b58b26" />
  if (extension && ['ts', 'tsx', 'js', 'jsx', 'css', 'html', 'py', 'go', 'rs'].includes(extension)) return <FileCode size={15} color={extension.startsWith('ts') ? '#4389d4' : '#c29a38'} />
  if (extension && ['md', 'txt'].includes(extension)) return <FileText size={15} color="#7389a2" />
  return <File size={15} />
}
function buildTree(files: File[]): FileExplorerNode[] {
  const roots: FileExplorerNode[] = []
  for (const file of files) {
    const parts = file.webkitRelativePath.split('/')
    if (parts.slice(0, -1).some(part => ignoredFolders.has(part))) continue
    let siblings = roots
    parts.forEach((label, index) => {
      const id = parts.slice(0, index + 1).join('/')
      const folder = index < parts.length - 1
      let node = siblings.find(item => item.id === id)
      if (!node) {
        node = { id, label, icon: folder ? <Folder size={15} color="#b68b48" /> : fileIcon(label), ...(folder ? { children: [] } : {}) }
        siblings.push(node)
      }
      if (node.children) siblings = node.children
    })
  }
  function sort(nodes: FileExplorerNode[]) {
    nodes.sort((a, b) => Number(Boolean(b.children)) - Number(Boolean(a.children)) || a.label.localeCompare(b.label))
    nodes.forEach(node => { if (node.children) sort(node.children) })
  }
  sort(roots)
  return roots
}

interface EditorWorkspaceProps {
  projectId: string | null
  hasProjects: boolean
  onProjects: () => void
  onAddProject: () => void
  enabled: boolean
  wordWrap: boolean
  hidden: boolean
  onNewChat: () => void
  onSettings: () => void
  onHistory: () => void
  children: (actions: ReactNode) => ReactNode
}

export function EditorWorkspace({
  projectId, hasProjects, onProjects, onAddProject, enabled, wordWrap, hidden, onNewChat, onSettings, onHistory, children,
}: EditorWorkspaceProps) {
  const [section, setSection] = useState<string | null>('explorer')
  const [chatOpen, setChatOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState(248)
  const sidebar = useRef<HTMLDivElement>(null)
  const sidebarId = useId()
  const chatPanel = useRef<HTMLElement>(null)
  const chatId = useId()
  const [chatWidth, setChatWidth] = useState<number>()
  const picker = useRef<HTMLInputElement>(null)
  const { files, expanded, tabs, active, content, openFile, closeFile, toggleFolder, chooseFolder } = useEditorProjectFiles(projectId)
  const tree = useMemo(() => buildTree(files), [files])

  function openFolder() { picker.current?.click() }

  const chatActions = enabled ? <>
    <IconButton label="New chat" title="New chat" size="sm" variant="ghost" onClick={onNewChat}><SquarePen size={17} /></IconButton>
    <IconButton label="Chat history" title="Chat history" size="sm" variant="ghost" aria-haspopup="dialog" onClick={onHistory}><History size={17} /></IconButton>
    <IconButton label="Collapse AI chat" title="Collapse AI chat" size="sm" variant="ghost" onClick={() => setChatOpen(false)}><PanelRight size={17} /></IconButton>
  </> : null

  return (
    <div className={enabled ? styles.editorLayout : styles.chatLayout} hidden={hidden}
      data-chat-open={chatOpen} data-navigation-open={Boolean(section)}
      style={{ '--editor-sidebar-width': sidebarWidth + 'px', '--editor-chat-width': chatWidth === undefined ? '36%' : chatWidth + 'px' } as CSSProperties}>
      {enabled && <>
        <ActivityBar aria-label="Workspace activity" items={sections} value={section} onValueChange={setSection}
          actions={[
            { id: 'projects', label: 'Projects', icon: <Layers size={20} />, onClick: onProjects },
            { id: 'settings', label: 'Settings', icon: <Settings size={20} />, onClick: onSettings },
          ]} />
        <div ref={sidebar} id={sidebarId} className={styles.navigation} hidden={!section}>
          {projectId !== null && <input key={projectId} ref={picker} type="file" {...{ webkitdirectory: '' }} multiple hidden onChange={event => {
            chooseFolder(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''
          }} />}
          {section === 'explorer' && <>
            <FileExplorer nodes={tree} expanded={expanded} selected={active}
              onToggleFolder={toggleFolder} onSelectFile={openFile}
              empty={
                <div className={styles.emptyNavigation}>
                  {projectId !== null ? (
                    <EmptyState size="compact" icon={<FolderOpen size={24} />} title="No folder open"
                      description="Open a folder to browse its files."
                      action={<Button size="sm" onClick={openFolder}>Open folder</Button>} />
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
            />
            {tree.length > 0 && <footer className={styles.folderActions}>
              <Button size="sm" variant="ghost" onClick={openFolder}>Change folder…</Button>
            </footer>}
          </>}
          {section === 'search' && <><header className={styles.navigationHeading}>Search</header><div className={styles.emptyNavigation}><EmptyState size="compact" icon={<Search size={24} />} title="Workspace search" description="Search integration is not connected yet." /></div></>}
          {section === 'source-control' && <><header className={styles.navigationHeading}>Source Control</header><div className={styles.emptyNavigation}><EmptyState size="compact" icon={<GitBranch size={24} />} title="Source control" description="Git integration is not connected yet." /></div></>}
        </div>
        <SidebarResizeHandle panel={sidebar} controlsId={sidebarId} minWidth={180} disabled={!section} onResize={setSidebarWidth} />
        <main className={styles.editor}>
          <header className={styles.editorHeader}>
            <EditorTabs tabs={tabs.map(id => ({ id, label: id.split('/').at(-1)!, title: id, icon: fileIcon(id) }))}
              value={active} onValueChange={openFile} onClose={closeFile} />
            {!chatOpen && <IconButton label="Open AI chat" title="Open AI chat" size="sm" variant="ghost" onClick={() => setChatOpen(true)}><PanelRight size={17} /></IconButton>}
          </header>
          {active ? <div className={styles.fileBody}>
            <div className={styles.filePath}><div className={styles.breadcrumbs}>{active.split('/').map((part, index) => <span key={index} style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>{index > 0 && <ChevronRight size={14} aria-hidden="true" />}{part}</span>)}</div></div>
            {!content ? <div className={styles.editorEmpty}>Loading file…</div> : content.error ? <div className={styles.editorEmpty}>{content.error}</div> :
              <CodeEditor key={projectId + ':' + active} value={content.text} filename={active} readOnly wordWrap={wordWrap} showToolbar={false} height="100%" className={styles.codeEditor} />}
          </div> : <div className={styles.editorEmpty}><EmptyState title="No file open" description="Select a file from Explorer to view it." icon={<Code size={28} />} /></div>}
        </main>
        <SidebarResizeHandle panel={chatPanel} controlsId={chatId} minWidth={280} disabled={!chatOpen} reverse label="Resize AI chat" onResize={setChatWidth} />
      </>}
      <section ref={chatPanel} id={chatId} className={enabled ? styles.chatPanel : styles.chatContent} hidden={enabled && !chatOpen} data-editor-chat={enabled} aria-label="AI conversation">
        {children(chatActions)}
      </section>
    </div>
  )
}

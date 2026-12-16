import { useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { ChevronRight, Code, File, FileCode, FileJson, FileText, Files, Folder, FolderOpen, GitBranch, MessageSquare, PanelRight, Search, Settings, SquarePen } from 'lucide-react'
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
const maxFileSize = 2 * 1024 * 1024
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
  enabled: boolean
  wordWrap: boolean
  hidden: boolean
  onNewChat: () => void
  onSettings: () => void
  onHistory: () => void
  children: (actions: ReactNode) => ReactNode
}

export function EditorWorkspace({ enabled, wordWrap, hidden, onNewChat, onSettings, onHistory, children }: EditorWorkspaceProps) {
  const [section, setSection] = useState<string | null>('explorer')
  const [chatOpen, setChatOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState(248)
  const sidebar = useRef<HTMLDivElement>(null)
  const sidebarId = useId()
  const chatPanel = useRef<HTMLElement>(null)
  const chatId = useId()
  const [chatWidth, setChatWidth] = useState<number>()
  const picker = useRef<HTMLInputElement>(null)
  const [files, setFiles] = useState<File[]>([])
  const [expanded, setExpanded] = useState<string[]>([])
  const [tabs, setTabs] = useState<string[]>([])
  const [active, setActive] = useState<string>()
  const [content, setContent] = useState<{ id: string; text: string; error?: string }>()
  const request = useRef(0)
  const tree = useMemo(() => buildTree(files), [files])
  const fileMap = useMemo(() => new Map(files.map(file => [file.webkitRelativePath, file])), [files])

  function openFile(id: string) {
    const file = fileMap.get(id)
    if (!file) return
    setTabs(current => current.includes(id) ? current : [...current, id])
    setActive(id)
    const token = ++request.current
    if (file.size > maxFileSize) {
      setContent({ id, text: '', error: 'This file exceeds the 2 MiB preview limit.' })
      return
    }
    void file.text().then(text => {
      if (token !== request.current) return
      const binary = text.includes('\0')
      setContent({ id, text: binary ? '' : text, error: binary ? 'Binary file preview is not supported.' : undefined })
    }).catch(() => {
      if (token === request.current) setContent({ id, text: '', error: 'Unable to read this file.' })
    })
  }
  function closeFile(id: string) {
    const index = tabs.indexOf(id)
    const next = tabs.filter(tab => tab !== id)
    setTabs(next)
    if (active === id) {
      const neighbor = next[Math.min(index, next.length - 1)]
      if (neighbor) openFile(neighbor)
      else { request.current++; setActive(undefined); setContent(undefined) }
    }
  }
  function openFolder() { picker.current?.click() }
  function chooseFolder(selected: File[]) {
    if (!selected.length) return
    request.current++
    setFiles(selected)
    setExpanded([selected[0].webkitRelativePath.split('/')[0]])
    setTabs([])
    setActive(undefined)
    setContent(undefined)
    setSection('explorer')
  }

  const chatActions = enabled ? <>
    <IconButton label="New chat" title="New chat" size="sm" variant="ghost" onClick={onNewChat}><SquarePen size={17} /></IconButton>
    <IconButton label="Chat history" title="Chat history" size="sm" variant="ghost" aria-haspopup="dialog" onClick={onHistory}><MessageSquare size={17} /></IconButton>
    <IconButton label="Collapse AI chat" title="Collapse AI chat" size="sm" variant="ghost" onClick={() => setChatOpen(false)}><PanelRight size={17} /></IconButton>
  </> : null

  return (
    <div className={enabled ? styles.editorLayout : styles.chatLayout} hidden={hidden}
      data-chat-open={chatOpen} data-navigation-open={Boolean(section)}
      style={{ '--editor-sidebar-width': sidebarWidth + 'px', '--editor-chat-width': chatWidth === undefined ? '36%' : chatWidth + 'px' } as CSSProperties}>
      {enabled && <>
        <ActivityBar aria-label="Workspace activity" items={sections} value={section} onValueChange={setSection}
          actions={[{ id: 'settings', label: 'Settings', icon: <Settings size={20} />, onClick: onSettings }]} />
        <div ref={sidebar} id={sidebarId} className={styles.navigation} hidden={!section}>
          <input ref={picker} type="file" {...{ webkitdirectory: '' }} multiple hidden onChange={event => {
            chooseFolder(Array.from(event.currentTarget.files ?? [])); event.currentTarget.value = ''
          }} />
          {section === 'explorer' && <FileExplorer nodes={tree} expanded={expanded} selected={active}
            onToggleFolder={id => setExpanded(current => current.includes(id) ? current.filter(item => item !== id) : [...current, id])}
            onSelectFile={openFile}
            actions={<IconButton label="Open folder" title="Open folder" size="sm" variant="ghost" onClick={openFolder}><FolderOpen size={17} /></IconButton>}
            empty={<div className={styles.emptyNavigation}><EmptyState size="compact" icon={<FolderOpen size={24} />} title="No folder open" description="Open a folder to browse its files." /><Button size="sm" onClick={openFolder}>Open folder</Button></div>} />}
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
            {content?.id !== active ? <div className={styles.editorEmpty}>Loading file…</div> : content.error ? <div className={styles.editorEmpty}>{content.error}</div> :
              <CodeEditor key={active} value={content.text} filename={active} readOnly wordWrap={wordWrap} showToolbar={false} height="100%" className={styles.codeEditor} />}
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

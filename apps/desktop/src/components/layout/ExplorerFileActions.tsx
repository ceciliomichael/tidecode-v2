import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Folder } from 'lucide-react'
import { WorkspaceFileIcon } from './WorkspaceFileIcon'
import { Button } from '../ui/components/button/Button'
import { Dialog } from '../ui/components/dialog/Dialog'
import { DropdownMenu, type MenuItem } from '../ui/components/dropdown-menu/DropdownMenu'
import { Input } from '../ui/components/input/Input'
import type { FileExplorerNode, FileExplorerRowProps } from '../ui/components/file-explorer/FileExplorer'
import type { ProjectTransferSource, WorkspaceResult } from '../../shared/projectWorkspace'
import styles from './ExplorerFileActions.module.css'

const dragType = 'application/x-tidecode-explorer'
const renameFocusClass = 'tidecode-rename-focus'

interface FileSource {
  relative: string
  label: string
  move: boolean
  folder: boolean
  ticket: Promise<WorkspaceResult<ProjectTransferSource>>
}

interface FileTarget { relative: string; label: string }

type FileMutation = ({ kind: 'rename'; anchor: HTMLElement; parent: HTMLElement; inset: number; blockInset: number; lineBox: number } | { kind: 'delete' }) & {
  node: FileExplorerNode
  ticket: Promise<WorkspaceResult<ProjectTransferSource>>
}

interface ContextMenu {
  node?: FileExplorerNode
  anchor: HTMLElement
  x: number
  y: number
}

interface ExplorerFileActionsProps {
  projectId?: string
  projectName?: string
  expandFolder: (id: string) => boolean
  onOpen: (id: string) => void
  onSelect: (id: string) => void
  onTreeKeyDown: (event: KeyboardEvent<HTMLElement>, id?: string) => void
  getRowClass: (id: string, isDropTarget: boolean) => string
  gitStatus: ReadonlyMap<string, 'modified' | 'untracked'>
  onMoved: (source: string, destination: string, folder?: boolean) => void
  onRemoved: (relative: string) => void
  onRestored: (relative: string) => void
  onCreated: (relative: string, folder: boolean) => void
  onImported: (directory: string) => void
  hasDraft: (relative: string, descendants?: boolean) => boolean
  lockRename: (source: string, destination: string, descendants?: boolean) => (() => void) | undefined
  renamePending: boolean
  children: (props: (node: FileExplorerNode) => FileExplorerRowProps, draft?: { parent: string; row: FileExplorerNode }) => ReactNode
}

function existingFolder(relative: string) { return relative.slice(0, Math.max(0, relative.lastIndexOf('/'))) }

export function ExplorerFileActions({
  projectId, projectName, expandFolder, onOpen, onSelect, onTreeKeyDown, getRowClass, onMoved, onRemoved, onRestored, onCreated,
  hasDraft, lockRename, renamePending, onImported, gitStatus, children,
}: ExplorerFileActionsProps) {
  const bridge = window.tidecodeProjects
  const [clipboard, setClipboard] = useState<FileSource>()
  const [menu, setMenu] = useState<ContextMenu>()
  const [dropTarget, setDropTarget] = useState<string>()
  const [pending, setPending] = useState<{ source: FileSource; target: FileTarget }>()
  const [error, setError] = useState<string>()
  const [errorTitle, setErrorTitle] = useState('File transfer unavailable')
  const [creation, setCreation] = useState<{ parent: string; folder: boolean; anchor: HTMLElement }>()
  const creationInput = useRef<HTMLInputElement>(null)
  const cancelingCreation = useRef(false)
  const creationErrorId = useId()
  const [mutation, setMutation] = useState<Extract<FileMutation, { kind: 'rename' }>>()
  const [mutating, setMutating] = useState(false)
  const [mutationError, setMutationError] = useState<string>()
  const [name, setName] = useState('')
  const [renameName, setRenameName] = useState('')
  const [focusAfterRename, setFocusAfterRename] = useState<string>()
  const explorer = useRef<HTMLDivElement>(null)
  const renameInput = useRef<HTMLInputElement>(null)
  const restoreRenameFocus = useRef(false)
  const renameErrorId = useId()
  const latestHasDraft = useRef(hasDraft)
  const [createError, setCreateError] = useState<string>()
  const [creating, setCreating] = useState(false)
  const drag = useRef<FileSource>(undefined)
  const dragScroll = useRef({ frame: 0, speed: 0 })
  const busy = useRef(false)
  const capture = useRef(0)

  useEffect(() => {
    const scrolling = dragScroll.current
    return () => { cancelAnimationFrame(scrolling.frame); scrolling.frame = 0; scrolling.speed = 0 }
  }, [])

  useLayoutEffect(() => { latestHasDraft.current = hasDraft }, [hasDraft])

  useLayoutEffect(() => {
    if (mutation?.kind === 'rename') renameInput.current?.focus({ preventScroll: true })
  }, [mutation])

  // A live refresh can remove the host row while a rename is open or in flight.
  useLayoutEffect(() => {
    if (mutation?.kind !== 'rename' || mutation.anchor.isConnected || mutating) return
    const frame = requestAnimationFrame(() => {
      if (mutation.anchor.isConnected || busy.current) return
      setMutation(current => current === mutation ? undefined : current)
    })
    return () => cancelAnimationFrame(frame)
  }, [children, mutation, mutating])

  useLayoutEffect(() => {
    if (!focusAfterRename) return
    const target = explorer.current?.querySelector<HTMLElement>('.' + renameFocusClass)
    if (!target) return
    const frame = requestAnimationFrame(() => {
      if (target.isConnected && (document.activeElement === document.body || document.activeElement === renameInput.current)) {
        target.focus({ preventScroll: true })
      }
      setFocusAfterRename(current => current === focusAfterRename ? undefined : current)
    })
    return () => cancelAnimationFrame(frame)
  }, [children, focusAfterRename])

  function sourceFor(node: FileExplorerNode, move: boolean, slot: 'clipboard' | 'drag'): FileSource | undefined {
    const folder = node.children !== undefined
    if (!bridge || !projectId || (folder && (!node.id || !move || slot !== 'clipboard'))) return undefined
    return {
      relative: node.id,
      label: node.label,
      move,
      folder,
      ticket: (folder ? bridge.captureFolder(projectId, node.id, 'clipboard') : bridge.captureFile(projectId, node.id, slot))
        .catch(() => ({ ok: false, message: 'This file could not be selected.' })),
    }
  }

  function remember(node: FileExplorerNode, move: boolean) {
    const source = sourceFor(node, move, 'clipboard')
    if (!source) return
    setClipboard(source)
    const request = ++capture.current
    void source.ticket.then(result => {
      if (capture.current !== request) return
      if (!result.ok) {
        setClipboard(undefined)
        setError(result.message)
      }
    })
  }

  async function transfer(source: FileSource, target: FileTarget, drop = false) {
    if (!bridge || !projectId || busy.current) return
    const reportFailure = (message: string) => {
      if (!drop) {
        setErrorTitle('File transfer unavailable')
        setError(message)
      }
    }
    const pendingEdits = 'Save or keep the pending edits before moving this file.'
    const destination = [target.relative, source.label].filter(Boolean).join('/')
    if (source.move && (hasDraft(source.relative, source.folder) || hasDraft(destination, source.folder))) {
      reportFailure(pendingEdits)
      return
    }
    const unlock = source.move ? lockRename(source.relative, destination, source.folder) : undefined
    if (source.move && !unlock) {
      reportFailure('Wait for the other file change to finish.')
      return
    }
    busy.current = true
    try {
      const ticket = await source.ticket
      if (!ticket.ok) { reportFailure(ticket.message); return }
      if (source.move && (latestHasDraft.current(source.relative, source.folder) || latestHasDraft.current(destination, source.folder))) {
        reportFailure(pendingEdits)
        return
      }
      const result = await (source.folder ? bridge.moveFolder(projectId, ticket.value.token, target.relative) :
        bridge.transferFile(projectId, ticket.value.token, target.relative, source.move))
      if (!result.ok) { reportFailure(result.message); return }
      if (source.move) {
        onMoved(source.relative, result.value, source.folder)
        if (source === clipboard) setClipboard(undefined)
      }
    } catch {
      reportFailure('The file could not be transferred.')
    } finally {
      unlock?.()
      busy.current = false
    }
  }

  function paste(target: FileTarget) {
    if (!clipboard || busy.current) return
    if (clipboard.folder && (target.relative === clipboard.relative || target.relative.startsWith(clipboard.relative + '/'))) {
      setError('A folder cannot be moved inside itself.')
      return
    }
    if (existingFolder(clipboard.relative) === target.relative) {
      setError('The file is already in this folder.')
      return
    }
    if (clipboard.move) setPending({ source: clipboard, target })
    else void transfer(clipboard, target)
  }

  function targetFor(node: FileExplorerNode): FileTarget {
    if (node.children !== undefined) return { relative: node.id, label: node.label }
    const relative = existingFolder(node.id)
    return { relative, label: relative.split('/').at(-1) || projectName || 'project root' }
  }

  function closeMenu(restoreFocus: boolean) {
    setMenu(undefined)
    if (restoreFocus && menu) requestAnimationFrame(() => menu.anchor.isConnected && menu.anchor.focus())
  }

  function beginCreate(parent: string, folder: boolean, anchor: HTMLElement) {
    if (!bridge || !projectId || busy.current || renamePending || !expandFolder(parent)) return
    cancelingCreation.current = false
    setName('')
    setCreateError(undefined)
    setCreation({ parent, folder, anchor })
  }

  function beginMutation(node: FileExplorerNode, kind: FileMutation['kind'], anchor?: HTMLElement) {
    const folder = node.children !== undefined
    if (!bridge || !projectId || !node.id || (folder && kind === 'delete') ||
        hasDraft(node.id, folder) || busy.current || renamePending) return
    setMutationError(undefined)
    const captureSource = () => (folder ? bridge.captureFolder(projectId, node.id) : bridge.captureFile(projectId, node.id, 'mutation'))
      .catch(() => ({ ok: false as const, message: 'This file could not be selected again.' }))
    if (kind === 'delete') {
      const request = { kind, node, ticket: captureSource() }
      void submitMutation(request)
      return
    }
    const parent = anchor?.parentElement
    const label = anchor?.lastElementChild
    if (!anchor?.isConnected || !parent || !label) return
    const bounds = anchor.getBoundingClientRect()
    const text = label.getBoundingClientRect()
    const inset = getComputedStyle(anchor).direction === 'rtl' ? bounds.right - text.right : text.left - bounds.left
    setFocusAfterRename(undefined)
    setRenameName(node.label)
    setMutation({
      kind, node, ticket: captureSource(), anchor, parent, inset,
      blockInset: text.top - parent.getBoundingClientRect().top, lineBox: text.height,
    })
  }

  function cancelRename(restoreFocus: boolean) {
    if (mutation?.kind !== 'rename' || busy.current) return
    setMutation(undefined)
    if (restoreFocus && mutation.anchor.isConnected) mutation.anchor.focus({ preventScroll: true })
  }

  async function submitMutation(next: FileMutation | undefined = mutation) {
    const request = next
    if (!bridge || !projectId || !request || busy.current) return
    const immediate = request.kind === 'delete'
    const basename = renameName.trim()
    const folder = request.node.children !== undefined
    if (request.kind === 'rename') {
      if (!request.anchor.isConnected) return
      if (!basename) { setMutationError('Enter a file name.'); return }
      if (basename === request.node.label) { cancelRename(true); return }
    }
    const destination = [existingFolder(request.node.id), basename].filter(Boolean).join('/')
    const reportError = (message: string) => {
      if (!immediate && explorer.current?.isConnected) setMutationError(message)
    }
    if (hasDraft(request.node.id, folder) || (request.kind === 'rename' && hasDraft(destination, folder))) {
      reportError('Resolve the file edits before changing this file.')
      return
    }
    const lockNeeded = request.kind === 'rename' || immediate
    const unlock = lockNeeded ? lockRename(request.node.id, request.kind === 'rename' ? destination : request.node.id, folder) : undefined
    if (lockNeeded && !unlock) {
      reportError('Another file change is still finishing in this project.')
      return
    }
    busy.current = true
    setMutating(true)
    setMutationError(undefined)
    try {
      const ticket = await request.ticket
      if (!ticket.ok) { reportError(ticket.message); return }
      if (request.kind === 'rename') {
        if (latestHasDraft.current(request.node.id, folder) || latestHasDraft.current(destination, folder)) {
          reportError('Resolve the file edits before changing this file.')
          return
        }
        const result = await (folder ? bridge.renameFolder(projectId, ticket.value.token, basename)
          : bridge.renameFile(projectId, ticket.value.token, basename))
        if (!result.ok) { reportError(result.message); return }
        if (result.value !== request.node.id) {
          if (document.activeElement === renameInput.current ||
            (restoreRenameFocus.current && !request.anchor.isConnected && document.activeElement === document.body)) {
            setFocusAfterRename(result.value)
          }
          onMoved(request.node.id, result.value, folder)
        }
      } else {
        if (latestHasDraft.current(request.node.id)) {
          reportError('Resolve the file edits before changing this file.')
          return
        }
        const result = await bridge.recycleFile(projectId, ticket.value.token, request.node.label)
        if (!result.ok) { reportError(result.message); return }
        const focus = document.activeElement
        if (focus === document.body || (focus && explorer.current?.contains(focus))) {
          explorer.current?.focus({ preventScroll: true })
        }
        onRemoved(request.node.id)
      }
      setClipboard(previous => previous && (previous.relative === request.node.id ||
        (folder && previous.relative.startsWith(request.node.id + '/'))) ? undefined : previous)
      setMutation(undefined)
    } catch {
      reportError('The file operation could not be completed.')
    } finally {
      unlock?.()
      busy.current = false
      setMutating(false)
    }
  }

  async function copyPath(node: FileExplorerNode, relative: boolean) {
    if (!bridge || !projectId) return
    setErrorTitle('Could not copy path')
    try {
      const result = await bridge.copyPath(projectId, node.id, relative)
      if (!result.ok) setError(result.message)
    } catch { setError('The path could not be copied.') }
  }

  async function submitCreation() {
    if (!bridge || !projectId || !creation || busy.current || cancelingCreation.current || !name.trim()) return
    busy.current = true
    setCreating(true)
    setCreateError(undefined)
    try {
      const result = await bridge.createEntry(projectId, creation.parent, name.trim(), creation.folder)
      if (!result.ok) {
        setCreateError(result.message)
        return
      }
      onCreated(result.value, creation.folder)
      setCreation(undefined)
    } catch {
      setCreateError('The item could not be created. Try again.')
    } finally {
      busy.current = false
      setCreating(false)
    }
  }

  function cancelCreation(restoreFocus: boolean) {
    if (!creation || busy.current) return
    cancelingCreation.current = true
    setCreation(undefined)
    if (restoreFocus && creation.anchor.isConnected) creation.anchor.focus({ preventScroll: true })
  }

  function undoDelete(event: KeyboardEvent<HTMLElement>) {
    if (event.defaultPrevented || event.repeat || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey ||
        event.key.toLowerCase() !== 'z' || !bridge || !projectId || busy.current || menu || mutation || pending || creation || error) return false
    event.preventDefault()
    if (!bridge.undoRecycleFile) return true
    busy.current = true
    void bridge.undoRecycleFile(projectId).then(result => {
      if (result.ok) onRestored(result.value)
    }, () => undefined).finally(() => { busy.current = false })
    return true
  }

  function keyboard(event: KeyboardEvent<HTMLButtonElement>, node: FileExplorerNode) {
    if (undoDelete(event)) return
    if (event.key === 'Escape' && clipboard?.move && !busy.current && !mutation && !creation && !menu && !pending) {
      event.preventDefault()
      capture.current++
      setClipboard(undefined)
      return
    }
    if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
      event.preventDefault()
      onSelect(node.id)
      const anchor = event.currentTarget
      const position = anchor.getBoundingClientRect()
      setMenu({ node, anchor, x: position.left + 12, y: position.bottom })
      return
    }
    if (event.key === 'F2' || event.key === 'Delete') {
      if (event.defaultPrevented || event.target !== event.currentTarget || event.repeat ||
          event.ctrlKey || event.metaKey || event.shiftKey || event.altKey ||
          !bridge || !projectId || !node.id || (event.key === 'Delete' && node.children !== undefined) ||
          hasDraft(node.id, node.children !== undefined) || busy.current || renamePending || menu || mutation || pending || creation || error) return
      event.preventDefault()
      onSelect(node.id)
      beginMutation(node, event.key === 'F2' ? 'rename' : 'delete', event.currentTarget)
      return
    }
    if (!(event.ctrlKey || event.metaKey) || event.shiftKey || event.altKey) return
    const key = event.key.toLowerCase()
    if ((key === 'c' && node.children === undefined) || (key === 'x' && node.id)) {
      event.preventDefault()
      if (key === 'x' && hasDraft(node.id, node.children !== undefined)) { setError('Save the pending edits before moving this item.'); return }
      remember(node, key === 'x')
    } else if (key === 'v' && clipboard) {
      event.preventDefault()
      paste(targetFor(node))
    }
  }

  function dropDestination(event: DragEvent<HTMLDivElement>) {
    if (!(event.target instanceof Element) || event.target.closest('[data-inline-create], [data-inline-rename]')) return
    const row = event.target.closest<HTMLButtonElement>('[data-explorer-entry]')
    if (!row) return event.target.closest('button') ? undefined : { relative: '', label: projectName || 'project root' }
    const entry = row.dataset.explorerEntry!
    const folder = row.dataset.explorerFolder !== undefined
    const relative = folder ? entry : existingFolder(entry)
    return { relative, label: relative.split('/').at(-1) || projectName || 'project root' }
  }

  function stopDragScroll() {
    cancelAnimationFrame(dragScroll.current.frame)
    dragScroll.current.frame = 0
    dragScroll.current.speed = 0
  }

  function scrollWhileDragging(event: DragEvent<HTMLDivElement>) {
    const list = event.currentTarget.querySelector<HTMLElement>('[aria-label="Project files"] > [data-empty]')
    if (!list || !projectId) return
    const bounds = list.getBoundingClientRect()
    const edge = 32
    const above = Math.max(0, edge - (event.clientY - bounds.top))
    const below = Math.max(0, edge - (bounds.bottom - event.clientY))
    const scrolling = dragScroll.current
    scrolling.speed = event.clientY < bounds.top || event.clientY >= bounds.bottom
      ? 0 : Math.max(-12, Math.min(12, (below - above) / 3))
    if (!scrolling.speed) { stopDragScroll(); return }
    if (scrolling.frame) return
    const frame = () => {
      const before = list.scrollTop
      list.scrollTop += scrolling.speed
      scrolling.frame = list.isConnected && list.scrollTop !== before ? requestAnimationFrame(frame) : 0
    }
    scrolling.frame = requestAnimationFrame(frame)
  }

  function routeDrop(event: DragEvent<HTMLDivElement>, dropping: boolean) {
    const internal = event.dataTransfer.types.includes(dragType)
    const external = !internal && event.dataTransfer.types.includes('Files')
    if (!internal && !external) return
    // Even an unsupported drop must not navigate the Electron window.
    event.preventDefault()
    const source = internal ? drag.current : undefined
    const target = dropDestination(event)
    const valid = Boolean(bridge && projectId && !busy.current && target &&
      (external || (source && existingFolder(source.relative) !== target.relative)))
    if (!dropping) {
      scrollWhileDragging(event)
      event.dataTransfer.dropEffect = valid ? (external ? 'copy' : 'move') : 'none'
      setDropTarget(valid ? target?.relative : undefined)
      return
    }
    stopDragScroll()
    setDropTarget(undefined)
    drag.current = undefined
    if (!valid || !target) return
    if (source) void transfer(source, target, true)
    else void importDrop(target.relative, Array.from(event.dataTransfer.files))
  }

  async function importDrop(directory: string, files: File[]) {
    if (!bridge || !projectId || !files.length) return
    busy.current = true
    try {
      await bridge.importDroppedEntries(projectId, directory, files).catch(() => undefined)
    } finally {
      onImported(directory)
      busy.current = false
    }
  }

  function getRowProps(node: FileExplorerNode): FileExplorerRowProps & {
    'data-explorer-entry': string; 'data-explorer-folder': '' | undefined; 'data-explorer-git': 'modified' | 'untracked' | undefined
  } {
    const folder = node.children !== undefined
    const landing = dropTarget !== undefined &&
      (!dropTarget || node.id === dropTarget || node.id.startsWith(dropTarget + '/'))
    const cut = clipboard?.move && (node.id === clipboard.relative ||
      (clipboard.folder && node.id.startsWith(clipboard.relative + '/')))
    const renaming = mutation?.kind === 'rename' && mutation.node.id === node.id
    return {
      'data-explorer-entry': node.id,
      'data-explorer-folder': folder ? '' : undefined,
      'data-explorer-git': gitStatus.get(node.id),
      className: [getRowClass(node.id, landing || renaming), landing ? styles.dropTarget : '',
        cut ? styles.cutRow : '', renaming ? styles.renameRow : '',
        focusAfterRename === node.id ? renameFocusClass : ''].filter(Boolean).join(' '),
      draggable: !folder && !renaming && Boolean(bridge && projectId && !hasDraft(node.id)),
      onContextMenu: event => {
        event.preventDefault()
        event.stopPropagation()
        onSelect(node.id)
        setMenu({ node, anchor: event.currentTarget, x: event.clientX, y: event.clientY })
      },
      onKeyDown: event => {
        keyboard(event, node)
        if (!event.defaultPrevented) onTreeKeyDown(event, node.id)
      },
      onDragStart: event => {
        const source = sourceFor(node, true, 'drag')
        if (!source) { event.preventDefault(); return }
        drag.current = source
        event.dataTransfer.effectAllowed = 'move'
        event.dataTransfer.setData(dragType, 'file')
      },
      onDragEnd: () => { stopDragScroll(); drag.current = undefined; setDropTarget(undefined) },
    }
  }

  function menuItems(): MenuItem[] {
    if (!menu) return []
    const { node } = menu
    function item(id: string, label: string, run: () => void, disabled?: boolean, restoreFocus = true): MenuItem {
      return { id, label, disabled, onSelect: () => { closeMenu(restoreFocus); run() } }
    }
    const paths = node ? [
      { ...item('copy-path', 'Copy Path', () => { void copyPath(node, false) }), separatorBefore: true },
      item('copy-relative-path', 'Copy Relative Path', () => { void copyPath(node, true) }),
    ] : []
    if (!node || node.children !== undefined) {
      const target = node ? targetFor(node) : { relative: '', label: projectName || 'project root' }
      return [
        item('new-file', 'New File', () => beginCreate(target.relative, false, menu.anchor), !projectId, false),
        item('new-folder', 'New Folder', () => beginCreate(target.relative, true, menu.anchor), !projectId, false),
        { ...item('paste', 'Paste', () => paste(target), !clipboard), separatorBefore: true },
        ...(node?.id ? [
          item('rename', 'Rename', () => beginMutation(node, 'rename', menu.anchor), hasDraft(node.id, true) || renamePending, false),
          item('cut', 'Cut', () => remember(node, true), hasDraft(node.id, true)),
        ] : []),
        ...paths,
      ]
    }
    return [
      item('open', 'Open', () => onOpen(node.id)),
      { ...item('delete', 'Delete', () => beginMutation(node, 'delete'), hasDraft(node.id) || renamePending, false), danger: true, separatorBefore: true },
      item('rename', 'Rename', () => beginMutation(node, 'rename', menu.anchor), hasDraft(node.id) || renamePending, false),
      item('cut', 'Cut', () => remember(node, true), hasDraft(node.id)),
      item('copy', 'Copy', () => remember(node, false)),
      ...paths,
    ]
  }

  function renderCreation(depth: number, folder: boolean) {
    const creationIndent = 8 + 12 * depth
    return <div data-inline-create className={styles.creationRow}>
        <form className={styles.inlineRename} aria-busy={creating}
          style={{ '--rename-inset': creationIndent + 18 + 'px', '--creation-indent': creationIndent + 'px' } as CSSProperties}
          onSubmit={event => { event.preventDefault(); void submitCreation() }}>
          <span aria-hidden="true" className={styles.creationIcon}>
            {folder ? <Folder size={14} /> : <WorkspaceFileIcon filename={name} />}
          </span>
          <Input ref={creationInput} autoFocus size="sm" aria-label={folder ? 'Folder name' : 'File name'}
            className={styles.renameInput} readOnly={creating} spellCheck={false} autoComplete="off"
            placeholder={folder ? 'folder-name' : 'file-name'} value={name}
            aria-invalid={Boolean(createError)} aria-describedby={createError ? creationErrorId : undefined}
            onValueChange={value => { setName(value); setCreateError(undefined) }}
            onBlur={() => {
              if (cancelingCreation.current || busy.current) return
              if (!name.trim()) cancelCreation(false)
              else if (!createError) void submitCreation()
            }}
            onKeyDown={event => {
              if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
              event.preventDefault()
              event.stopPropagation()
              cancelCreation(true)
            }} />
          {createError && <p id={creationErrorId} role="alert" className={styles.renameError}>{createError}</p>}
        </form>
      </div>
  }

  const inlineCreation = creation && {
    parent: creation.parent,
    row: { id: ':inline-create:', label: '', renderInline: (depth: number) => renderCreation(depth, creation.folder) },
  }

  return <>
    <div ref={explorer} className={styles.explorer} aria-label="Explorer background" role="region" tabIndex={projectId ? 0 : undefined}
      data-root-drop-target={dropTarget === '' || undefined}
      data-explorer-menu-open={Boolean(menu?.node)}
      onClick={event => {
        if (!projectId || !(event.target instanceof Element) || event.target.closest('button, [data-inline-create], [data-inline-rename]')) return
        // Focus the background without opening, toggling or losing the selected row.
        event.currentTarget.focus({ preventScroll: true })
      }}
      onContextMenu={event => {
        if (!projectId || (event.target instanceof Element && event.target.closest('button'))) return
        event.preventDefault()
        setMenu({ anchor: event.currentTarget, x: event.clientX, y: event.clientY })
      }} onKeyDown={event => {
        if (!projectId || event.target !== event.currentTarget) return
        if (undoDelete(event)) return
        if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
          event.preventDefault()
          const area = event.currentTarget.getBoundingClientRect()
          setMenu({ anchor: event.currentTarget, x: area.left + 12, y: area.top + 44 })
        }
        if (!event.defaultPrevented) onTreeKeyDown(event)
      }} onDragOver={event => routeDrop(event, false)}
      onDragLeave={event => {
        if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
        const bounds = event.currentTarget.getBoundingClientRect()
        if (!event.relatedTarget && event.clientX >= bounds.left && event.clientX < bounds.right &&
            event.clientY >= bounds.top && event.clientY < bounds.bottom) return
        stopDragScroll()
        setDropTarget(undefined)
      }}
      onDrop={event => routeDrop(event, true)}>
      {children(getRowProps, inlineCreation)}
    </div>
    {menu && <DropdownMenu open label="Explorer actions" items={menuItems()}
      className={styles.menuAnchor} style={{ position: 'fixed', left: menu.x, top: Math.max(0, menu.y - 7) }}
      triggerProps={{ tabIndex: -1, 'aria-hidden': true, className: styles.menuTrigger }}
      onKeyDownCapture={event => {
        if (event.key !== 'Escape') return
        event.preventDefault()
        event.stopPropagation()
        closeMenu(true)
      }} onOpenChange={open => { if (!open) closeMenu(false) }} />}
    {mutation?.kind === 'rename' && createPortal(
      <form className={styles.inlineRename} data-inline-rename aria-busy={mutating}
        style={{ '--rename-inset': mutation.inset + 'px', '--rename-top': mutation.blockInset + 'px',
          '--rename-line-box': mutation.lineBox + 'px' } as CSSProperties}
        onSubmit={event => { event.preventDefault(); void submitMutation() }}>
        <Input ref={renameInput} size="sm" aria-label={mutation.node.children ? 'Folder name' : 'File name'} value={renameName} readOnly={mutating}
          className={styles.renameInput} spellCheck={false} autoComplete="off"
          aria-invalid={Boolean(mutationError)} aria-describedby={mutationError ? renameErrorId : undefined}
          onValueChange={value => { setRenameName(value); setMutationError(undefined) }}
          onFocus={event => {
            restoreRenameFocus.current = true
            const extension = mutation.node.children ? -1 : mutation.node.label.lastIndexOf('.')
            const field = event.currentTarget
            // Keep the leading edge visible when the selected stem is wider than the row.
            field.setSelectionRange(0, extension > 0 ? extension : mutation.node.label.length, 'backward')
            field.scrollLeft = 0
          }}
          onBlur={event => {
            if (event.relatedTarget) restoreRenameFocus.current = false
            else queueMicrotask(() => {
              if (mutation.anchor.isConnected && document.activeElement !== renameInput.current) restoreRenameFocus.current = false
            })
            cancelRename(false)
          }}
          onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return
            event.preventDefault()
            event.stopPropagation()
            cancelRename(true)
          }} />
        {mutationError && <p id={renameErrorId} role="alert" className={styles.renameError}>{mutationError}</p>}
      </form>, mutation.parent,
    )}
    {pending && <Dialog open title={pending.source.folder ? 'Move folder?' : 'Move file?'} role="alertdialog" size="sm" hideClose
      description={`Move ${pending.source.label} to ${pending.target.label}? Existing files will not be replaced.`}
      onOpenChange={open => { if (!open) setPending(undefined) }}
      actions={<><Button autoFocus onClick={() => setPending(undefined)}>Cancel</Button>
        <Button variant="primary" onClick={() => { setPending(undefined); void transfer(pending.source, pending.target) }}>Move</Button></>} />}
    {error && <Dialog open title={errorTitle} role="alertdialog" size="sm" hideClose description={error}
      onOpenChange={open => { if (!open) setError(undefined) }}
      actions={<Button autoFocus onClick={() => setError(undefined)}>OK</Button>} />}
  </>
}

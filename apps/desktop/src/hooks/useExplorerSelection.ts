import { useMemo, useState, type KeyboardEvent } from 'react'
import type { FileExplorerNode } from '../components/ui/components/file-explorer/FileExplorer'

function visibleEntries(tree: FileExplorerNode[], expanded: ReadonlySet<string>) {
  const entries = new Map<string, { node: FileExplorerNode; position: number; parent?: string }>()
  const ordered: FileExplorerNode[] = []
  function append(nodes: FileExplorerNode[], parent?: string) {
    for (const node of nodes) {
      entries.set(node.id, { node, position: ordered.length, parent })
      ordered.push(node)
      if (node.children && expanded.has(node.id)) append(node.children, node.id)
    }
  }
  append(tree)
  return { entries, ordered }
}

interface ExplorerSelectionOptions {
  projectId: string | null
  tree: FileExplorerNode[]
  expanded: readonly string[]
  active?: string
  toggleFolder: (id: string) => void
  rowClass: string
}

export function useExplorerSelection({ projectId, tree, expanded, active, toggleFolder, rowClass }: ExplorerSelectionOptions) {
  const [perProject, setPerProject] = useState<ReadonlyMap<string, string>>(() => new Map())
  const expandedSet = useMemo(() => new Set(expanded), [expanded])
  const { entries, ordered } = useMemo(() => visibleEntries(tree, expandedSet), [tree, expandedSet])
  const explicit = projectId ? perProject.get(projectId) : undefined
  const selected = explicit !== undefined && entries.has(explicit) ? explicit : active

  function update(change: (current?: string) => string | undefined) {
    if (!projectId) return
    setPerProject(previous => {
      const current = previous.get(projectId)
      const next = change(current)
      if (current === next) return previous
      const selections = new Map(previous)
      if (next === undefined) selections.delete(projectId)
      else selections.set(projectId, next)
      return selections
    })
  }

  function select(id: string) { update(() => id) }
  function replace(id: string, next?: string, descendants = false) {
    update(current => {
      if (current === id) return next
      if (descendants && current?.startsWith(id + '/')) return next === undefined ? undefined : next + current.slice(id.length)
      return current
    })
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>, id?: string) {
    if (event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    const area = event.currentTarget.closest('[data-explorer-menu-open]')
    const current = id === undefined ? undefined : entries.get(id)
    const { key } = event
    if (key === 'Escape' && explicit !== undefined) {
      event.preventDefault()
      update(() => undefined)
      return
    }
    let target: FileExplorerNode | undefined
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      if (current) target = ordered[current.position + (key === 'ArrowDown' ? 1 : -1)]
      else target = (selected !== undefined ? entries.get(selected)?.node : undefined) ??
        (key === 'ArrowDown' ? ordered[0] : ordered.at(-1))
    } else if (key === 'Home' || key === 'End') {
      target = key === 'Home' ? ordered[0] : ordered.at(-1)
    } else if (current && key === 'ArrowRight') {
      if (current.node.children && !expandedSet.has(current.node.id)) {
        event.preventDefault()
        select(current.node.id)
        toggleFolder(current.node.id)
        return
      }
      target = current.node.children?.[0]
    } else if (current && key === 'ArrowLeft') {
      if (current.node.children && expandedSet.has(current.node.id)) {
        event.preventDefault()
        select(current.node.id)
        toggleFolder(current.node.id)
        return
      }
      target = current.parent === undefined ? undefined : entries.get(current.parent)?.node
    } else return

    event.preventDefault()
    if (!target || !area) return
    const position = entries.get(target.id)?.position
    if (position === undefined) return
    const row = area.querySelectorAll<HTMLButtonElement>('.' + rowClass)[position]
    if (!row) return
    select(target.id)
    row.focus()
  }

  return { selected, select, replace, onKeyDown }
}

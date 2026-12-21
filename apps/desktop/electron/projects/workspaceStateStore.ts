import {
  defaultWorkspaceLayout, maxExpandedFolders, maxPanelWidth, maxWorkspaceProjects, maxWorkspaceTabs,
  type ProjectTabs, type WorkspaceState,
} from '../../src/shared/workspaceState'
import { readProfileFile, writeProfileFile } from './profileStorage'
import { parseProjectReference } from './projectFilesystem'

const filename = 'workspace-state.json'
const maxBytes = 256 * 1024
const saveDelay = 280

function object(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {}
}

function width(value: unknown, minimum: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(maxPanelWidth, Math.max(minimum, Math.round(value)))
    : fallback
}

function tabRef(value: unknown): value is string {
  if (typeof value !== 'string' || !value) return false
  try {
    parseProjectReference(value)
    return true
  } catch {
    return false
  }
}

function serialize(state: WorkspaceState) {
  return JSON.stringify({ version: 1, ...state }) + '\n'
}

function expandedRefs(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined
  if (!value.length) return []
  const refs = new Set(value.slice(0, maxExpandedFolders).filter((ref): ref is string => ref === '' || tabRef(ref)))
  // Only restore visible branches: every ancestor, including the root, must be open.
  if (!refs.has('')) return undefined
  const expanded = [...refs].filter(ref => {
    let parent = ref
    while (parent.includes('/')) {
      parent = parent.slice(0, parent.lastIndexOf('/'))
      if (!refs.has(parent)) return false
    }
    return true
  })
  return expanded.length === 1 ? undefined : expanded
}

function normalize(value: unknown, known: ReadonlySet<string>): WorkspaceState {
  const state = object(value)
  const layout = object(state.layout)
  const section = layout.editorSection
  const savedId = state.projectId
  const defaults = defaultWorkspaceLayout
  const normalized: WorkspaceState = {
    view: state.view === 'editor' ? 'editor' : 'chat',
    layout: {
      // Sidebar tabs are session-only; keep an explicitly collapsed sidebar.
      editorSection: section === null ? null : defaults.editorSection,
      editorSidebarWidth: width(layout.editorSidebarWidth, 180, defaults.editorSidebarWidth),
      editorChatOpen: typeof layout.editorChatOpen === 'boolean' ? layout.editorChatOpen : defaults.editorChatOpen,
      editorChatWidth: typeof layout.editorChatWidth === 'number' && Number.isFinite(layout.editorChatWidth)
        ? width(layout.editorChatWidth, 280, 280) : null,
      chatSidebarOpen: typeof layout.chatSidebarOpen === 'boolean' ? layout.chatSidebarOpen : defaults.chatSidebarOpen,
      chatSidebarWidth: width(layout.chatSidebarWidth, 352, defaults.chatSidebarWidth),
    },
    projectId: typeof savedId === 'string' && known.has(savedId) ? savedId : null,
    projectTabs: [],
  }

  if (!Array.isArray(state.projectTabs)) return normalized
  const snapshots = state.projectTabs.slice(0, maxWorkspaceProjects + 1).map(object)
  // Prefer the current project when bounding a large set without changing its tab order.
  const selected = snapshots.findIndex(project => project.projectId === normalized.projectId)
  if (selected > 0) snapshots.unshift(...snapshots.splice(selected, 1))
  const visited = new Set<string>()
  let bytesLeft = maxBytes - Buffer.byteLength(serialize(normalized))
  for (const snapshot of snapshots) {
    const projectId = snapshot.projectId
    if (typeof projectId !== 'string' || !known.has(projectId) || visited.has(projectId) ||
        !Array.isArray(snapshot.tabs)) continue
    visited.add(projectId)
    const candidates = [...new Set(snapshot.tabs.slice(0, maxWorkspaceTabs).filter(tabRef))]
    const active = typeof snapshot.active === 'string' && candidates.includes(snapshot.active) ? snapshot.active : null
    const prefix = Buffer.byteLength(JSON.stringify({ projectId, tabs: [], active })) + 1
    const activeSize = active === null ? 0 : Buffer.byteLength(JSON.stringify(active)) + 1
    if (bytesLeft < prefix + activeSize) continue
    let remaining = bytesLeft - prefix - activeSize
    const project: ProjectTabs = { projectId, tabs: [], active }
    for (const tab of candidates) {
      const size = Buffer.byteLength(JSON.stringify(tab)) + 1
      if (tab === active || remaining >= size) {
        project.tabs.push(tab)
        if (tab !== active) remaining -= size
      }
    }
    project.active ??= project.tabs[0] ?? null
    // Account for the active path when the earlier active candidate could not be restored.
    let cost = Buffer.byteLength(JSON.stringify(project)) + 1
    if (cost > bytesLeft) continue
    const expanded = expandedRefs(snapshot.expanded)
    if (expanded && cost + Buffer.byteLength(JSON.stringify({ expanded })) <= bytesLeft) {
      project.expanded = expanded
      cost = Buffer.byteLength(JSON.stringify(project)) + 1
    }
    if (!project.tabs.length && project.expanded === undefined) continue
    normalized.projectTabs.push(project)
    bytesLeft -= cost
    if (normalized.projectTabs.length >= maxWorkspaceProjects) break
  }
  return normalized
}

export function createWorkspaceStateStore(home: string, knownProjects: () => Promise<ReadonlySet<string>>) {
  let baseline: Promise<WorkspaceState | null> | undefined
  let committed: WorkspaceState | null = null
  let lastSaved: string | undefined
  let pending: { state: unknown } | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  let saving: Promise<void> | undefined

  function load() {
    baseline ??= readProfileFile(home, filename, maxBytes).then(async text => {
      if (text === null) return null
      const data = object(JSON.parse(text))
      if (data.version !== 1) throw new Error('Unsupported TideCode workspace state.')
      committed = normalize(data, await knownProjects())
      lastSaved = serialize(committed)
      return committed
    })
    return baseline.then(() => committed)
  }

  function flush(): Promise<void> {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
    if (saving) return saving.then(() => pending ? flush() : undefined)
    if (!pending) return Promise.resolve()
    const next = pending
    pending = undefined
    saving = (async () => {
      // Do not overwrite an unreadable or future-version state file.
      await load()
      const state = normalize(next.state, await knownProjects())
      const contents = serialize(state)
      if (contents === lastSaved) return
      await writeProfileFile(home, filename, maxBytes, contents)
      committed = state
      lastSaved = contents
    })().catch(() => {
      // Profile storage may be unavailable. The running workspace is still usable.
    }).finally(() => { saving = undefined })
    return saving
  }

  function schedule(state: unknown) {
    pending = { state }
    if (timer !== undefined) clearTimeout(timer)
    timer = setTimeout(() => { void flush() }, saveDelay)
  }

  return { load, schedule, flush }
}

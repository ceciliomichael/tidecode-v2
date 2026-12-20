import { useEffect, useEffectEvent, useId, useState } from 'react'
import type { DirectoryListing, ProjectDocument, ProjectWatchUpdate, WorkspaceResult } from '../shared/projectWorkspace'
import { rasterMediaType, type ProjectImage } from '../shared/projectPreview'
import { documentKey, retainDocument } from '../shared/documentCache'
import { maxWorkspaceTabs, type ProjectTabs } from '../shared/workspaceState'
import type { UpdateProjectTabs } from './useWorkspaceState'

interface ExplorerSnapshot {
  projectId: string | null
  revision: number
  directories: Record<string, WorkspaceResult<DirectoryListing>>
  dirty: Record<string, number>
  previewRevision: number
  watchUnavailable: string[]
}

interface Preview {
  key: string | undefined
  result?: WorkspaceResult<ProjectDocument>
  image?: WorkspaceResult<ProjectImage>
}

const defaultExpansion = ['']
const emptyTabs: string[] = []
const emptyDirectories: ExplorerSnapshot['directories'] = Object.create(null)
const maxExpanded = 16
const emptyUnavailable: string[] = []

function emptySnapshot(projectId: string | null, revision: number): ExplorerSnapshot {
  return { projectId, revision, directories: emptyDirectories, dirty: {}, previewRevision: 0, watchUnavailable: emptyUnavailable }
}

function parentFolder(relative: string) { return relative.slice(0, Math.max(0, relative.lastIndexOf('/'))) }

function withinBranch(candidate: string, relative: string) {
  return relative === '' || candidate === relative || candidate.startsWith(relative + '/')
}

function nextDirectory(
  directories: ExplorerSnapshot['directories'],
  dirty: ExplorerSnapshot['dirty'],
  expanded: readonly string[],
  relative = '',
): string | undefined {
  if (!Object.hasOwn(directories, relative) || Object.hasOwn(dirty, relative)) return relative
  const directory = directories[relative]
  if (!directory.ok || !expanded.includes(relative)) return undefined

  for (const entry of directory.value.entries) {
    if (entry.kind !== 'directory') continue
    const id = relative ? `${relative}/${entry.name}` : entry.name
    if (!expanded.includes(id)) continue
    const next = nextDirectory(directories, dirty, expanded, id)
    if (next !== undefined) return next
  }
  return undefined
}

export function useEditorProjectFiles(
  projectId: string | null, explorerVisible: boolean, projectTabs: ProjectTabs[], onChangeProjectTabs: UpdateProjectTabs,
) {
  const bridge = window.tidecodeProjects
  const [expansions, setExpansions] = useState<Record<string, string[]>>({})
  const expanded = (projectId ? expansions[projectId] : undefined) ?? defaultExpansion
  const current = projectTabs.find(project => project.projectId === projectId)
  const tabs = current?.tabs ?? emptyTabs
  const active = current?.active ?? undefined
  const [snapshot, setSnapshot] = useState<ExplorerSnapshot>(() => emptySnapshot(projectId, 0))
  const watchId = useId()
  const revision = snapshot.revision
  const currentSnapshot = snapshot.projectId === projectId ? snapshot : emptySnapshot(projectId, revision + 1)
  const { directories, dirty, previewRevision, watchUnavailable } = currentSnapshot
  if (snapshot !== currentSnapshot) setSnapshot(currentSnapshot)

  const root = directories['']
  const previewKey = projectId && active && root?.ok ? `${projectId}:${revision}:${previewRevision}:${active}` : undefined
  const [documents, setDocuments] = useState<Parameters<typeof retainDocument>[0]>([])
  const [preview, setPreview] = useState<Preview>({ key: previewKey })
  const [watchFailure, setWatchFailure] = useState<{ subscription: string; message: string }>()
  const subscription = projectId ? `${watchId}:${projectId}:${revision}` : undefined
  const activeParent = active ? parentFolder(active) : undefined
  const watched = [...new Set(['', ...(explorerVisible ? expanded.filter(id => directories[id]?.ok) : []),
    ...(activeParent === undefined ? [] : [activeParent])])]
  const watchedPaths = JSON.stringify(watched)
  const requestedDirectory = nextDirectory(directories, dirty, explorerVisible ? expanded : [])
  const requestVersion = requestedDirectory === undefined || !Object.hasOwn(dirty, requestedDirectory) ? 0 : dirty[requestedDirectory]

  // Keep the same file painted during a live reload, but never carry a preview into another file or project.
  const previewIdentity = projectId && active && root?.ok ? documentKey(projectId, active) : undefined
  const [lastIdentity, setLastIdentity] = useState(previewIdentity)
  if (previewIdentity !== lastIdentity) {
    setLastIdentity(previewIdentity)
    const cached = documents.find(entry => entry.key === previewIdentity)
    setPreview({ key: previewKey, result: cached ? { ok: true, value: cached.document } : undefined })
  } else if (preview.key !== previewKey) {
    setPreview({ ...preview, key: previewKey })
  }

  const receiveChange = useEffectEvent((update: ProjectWatchUpdate) => {
    if (update.projectId !== projectId || update.subscription !== subscription) return
    const activeName = active?.split('/').at(-1)
    setSnapshot(previous => {
      if (previous.projectId !== projectId || previous.revision !== revision) return previous
      const pending: ExplorerSnapshot['dirty'] = Object.assign(Object.create(null), previous.dirty)
      let nextPreviewRevision = previous.previewRevision
      for (const { directory, names } of update.changes) {
        if (directory === '' || expanded.includes(directory)) {
          pending[directory] = (Object.hasOwn(pending, directory) ? pending[directory] : 0) + 1
        }
        if (directory === activeParent && activeName && (!names || names.some(name => name.toLowerCase() === activeName.toLowerCase()))) {
          nextPreviewRevision++
        }
      }
      return { ...previous, dirty: pending, previewRevision: nextPreviewRevision, watchUnavailable: update.unavailable }
    })
  })

  useEffect(() => {
    if (!bridge || !subscription) return
    const unsubscribe = bridge.onProjectChange(update => { receiveChange(update) })
    return () => {
      unsubscribe()
      void bridge.stopWatching(subscription).catch(() => undefined)
    }
  }, [bridge, subscription])

  useEffect(() => {
    if (!projectId) return
    function checkRootOnFocus() {
      // Some Windows root moves don't produce an event on the old directory handle.
      setSnapshot(previous => previous.projectId !== projectId || previous.revision !== revision ? previous : {
        ...previous, dirty: { ...previous.dirty, '': (previous.dirty[''] ?? 0) + 1 },
      })
    }
    window.addEventListener('focus', checkRootOnFocus)
    return () => window.removeEventListener('focus', checkRootOnFocus)
  }, [projectId, revision])

  useEffect(() => {
    if (!bridge || !projectId || !subscription) return
    let live = true
    const paths = JSON.parse(watchedPaths) as string[]
    void bridge.watchDirectories(projectId, subscription, paths).then(result => {
      if (live) setWatchFailure(result.ok ? undefined : { subscription, message: result.message })
    }, () => { if (live) setWatchFailure({ subscription, message: 'Live Explorer updates are unavailable.' }) })
    return () => { live = false }
  }, [bridge, projectId, subscription, watchedPaths])

  useEffect(() => {
    if (!bridge || !projectId) return
    const relative = requestedDirectory
    if (relative === undefined) return
    let live = true
    const remember = (result: WorkspaceResult<DirectoryListing>) => {
      if (!live) return
      setSnapshot(previous => {
        const pending = Object.hasOwn(previous.dirty, relative) ? previous.dirty[relative] : 0
        if (previous.projectId !== projectId || previous.revision !== revision || pending !== requestVersion) return previous
        const nextDirty = { ...previous.dirty }
        delete nextDirty[relative]
        const nextDirectories = { ...previous.directories, [relative]: result }
        const treePrefix = relative ? `${relative}/` : ''
        const children = new Set(result.ok ? result.value.entries.filter(entry => entry.kind === 'directory').map(entry => entry.name) : [])
        for (const path of new Set([...Object.keys(nextDirectories), ...Object.keys(nextDirty)])) {
          if (path === relative || !path.startsWith(treePrefix)) continue
          if (!children.has(path.slice(treePrefix.length).split('/')[0])) {
            delete nextDirectories[path]
            delete nextDirty[path]
          }
        }
        return { ...previous, dirty: nextDirty, directories: nextDirectories }
      })
    }
    void bridge.listDirectory(projectId, relative).then(remember, () => remember({ ok: false, message: 'The folder could not be loaded.' }))
    return () => { live = false }
  }, [bridge, projectId, revision, requestedDirectory, requestVersion])

  useEffect(() => {
    if (!bridge || !projectId || !active || !previewKey) return
    let live = true
    const identity = documentKey(projectId, active)
    function remember(result: WorkspaceResult<ProjectDocument>) {
      if (!live) return
      setDocuments(previous => retainDocument(previous, identity, result.ok ? result.value : undefined))
      setPreview(previous => previous.key === previewKey ? { key: previewKey, result } : previous)
    }
    if (rasterMediaType(active)) {
      const rememberImage = (image: WorkspaceResult<ProjectImage>) => {
        if (live) setPreview(previous => previous.key === previewKey ? { key: previewKey, image } : previous)
      }
      void bridge.readImage(projectId, active).then(rememberImage, () => rememberImage({ ok: false, message: 'The image could not be loaded.' }))
    } else {
      void bridge.readDocument(projectId, active).then(remember, () => remember({ ok: false, message: 'The file could not be loaded.' }))
    }
    return () => { live = false }
  }, [bridge, projectId, active, previewKey])

  const [notice, setNotice] = useState<{ projectId: string; message: string }>()

  function updateExpansion(change: (expanded: string[]) => string[]) {
    if (projectId) setExpansions(previous => ({ ...previous, [projectId]: change(previous[projectId] ?? defaultExpansion) }))
  }

  function expandToEntry(relative: string, folder: boolean): boolean {
    if (!projectId) return false
    const directory = folder ? relative : parentFolder(relative)
    const parts = directory ? directory.split('/') : []
    const parents = ['', ...parts.map((_, index) => parts.slice(0, index + 1).join('/'))]
    const missing = parents.filter(path => !expanded.includes(path))
    if (expanded.length + missing.length > maxExpanded) {
      setNotice({ projectId, message: 'Collapse a folder before expanding another.' })
      return false
    }
    if (missing.length) updateExpansion(previous => [...new Set([...parents, ...previous])])
    setNotice(undefined)
    return true
  }

  function expandFolder(relative: string): boolean {
    if (!projectId) return false
    if (expanded.includes(relative)) return true
    if (expanded.length >= maxExpanded) {
      setNotice({ projectId, message: 'Collapse a folder before expanding another.' })
      return false
    }
    updateExpansion(previous => [...previous, relative])
    setNotice(undefined)
    return true
  }

  function toggleFolder(relative: string) {
    if (!projectId) return
    if (expanded.includes(relative)) {
      updateExpansion(previous => previous.filter(item => !withinBranch(item, relative)))
      setSnapshot(previous => ({
        ...previous,
        directories: Object.fromEntries(Object.entries(previous.directories)
          .filter(([id]) => id === '' || !withinBranch(id, relative))),
        dirty: Object.fromEntries(Object.entries(previous.dirty)
          .filter(([id]) => id === '' || !withinBranch(id, relative))),
      }))
    } else {
      expandFolder(relative)
      return
    }
    setNotice(undefined)
  }

  function openFile(relative: string) {
    if (!projectId) return
    if (!tabs.includes(relative) && tabs.length >= maxWorkspaceTabs) {
      setNotice({ projectId, message: 'Close a file tab to open another.' })
      return
    }
    onChangeProjectTabs(projectId, session => {
      if (session.tabs.includes(relative)) return { ...session, active: relative }
      if (session.tabs.length >= maxWorkspaceTabs) return session
      return { ...session, tabs: [...session.tabs, relative], active: relative }
    })
    setNotice(undefined)
  }

  function closeFile(relative: string) {
    if (!projectId) return
    const key = documentKey(projectId, relative)
    setDocuments(previous => retainDocument(previous, key))
    onChangeProjectTabs(projectId, session => {
      const position = session.tabs.indexOf(relative)
      if (position === -1) return session
      const remaining = session.tabs.filter(tab => tab !== relative)
      return {
        ...session,
        tabs: remaining,
        active: session.active === relative ? remaining[Math.min(position, remaining.length - 1)] ?? null : session.active,
      }
    })
    setNotice(undefined)
  }

  function retry() {
    setSnapshot(previous => emptySnapshot(previous.projectId, previous.revision + 1))
    setWatchFailure(undefined)
    setNotice(undefined)
  }

  function fileMoved(source: string, destination: string, folder = false) {
    if (!projectId) return
    const remap = (id: string) => (folder ? withinBranch(id, source) : id === source)
      ? destination + id.slice(source.length) : id
    onChangeProjectTabs(projectId, session => ({
      ...session, tabs: [...new Set(session.tabs.map(remap))],
      active: session.active === null ? null : remap(session.active),
    }))
    if (folder) {
      updateExpansion(previous => previous.map(remap))
      setSnapshot(previous => previous.projectId !== projectId ? previous : {
        ...previous,
        directories: Object.fromEntries(Object.entries(previous.directories).filter(([id]) => !withinBranch(id, source))),
        watchUnavailable: previous.watchUnavailable.filter(id => !withinBranch(id, source)),
      })
    }
    setDocuments(previous => previous.filter(entry => {
      const prefix = projectId + ':'
      if (!entry.key.startsWith(prefix)) return true
      const relative = entry.key.slice(prefix.length)
      return folder ? !withinBranch(relative, source) : relative !== source
    }))
    invalidateDirectories(parentFolder(source), parentFolder(destination))
  }

  function invalidateDirectories(...folders: string[]) {
    setSnapshot(previous => {
      if (!projectId || previous.projectId !== projectId) return previous
      const dirty: ExplorerSnapshot['dirty'] = Object.assign(Object.create(null), previous.dirty)
      for (const folder of new Set(folders)) dirty[folder] = (dirty[folder] ?? 0) + 1
      return { ...previous, dirty }
    })
  }

  function fileRecycled(relative: string) {
    closeFile(relative)
    invalidateDirectories(parentFolder(relative))
  }

  function entryCreated(relative: string, folder: boolean) {
    if (!projectId) return
    const parent = parentFolder(relative)
    updateExpansion(previous => {
      const expandedParents = parent ? ['', ...parent.split('/').map((_, index, parts) => parts.slice(0, index + 1).join('/'))] : ['']
      if (folder) expandedParents.push(relative)
      return [...new Set([...expandedParents, ...previous])].slice(0, maxExpanded)
    })
    setSnapshot(previous => previous.projectId !== projectId ? previous : {
      ...previous, dirty: { ...previous.dirty, [parent]: (Object.hasOwn(previous.dirty, parent) ? previous.dirty[parent] : 0) + 1 },
    })
    if (!folder) openFile(relative)
  }

  function documentSaved(id: string, relative: string, document: ProjectDocument) {
    setDocuments(previous => retainDocument(previous, documentKey(id, relative), document))
    if (projectId !== id || active !== relative) return
    setPreview(previous => previous.key !== previewKey ? previous : { key: previewKey, result: { ok: true, value: document } })
    setSnapshot(previous => previous.projectId !== id ? previous : { ...previous, previewRevision: previous.previewRevision + 1 })
  }

  function invalidateDocuments(id: string, paths: string[]) {
    if (!paths.length) return
    const keys = new Set(paths.map(relative => documentKey(id, relative)))
    setDocuments(previous => previous.filter(entry => !keys.has(entry.key)))
    setSnapshot(previous => previous.projectId !== id ? previous : {
      ...previous, previewRevision: previous.previewRevision + 1,
    })
  }

  function reloadDocument() {
    setSnapshot(previous => ({ ...previous, previewRevision: previous.previewRevision + 1 }))
  }

  return {
    active, directories, expanded, tabs, openFile, closeFile, toggleFolder, expandFolder, expandToEntry, retry, fileMoved, fileRecycled, entryCreated, documentSaved, reloadDocument, invalidateDocuments,
    root,
    content: previewIdentity === lastIdentity ? preview.result : undefined,
    image: previewIdentity === lastIdentity ? preview.image : undefined,
    notice: notice?.projectId === projectId ? notice.message : undefined,
    watchError: (watchFailure?.subscription === subscription ? watchFailure?.message : undefined) ||
      (watchUnavailable.some(path => watched.includes(path)) ? 'Live updates are unavailable for an open folder.' : undefined),
  }
}

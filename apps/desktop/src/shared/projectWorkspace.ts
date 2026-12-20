import type { ProjectImage } from './projectPreview'
import type { WorkspaceState } from './workspaceState'

export interface WorkspaceProject {
  id: string
  name: string
  locationHint: string
  rootPath: string
}

export function projectAbsolutePath(project: WorkspaceProject | undefined, relative: string) {
  const root = project?.rootPath
  if (!root) return relative
  const separator = root.startsWith('/') ? '/' : '\\'
  return root + (root.endsWith(separator) ? '' : separator) + relative.split('/').join(separator)
}

export function projectLocationHint(project: WorkspaceProject, projects: readonly WorkspaceProject[]) {
  return projects.some(item => item.id !== project.id && item.name.toLowerCase() === project.name.toLowerCase())
    ? project.locationHint : undefined
}

export interface ProjectSelection {
  token: string
  existingProjectId?: string
}

export interface WorkspaceEntry {
  name: string
  kind: 'directory' | 'file'
}

export interface DirectoryListing {
  entries: WorkspaceEntry[]
  limited: boolean
}

export type WorkspaceResult<T> = { ok: true; value: T } | { ok: false; message: string }

export interface ProjectChange {
  directory: string
  /** Null means the watcher did not name a single changed entry. */
  names: string[] | null
}

export interface ProjectWatchUpdate {
  projectId: string
  subscription: string
  changes: ProjectChange[]
  unavailable: string[]
}

export interface ProjectTransferSource {
  token: string
}

export interface ProjectDocument {
  text: string
  version: string
  readOnlyReason?: string
}

export interface ProjectDocumentFailure {
  ok: false
  message: string
  conflict?: boolean
}

export type ProjectDocumentResult = { ok: true; value: ProjectDocument } | ProjectDocumentFailure

export interface ProjectWorkspaceBridge {
  listProjects: () => Promise<WorkspaceResult<WorkspaceProject[]>>
  readWorkspaceState: () => Promise<WorkspaceResult<WorkspaceState | null>>
  saveWorkspaceState: (state: WorkspaceState) => Promise<WorkspaceResult<void>>
  pickProject: () => Promise<WorkspaceResult<ProjectSelection | null>>
  saveProject: (token: string) => Promise<WorkspaceResult<WorkspaceProject>>
  cancelProject: (token: string) => Promise<void>
  listDirectory: (projectId: string, relativePath: string) => Promise<WorkspaceResult<DirectoryListing>>
  readTextFile: (projectId: string, relativePath: string) => Promise<WorkspaceResult<string>>
  watchDirectories: (projectId: string, subscription: string, directories: string[]) => Promise<WorkspaceResult<void>>
  stopWatching: (subscription: string) => Promise<void>
  onProjectChange: (receive: (update: ProjectWatchUpdate) => void) => () => void
  captureFile: (projectId: string, relativePath: string, slot: 'clipboard' | 'drag' | 'mutation') => Promise<WorkspaceResult<ProjectTransferSource>>
  transferFile: (projectId: string, token: string, directory: string, move: boolean) => Promise<WorkspaceResult<string>>
  copyPath: (projectId: string, relativePath: string, relative: boolean) => Promise<WorkspaceResult<void>>
  captureFolder: (projectId: string, relativePath: string) => Promise<WorkspaceResult<ProjectTransferSource>>
  renameFolder: (projectId: string, token: string, basename: string) => Promise<WorkspaceResult<string>>
  renameFile: (projectId: string, token: string, basename: string) => Promise<WorkspaceResult<string>>
  recycleFile: (projectId: string, token: string, confirmedName: string) => Promise<WorkspaceResult<void>>
  createEntry: (projectId: string, parent: string, name: string, folder: boolean) => Promise<WorkspaceResult<string>>
  readImage: (projectId: string, relativePath: string) => Promise<WorkspaceResult<ProjectImage>>
  readDocument: (projectId: string, relativePath: string) => Promise<WorkspaceResult<ProjectDocument>>
  saveDocument: (projectId: string, relativePath: string, expected: string, draft: string) => Promise<ProjectDocumentResult>
}

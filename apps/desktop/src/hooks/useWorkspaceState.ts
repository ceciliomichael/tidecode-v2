import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ProjectWorkspaceBridge, WorkspaceProject } from '../shared/projectWorkspace'
import {
  defaultWorkspaceState, maxWorkspaceProjects,
  type ProjectTabs, type WorkspaceLayout, type WorkspaceState, type WorkspaceView,
} from '../shared/workspaceState'

interface WorkspaceStartup {
  state: WorkspaceState | null
  projects: WorkspaceProject[]
  projectsError?: string
}

const browserStartup: WorkspaceStartup = { state: null, projects: [] }

export function useWorkspaceStartup(bridge: ProjectWorkspaceBridge | undefined) {
  const [startup, setStartup] = useState<WorkspaceStartup | null>(() => bridge ? null : browserStartup)
  useEffect(() => {
    if (!bridge) return
    let live = true
    const projects = bridge.listProjects().catch(() => ({ ok: false as const, message: 'Saved projects could not be loaded.' }))
    const workspace = bridge.readWorkspaceState().catch(() => ({ ok: true as const, value: null }))
    void Promise.all([projects, workspace]).then(([catalog, state]) => {
      if (live) setStartup({
        state: state.ok ? state.value : null,
        projects: catalog.ok ? catalog.value : [],
        projectsError: catalog.ok ? undefined : catalog.message,
      })
    })
    return () => { live = false }
  }, [bridge])
  return startup
}

export type UpdateProjectTabs = (
  projectId: string, change: (previous: ProjectTabs) => ProjectTabs,
) => void

export function useWorkspaceState(initial: WorkspaceState | null, legacyView: WorkspaceView) {
  const [workspace, setWorkspace] = useState(() => initial ?? defaultWorkspaceState(legacyView))

  function setView(view: WorkspaceView) {
    setWorkspace(previous => previous.view === view ? previous : { ...previous, view })
  }

  function updateLayout(patch: Partial<WorkspaceLayout>) {
    setWorkspace(previous => ({ ...previous, layout: { ...previous.layout, ...patch } }))
  }

  const updateProjectTabs: UpdateProjectTabs = (projectId, change) => {
    setWorkspace(previous => {
      const tabs = previous.projectTabs.find(project => project.projectId === projectId)
      const updated = change(tabs ?? { projectId, tabs: [], active: null })
      const hasState = updated.tabs.length > 0 || updated.expanded !== undefined
      if (tabs ? tabs.active === updated.active && tabs.tabs === updated.tabs && tabs.expanded === updated.expanded : !hasState) return previous
      const remaining = previous.projectTabs.filter(project => project.projectId !== projectId)
      if (hasState) remaining.unshift(updated)
      return { ...previous, projectTabs: remaining }
    })
  }

  return { workspace, setView, updateLayout, updateProjectTabs }
}

export function useSaveWorkspace(workspace: WorkspaceState, currentProjectId: string | null) {
  const bridge = window.tidecodeProjects
  const { view, layout, projectTabs } = workspace
  const previous = useRef({ view, layout, projectTabs, projectId: currentProjectId })
  useLayoutEffect(() => {
    const last = previous.current
    if (last.view === view && last.layout === layout && last.projectTabs === projectTabs && last.projectId === currentProjectId) return
    const next = { view, layout, projectTabs, projectId: currentProjectId }
    previous.current = next
    const selected = projectTabs.find(tabs => tabs.projectId === currentProjectId)
    const recent = selected ? [selected, ...projectTabs.filter(tabs => tabs !== selected)] : projectTabs
    void bridge?.saveWorkspaceState({ ...next, projectTabs: recent.slice(0, maxWorkspaceProjects) }).catch(() => undefined)
  }, [bridge, view, layout, projectTabs, currentProjectId])
}

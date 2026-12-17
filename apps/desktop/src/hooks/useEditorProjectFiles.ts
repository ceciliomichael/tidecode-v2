import { useEffect, useMemo, useState } from 'react'

interface ProjectFiles {
  files: File[]
  expanded: string[]
  tabs: string[]
  active?: string
}

interface Preview {
  file: File
  text: string
  error?: string
}

const emptyProject: ProjectFiles = { files: [], expanded: [], tabs: [] }
const maxFileSize = 2 * 1024 * 1024

async function readPreview(file: File): Promise<Preview> {
  if (file.size > maxFileSize) {
    return { file, text: '', error: 'This file exceeds the 2 MiB preview limit.' }
  }
  try {
    const text = await file.text()
    return text.includes('\0')
      ? { file, text: '', error: 'Binary file preview is not supported.' }
      : { file, text }
  } catch {
    return { file, text: '', error: 'Unable to read this file.' }
  }
}

export function useEditorProjectFiles(projectId: string | null) {
  const [projects, setProjects] = useState<Record<string, ProjectFiles>>({})
  const project = projectId === null ? emptyProject : projects[projectId] ?? emptyProject
  const { files, active } = project
  const fileMap = useMemo(() => new Map(files.map(file => [file.webkitRelativePath, file])), [files])
  const activeFile = active ? fileMap.get(active) : undefined
  const [preview, setPreview] = useState<Preview>()

  useEffect(() => {
    if (!activeFile) return
    let cancelled = false
    void readPreview(activeFile).then(result => {
      if (!cancelled) setPreview(result)
    })
    return () => { cancelled = true }
  }, [activeFile])

  function update(change: (current: ProjectFiles) => ProjectFiles) {
    if (projectId === null) return
    setProjects(current => ({
      ...current,
      [projectId]: change(current[projectId] ?? emptyProject),
    }))
  }

  function chooseFolder(selected: File[]) {
    if (!selected.length) return
    const root = selected[0].webkitRelativePath.split('/')[0]
    update(() => ({ files: selected, expanded: [root], tabs: [] }))
  }

  function toggleFolder(id: string) {
    update(current => ({
      ...current,
      expanded: current.expanded.includes(id)
        ? current.expanded.filter(item => item !== id)
        : [...current.expanded, id],
    }))
  }

  function openFile(id: string) {
    if (!fileMap.has(id)) return
    update(current => ({
      ...current,
      tabs: current.tabs.includes(id) ? current.tabs : [...current.tabs, id],
      active: id,
    }))
  }

  function closeFile(id: string) {
    update(current => {
      const index = current.tabs.indexOf(id)
      const tabs = current.tabs.filter(tab => tab !== id)
      return {
        ...current,
        tabs,
        active: current.active === id ? tabs[Math.min(index, tabs.length - 1)] : current.active,
      }
    })
  }

  // Different projects (and replacement folders) can have identical relative paths.
  const content = preview?.file === activeFile ? preview : undefined
  return { ...project, content, chooseFolder, toggleFolder, openFile, closeFile }
}

import { useCallback, useEffect, useRef, useState } from 'react'
import type { GitAction, GitActionResult, GitSnapshot } from '../../shared/projectGit'
import type { WorkspaceResult } from '../../shared/projectWorkspace'

export function useProjectGit(projectId?: string) {
  const [snapshot, setSnapshot] = useState<GitSnapshot>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inAction = useRef(false)
  const reading = useRef(false)
  const revision = useRef(0)

  const refresh = useCallback(async (force = false) => {
    const bridge = window.tidecodeProjects
    if (!projectId || !bridge || inAction.current || (reading.current && !force)) return
    const request = ++revision.current
    reading.current = true
    try {
      const result = await bridge.gitSnapshot(projectId)
      if (revision.current !== request) return
      if (result.ok) { setSnapshot(result.value); setError('') }
      else { setSnapshot(undefined); setError(result.message) }
    } catch {
      if (revision.current === request) setError('Could not refresh Source Control.')
    } finally {
      if (revision.current === request) reading.current = false
    }
  }, [projectId])

  useEffect(() => {
    if (!projectId) return
    const whenVisible = () => { if (document.visibilityState === 'visible') void refresh() }
    void refresh()
    const timer = window.setInterval(whenVisible, 8_000)
    window.addEventListener('focus', whenVisible)
    return () => {
      revision.current++
      reading.current = false
      clearInterval(timer)
      window.removeEventListener('focus', whenVisible)
    }
  }, [projectId, refresh])

  async function run(action: GitAction): Promise<WorkspaceResult<GitActionResult>> {
    if (!projectId || !window.tidecodeProjects || inAction.current) {
      return { ok: false, message: 'Wait for the current Git action to finish.' }
    }
    inAction.current = true
    revision.current++
    reading.current = false
    setBusy(true)
    try { return await window.tidecodeProjects.gitAction(projectId, action) }
    catch { return { ok: false, message: 'Could not complete this Git action.' } }
    finally {
      inAction.current = false
      setBusy(false)
      await refresh(true)
    }
  }

  return { snapshot, error, busy, refresh, run }
}

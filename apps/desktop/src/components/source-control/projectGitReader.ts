import type { GitSnapshot } from '../../shared/projectGit'
import type { WorkspaceResult } from '../../shared/projectWorkspace'

type Read = WorkspaceResult<GitSnapshot>

// One snapshot and one in-flight read per current workspace. The idle warm-up
// and the visible panel share this reader; it owns no timer or subscription.
export class ProjectGitReader {
  readonly projectId: string
  snapshot?: GitSnapshot
  started = false
  private pending?: Promise<Read>
  private readAt = 0

  constructor(projectId: string) { this.projectId = projectId }

  read(force = false, acceptFresh = false): Promise<Read> {
    if (!force && this.pending) return this.pending
    if (!force && acceptFresh && this.snapshot && performance.now() - this.readAt < 1_000) {
      return Promise.resolve({ ok: true, value: this.snapshot })
    }
    this.started = true
    const prior = this.snapshot?.kind === 'repository' ? this.snapshot : undefined
    const bridge = window.tidecodeProjects
    if (!bridge) return Promise.resolve({ ok: false, message: 'Git is unavailable.' })
    const request: Promise<Read> = bridge.gitSnapshot(this.projectId, force ? undefined : prior?.historyKey).then(result => {
      let resolved: Read
      if (!result.ok) resolved = result
      else if (result.value.kind !== 'repository') resolved = { ok: true, value: result.value }
      else {
        const history = result.value.history ?? prior?.history
        resolved = history ? { ok: true, value: { ...result.value, history } }
          : { ok: false, message: 'Could not load Git history. Refresh to retry.' }
      }
      if (this.pending === request) {
        this.snapshot = resolved.ok ? resolved.value : undefined
        this.readAt = performance.now()
      }
      return resolved
    }).finally(() => { if (this.pending === request) this.pending = undefined })
    this.pending = request
    return request
  }
}

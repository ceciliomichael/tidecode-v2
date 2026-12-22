import { DatabaseSync } from 'node:sqlite'
import { lstat, realpath } from 'node:fs/promises'
import path from 'node:path'
import { profileDirectory, isMissing } from '../projects/profileStorage.ts'
import type { AiRunEvent, AiTextMessage } from '../../src/shared/ai'
import type { ChatStartRequest, ChatThreadMetadata, ChatThreadPatch, StoredChatMessage } from '../../src/shared/chatHistory'

type ThreadRow = { id: string; title: string; project_id: string; updated_at: number; profile_id: string; pinned: number; archived: number }
type TurnRow = { run_id: string; user_text: string; assistant_text: string; reasoning: string; model: string; status: 'running' | 'completed' | 'cancelled' | 'error'; started_at: number; thinking_at: number | null; text_at: number | null; finished_at: number | null; error: string | null; input_tokens: number | null; output_tokens: number | null; owner_pid: number }
const metadata = (row: ThreadRow): ChatThreadMetadata => ({ id: row.id, title: row.title, projectId: row.project_id, updatedAt: row.updated_at, providerProfileId: row.profile_id, pinned: !!row.pinned, archived: !!row.archived })
const alive = (pid: number) => { try { process.kill(pid, 0); return true } catch (error) { return (error as NodeJS.ErrnoException).code !== 'ESRCH' } }
export class ChatStore {
  private database?: Promise<DatabaseSync>
  private closing = false
  private readonly home: string
  constructor(home: string) { this.home = home }
  private async open() {
    const directory = await profileDirectory(this.home, true)
    const file = path.join(directory, 'chats.sqlite')
    for (const candidate of [file, file + '-wal', file + '-shm', file + '-journal']) {
      try { const info = await lstat(candidate); if (!info.isFile() || info.isSymbolicLink() || path.relative(candidate, await realpath(candidate))) throw new Error('Invalid chat database location.') }
      catch (error) { if (!isMissing(error)) throw error }
    }
    const db = new DatabaseSync(file)
    try {
      db.exec('PRAGMA busy_timeout=1500; PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA secure_delete=ON;')
      const version = Number(db.prepare('PRAGMA user_version').get()?.user_version)
      if (version > 1) throw new Error('Chat database belongs to a newer TideCode version.')
      db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE IF NOT EXISTS threads(id TEXT PRIMARY KEY,title TEXT NOT NULL,project_id TEXT NOT NULL,profile_id TEXT NOT NULL,updated_at INTEGER NOT NULL,pinned INTEGER NOT NULL DEFAULT 0,archived INTEGER NOT NULL DEFAULT 0);
        CREATE INDEX IF NOT EXISTS threads_project_history ON threads(project_id,archived,pinned,updated_at DESC);
        CREATE TABLE IF NOT EXISTS turns(seq INTEGER PRIMARY KEY,run_id TEXT UNIQUE NOT NULL,thread_id TEXT NOT NULL REFERENCES threads(id) ON DELETE CASCADE,user_text TEXT NOT NULL,assistant_text TEXT NOT NULL DEFAULT '',reasoning TEXT NOT NULL DEFAULT '',model TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('running','completed','cancelled','error')),owner_pid INTEGER NOT NULL,started_at INTEGER NOT NULL,thinking_at INTEGER,text_at INTEGER,finished_at INTEGER,error TEXT,input_tokens INTEGER,output_tokens INTEGER);
        CREATE INDEX IF NOT EXISTS turns_thread_order ON turns(thread_id,seq);
        CREATE UNIQUE INDEX IF NOT EXISTS turns_one_running ON turns(thread_id) WHERE status='running';
        PRAGMA user_version=1; COMMIT;`)
      const running = db.prepare("SELECT run_id,owner_pid FROM turns WHERE status='running'").all() as { run_id: string; owner_pid: number }[]
      for (const row of running) if (!alive(row.owner_pid)) db.prepare("UPDATE turns SET status='cancelled',finished_at=? WHERE run_id=? AND status='running'").run(Date.now(),row.run_id)
      return db
    } catch (error) { db.close(); throw error }
  }
  private db() { if (this.closing) throw new Error('Chat storage is closing.'); return this.database ??= this.open().catch(error => { this.database = undefined; throw error }) }
  async list() { const db = await this.db(); return (db.prepare('SELECT * FROM threads ORDER BY updated_at DESC').all() as ThreadRow[]).map(metadata) }
  async read(id: string): Promise<StoredChatMessage[]> {
    const db = await this.db()
    if (!db.prepare('SELECT id FROM threads WHERE id=?').get(id)) throw new Error('Thread not found.')
    const rows = db.prepare('SELECT * FROM turns WHERE thread_id=? ORDER BY seq').all(id) as TurnRow[]
    return rows.flatMap(row => [{ role: 'user', text: row.user_text }, { role: 'assistant', text: row.assistant_text, live: { id: row.run_id, model: row.model, status: row.status === 'running' && !alive(row.owner_pid) ? 'cancelled' : row.status, startedAt: row.started_at, reasoning: row.reasoning, reasoningStartedAt: row.thinking_at ?? undefined, firstTextAt: row.text_at ?? undefined, finishedAt: row.finished_at ?? undefined, error: row.error ?? undefined, usage: row.input_tokens !== null && row.output_tokens !== null ? { inputTokens: row.input_tokens, outputTokens: row.output_tokens } : undefined } }])
  }
  async begin(request: ChatStartRequest): Promise<AiTextMessage[]> {
    const db = await this.db(); const now = Date.now()
    db.exec('BEGIN IMMEDIATE')
    try {
      const existing = db.prepare('SELECT * FROM threads WHERE id=?').get(request.threadId) as ThreadRow | undefined
      const interrupted = db.prepare("SELECT run_id,owner_pid FROM turns WHERE thread_id=? AND status='running'").get(request.threadId) as {run_id:string;owner_pid:number} | undefined
      if (interrupted && !alive(interrupted.owner_pid)) db.prepare("UPDATE turns SET status='cancelled',finished_at=? WHERE run_id=? AND status='running'").run(now,interrupted.run_id)
      if (existing && (existing.archived || existing.project_id !== request.projectId || existing.profile_id !== request.profileId)) throw new Error('Thread is archived or belongs to another account or project.')
      if (!existing) db.prepare('INSERT INTO threads(id,title,project_id,profile_id,updated_at) VALUES(?,?,?,?,?)').run(request.threadId, request.title, request.projectId, request.profileId, now)
      else db.prepare('UPDATE threads SET updated_at=? WHERE id=?').run(now,request.threadId)
      db.prepare("INSERT INTO turns(run_id,thread_id,user_text,model,status,owner_pid,started_at) VALUES(?,?,?,?,'running',?,?)").run(request.id,request.threadId,request.text,request.model,process.pid,now)
      db.exec('COMMIT')
    } catch (error) { db.exec('ROLLBACK'); throw error }
    const rows = db.prepare('SELECT user_text,assistant_text,status FROM turns WHERE thread_id=? ORDER BY seq').all(request.threadId) as Pick<TurnRow,'user_text' | 'assistant_text' | 'status'>[]
    const history: AiTextMessage[] = []
    for (const row of rows) { if (row.user_text.trim()) history.push({role:'user',content:row.user_text}); if (row.status === 'completed' && row.assistant_text.trim()) history.push({role:'assistant',content:row.assistant_text}) }
    return history
  }
  async update(id: string, patch: ChatThreadPatch) {
    const db = await this.db()
    if ('title' in patch) db.prepare('UPDATE threads SET title=? WHERE id=?').run(patch.title,id)
    else if ('archived' in patch) db.prepare('UPDATE threads SET archived=?,pinned=CASE WHEN ? THEN 0 ELSE pinned END WHERE id=?').run(+patch.archived,+patch.archived,id)
    else db.prepare('UPDATE threads SET pinned=? WHERE id=? AND archived=0').run(+patch.pinned,id)
    const row = db.prepare('SELECT * FROM threads WHERE id=?').get(id) as ThreadRow | undefined
    if (!row) throw new Error('Thread not found.')
    return metadata(row)
  }
  async deleteArchived(id: string) {
    const db = await this.db()
    const result = db.prepare("DELETE FROM threads WHERE id=? AND archived=1 AND NOT EXISTS(SELECT 1 FROM turns WHERE thread_id=? AND status='running')").run(id,id)
    if (!result.changes) throw new Error('Only inactive archived threads may be deleted.')
    db.exec('PRAGMA wal_checkpoint(TRUNCATE)')
  }
  async checkpoint(id: string, text: string, reasoning: string, textAt: number | null, thinkingAt: number | null, terminal?: Exclude<AiRunEvent,{ type: 'text' | 'reasoning' }>) {
    const db = await this.db(); const now = Date.now()
    const result = db.prepare("UPDATE turns SET assistant_text=?,reasoning=?,text_at=?,thinking_at=?,status=?,finished_at=?,error=?,input_tokens=?,output_tokens=? WHERE run_id=? AND owner_pid=? AND status='running'").run(text,reasoning,textAt,thinkingAt,terminal?.type ?? 'running',terminal ? now : null,terminal?.type === 'error' ? terminal.message : null,terminal?.type === 'completed' ? terminal.usage?.inputTokens ?? null : null,terminal?.type === 'completed' ? terminal.usage?.outputTokens ?? null : null,id,process.pid)
    if (!result.changes) throw new Error('Chat checkpoint no longer exists.')
  }
  async close() { this.closing = true; if (this.database) { const db = await this.database; db.close() } }
}

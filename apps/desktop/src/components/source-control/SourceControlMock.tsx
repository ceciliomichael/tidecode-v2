import { useId, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownToLine, ArrowUpToLine, ChevronDown, ChevronRight,
  LocateFixed, Minus, Plus, RefreshCw, Undo2, Upload, X,
} from 'lucide-react'
import { WorkspaceFileIcon } from '../layout/WorkspaceFileIcon'
import { Button, IconButton } from '../ui/components/button/Button'
import { Textarea } from '../ui/components/input/Input'
import { DropdownMenu } from '../ui/components/dropdown-menu/DropdownMenu'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import { Dialog } from '../ui/components/dialog/Dialog'
import { DiffViewer } from '../ui/components/diff-viewer/DiffViewer'
import { countSampleChanges, graphRows, initialHistory, initiallyStagedPaths, laneWidth, mockFiles, type MockCommit, type MockFile } from './mockSourceControl'
import { SourceControlLaneContinuation, SourceControlSwimlanes } from './SourceControlSwimlanes'
import { MockCommitDialog, type CommitStep } from './MockCommitDialog'
import styles from './SourceControlMock.module.css'
import commitStyles from './MockCommitDialog.module.css'

const statusNames = { A: 'Added', M: 'Modified', D: 'Deleted', R: 'Renamed' }

function Action({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return <Tooltip content={label} side="left">
    <IconButton label={label} size="sm" variant="ghost" className={styles.iconButton} onClick={onClick}>
      {children}
    </IconButton>
  </Tooltip>
}

function FileRow({ file, open, actions }: { file: MockFile; open: () => void; actions?: ReactNode }) {
  const lastSlash = file.path.lastIndexOf('/')
  const name = file.path.slice(lastSlash + 1)
  return <div className={styles.fileRow}>
    <Tooltip content={file.path + ' · ' + statusNames[file.status]} className={styles.fileHint} side="right">
      <button type="button" className={styles.fileSelect} aria-label={'Preview ' + file.path} onClick={open}>
        <WorkspaceFileIcon filename={name} />
        <span className={styles.fileName}>{name}</span>
        {lastSlash >= 0 && <span className={styles.folder}>{file.path.slice(0, lastSlash)}</span>}
      </button>
    </Tooltip>
    {actions && <div className={styles.fileActions}>{actions}</div>}
    <span className={styles.fileStatus} data-status={file.status} aria-label={statusNames[file.status]}>{file.status}</span>
  </div>
}

const relativeTime = new Intl.RelativeTimeFormat('en', { numeric: 'auto' })

function CommitHistoryTooltip({ commit }: { commit: MockCommit }) {
  const { added, removed } = countSampleChanges(commit.files)
  const days = commit.authoredAt ? Math.floor((Date.now() - Date.parse(commit.authoredAt)) / 86_400_000) : 0
  const notes = commit.body?.split(/\r?\n/).map(line => line.trim().replace(/^[-*]\s+/, '')).filter(Boolean).slice(0, 5)
  return <div className={styles.commitTooltip}>
    <div className={styles.commitTipAuthor}>
      <strong>{commit.author}</strong>
      <span>{days > 0 ? relativeTime.format(-days, 'day') : 'Today'}</span>
    </div>
    <div className={styles.commitTipBody}>
      <strong className={styles.commitTipSubject}>{commit.subject}</strong>
      {!!notes?.length && <ul>{notes.map((line, index) => <li key={index}>{line}</li>)}</ul>}
      <p className={styles.commitTipStats}>
        {commit.files.length} {commit.files.length === 1 ? 'file changed' : 'files changed'}, {' '}
        <span>{added} insertions(+)</span>, {' '}<span>{removed} deletions(-)</span>
      </p>
    </div>
    <div className={styles.commitTipHash}>{commit.id}</div>
  </div>
}

interface Props {
  onClose?: () => void
}

export function SourceControlMock({ onClose }: Props) {
  const baseId = useId()
  const [changesOpen, setChangesOpen] = useState(true)
  const [historyOpen, setHistoryOpen] = useState(true)
  const [stagedOpen, setStagedOpen] = useState(true)
  const [unstagedOpen, setUnstagedOpen] = useState(true)
  const [files, setFiles] = useState(mockFiles)
  const [staged, setStaged] = useState(() => new Set(initiallyStagedPaths))
  const [commits, setCommits] = useState(initialHistory)
  const [message, setMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [advancedOpen, setAdvancedOpen] = useState(false)
  const [preview, setPreview] = useState<MockFile>()
  const [discard, setDiscard] = useState<MockFile[]>()
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set())
  const [selected, setSelected] = useState<string>()
  const [split, setSplit] = useState(50)
  const body = useRef<HTMLDivElement>(null)
  const head = useRef<HTMLButtonElement>(null)
  const rows = useMemo(() => graphRows(commits), [commits])
  const stagedFiles = files.filter(file => staged.has(file.path))
  const unstagedFiles = files.filter(file => !staged.has(file.path))

  function toggleStage(targets: MockFile[], stage: boolean) {
    setStaged(previous => {
      const next = new Set(previous)
      for (const file of targets) {
        if (stage) next.add(file.path)
        else next.delete(file.path)
      }
      return next
    })
  }

  function simulateCommit(step: CommitStep = 'commit', draft = message, branch = '') {
    if (!stagedFiles.length) return
    const [subject, ...notes] = draft.trim().split(/\r?\n/)
    const id = 'demo-' + (commits.length - initialHistory.length + 1)
    setCommits(previous => [{
      id, subject: subject || 'Update staged files', body: notes.join('\n'), parents: previous[0] ? [previous[0].id] : [],
      files: stagedFiles, author: 'Preview author', authoredAt: new Date().toISOString(),
    }, ...previous])
    setFiles(previous => previous.filter(file => !staged.has(file.path)))
    setStaged(new Set())
    setMessage('')
    setAdvancedOpen(false)
    const result = step === 'push' ? 'Commit and push simulated. Nothing was sent.'
      : step === 'pull-request' ? 'Commit and pull request simulated. Nothing was sent.'
        : 'Sample commit added to History.'
    setNotice(branch ? result + ' Branch preview: ' + branch : result)
  }

  function fileSection(isStaged: boolean) {
    const listed = isStaged ? stagedFiles : unstagedFiles
    const open = isStaged ? stagedOpen : unstagedOpen
    const toggle = isStaged ? setStagedOpen : setUnstagedOpen
    const label = isStaged ? 'Staged Changes' : 'Changes'
    const listId = baseId + (isStaged ? '-staged' : '-unstaged')
    const bulkLabel = isStaged ? 'Unstage all' : 'Stage all'
    if (!listed.length) return null
    return <section className={styles.fileSection}>
      <div className={styles.fileHeader}>
        <button type="button" className={styles.fileHeading} aria-controls={listId}
          aria-expanded={open} onClick={() => toggle(!open)}>
          <span className={styles.sectionName}>{label}</span> <span className={styles.count} data-multiple-digits={listed.length >= 10}><span>{listed.length}</span></span>
        </button>
        <button type="button" className={styles.textAction} onClick={() => toggleStage(listed, !isStaged)}>{bulkLabel}</button>
        {!isStaged && <Action label="Discard all preview changes" onClick={() => setDiscard(listed)}><Undo2 size={13} /></Action>}
        <ChevronDown size={13} className={styles.chevron} data-open={open} aria-hidden="true" />
      </div>
      <div id={listId} hidden={!open}>
        {listed.map(file => <FileRow key={file.path} file={file} open={() => setPreview(file)} actions={
          <>
            {!isStaged && <Action label={'Discard ' + file.path} onClick={() => setDiscard([file])}><Undo2 size={13} /></Action>}
            <Action label={(isStaged ? 'Unstage ' : 'Stage ') + file.path} onClick={() => toggleStage([file], !isStaged)}>
              {isStaged ? <Minus size={14} /> : <Plus size={14} />}
            </Action>
          </>
        } />)}
      </div>
    </section>
  }

  return <section className={styles.panel} aria-label="Source Control preview">
    <div ref={body} className={styles.body}>
      <section className={styles.changes} data-open={changesOpen} aria-label="Working changes">
        <div className={styles.changesHeading}>
          <button type="button" className={styles.sectionToggle} aria-expanded={changesOpen} aria-controls={baseId + '-changes'}
            onClick={() => setChangesOpen(!changesOpen)}>Changes
            <ChevronDown size={13} className={styles.chevron} data-open={changesOpen} />
          </button>
          <span className={styles.demo} title="Sample data only. No Git or file changes.">Demo</span>
          {onClose && <Action label="Close Source Control panel" onClick={onClose}><X size={16} /></Action>}
        </div>
        <div id={baseId + '-changes'} className={styles.changeContent} hidden={!changesOpen}>
          <div className={styles.commit}>
            <Textarea variant="outline" className={commitStyles.commitField} rows={3} aria-label="Commit message"
              placeholder="Commit message (leave empty to auto-generate with AI)"
              value={message} onValueChange={setMessage} />
            <div className={styles.commitActions}>
              <div className={styles.split}>
                <Button size="sm" variant="primary" disabled={!stagedFiles.length} onClick={() => simulateCommit()}>Commit</Button>
                <DropdownMenu label="Commit actions" align="end" iconOnly disabled={!stagedFiles.length}
                  triggerProps={{ size: 'sm', variant: 'primary' }}
                  triggerContent={<ChevronDown size={13} />}
                  items={[
                    { id: 'commit', label: 'Commit', onSelect: () => simulateCommit() },
                    { id: 'push', label: 'Commit and push', onSelect: () => simulateCommit('push') },
                  ]} />
              </div>
              <Button size="sm" variant="primary" onClick={() => setAdvancedOpen(true)}>Advanced</Button>
            </div>
          </div>
          <div className={styles.files}>
            {fileSection(true)}
            {fileSection(false)}
            {!files.length && <p className={styles.clean}>No changes to commit.</p>}
          </div>
        </div>
      </section>
      {changesOpen && historyOpen && <div role="separator" aria-label="Resize History section" aria-orientation="horizontal"
        className={styles.resize} tabIndex={0} aria-valuemin={25} aria-valuemax={75} aria-valuenow={split}
        onPointerDown={event => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={event => {
          if (!event.currentTarget.hasPointerCapture(event.pointerId)) return
          const rect = body.current?.getBoundingClientRect()
          if (rect?.height) setSplit(Math.round(Math.max(25, Math.min(75, (rect.bottom - event.clientY) * 100 / rect.height))))
        }}
        onKeyDown={event => {
          if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return
          event.preventDefault()
          setSplit(previous => Math.max(25, Math.min(75, previous + (event.key === 'ArrowUp' ? 5 : -5))))
        }} />}
      <section className={styles.history} data-open={historyOpen} aria-label="History"
        style={changesOpen && historyOpen ? { flex: '0 1 ' + split + '%' } : undefined}>
        <div className={styles.historyHeader}>
          <button type="button" className={styles.sectionToggle} aria-expanded={historyOpen} aria-controls={baseId + '-history'}
            onClick={() => setHistoryOpen(!historyOpen)}><span className={styles.sectionName}>History</span>
            <ChevronDown size={13} className={styles.chevron} data-open={historyOpen} />
          </button>
          <div className={styles.historyActions}>
            <Action label="Fetch all remotes" onClick={() => setNotice('Fetch simulated.')}><Upload size={13} /></Action>
            <Action label="Pull latest changes" onClick={() => setNotice('Pull simulated.')}><ArrowDownToLine size={13} /></Action>
            <Action label="Push current branch" onClick={() => setNotice('Push simulated. Nothing was sent.')}><ArrowUpToLine size={13} /></Action>
            <Action label="Refresh source control" onClick={() => setNotice('Preview refreshed.')}><RefreshCw size={13} /></Action>
            <Action label="Go to HEAD commit" onClick={() => {
              setHistoryOpen(true)
              setSelected(commits[0]?.id)
              requestAnimationFrame(() => head.current?.scrollIntoView({ block: 'nearest' }))
            }}><LocateFixed size={13} /></Action>
          </div>
        </div>
        <div id={baseId + '-history'} className={styles.historyList} hidden={!historyOpen}>
          {rows.map(row => {
            const { commit, outgoing } = row
            const open = expanded.has(commit.id)
            return <div key={commit.id}>
              <Tooltip content={<CommitHistoryTooltip commit={commit} />} side="right" className={styles.historyHint}>
                <button ref={row.head ? head : undefined} type="button" className={styles.historyRow}
                  data-source-commit={commit.id} data-head={row.head || undefined} data-selected={selected === commit.id || undefined}
                  aria-expanded={open} onClick={() => {
                    setSelected(commit.id)
                    setExpanded(previous => {
                      const next = new Set(previous)
                      if (next.has(commit.id)) next.delete(commit.id)
                      else next.add(commit.id)
                      return next
                    })
                  }}>
                  <SourceControlSwimlanes row={row} />
                  <span className={styles.subject}>{commit.subject}</span>
                  {open ? <ChevronDown size={12} aria-hidden="true" /> : <ChevronRight size={12} aria-hidden="true" />}
                </button>
              </Tooltip>
              {open && <div className={styles.details} style={{ paddingInlineStart: Math.max(24, outgoing.length * laneWidth + 8) }}>
                <span className={styles.continuation}><SourceControlLaneContinuation lanes={outgoing} /></span>
                {commit.files.map(file => <FileRow key={file.path} file={file} open={() => setPreview(file)} />)}
              </div>}
            </div>
          })}
        </div>
      </section>
      {notice && <p className={styles.notice} role="status">{notice}</p>}
    </div>
    <Dialog open={!!preview} onOpenChange={open => { if (!open) setPreview(undefined) }} title={preview?.path ?? 'Sample diff'} size="lg">
      {preview && <DiffViewer filename={preview.path} oldContent={preview.before} newContent={preview.after}
        layout="stacked" mode="compact" showHeader={false} copy={false} />}
    </Dialog>
    {advancedOpen && <MockCommitDialog files={stagedFiles} message={message} onClose={() => setAdvancedOpen(false)} onCommit={simulateCommit} />}
    <Dialog open={!!discard} onOpenChange={open => { if (!open) setDiscard(undefined) }} title="Discard preview changes?" size="sm"
      description="Only the sample list will change. Your files are untouched."
      actions={<><Button variant="ghost" onClick={() => setDiscard(undefined)}>Cancel</Button>
        <Button variant="destructive" onClick={() => {
          const paths = new Set(discard?.map(file => file.path))
          setFiles(previous => previous.filter(file => !paths.has(file.path)))
          setDiscard(undefined)
          setNotice('Preview changes discarded.')
        }}>Discard</Button></>} />
  </section>
}

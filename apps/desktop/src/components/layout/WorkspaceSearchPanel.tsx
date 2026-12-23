import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown, ChevronRight, Search, X } from 'lucide-react'
import { Input } from '../ui/components/input/Input'
import { Button, IconButton } from '../ui/components/button/Button'
import { Dialog } from '../ui/components/dialog/Dialog'
import { ButtonGroup } from '../ui/components/button-group/ButtonGroup'
import { EmptyState } from '../ui/components/empty-state/EmptyState'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import chatSidebar from '../sidebar/ChatSidebar.module.css'
import compactField from '../../shared/CompactField.module.css'
import { Toggle } from '../ui/components/toggle/Toggle'
import { VscCaseSensitive, VscWholeWord, VscRegex, VscReplace, VscReplaceAll, VscPreserveCase } from '../ui/components/find-replace/internal/findReplaceIcons'
import find from '../ui/components/find-replace/FindReplace.module.css'
import type { ProjectReplaceOutcome, ProjectReplaceRequest, ProjectSearchMatch, ProjectSearchResults, WorkspaceResult } from '../../shared/projectWorkspace'
import { WorkspaceFileIcon } from './WorkspaceFileIcon'
import styles from './WorkspaceSearchPanel.module.css'

interface SearchProps {
  projectId: string | null
  onOpen: (match: ProjectSearchMatch) => void
  onReplace: (request: ProjectReplaceRequest, paths: string[]) => Promise<WorkspaceResult<ProjectReplaceOutcome>>
}

export function WorkspaceSearchPanel({ projectId, onOpen, onReplace }: SearchProps) {
  const [query, setQuery] = useState('')
  const [matchCase, setMatchCase] = useState(false)
  const [wholeWord, setWholeWord] = useState(false)
  const [regex, setRegex] = useState(false)
  const [replaceOpen, setReplaceOpen] = useState(false)
  const [replaceText, setReplaceText] = useState('')
  const [preserveCase, setPreserveCase] = useState(false)
  const [selected, setSelected] = useState<ProjectSearchMatch>()
  const [replaceNotice, setReplaceNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const busyRef = useRef(false)
  const [confirmAll, setConfirmAll] = useState(false)
  const [refresh, setRefresh] = useState(0)
  // Activity re-connects effects when returning to Search. Keep completed
  // results and their guarded Replace request; retry only interrupted work.
  const settledSearch = useRef(false)
  const latestRequest = useRef<string | undefined>(undefined)
  const [result, setResult] = useState<WorkspaceResult<ProjectSearchResults>>()
  const input = useRef<HTMLInputElement>(null)
  const instance = useId()
  const generation = useRef(0)
  const term = query.trim() ? query : ''

  useEffect(() => {
    const bridge = window.tidecodeProjects
    if (!projectId || !term || !bridge || settledSearch.current) return
    const epoch = ++generation.current
    const request = instance + ':' + epoch
    let active = true
    let pending = false
    const debounce = window.setTimeout(() => {
      pending = true
      void bridge.searchProject(projectId, request, term, { matchCase, wholeWord, regex }).then(
        value => {
          pending = false
          if (!active || epoch !== generation.current) return
          settledSearch.current = true
          latestRequest.current = value.ok ? request : undefined
          setResult(value)
        },
        () => {
          pending = false
          if (!active || epoch !== generation.current) return
          settledSearch.current = true
          setResult({ ok: false, message: 'Search is unavailable.' })
        },
      )
    }, 160)
    return () => {
      active = false
      window.clearTimeout(debounce)
      if (pending) void bridge.cancelSearch(request).catch(() => undefined)
    }
  }, [instance, matchCase, projectId, refresh, regex, term, wholeWord])

  const groups = new Map<string, ProjectSearchMatch[]>()
  if (result?.ok) {
    for (const match of result.value.matches) {
      const group = groups.get(match.path)
      if (group) group.push(match)
      else groups.set(match.path, [match])
    }
  }

  function invalidateSearch() {
    generation.current++
    settledSearch.current = false
    latestRequest.current = undefined
    setResult(undefined)
    setSelected(undefined)
  }

  function changeOption(setOption: (value: boolean) => void, value: boolean) {
    invalidateSearch()
    setReplaceNotice('')
    setOption(value)
  }
  function changeQuery(value: string) {
    if (value === query) return
    invalidateSearch()
    setQuery(value)
    setReplaceNotice('')
  }

  const current = result?.ok && selected && result.value.matches.includes(selected) ? selected : undefined
  const matchCount = result?.ok ? result.value.matches.length : 0
  const canReplaceAll = !!result?.ok && !result.value.limited && matchCount > 0

  function openMatch(match: ProjectSearchMatch) {
    setSelected(match)
    onOpen(match)
  }

  async function replace(target: ProjectSearchMatch | 'all') {
    const searchRequest = latestRequest.current
    if (busyRef.current || !searchRequest || (target === 'all' ? !canReplaceAll : target !== current)) return
    const paths = target === 'all' ? [...groups.keys()] : [target.path]
    const selection = target === 'all' ? 'all' : { path: target.path, line: target.line, column: target.column }
    busyRef.current = true
    setBusy(true)
    setConfirmAll(false)
    setReplaceNotice('')
    try {
      const response = await onReplace({ searchRequest, target: selection, replacement: replaceText, preserveCase }, paths)
      if (!response.ok) {
        setReplaceNotice(response.message)
      } else {
        const { replaced, changed, skipped } = response.value
        const summary = replaced ? 'Replaced ' + replaced + (replaced === 1 ? ' match' : ' matches') +
          ' in ' + changed.length + (changed.length === 1 ? ' file.' : ' files.') : 'No files changed.'
        const first = skipped[0]
        setReplaceNotice(summary + (first ? ' Skipped ' + skipped.length + (skipped.length === 1 ? ' file: ' : ' files. First: ') +
          first.path + ' — ' + first.reason : ''))
      }
    } catch {
      setReplaceNotice('Could not verify all changes. Search again before retrying.')
    } finally {
      invalidateSearch()
      setRefresh(value => value + 1)
      busyRef.current = false
      setBusy(false)
    }
  }

  return <section className={styles.panel} aria-label="Workspace search">
    <header className={chatSidebar.header + ' ' + styles.searchForm} data-search-toolbar>
      <div className={styles.searchField}>
        <Input ref={input} variant="outline" className={compactField.field + ' ' + styles.query} type="text" placeholder="Search files"
          leadingIcon={<Search size={16} />} aria-label="Search project files"
          value={query} onValueChange={changeQuery} disabled={!projectId || busy}
          autoFocus autoComplete="off" spellCheck={false} maxLength={256} onKeyDown={event => {
            if (event.key === 'Escape' && query) { event.preventDefault(); changeQuery('') }
            if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
              const first = result?.ok ? result.value.matches[0] : undefined
              if (first) { event.preventDefault(); openMatch(first) }
            }
          }} />
        {query && <span className={styles.clearSlot}>
          <IconButton size="sm" variant="ghost" disabled={busy} label="Clear search" title="Clear search" className={styles.clear}
            onClick={() => { changeQuery(''); input.current?.focus() }}><X size={15} /></IconButton>
        </span>}
      </div>
      <div className={find.root + ' ' + styles.optionsBlock} data-size="sm">
        <div className={styles.toolbarRow}>
          <ButtonGroup className={find.actions} label="Replace options">
            <Toggle size="sm" pressed={replaceOpen} aria-controls={instance + '-replace'} aria-expanded={replaceOpen}
              onPressedChange={setReplaceOpen} disabled={busy} label={replaceOpen ? 'Hide replace' : 'Show replace'} className={styles.replaceToggle + ' ' + compactField.disclosure}
              leadingIcon={replaceOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}>Replace</Toggle>
          </ButtonGroup>
          <ButtonGroup className={find.actions} label="Search options">
            <Toggle size="sm" iconOnly label="Match case" title="Match case" pressed={matchCase} disabled={!projectId || busy}
              onPressedChange={value => changeOption(setMatchCase, value)}><VscCaseSensitive /></Toggle>
            <Toggle size="sm" iconOnly label="Match whole word" title="Match whole word" pressed={wholeWord} disabled={!projectId || busy}
              onPressedChange={value => changeOption(setWholeWord, value)}><VscWholeWord /></Toggle>
            <Toggle size="sm" iconOnly label="Use regular expression" title="Use regular expression" pressed={regex} disabled={!projectId || busy}
              onPressedChange={value => changeOption(setRegex, value)}><VscRegex /></Toggle>
          </ButtonGroup>
        </div>
        <div id={instance + '-replace'} className={styles.replaceArea} hidden={!replaceOpen}>
          <Input variant="outline" className={compactField.field} aria-label="Replace" placeholder="Replace"
            leadingIcon={<VscReplace />} value={replaceText} onValueChange={setReplaceText} autoComplete="off" spellCheck={false}
            maxLength={4096} disabled={!projectId || busy} onKeyDown={event => {
              if (event.key === 'Enter' && !event.nativeEvent.isComposing && current) {
                event.preventDefault()
                void replace(current)
              }
            }} />
          <div className={styles.toolbarRow}>
            <ButtonGroup className={find.actions} label="Replacement options">
              <Toggle size="sm" iconOnly label="Preserve case" title="Preserve case" pressed={preserveCase}
                onPressedChange={setPreserveCase} disabled={!projectId || busy}><VscPreserveCase /></Toggle>
            </ButtonGroup>
            <ButtonGroup className={find.actions} label="Replacement actions">
              <IconButton size="sm" variant="ghost" label="Replace current match" title={current ? 'Replace current match' : 'Select a match first'}
                disabled={!current || busy} onClick={() => { if (current) void replace(current) }}><VscReplace /></IconButton>
              <IconButton size="sm" variant="ghost" label="Replace all matches" title={result?.ok && result.value.limited ? 'Narrow the search before replacing all' : 'Replace all matches'}
                disabled={!canReplaceAll || busy} onClick={() => setConfirmAll(true)}><VscReplaceAll /></IconButton>
            </ButtonGroup>
          </div>
        </div>
      </div>
    </header>
    {(busy || replaceNotice) && <p className={styles.status} role="status" aria-label="Replacement status">
      {busy ? 'Replacing matches…' : replaceNotice}
    </p>}
    <Dialog open={confirmAll} onOpenChange={setConfirmAll} size="sm"
      title="Replace all matches?"
      description={'Replace ' + matchCount + (matchCount === 1 ? ' match' : ' matches') + ' in ' +
        groups.size + (groups.size === 1 ? ' file' : ' files') + '? Files that changed since the search will be skipped.'}
      actions={<>
        <Button autoFocus size="sm" variant="ghost" onClick={() => setConfirmAll(false)}>Cancel</Button>
        <Button size="sm" variant="primary" onClick={() => void replace('all')}>Replace all</Button>
      </>} />
    {!groups.size ? <div className={styles.empty} data-search-empty role="status">
      <EmptyState size="compact" icon={<Search size={20} />}
        title={!projectId ? 'No project open' : !term ? 'Search project files' : !result ? 'Searching…'
          : result.ok ? 'No matches found.' : 'Search unavailable'}
        description={!projectId ? 'Open a project to search its files.'
          : !term ? 'Enter text to find matches across the project.'
          : !result ? undefined
          : !result.ok ? result.message
          : result.value.limited ? 'Search limit reached. Try a more specific term.' : 'Try a different search term.'} />
    </div> : <>
    <p className={styles.status} role="status">
      {result?.ok && (result.value.matches.length + (result.value.matches.length === 1 ? ' match in ' : ' matches in ') +
        groups.size + (groups.size === 1 ? ' file' : ' files'))}
      {result?.ok && result.value.limited && ' Search limit reached; try a more specific term.'}
    </p>
    <div className={styles.results} data-workspace-edge-fade>
      {[...groups].sort(([a], [b]) => a.localeCompare(b)).map(([path, matches]) => {
        const slash = path.lastIndexOf('/')
        const name = path.slice(slash + 1)
        const folder = slash < 0 ? '' : path.slice(0, slash)
        return <details key={path} open>
          <summary className={styles.group}>
            <Tooltip className={styles.rowTooltip} side="right" content={<span className={styles.tooltipPath}>{path}</span>}>
              <span className={styles.groupContent} tabIndex={-1}>
                <ChevronDown size={14} className={styles.chevron} aria-hidden="true" />
                <WorkspaceFileIcon filename={name} />
                <span className={styles.name}>{name}</span>
                {folder && <span className={styles.folder}>{folder}</span>}
                <span className={styles.count}>{matches.length}</span>
              </span>
            </Tooltip>
          </summary>
          {matches.map(match => <Tooltip key={match.line + ':' + match.column} className={styles.rowTooltip + ' ' + styles.matchTooltip}
            side="right" align="start" content={<code className={styles.tooltipLine}>
              {(match.before + match.match + match.after).trimStart().split(/(\S{48,})/u)
                .map((part, index) => index % 2 ? <span key={index} className={styles.tooltipLongToken}>{part}</span> : part)}
            </code>}>
            <button type="button" className={styles.match} aria-current={current === match || undefined} disabled={busy} onClick={() => openMatch(match)}
              aria-label={path + ', line ' + match.line + ', column ' + match.column + ': ' + match.match}>
              <span className={styles.line}>{match.line}</span>
              <span className={styles.snippet}>{match.before}<mark>{match.match}</mark>{match.after}</span>
            </button>
          </Tooltip>)}
        </details>
      })}
    </div>
    </>}
  </section>
}

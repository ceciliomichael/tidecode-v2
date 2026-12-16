import { useState, useRef, type FormEvent } from 'react'
import { Check, GitBranch, Plus, RefreshCw, Search } from 'lucide-react'
import { Button, IconButton } from '../ui/components/button/Button'
import { Input } from '../ui/components/input/Input'
import { Popover } from '../ui/components/popover/Popover'
import { Dialog } from '../ui/components/dialog/Dialog'
import styles from './ChatComposer.module.css'

export function GitBranchSelector() {
  const [branches, setBranches] = useState(['main'])
  const [current, setCurrent] = useState('main')
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const search = useRef<HTMLInputElement>(null)
  const visible = branches.filter(branch => branch.toLowerCase().includes(query.trim().toLowerCase()))
  function create(event: FormEvent) {
    event.preventDefault()
    const next = name.trim()
    if (!next || branches.includes(next)) return
    setBranches(previous => [...previous, next])
    setCurrent(next)
    setCreating(false)
  }
  return <div className={styles.gitSelector}>
    <Popover label="Git branch (UI preview)" open={open} onOpenChange={next => { setOpen(next); if (next) setQuery('') }}
      side="top" align="end" panelWidth={320}
      triggerProps={{ variant: 'ghost', size: 'sm', className: styles.runtimeTrigger }}
      triggerContent={<><GitBranch size={14} /><span className={styles.branchLabel}>{current}</span></>}>
      <div className={styles.branchSearch}>
        <Input ref={search} aria-label="Search branches" placeholder="Search branches..." value={query} onValueChange={setQuery} leadingIcon={<Search size={15} />} />
        <IconButton label="Reset branch search (UI preview)" variant="outline" onClick={() => { setQuery(''); search.current?.focus() }}><RefreshCw size={14} /></IconButton>
      </div>
      <div className={styles.branchList} role="listbox" aria-label="Preview branches">
        {visible.map(branch => <button key={branch} type="button" role="option" aria-selected={branch === current} className={styles.branchOption} onClick={() => { setCurrent(branch); setOpen(false) }}>
          <span><span className={styles.branchName}>{branch}</span><small>{branch === current ? 'Current branch' : 'Local branch'}</small></span>
          {branch === current && <Check size={16} />}
        </button>)}
        {!visible.length && <p className={styles.branchEmpty}>No branches found.</p>}
      </div>
      <button type="button" className={styles.createBranch} onClick={() => { setName(query.trim()); setOpen(false); setCreating(true) }}><Plus size={16} /> Create and checkout new branch...</button>
    </Popover>
    <Dialog title="Create new branch" description="Preview creating and switching branches. No repository changes are made." open={creating} onOpenChange={setCreating} size="sm">
      <form onSubmit={create} className={styles.branchForm}>
        <label>Branch name<Input autoFocus value={name} onValueChange={setName} placeholder="feature/my-new-branch" /></label>
        <div className={styles.branchActions}><Button type="button" variant="ghost" onClick={() => setCreating(false)}>Cancel</Button><Button type="submit" variant="primary" disabled={!name.trim() || branches.includes(name.trim())}>Create and checkout</Button></div>
      </form>
    </Dialog>
  </div>
}

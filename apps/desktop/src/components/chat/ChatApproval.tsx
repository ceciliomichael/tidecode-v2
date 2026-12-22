import { Folder } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../ui/components/button/Button'
import { Badge } from '../ui/components/badge/Badge'
import { WorkspaceFileIcon } from '../layout/WorkspaceFileIcon'
import styles from './ChatActivity.module.css'

export const approvalModes = ['Manual', 'Approve for me', 'Full access'] as const
export type ApprovalMode = typeof approvalModes[number]
export type ApprovalDecision = 'approved' | 'denied'
export type ApprovalChange = { kind: 'edit' | 'create' | 'delete'; path: string; folder?: boolean; onInspect?: () => void }
const changeStatuses = {
  edit: { letter: 'M', label: 'Modified' },
  create: { letter: 'A', label: 'Added' },
  delete: { letter: 'D', label: 'Deleted' },
} as const

export function ChatApprovalDock({ changes, onDecision }: {
  changes: ApprovalChange[]
  onDecision: (decision: ApprovalDecision) => void
}) {
  const [open, setOpen] = useState(false)
  const panel = useId()
  const trigger = useRef<HTMLButtonElement>(null)
  const detailClip = useRef<HTMLDivElement>(null)
  const closeDelay = useRef<number>(0)
  const autoOpenDelay = useRef<number>(0)
  useLayoutEffect(() => {
    const button = trigger.current
    const dock = button?.parentElement
    const dot = button?.firstElementChild
    const label = button?.children[1]
    if (!button || !dock || !dot || !label) return
    const measure = () => {
      const style = getComputedStyle(button)
      const border = getComputedStyle(dock)
      const range = document.createRange()
      range.selectNodeContents(label)
      const width = range.getBoundingClientRect().width + dot.getBoundingClientRect().width +
        parseFloat(style.columnGap) + parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) +
        parseFloat(border.borderLeftWidth) + parseFloat(border.borderRightWidth)
      dock.style.setProperty('--approval-closed-width', Math.ceil(width * 100) / 100 + 'px')
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(label)
    return () => observer.disconnect()
  }, [])
  useLayoutEffect(() => {
    const clip = detailClip.current
    const content = clip?.firstElementChild
    if (!clip || !content) return
    const measure = () => clip.style.setProperty('--approval-content-height', content.getBoundingClientRect().height + 'px')
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(content)
    return () => observer.disconnect()
  }, [])
  useEffect(() => {
    // Paint the complete compact pill before starting its expansion.
    autoOpenDelay.current = window.setTimeout(() => setOpen(true), 220)
    return () => window.clearTimeout(autoOpenDelay.current)
  }, [])
  useEffect(() => () => window.clearTimeout(closeDelay.current), [])
  function reveal() {
    window.clearTimeout(autoOpenDelay.current)
    window.clearTimeout(closeDelay.current)
    setOpen(true)
  }
  return <div className={styles.approvalDock} data-expanded={open} data-approval-dock
    onPointerEnter={event => { if (event.pointerType !== 'touch') reveal() }}
    onPointerLeave={event => {
      const dock = event.currentTarget
      if (!dock.contains(document.activeElement)) closeDelay.current = window.setTimeout(() => {
        if (!dock.contains(document.activeElement)) setOpen(false)
      }, 100)
    }}
    onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false) }}
    onKeyDown={event => {
      if (event.key !== 'Escape' || !open) return
      event.stopPropagation()
      trigger.current?.focus()
      setOpen(false)
    }}>
    <Button ref={trigger} size="sm" variant="ghost" className={styles.approvalTrigger} aria-label="Approvals needed"
      aria-description={changes.length + ' proposed changes'} aria-expanded={open} aria-controls={panel}
      onFocus={event => { if (event.currentTarget.matches(':focus-visible')) reveal() }}
      onClick={reveal}>
      <span className={styles.approvalDot} aria-hidden="true" />
      <span>Approvals needed</span>
      {open && <Badge tone="warning" className={styles.approvalCount} aria-hidden="true">{changes.length}</Badge>}
    </Button>
    <div id={panel} ref={detailClip} inert={!open} className={styles.approvalDetails}>
      <ChatApproval changes={changes} onDecision={onDecision} />
    </div>
  </div>
}

function ChatApproval({ changes, onDecision }: {
  changes: ApprovalChange[]
  onDecision: (decision: ApprovalDecision) => void
}) {
  return <section className={styles.approval} aria-label="Mock approval request">
    <ul className={styles.approvalChanges}>{changes.map(({ kind, path, folder, onInspect }) => {
      const status = changeStatuses[kind]
      const filename = path.replace(/\/$/, '').split('/').at(-1) ?? path
      const contents = <>
        {folder ? <Folder size={14} aria-hidden="true" /> : <WorkspaceFileIcon filename={filename} />}
        <span className={styles.approvalPath}>{path}{folder && !path.endsWith('/') ? '/' : ''}</span>
        <span className={styles.approvalStatus} data-status={status.letter} role="img" aria-label={status.label}>{status.letter}</span>
      </>
      return <li key={kind + path} data-change={kind} className={onInspect ? styles.approvalInteractive : styles.approvalRow}>
        {onInspect ? <button type="button" className={styles.approvalRow} data-approval-inspect
          aria-label={(folder ? 'Reveal folder ' : 'Preview proposed changes to ') + path} onClick={onInspect}>{contents}</button> : contents}
      </li>
    })}</ul>
    <div className={styles.approvalActions}>
      <Button size="sm" variant="ghost" onClick={() => onDecision('denied')}>Deny</Button>
      <Button size="sm" variant="primary" onClick={() => onDecision('approved')}>Approve</Button>
    </div>
  </section>
}

import { useContext, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { Markdown } from '../ui/components/markdown/Markdown'
import { DiagramGallery } from '../ui/components/diagram/DiagramGallery'
import compactMarkdown from '../../shared/CompactMarkdown.module.css'
import type { ApprovalDecision } from './ChatApproval'
import type { ApprovalMode } from '../../shared/ai'
import { ChatToolResult, deletedFileDiff, type ToolResult } from './ChatToolResult'
import { ChatDiffTabHost } from './ChatDiffTab'
import styles from './ChatActivity.module.css'

type ChangeResult = Extract<ToolResult, { kind: 'diff' | 'delete' }>

export function requiresMockApproval(result: ChangeResult, mode: ApprovalMode) {
  return mode === 'Manual' || (mode === 'Approve for me' && result.kind === 'delete')
}

export interface MockActivity {
  summary: string
  explore: ({ result: Extract<ToolResult, { kind: 'list' }> } |
    { label: string; result: Extract<ToolResult, { kind: 'read' | 'search' }> })[]
  changes: { label: string; result: ChangeResult }[]
}

function Disclosure({ label, active = false, kind, rejected = false, children }: {
  label: string; active?: boolean; kind?: 'work' | 'change'; rejected?: boolean; children: ReactNode
}) {
  const [choice, setChoice] = useState<{ open: boolean; active: boolean }>()
  const open = choice?.active === active ? choice.open : active
  const id = useId()
  const disclosure = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Report the committed layout even if rapid toggles coalesce into one
    // ResizeObserver delivery with the same final size.
    disclosure.current?.dispatchEvent(new Event('tidecode:chat-content-layout', { bubbles: true }))
  }, [open])
  return <div ref={disclosure} className={styles.disclosure} data-activity-kind={kind}>
    <button type="button" className={styles.trigger} aria-expanded={open} aria-controls={id} data-running={active}
      onClick={() => {
        // Manual expansion is a reading action, not new streamed output.
        // Suspend bottom-follow before the disclosure changes layout.
        if (!open) disclosure.current?.dispatchEvent(new Event('tidecode:chat-disclosure-opening', { bubbles: true }))
        setChoice({ open: !open, active })
      }}>
      {rejected ? <span className={styles.rejectedLabel} data-rejected-label>
        <span className={styles.toolName}>{label}</span><span className={styles.rejectedStatus}>{' — Rejected by user'}</span>
      </span> : <span className={styles.toolName}>{label}</span>}
      <ChevronRight size={14} aria-hidden="true" />
    </button>
    <div id={id} hidden={!open} className={styles.body}>{open && children}</div>
  </div>
}

function ReasoningMarkdown({ content }: { content: string }) {
  return <DiagramGallery>
    <Markdown content={content} size="md" variant="compact" className={`${compactMarkdown.prose} ${compactMarkdown.chatBoundary} ${styles.reasoningProse}`} codeOptions={{ lineNumbers: true }} showDiagramSource={false} />
  </DiagramGallery>
}

const splashMessages = ['Working on it', 'Still working on your request', 'Waiting for the response'] as const

function WaitingSplash() {
  const [index, setIndex] = useState(0)
  useEffect(() => {
    const timer = window.setInterval(() => setIndex(current => (current + 1) % splashMessages.length), 5000)
    return () => window.clearInterval(timer)
  }, [])
  return <p className={styles.waiting} role="status" aria-label="Assistant is working">{splashMessages[index]}</p>
}

export function LiveChatActivity({ reasoning, running, hasText, startedAt, reasoningStartedAt, firstTextAt, finishedAt }: {
  reasoning: string; running: boolean; hasText: boolean; startedAt: number; reasoningStartedAt?: number; firstTextAt?: number; finishedAt?: number
}) {
  if (!reasoning.trim() && (!running || hasText)) return null
  const thinking = running && !hasText
  const thoughtEnd = firstTextAt ?? finishedAt
  const label = thinking ? 'Thinking' : thoughtEnd !== undefined && reasoningStartedAt !== undefined ? 'Thought for ' + formatWorkDuration(thoughtEnd - reasoningStartedAt) : 'Thought'
  const steps = <div className={styles.workBody} data-worked-steps>
    {reasoning.trim() ? <Disclosure label={label} active={thinking}>
      <ReasoningMarkdown content={reasoning} />
    </Disclosure> : <WaitingSplash />}
  </div>
  return <div className={styles.activity} aria-label="Agent activity">
    {running || reasoningStartedAt === undefined || finishedAt === undefined ? steps :
      <Disclosure label={'Worked for ' + formatWorkDuration(finishedAt - startedAt)} kind="work">{steps}</Disclosure>}
  </div>
}

export const mockTimeline = { thinking: 440, exploring: 1150, streaming: 1930, finished: 3800 }

export function useMockClock(until: number) {
  const [clock, setClock] = useState(Date.now)
  useLayoutEffect(() => {
    const tick = () => setClock(Math.min(Date.now(), until))
    // Resume background mock activity before showing the selected tab.
    tick()
    if (Date.now() >= until) return
    const timer = window.setInterval(tick, 65)
    const end = window.setTimeout(() => {
      window.clearInterval(timer)
      tick()
    }, Math.max(0, until - Date.now()))
    return () => {
      window.clearInterval(timer)
      window.clearTimeout(end)
    }
  }, [until])
  return Math.min(clock, until)
}

export function ChatActivity({ activity, activityId, elapsed, mode, decision, workDuration }: {
  activity: MockActivity
  activityId: string
  elapsed: number
  mode: ApprovalMode
  decision?: ApprovalDecision
  workDuration?: number
}) {
  const openDiff = useContext(ChatDiffTabHost)
  if (elapsed < mockTimeline.thinking) return <div className={styles.activity}>
    <div className={styles.workBody}>
      <WaitingSplash />
    </div>
  </div>
  const thinking = elapsed < mockTimeline.exploring
  const exploring = !thinking && elapsed < mockTimeline.streaming
  const visibleChanges = elapsed >= mockTimeline.streaming
    ? activity.changes.filter(tool => decision || !requiresMockApproval(tool.result, mode))
    : []
  const waitingForApproval = elapsed >= mockTimeline.streaming && !decision &&
    activity.changes.some(tool => requiresMockApproval(tool.result, mode))
  const changes = visibleChanges.map(tool => ({
    ...tool,
    rejected: decision === 'denied' && requiresMockApproval(tool.result, mode),
  }))
  const work = <div className={styles.workBody} data-worked-steps>
    <Disclosure label={thinking ? 'Thinking' : 'Thought for 0.7s'} active={thinking}>
      <ReasoningMarkdown content={activity.summary} />
    </Disclosure>
    {!thinking && <>
      {exploring && <p className={styles.waiting} role="status">Exploring</p>}
      <div className={styles.toolRows}>
        {activity.explore.map(tool => {
          const label = 'label' in tool ? tool.label : 'Listed ' + tool.result.path
          const title = tool.result.kind === 'read'
            ? `${label} · Lines ${tool.result.startLine}–${tool.result.endLine}`
            : label
          return <Disclosure key={label} label={title}><ChatToolResult result={tool.result} /></Disclosure>
        })}
        {changes.map(tool => {
          const { result, rejected } = tool
          const label = !rejected && result.kind === 'diff' && result.file.status === 'modified'
            ? 'Edited ' + result.file.filename.split('/').at(-1)
            : tool.label
          if (!rejected && result.kind === 'diff' && openDiff) {
            const action = result.file.status === 'added' ? 'Created' : 'Edited'
            const filename = result.file.filename.split('/').at(-1)
            return <div key={tool.label} data-activity-kind="change">
              <button type="button" className={styles.trigger} data-chat-diff-action
                onClick={() => openDiff(activityId + ':' + tool.label, result.file)}>
                <span className={styles.toolName}>{action} {filename}</span>
                <span className={styles.addedCount}>+{result.addedLines}</span>
                <span className={styles.removedCount}>−{result.removedLines}</span>
              </button>
            </div>
          }
          if (!rejected && result.kind === 'delete') {
            const title = 'Deleted ' + result.path
            if (!result.folder && result.file.kind === 'text' && openDiff) {
              const file = result.file
              return <div key={tool.label} data-activity-kind="change">
                <button type="button" className={styles.trigger} data-chat-diff-action
                  onClick={() => openDiff(activityId + ':' + tool.label, deletedFileDiff(file))}>
                  <span className={styles.toolName}>{title}</span>
                  <span className={styles.removedCount}>−{file.removedLines}</span>
                </button>
              </div>
            }
            if (!result.folder) return <div key={tool.label} data-activity-kind="change">{title}</div>
            const count = result.entries.length
            return <Disclosure key={tool.label} label={title + ' · ' + count + (count === 1 ? ' file' : ' files')} kind="change">
              <ChatToolResult result={result} completed onOpenDeletedFile={openDiff
                ? file => openDiff(activityId + ':' + tool.label + ':' + file.path, deletedFileDiff(file))
                : undefined} />
            </Disclosure>
          }
          return <Disclosure key={tool.label} label={label} rejected={rejected} kind="change">
            <ChatToolResult result={result} rejected={rejected} completed={!rejected} />
          </Disclosure>
        })}
      </div>
    </>}
    {waitingForApproval && <p className={styles.waiting} role="status" data-awaiting-approval>Waiting for approval</p>}
  </div>
  return <div className={styles.activity} aria-label="Mock agent activity">
    {workDuration === undefined ? work :
      <Disclosure label={'Worked for ' + formatWorkDuration(workDuration)} kind="work">{work}</Disclosure>}
  </div>
}

function formatWorkDuration(milliseconds: number) {
  const seconds = Math.max(0.01, milliseconds / 1000)
  if (seconds < 60) return seconds.toFixed(2) + 's'
  const rounded = Math.round(seconds)
  return Math.floor(rounded / 60) + 'm ' + (rounded % 60) + 's'
}

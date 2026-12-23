import { useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useImperativeHandle, type Ref, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, Check, Copy, GitBranch } from 'lucide-react'
import { DiagramGallery } from '../ui/components/diagram/DiagramGallery'
import { Button, IconButton } from '../ui/components/button/Button'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import { FileDiffPreview, type PreviewFileDiff } from './FileDiffPreview'
import { ChatDiffTabHost, ChatFolderRevealHost } from './ChatDiffTab'
import { Markdown } from '../ui/components/markdown/Markdown'
import { ChatActivity, LiveChatActivity, mockTimeline, requiresMockApproval, useMockClock, type MockActivity } from './ChatActivity'
import { ChatApprovalDock, type ApprovalChange, type ApprovalDecision, type ChatApprovalPresentation, type ChatApprovalHandle } from './ChatApproval'
import { useChatFollowScroll, type ChatScrollState } from './useChatFollowScroll'
import type { ComposerDraft } from '../../shared/composerMentions'
import type { ApprovalMode } from '../../shared/ai'
import { ChatUserMessage } from './ChatUserMessage'
import compactMarkdown from '../../shared/CompactMarkdown.module.css'
import styles from './ChatMessages.module.css'

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  turnId?: string
  draft?: ComposerDraft
  live?: { id: string; status: 'running' | 'completed' | 'cancelled' | 'error'; reasoning: string; startedAt: number; reasoningStartedAt?: number; firstTextAt?: number; finishedAt?: number; error?: string; usage?: { inputTokens: number; outputTokens: number }; model?: string }
  fileDiffs?: PreviewFileDiff[]
  activity?: MockActivity
  demo?: { id: string; startedAt: number; mode: ApprovalMode; decision?: ApprovalDecision; decidedAt?: number }
}

export interface ChatApprovalState { requestId?: string; presentation?: ChatApprovalPresentation }

export function mockRunEndAt(demo: NonNullable<ChatMessage['demo']>) {
  const reviewAt = demo.startedAt + mockTimeline.streaming
  const resumesAt = demo.mode === 'Full access' ? reviewAt : demo.decidedAt
  return resumesAt === undefined ? Infinity : Math.max(resumesAt, reviewAt) + mockTimeline.finished - mockTimeline.streaming
}

export interface ChatMessagesHandle { pauseFollow(): void }
interface ChatMessagesProps {
  ref?: Ref<ChatMessagesHandle>
  messages: ChatMessage[]
  loading?: boolean
  emptyStateFolderName?: string
  onDecision: (id: string, decision: ApprovalDecision) => void
  composerMenuOpen?: boolean
  scrollState?: ChatScrollState
  approvalState?: ChatApprovalState
  visible?: boolean
  tabId?: string
  onEditMessage?: (message: ChatMessage) => void
  editingTurnId?: string
  editComposer?: ReactNode
  onBranchMessage?: (turnId: string) => Promise<void>
}

const streamedIntro = [
  'I reviewed the sample workspace and found that the action bar already has a full-width setting. The proposed change adds a selection-only option alongside it, so the two behaviors can be reviewed independently.',
  'The activity above shows the sample read and search results and records the outcome of any requested changes.',
  'This is a mock conversation. No project files were read, changed, or deleted.',
].join('\n\n')

const responseTimeFormat = new Intl.DateTimeFormat(undefined, {hour:'numeric', minute:'2-digit'})
function ResponseCopy({ text, onBranch, finishedAt }: { text: string; onBranch?: () => Promise<void>; finishedAt?: number }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'error'>('idle')
  const [branching, setBranching] = useState(false)
  useEffect(() => {
    if (status === 'idle') return
    const timer = window.setTimeout(() => setStatus('idle'), 1800)
    return () => window.clearTimeout(timer)
  }, [status])
  const label = status === 'copied' ? 'Copied' : status === 'error' ? 'Copy unavailable' : 'Copy response'
  return <div className={styles.responseActions}>
    {finishedAt !== undefined && Number.isFinite(finishedAt) && <time className={styles.responseTime} dateTime={new Date(finishedAt).toISOString()}>{responseTimeFormat.format(finishedAt)}</time>}
    <Tooltip content={status === 'idle' ? 'Copy' : label} feedback={status !== 'idle'} onDismiss={() => setStatus('idle')}>
      <IconButton className={styles.responseCopy} size="sm" variant="ghost" label={label} type="button"
        onClick={async () => {
          try { await navigator.clipboard.writeText(text); setStatus('copied') }
          catch { setStatus('error') }
        }}>
        {status === 'copied' ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
      </IconButton>
    </Tooltip>
    {onBranch && <Tooltip content="Branch">
      <IconButton className={styles.responseCopy} size="sm" variant="ghost" label="Branch in new chat" type="button" disabled={branching}
        onClick={async () => { setBranching(true); try { await onBranch() } finally { setBranching(false) } }}>
        <GitBranch size={16} aria-hidden="true" />
      </IconButton>
    </Tooltip>}
  </div>
}
function AssistantBody({ message, compact }: { message: ChatMessage; compact: boolean }) {
  return <div className={styles.responseBody} data-response-body><DiagramGallery>
    <Markdown content={message.text} size="md" variant={compact ? 'compact' : 'default'}
      className={`${compactMarkdown.prose} ${compactMarkdown.chatBoundary}`}
      codeOptions={{ lineNumbers: true }} showDiagramSource={false} />
    {message.fileDiffs && <FileDiffPreview files={message.fileDiffs} />}
  </DiagramGallery></div>
}

function MockAssistant({ message, demo, compact, lastInTurn }: {
  message: ChatMessage; demo: NonNullable<ChatMessage['demo']>; compact: boolean; lastInTurn: boolean
}) {
  const reviewAt = demo.startedAt + mockTimeline.streaming
  const waitsForApproval = demo.mode !== 'Full access'
  const resumesAt = waitsForApproval ? demo.decidedAt : reviewAt
  const endAt = resumesAt === undefined ? reviewAt : mockRunEndAt(demo)
  const clock = useMockClock(endAt)
  const sinceStart = Math.max(0, clock - demo.startedAt)
  const elapsed = resumesAt === undefined || clock < reviewAt
    ? Math.min(sinceStart, mockTimeline.streaming)
    : mockTimeline.streaming + Math.max(0, clock - Math.max(resumesAt, reviewAt))
  const settled = resumesAt !== undefined && clock >= endAt
  const workDuration = settled ? endAt - demo.startedAt : undefined
  const fraction = Math.max(0, Math.min(1, (elapsed - mockTimeline.streaming) / (mockTimeline.finished - mockTimeline.streaming)))
  const text = streamedIntro.slice(0, Math.ceil(streamedIntro.length * fraction))
  return <>
    {message.activity && <ChatActivity activity={message.activity} activityId={demo.id} elapsed={elapsed} mode={demo.mode} decision={demo.decision} workDuration={workDuration} />}
    {text && <p className={styles.streamed} data-streaming={!settled} aria-live={settled ? undefined : 'off'}>{text}</p>}
    {settled && <AssistantBody message={demo.mode === 'Manual' && demo.decision === 'denied' ? { ...message, fileDiffs: undefined } : message} compact={compact} />}
    {settled && lastInTurn && message.text.trim() && <ResponseCopy text={message.text} finishedAt={endAt} />}
  </>
}

export function ChatMessages({ ref, messages, loading, emptyStateFolderName, onDecision, composerMenuOpen = false, scrollState, approvalState,
  visible = true, tabId, onEditMessage, editingTurnId, editComposer, onBranchMessage }: ChatMessagesProps) {
  const approvalDock = useRef<ChatApprovalHandle>(null)
  const collapseOnScroll = useCallback(() => approvalDock.current?.collapse(), [])
  const streaming = messages.some(message => message.live?.status === 'running' || (message.demo && mockRunEndAt(message.demo) > Date.now()))
  const { scrollArea, content, following, atLatest, jumpToLatest, pauseFollow } = useChatFollowScroll(messages.length > 0, scrollState, collapseOnScroll, visible, streaming, messages, !!editComposer)
  useImperativeHandle(ref, () => ({ pauseFollow }))
  useLayoutEffect(() => {
    if (!visible || !editingTurnId) return
    const area = scrollArea.current
    const form = area?.querySelector('textarea[aria-label="Edit message"]')?.closest('form')
    if (!area || !form) return
    const bounds = area.getBoundingClientRect(), field = form.getBoundingClientRect()
    // Keep the editor accessible when replacing a small bubble with a taller form.
    if (field.top < bounds.top + 8) area.scrollTop += field.top - bounds.top - 8
    else if (field.bottom > bounds.bottom - 8 && field.height < bounds.height - 16) area.scrollTop += field.bottom - bounds.bottom + 8
  }, [editingTurnId, visible, scrollArea])

  const compact = emptyStateFolderName !== undefined
  const openDiff = useContext(ChatDiffTabHost)
  const revealFolder = useContext(ChatFolderRevealHost)
  const pending = messages.find(message => message.activity && message.demo && message.demo.mode !== 'Full access' && !message.demo.decision)
  const [clock, setClock] = useState(Date.now)
  const reviewAt = pending?.demo ? pending.demo.startedAt + mockTimeline.streaming : null
  useEffect(() => {
    if (reviewAt === null) return
    const timer = window.setTimeout(() => setClock(Date.now()), Math.max(0, reviewAt - Date.now()))
    return () => window.clearTimeout(timer)
  }, [reviewAt])
  const mountedAt = useRef(Date.now())
  const wasVisible = useRef(visible)
  const restoringReview = reviewAt !== null && (reviewAt <= mountedAt.current || !wasVisible.current)
  useLayoutEffect(() => { wasVisible.current = visible; return () => { wasVisible.current = false } }, [visible])
  const activeReview = visible && reviewAt !== null && Math.max(clock, Date.now()) >= reviewAt ? pending : undefined
  const reviewId = activeReview?.demo?.id
  if (approvalState && reviewId && approvalState.requestId !== reviewId) {
    approvalState.requestId = reviewId
    approvalState.presentation = { seen: false, open: false }
  }
  const reviewFiles = activeReview?.activity?.changes.flatMap<ApprovalChange>(({ result, label }) => {
    if (!activeReview.demo || !requiresMockApproval(result, activeReview.demo.mode)) return []
    if (result.kind === 'delete') return [{ kind: 'delete', path: result.path, folder: result.folder, onInspect: result.folder && revealFolder ? () => revealFolder(result.path) : undefined }]
    return [{ kind: result.file.status === 'added' ? 'create' : 'edit', path: result.file.filename, onInspect: openDiff ? () => openDiff('proposal:' + activeReview.demo!.id + ':' + label, result.file, true) : undefined }]
  }) ?? []

  function navigateFragment(event: MouseEvent<HTMLElement>) {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return
    if (!(event.target instanceof Element)) return
    const link = event.target.closest<HTMLAnchorElement>('a[href^="#"]')
    if (!link) return
    const fragment = link.getAttribute('href')?.slice(1)
    if (!fragment) return

    const area = event.currentTarget
    const target = document.getElementById(fragment)
    if (!target || !area.contains(target)) return

    event.preventDefault()
    if (!target.hasAttribute('tabindex') && target.tabIndex < 0) {
      target.tabIndex = -1
    }
    target.focus({ preventScroll: true })
    const offset = target.getBoundingClientRect().top - area.getBoundingClientRect().top
    area.scrollTop += offset - 16
  }

  function positionRevertOverlay(article: HTMLElement) {
    const paragraph = article.querySelector('p')
    if (!paragraph) return
    const lineHeight = parseFloat(getComputedStyle(paragraph).lineHeight)
    article.dataset.multiline = String(paragraph.getBoundingClientRect().height > lineHeight * 1.5)
  }

  return (
    <div className={styles.viewport} data-chat-tab-content={tabId}>
    <section ref={scrollArea} className={styles.scrollArea} data-workspace-edge-fade data-chat-following={following} aria-label={visible ? "Conversation" : undefined} onClick={navigateFragment}>
      {loading ? <div aria-busy="true" /> : messages.length === 0 ? (
        emptyStateFolderName !== undefined ? (
          <div className={styles.editorEmpty}>
            <span className={styles.wordmark} role="img" aria-label="TideCode"
              style={{ maskImage: `url("${import.meta.env.BASE_URL}assets/tidecode-word.svg")` }} />
            <div className={styles.editorEmptyCopy}>
              <h2>Start a conversation in {emptyStateFolderName}</h2>
              <p>Send a message to begin chatting</p>
            </div>
          </div>
        ) : <div className={styles.empty}>
          <div className={styles.mark} aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="m8 6-6 6 6 6m8-12 6 6-6 6M14 4l-4 16" /></svg>
          </div>
          <h1>What are we building?</h1>
          <p>Start a conversation with your coding agent.</p>
        </div>
      ) : (
        <div ref={content} className={styles.messages} role="log" aria-label={visible ? "Messages" : undefined}>
          {messages.map((message, index) => {
            const lastInTurn = message.role === 'assistant' && messages[index + 1]?.role !== 'assistant'
            const editing = visible && !!editComposer && message.role === 'user' && !!message.turnId && message.turnId === editingTurnId
            const edit = message.role === 'user' && !editing && visible && message.turnId && onEditMessage
              ? () => onEditMessage(message) : undefined
            return (
            <article
              className={message.role === 'user' ? (editing ? styles.inlineEditor : styles.userMessage) : styles.assistantMessage + ' ' + compactMarkdown.container}
              data-turn-id={message.turnId}
              data-editable={edit ? 'true' : undefined}
              onPointerEnter={edit ? event => positionRevertOverlay(event.currentTarget) : undefined}
              onFocusCapture={edit ? event => positionRevertOverlay(event.currentTarget) : undefined}
              onClick={edit ? event => {
                if (!event.defaultPrevented && event.button === 0 && !window.getSelection()?.toString()) edit()
              } : undefined}
              aria-label={message.role === 'user' ? 'You' : 'Assistant'}
              key={message.demo?.id ?? (message.turnId ? message.role + ':' + message.turnId : index)}
            >
              {message.role === 'assistant' ? (
                message.demo ? <MockAssistant message={message} demo={message.demo} compact={compact} lastInTurn={lastInTurn} /> :
                  <>
                    {message.live && <LiveChatActivity {...message.live} running={message.live.status === 'running'} hasText={!!message.text} />}
                    {message.text && <AssistantBody message={message} compact={compact} />}
                    {message.live?.status === 'error' && <p role="alert">{message.live.error}</p>}
                    {message.live?.status === 'cancelled' && <p role="status">Stopped</p>}
                    {lastInTurn && message.live?.status !== 'running' && message.text.trim() && <ResponseCopy text={message.text} finishedAt={message.live?.finishedAt}
                      onBranch={onBranchMessage && message.live?.status === 'completed' ? () => onBranchMessage(message.live!.id) : undefined} />}
                  </>
              ) : (
                editing ? editComposer :
                  <ChatUserMessage text={message.text} draft={message.draft}
                    onEdit={edit} />
              )}
            </article>
          )})}
        </div>
      )}
    </section>
    {activeReview?.demo ? <ChatApprovalDock ref={approvalDock} key={activeReview.demo.id} changes={reviewFiles} composerMenuOpen={composerMenuOpen} presentation={approvalState?.presentation} initialOpen={restoringReview}
      onDecision={decision => onDecision(activeReview.demo!.id, decision)} /> :
    visible && !following && !atLatest && messages.length > 0 && <Button size="sm" variant="secondary" className={styles.jump} onClick={jumpToLatest}>
      <ArrowDown size={14} aria-hidden="true" /> Jump to latest
    </Button>}
    </div>
  )
}

import { useContext, useEffect, useState, type MouseEvent } from 'react'
import { ArrowDown } from 'lucide-react'
import { DiagramGallery } from '../ui/components/diagram/DiagramGallery'
import { Button } from '../ui/components/button/Button'
import { FileDiffPreview, type PreviewFileDiff } from './FileDiffPreview'
import { ChatDiffTabHost, ChatFolderRevealHost } from './ChatDiffTab'
import { Markdown } from '../ui/components/markdown/Markdown'
import { ChatActivity, mockTimeline, requiresMockApproval, useMockClock, type MockActivity } from './ChatActivity'
import { ChatApprovalDock, type ApprovalChange, type ApprovalDecision, type ApprovalMode } from './ChatApproval'
import { useChatFollowScroll } from './useChatFollowScroll'
import styles from './ChatMessages.module.css'

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  fileDiffs?: PreviewFileDiff[]
  activity?: MockActivity
  demo?: { id: string; startedAt: number; mode: ApprovalMode; decision?: ApprovalDecision; decidedAt?: number }
}

interface ChatMessagesProps {
  messages: ChatMessage[]
  emptyStateFolderName?: string
  onDecision: (id: string, decision: ApprovalDecision) => void
}

const streamedIntro = [
  'I reviewed the sample workspace and found that the action bar already has a full-width setting. The proposed change adds a selection-only option alongside it, so the two behaviors can be reviewed independently.',
  'The activity above shows the sample read and search results and records the outcome of any requested changes.',
  'This is a mock conversation. No project files were read, changed, or deleted.',
].join('\n\n')

function AssistantBody({ message, compact }: { message: ChatMessage; compact: boolean }) {
  return <DiagramGallery>
    <Markdown content={message.text} size="md" variant={compact ? 'compact' : 'default'}
      className={styles.chatProse}
      codeOptions={{ lineNumbers: true }} showDiagramSource={false} />
    {message.fileDiffs && <FileDiffPreview files={message.fileDiffs} />}
  </DiagramGallery>
}

function MockAssistant({ message, demo, compact }: {
  message: ChatMessage; demo: NonNullable<ChatMessage['demo']>; compact: boolean
}) {
  const reviewAt = demo.startedAt + mockTimeline.streaming
  const waitsForApproval = demo.mode !== 'Full access'
  const resumesAt = waitsForApproval ? demo.decidedAt : reviewAt
  const tailDuration = mockTimeline.finished - mockTimeline.streaming
  const endAt = resumesAt === undefined ? reviewAt : Math.max(resumesAt, reviewAt) + tailDuration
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
  </>
}

export function ChatMessages({ messages, emptyStateFolderName, onDecision }: ChatMessagesProps) {
  const { scrollArea, content, following, jumpToLatest } = useChatFollowScroll(messages.length > 0)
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
  const activeReview = reviewAt !== null && clock >= reviewAt ? pending : undefined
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

  return (
    <div className={styles.viewport}>
    <section ref={scrollArea} className={styles.scrollArea} data-workspace-edge-fade aria-label="Conversation" onClick={navigateFragment}>
      {messages.length === 0 ? (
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
        <div ref={content} className={styles.messages} role="log" aria-label="Messages">
          {messages.map((message, index) => (
            <article
              className={message.role === 'user' ? styles.userMessage : styles.assistantMessage}
              aria-label={message.role === 'user' ? 'You' : 'Assistant'}
              key={message.demo?.id ?? index}
            >
              {message.role === 'assistant' ? (
                message.demo ? <MockAssistant message={message} demo={message.demo} compact={compact} /> :
                  <AssistantBody message={message} compact={compact} />
              ) : (
                <p>{message.text}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
    {activeReview?.demo ? <ChatApprovalDock key={activeReview.demo.id} changes={reviewFiles}
      onDecision={decision => onDecision(activeReview.demo!.id, decision)} /> :
    !following && messages.length > 0 && <Button size="sm" variant="secondary" className={styles.jump} onClick={jumpToLatest}>
      <ArrowDown size={14} aria-hidden="true" /> Jump to latest
    </Button>}
    </div>
  )
}

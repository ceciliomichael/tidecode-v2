import { useEffect, useRef, type MouseEvent } from 'react'
import { DiagramGallery } from '../ui/components/diagram/DiagramGallery'
import { FileDiffPreview, type PreviewFileDiff } from './FileDiffPreview'
import { Markdown } from '../ui/components/markdown/Markdown'
import styles from './ChatMessages.module.css'

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
  fileDiffs?: PreviewFileDiff[]
}

interface ChatMessagesProps {
  messages: ChatMessage[]
  emptyStateFolderName?: string
}

export function ChatMessages({ messages, emptyStateFolderName }: ChatMessagesProps) {
  const scrollArea = useRef<HTMLElement>(null)

  useEffect(() => {
    const area = scrollArea.current
    if (area) area.scrollTop = area.scrollHeight
  }, [messages])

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
        <div className={styles.messages} role="log" aria-label="Messages">
          {messages.map((message, index) => (
            <article
              className={message.role === 'user' ? styles.userMessage : styles.assistantMessage}
              aria-label={message.role === 'user' ? 'You' : 'Assistant'}
              key={index}
            >
              {message.role === 'assistant' ? (
                <DiagramGallery>
                  <Markdown content={message.text} size="lg" codeOptions={{ lineNumbers: true }} showDiagramSource={false} />
                  {message.fileDiffs && <FileDiffPreview files={message.fileDiffs} />}
                </DiagramGallery>
              ) : (
                <p>{message.text}</p>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}

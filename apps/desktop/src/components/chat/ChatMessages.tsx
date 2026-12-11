import { useEffect, useRef } from 'react'
import styles from './ChatMessages.module.css'

export interface ChatMessage {
  role: 'user' | 'assistant'
  text: string
}

interface ChatMessagesProps {
  messages: ChatMessage[]
}

export function ChatMessages({ messages }: ChatMessagesProps) {
  const end = useRef<HTMLDivElement>(null)

  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' })
  }, [messages])

  return (
    <section className={styles.scrollArea} aria-label="Conversation">
      {messages.length === 0 ? (
        <div className={styles.empty}>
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
              <p>{message.text}</p>
            </article>
          ))}
          <div ref={end} />
        </div>
      )}
    </section>
  )
}

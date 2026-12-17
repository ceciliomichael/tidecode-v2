import { useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type Ref } from 'react'
import { IconButton } from '../ui/components/button/Button'
import { Textarea } from '../ui/components/input/Input'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import styles from './ChatComposer.module.css'

export interface ChatComposerHandle {
  hasDraft: boolean
}

interface ChatComposerProps {
  ref?: Ref<ChatComposerHandle>
  onSend: (text: string) => void
  sendOnEnter: boolean
}

export function ChatComposer({ ref, onSend, sendOnEnter }: ChatComposerProps) {
  const [text, setText] = useState('')
  const textarea = useRef<HTMLTextAreaElement>(null)
  const canSend = text.trim().length > 0
  useImperativeHandle(ref, () => ({ hasDraft: canSend }), [canSend])

  useLayoutEffect(() => {
    const field = textarea.current
    if (!field) return
    function resize() {
      if (!field) return
      field.style.height = 'auto'
      field.style.height = field.scrollHeight + 'px'
    }

    resize()
    let width = field.clientWidth
    const observer = new ResizeObserver(() => {
      if (field.clientWidth === width) return
      width = field.clientWidth
      resize()
    })
    observer.observe(field)
    return () => observer.disconnect()
  }, [text])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!canSend) return
    onSend(text.trim())
    setText('')
    textarea.current?.focus()
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.altKey && !event.nativeEvent.isComposing &&
        (sendOnEnter ? !event.ctrlKey && !event.metaKey : event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      event.currentTarget.form?.requestSubmit()
    }
  }

  return (
    <form className={styles.composer} onSubmit={submit}>
      <Textarea
        ref={textarea}
        className={styles.prompt}
        variant="ghost"
        rows={1}
        aria-label="Message"
        placeholder="Type a message..."
        value={text}
        onValueChange={setText}
        onKeyDown={handleKeyDown}
      />
      <div className={styles.toolbar}>
        <Tooltip content="Send message">
          <IconButton
            shape="circle"
            size="md"
            variant="primary"
            type="submit"
            label="Send message"
            disabled={!canSend}
          >
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 16V4m-5 5 5-5 5 5" /></svg>
          </IconButton>
        </Tooltip>
      </div>
    </form>
  )
}

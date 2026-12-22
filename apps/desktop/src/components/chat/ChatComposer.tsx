import { useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type Ref } from 'react'
import { Paperclip } from 'lucide-react'
import { IconButton } from '../ui/components/button/Button'
import { Textarea } from '../ui/components/input/Input'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import { Select } from '../ui/components/select/Select'
import { approvalModes, type ApprovalMode } from './ChatApproval'
import styles from './ChatComposer.module.css'

export interface ChatComposerHandle {
  hasDraft: boolean
}

interface ChatComposerProps {
  ref?: Ref<ChatComposerHandle>
  onSend: (text: string) => void
  sendOnEnter: boolean
  approvalMode: ApprovalMode
  onApprovalMode: (mode: ApprovalMode) => void
}

const approvalOptions = approvalModes.map(mode => ({ label: mode, value: mode }))

export function ChatComposer({ ref, onSend, sendOnEnter, approvalMode, onApprovalMode }: ChatComposerProps) {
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
        <div className={styles.leftControls}>
          <span className={styles.paperclip} aria-hidden="true"><Paperclip size={14} /></span>
          <Select size="sm" variant="ghost" className={styles.approvalMode} label="Approval mode" value={approvalMode}
            options={approvalOptions}
            onValueChange={value => { const mode = approvalModes.find(item => item === value); if (mode) onApprovalMode(mode) }} />
        </div>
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

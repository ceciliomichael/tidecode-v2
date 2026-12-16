import { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { Shield, Terminal } from 'lucide-react'
import { Dropdown } from '../ui/components/dropdown/Dropdown'
import { IconButton } from '../ui/components/button/Button'
import { Textarea } from '../ui/components/input/Input'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import styles from './ChatComposer.module.css'
import { GitBranchSelector } from './GitBranchSelector'

interface ChatComposerProps {
  onSend: (text: string) => void
  sendOnEnter: boolean
}

export function ChatComposer({ onSend, sendOnEnter }: ChatComposerProps) {
  const [text, setText] = useState('')
  const [terminalMode, setTerminalMode] = useState('sandbox')
  const textarea = useRef<HTMLTextAreaElement>(null)
  const canSend = text.trim().length > 0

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
    <div className={styles.composerSurface}>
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
    <div className={styles.runtimeFooter}>
      <div className={styles.terminalSelector}>
        <Dropdown label="Terminal execution mode (UI only)" variant="ghost" size="sm" className={styles.runtimeTrigger}
          value={terminalMode} onValueChange={setTerminalMode}
          leadingIcon={terminalMode === 'sandbox' ? <Shield size={14} /> : <Terminal size={14} />}
          options={[{ value: 'sandbox', label: 'Sandbox', icon: <Shield size={14} /> }, { value: 'full', label: 'Full Access', icon: <Terminal size={14} /> }]} />
      </div>
      <GitBranchSelector />
    </div>
    </div>
  )
}

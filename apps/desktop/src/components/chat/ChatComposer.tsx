import { useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type Ref } from 'react'
import { Paperclip } from 'lucide-react'
import { IconButton } from '../ui/components/button/Button'
import { Textarea } from '../ui/components/input/Input'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import { Select, type SelectProps } from '../ui/components/select/Select'
import { approvalModes, type ApprovalMode } from './ChatApproval'
import { mockModelOptions, type MockModelSelection } from './mockModelOptions'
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
  modelSelection: MockModelSelection
  onModelSelection: (selection: MockModelSelection) => void
}

const approvalOptions = approvalModes.map(mode => ({ label: mode, value: mode }))

// Measure all labels at selected weight so the menu stays the same width.
function ComposerSelect({ options, ...props }: SelectProps) {
  const group = useRef<HTMLDivElement>(null)
  const sizer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = sizer.current
    if (!element || !group.current) return
    const update = () => group.current?.style.setProperty('--composer-menu-width', Math.ceil(element.getBoundingClientRect().width) + 'px')
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])
  return (
    <div ref={group} className={styles.selectorGroup}>
      <Select {...props} options={options} size="sm" variant="ghost" className={styles.selector} />
      <div ref={sizer} className={styles.menuSizer} aria-hidden="true">
        {options.map(option => <span key={option.value}>{option.label}</span>)}
      </div>
    </div>
  )
}

export function ChatComposer({ ref, onSend, sendOnEnter, approvalMode, onApprovalMode, modelSelection, onModelSelection }: ChatComposerProps) {
  const [text, setText] = useState('')
  const model = mockModelOptions.find(option => option.value === modelSelection.model) ?? mockModelOptions[0]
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
          <ComposerSelect label="Approval mode" value={approvalMode}
            options={approvalOptions}
            onValueChange={value => { const mode = approvalModes.find(item => item === value); if (mode) onApprovalMode(mode) }} />
          <ComposerSelect label="Model" value={model.value}
            options={mockModelOptions}
            onValueChange={value => {
              const next = mockModelOptions.find(option => option.value === value)
              if (next) onModelSelection({ model: next.value, effort: next.defaultEffort })
            }} />
          {model.efforts.length > 0 && (
            <ComposerSelect label="Reasoning effort" value={modelSelection.effort}
              options={model.efforts.map(effort => ({ value: effort, label: effort }))}
              onValueChange={effort => onModelSelection({ model: model.value, effort })} />
          )}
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

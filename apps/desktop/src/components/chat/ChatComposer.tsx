import { useImperativeHandle, useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent, type Ref } from 'react'
import { Ellipsis, Paperclip } from 'lucide-react'
import { Button, IconButton } from '../ui/components/button/Button'
import { Textarea } from '../ui/components/input/Input'
import { Tooltip } from '../ui/components/tooltip/Tooltip'
import { Popover } from '../ui/components/popover/Popover'
import { Select, type SelectProps } from '../ui/components/select/Select'
import { approvalModes, type ApprovalMode } from './ChatApproval'
import { ContextIndicator } from './ContextIndicator'
import { mockModelOptions, type MockModelSelection } from './mockModelOptions'
import styles from './ChatComposer.module.css'

export interface ChatComposerHandle {
  hasDraft: boolean
}

type ComposerMenu = 'Approval mode' | 'Model' | 'Reasoning effort' | 'Chat settings'

interface ChatComposerProps {
  ref?: Ref<ChatComposerHandle>
  onSend: (text: string) => void
  sendOnEnter: boolean
  approvalMode: ApprovalMode
  onApprovalMode: (mode: ApprovalMode) => void
  modelSelection: MockModelSelection
  onModelSelection: (selection: MockModelSelection) => void
  onMenuOpenChange?: (open: boolean) => void
  draft?: { text: string; onChange: (text: string) => void }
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

export function ChatComposer({ ref, onSend, sendOnEnter, approvalMode, onApprovalMode, modelSelection, onModelSelection, onMenuOpenChange, draft }: ChatComposerProps) {
  const [localText, setLocalText] = useState('')
  const text = draft?.text ?? localText
  const setText = draft?.onChange ?? setLocalText
  const [openMenu, setOpenMenu] = useState<ComposerMenu | null>(null)
  useLayoutEffect(() => { onMenuOpenChange?.(openMenu !== null) }, [openMenu, onMenuOpenChange])
  function menuState(menu: ComposerMenu) {
    return {
      open: openMenu === menu,
      onOpenChange: (open: boolean) => setOpenMenu(current => open ? menu : current === menu ? null : current),
    }
  }
  const model = mockModelOptions.find(option => option.value === modelSelection.model) ?? mockModelOptions[0]
  const labels = [approvalMode, model.label, ...(model.efforts.length ? [modelSelection.effort] : [])]
  const [visibleCount, setVisibleCount] = useState(labels.length)
  const toolbar = useRef<HTMLDivElement>(null)
  const rightControls = useRef<HTMLDivElement>(null)
  const labelSizer = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const node = toolbar.current, right = rightControls.current, sizer = labelSizer.current
    if (!node || !right || !sizer) return
    const update = () => {
      const widths = [...sizer.children].map(child => Math.ceil(child.getBoundingClientRect().width) + 2)
      // Toolbar gap and paperclip, including the adjacent two-pixel gap.
      const available = node.clientWidth - right.getBoundingClientRect().width - 8 - 30
      if (widths.reduce((sum, width) => sum + width, 0) <= available) {
        setVisibleCount(widths.length)
        return
      }
      let used = 26, count = 0 // reserve the compact overflow button and gap
      for (const width of widths) {
        if (used + width > available) break
        used += width
        count++
      }
      setVisibleCount(count)
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(node)
    observer.observe(right)
    observer.observe(sizer)
    return () => observer.disconnect()
  }, [])
  function chooseModel(value: string) {
    const next = mockModelOptions.find(option => option.value === value)
    if (next) onModelSelection({ model: next.value, effort: next.defaultEffort })
  }
  useLayoutEffect(() => {
    setOpenMenu(current => {
      if ((current === 'Approval mode' && visibleCount < 1) ||
          (current === 'Model' && visibleCount < 2) ||
          (current === 'Reasoning effort' && (visibleCount < 3 || !model.efforts.length)) ||
          (current === 'Chat settings' && visibleCount >= labels.length)) return null
      return current
    })
  }, [visibleCount, labels.length, model.efforts.length])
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
      <div ref={toolbar} className={styles.toolbar}>
        <div className={styles.leftControls}>
          <span className={styles.paperclip} aria-hidden="true"><Paperclip size={14} /></span>
          {visibleCount >= 1 && <ComposerSelect label="Approval mode" {...menuState('Approval mode')} value={approvalMode}
            options={approvalOptions}
            onValueChange={value => { const mode = approvalModes.find(item => item === value); if (mode) onApprovalMode(mode) }} />}
          {visibleCount >= 2 && <ComposerSelect label="Model" {...menuState('Model')} value={model.value}
            options={mockModelOptions}
            onValueChange={chooseModel} />}
          {visibleCount >= 3 && model.efforts.length > 0 && (
            <ComposerSelect label="Reasoning effort" {...menuState('Reasoning effort')} value={modelSelection.effort}
              options={model.efforts.map(effort => ({ value: effort, label: effort }))}
              onValueChange={effort => onModelSelection({ model: model.value, effort })} />
          )}
          {visibleCount < labels.length && (
            <Popover label="Chat settings" {...menuState('Chat settings')} iconOnly triggerContent={<Ellipsis size={16} />} triggerProps={{ size: 'sm', variant: 'ghost' }}
              side="top" align="start" panelWidth={180} className={styles.settingsPopover}>
              <div className={styles.settingsGroups}>
                {visibleCount < 2 && <section aria-label="Model options">
                  <h3>Model</h3>
                  {mockModelOptions.map(option => <Button key={option.value} variant="ghost" size="sm" align="start" aria-pressed={model.value === option.value}
                    className={styles.settingOption} onClick={() => chooseModel(option.value)}>{option.label}</Button>)}
                </section>}
                {visibleCount < 3 && model.efforts.length > 0 && <section aria-label="Reasoning options">
                  <h3>Reasoning</h3>
                  {model.efforts.map(effort => <Button key={effort} variant="ghost" size="sm" align="start" aria-pressed={modelSelection.effort === effort}
                    className={styles.settingOption} onClick={() => onModelSelection({ model: model.value, effort })}>{effort}</Button>)}
                </section>}
                {visibleCount < 1 && <section aria-label="Approval options">
                  <h3>Approval mode</h3>
                  {approvalModes.map(mode => <Button key={mode} variant="ghost" size="sm" align="start" aria-pressed={approvalMode === mode}
                    className={styles.settingOption} onClick={() => onApprovalMode(mode)}>{mode}</Button>)}
                </section>}
              </div>
            </Popover>
          )}
          <div ref={labelSizer} className={styles.toolbarSizer} aria-hidden="true">{labels.map((label, index) => <span key={index}>{label}</span>)}</div>
        </div>
        <div ref={rightControls} className={styles.rightControls}>
          {/* Illustrative sample until real model context accounting is connected. */}
          <ContextIndicator usedTokens={30720} maxTokens={128000} />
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
      </div>
    </form>
  )
}

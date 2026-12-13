import { useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react'
import { Button } from '../ui/components/button/Button'
import { Input } from '../ui/components/input/Input'
import styles from './ChatHeader.module.css'

interface InlineEditableTitleProps {
  value: string
  onSave: (title: string) => void
}

export function InlineEditableTitle({ value, onSave }: InlineEditableTitleProps) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(value)
  const inputRef = useRef<HTMLInputElement>(null)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const finishing = useRef(false)
  const restoreFocus = useRef(false)

  useLayoutEffect(() => {
    if (editing) {
      const input = inputRef.current
      input?.focus()
      if (input) input.setSelectionRange(input.value.length, input.value.length)
    } else if (restoreFocus.current) {
      restoreFocus.current = false
      buttonRef.current?.focus()
    }
  }, [editing])

  function startEditing() {
    finishing.current = false
    setDraft(value)
    setEditing(true)
  }

  function finish(save: boolean, focus: boolean, nextValue: string) {
    if (finishing.current) return
    finishing.current = true
    restoreFocus.current = focus
    const title = nextValue.trim()
    if (save && title && title !== value) {
      onSave(title)
    }
    setEditing(false)
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return
    if (event.key === 'Enter' || event.key === 'Escape') {
      event.preventDefault()
      finish(event.key === 'Enter', true, event.currentTarget.value)
    }
  }

  if (editing) {
    return (
      <Input
        ref={inputRef}
        variant="ghost"
        className={styles.titleInput}
        aria-label="Thread title"
        value={draft}
        onValueChange={setDraft}
        onBlur={(event) => finish(true, false, event.currentTarget.value)}
        onKeyDown={handleKeyDown}
      />
    )
  }

  return (
    <Button
      ref={buttonRef}
      variant="ghost"
      align="start"
      className={styles.titleButton}
      aria-label="Rename thread"
      onClick={startEditing}
    >
      <span className={styles.titleLabel}>{value}</span>
    </Button>
  )
}

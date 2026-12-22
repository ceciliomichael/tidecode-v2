import { Fragment, memo } from 'react'
import { Undo2 } from 'lucide-react'
import type { ComposerDraft } from '../../shared/composerMentions'
import { IconButton } from '../ui/components/button/Button'
import styles from './ChatMessages.module.css'
import highlight from './MentionHighlights.module.css'

interface Props {
  text: string
  draft?: ComposerDraft
  onEdit?: () => void
}

/** Match the composer's translucent mark over the actual text. The overlay
 * preserves native text selection and contributes no size or wrap changes. */
const MentionText = memo(function MentionText({ draft }: { draft: ComposerDraft }) {
  const segments = []
  let cursor = 0
  for (const mention of draft.mentions) {
    if (mention.start < cursor || mention.end > draft.text.length ||
      draft.text.slice(mention.start, mention.end) !== mention.label) continue
    segments.push({ before: draft.text.slice(cursor, mention.start), mention })
    cursor = mention.end
  }
  const tail = draft.text.slice(cursor)
  return <div className={styles.userText}>
    <p data-message-body>{segments.map(({ before, mention }) => <Fragment key={mention.start}>
      {before}<span title={(mention.kind === 'directory' ? 'Folder: ' : 'File: ') + mention.path}>{mention.label}</span>
    </Fragment>)}{tail}</p>
    <p aria-hidden="true" className={styles.userMentionOverlay}>{segments.map(({ before, mention }) => <Fragment key={mention.start}>
      {before}<mark className={highlight.mark} data-kind={mention.kind}>{mention.label}</mark>
    </Fragment>)}{tail}</p>
  </div>
})

export function ChatUserMessage({ text, draft, onEdit }: Props) {
  return <div className={styles.userSurface}>
    {draft?.mentions.length ? <MentionText draft={draft} /> : <p data-message-body>{draft?.text ?? text}</p>}
    {onEdit && <div className={styles.revertFade}>
      <div className={styles.revertButtonSurface}>
        <IconButton variant="ghost" size="sm" label="Revert and edit this message" title="Revert and edit this message"
          className={styles.revertButton} onClick={event => { event.stopPropagation(); onEdit() }}>
          <Undo2 size={13} aria-hidden="true" />
        </IconButton>
      </div>
    </div>}
  </div>
}

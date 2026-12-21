import { useId, useState } from 'react'
import { GitBranch, GitCommitHorizontal, GitPullRequest, Upload } from 'lucide-react'
import { Button } from '../ui/components/button/Button'
import { Dialog } from '../ui/components/dialog/Dialog'
import { Input, Textarea } from '../ui/components/input/Input'
import type { GitCommitStep } from '../../shared/projectGit'
import styles from './CommitDialog.module.css'

const nextSteps = [
  { id: 'commit', label: 'Commit', Icon: GitCommitHorizontal },
  { id: 'push', label: 'Commit and push', Icon: Upload },
  { id: 'pull-request', label: 'Commit, push, and open pull request', Icon: GitPullRequest },
] as const

interface Props {
  fileCount: number
  canPush: boolean
  canOpenPullRequest: boolean
  busy: boolean
  notice: string
  message: string
  onClose: () => void
  onCommit: (step: GitCommitStep, message: string, branch: string) => void
}

export function CommitDialog({ fileCount, message, canPush, canOpenPullRequest, busy, notice, onClose, onCommit }: Props) {
  const id = useId()
  const [branch, setBranch] = useState('')
  const [draft, setDraft] = useState(message)
  const [step, setStep] = useState<GitCommitStep>('commit')
  const canSubmit = fileCount > 0 && !!draft.trim() && !busy &&
    (step === 'commit' || (canPush && (step !== 'pull-request' || canOpenPullRequest)))
  const submit = nextSteps.find(option => option.id === step)!.label
  return <Dialog open onOpenChange={open => { if (!open) onClose() }} size="lg" title="Commit your changes">
    <form className={styles.form} onSubmit={event => {
      event.preventDefault()
      if (canSubmit) onCommit(step, draft, branch.trim())
    }}>
      <div className={styles.branchRow}>
        <label htmlFor={id + '-branch'}>Branch override</label>
        <div>
          <Input id={id + '-branch'} variant="outline" className={styles.commitField} leadingIcon={<GitBranch size={14} />}
            value={branch} onValueChange={setBranch} placeholder="Optional branch name" aria-describedby={id + '-branch-help'} />
          <p id={id + '-branch-help'}>Leave blank to use the current branch, or name a new branch to create before committing.</p>
        </div>
      </div>
      <div className={styles.summary}>
        <strong>Changes</strong>
        <span>{fileCount} {fileCount === 1 ? 'staged file' : 'staged files'}</span>
      </div>
      <div className={styles.messageRow}>
        <label htmlFor={id + '-message'}>Commit message</label>
        <Textarea id={id + '-message'} variant="outline" className={styles.commitField} rows={3} value={draft} onValueChange={setDraft}
          placeholder="Enter a commit message" />
      </div>
      <fieldset className={styles.steps}>
        <legend>Next steps</legend>
        <div className={styles.options}>
          {nextSteps.map(({ id: option, label, Icon }) => <label key={option} className={styles.option}>
            <input type="radio" name={id + '-step'} checked={step === option} disabled={busy ||
              (option !== 'commit' && (!canPush || (option === 'pull-request' && !canOpenPullRequest)))} onChange={() => setStep(option)} />
            <Icon size={16} aria-hidden="true" /> {label}
          </label>)}
        </div>
      </fieldset>
      {notice && <p role="status">{notice}</p>}
      <Button type="submit" variant="primary" className={styles.submit} disabled={!canSubmit}>{submit}</Button>
    </form>
  </Dialog>
}

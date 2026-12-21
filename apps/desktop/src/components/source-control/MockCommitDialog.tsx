import { useId, useState } from 'react'
import { GitBranch, GitCommitHorizontal, GitPullRequest, Upload } from 'lucide-react'
import { Button } from '../ui/components/button/Button'
import { Dialog } from '../ui/components/dialog/Dialog'
import { Input, Textarea } from '../ui/components/input/Input'
import { countSampleChanges, type MockFile } from './mockSourceControl'
import styles from './MockCommitDialog.module.css'

const nextSteps = [
  { id: 'commit', label: 'Commit', Icon: GitCommitHorizontal },
  { id: 'push', label: 'Commit and push', Icon: Upload },
  { id: 'pull-request', label: 'Commit and create a pull request', Icon: GitPullRequest },
] as const

export type CommitStep = typeof nextSteps[number]['id']

interface Props {
  files: MockFile[]
  message: string
  onClose: () => void
  onCommit: (step: CommitStep, message: string, branch: string) => void
}

export function MockCommitDialog({ files, message, onClose, onCommit }: Props) {
  const id = useId()
  const [branch, setBranch] = useState('')
  const [draft, setDraft] = useState(message)
  const [step, setStep] = useState<CommitStep>('commit')
  const { added, removed } = countSampleChanges(files)
  const submit = nextSteps.find(option => option.id === step)!.label
  return <Dialog open onOpenChange={open => { if (!open) onClose() }} size="lg" title="Commit your changes">
    <form className={styles.form} onSubmit={event => {
      event.preventDefault()
      if (files.length) onCommit(step, draft, branch.trim())
    }}>
      <div className={styles.branchRow}>
        <label htmlFor={id + '-branch'}>Branch override</label>
        <div>
          <Input id={id + '-branch'} variant="outline" className={styles.commitField} leadingIcon={<GitBranch size={14} />}
            value={branch} onValueChange={setBranch} placeholder="Optional branch name" aria-describedby={id + '-branch-help'} />
          <p id={id + '-branch-help'}>Preview a different branch. No Git branches or remotes will be changed.</p>
        </div>
      </div>
      <div className={styles.summary}>
        <strong>Changes</strong>
        <span>{files.length} {files.length === 1 ? 'file' : 'files'}{files.length > 0 && <>
          <span className={styles.added}>+{added}</span><span className={styles.removed}>−{removed}</span>
        </>}</span>
      </div>
      <div className={styles.messageRow}>
        <label htmlFor={id + '-message'}>Commit message</label>
        <Textarea id={id + '-message'} variant="outline" className={styles.commitField} rows={3} value={draft} onValueChange={setDraft}
          placeholder="Leave blank to use a sample commit message." />
      </div>
      <fieldset className={styles.steps}>
        <legend>Next steps</legend>
        <div className={styles.options}>
          {nextSteps.map(({ id: option, label, Icon }) => <label key={option} className={styles.option}>
            <input type="radio" name={id + '-step'} checked={step === option} onChange={() => setStep(option)} />
            <Icon size={16} aria-hidden="true" /> {label}
          </label>)}
        </div>
      </fieldset>
      <Button type="submit" variant="primary" className={styles.submit} disabled={!files.length}>{submit}</Button>
    </form>
  </Dialog>
}

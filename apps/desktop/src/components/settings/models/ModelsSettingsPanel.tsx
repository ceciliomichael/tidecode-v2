import { formatReasoningEffort, type AiModel } from '../../../shared/ai'
import sidebarStyles from '../../sidebar/ChatSidebar.module.css'
import { memo, useState } from 'react'
import { Search } from 'lucide-react'
import { Button } from '../../ui/components/button/Button'
import { Checkbox } from '../../ui/components/checkbox/Checkbox'
import { Input } from '../../ui/components/input/Input'
import type { SettingsPageProps } from '../general/GeneralSettingsPanel'
import { SettingsPanel, SettingsRow, SettingsSection } from '../shared/SettingsPanel'
import styles from './ModelsSettingsPanel.module.css'

const ModelRow = memo(function ModelRow({ model, disabled, onChange }: { model: AiModel; disabled: boolean; onChange: (id: string, enabled: boolean) => Promise<void> }) {
  return <SettingsRow title={model.name} description={[model.id, model.efforts.map(formatReasoningEffort).join(', ')].filter(Boolean).join(' · ')}>
    <Checkbox label="Show in picker" aria-label={`Show ${model.name} in picker`} checked={model.enabled} disabled={disabled} onCheckedChange={checked => void onChange(model.id, checked)} />
  </SettingsRow>
})

export function ModelsSettingsPanel({ ai }: SettingsPageProps) {
  const [query, setQuery] = useState('')
  const needle = query.trim().toLowerCase()
  const filtered = ai.state.models.filter(model => `${model.name} ${model.id}`.toLowerCase().includes(needle))
  const active = ai.state.profiles.find(p => p.id === ai.state.activeId)
  return <SettingsPanel>
    <div className={styles.toolbar}>
      <Input variant="outline" className={sidebarStyles.search} type="text" placeholder="Search models" aria-label="Search models" leadingIcon={<Search size={16} />} value={query} onValueChange={setQuery} />
      <span>{ai.state.models.filter(model => model.enabled).length} selected</span>
    </div>
    {active?.planEnabled ? <SettingsSection title="ChatGPT">
      {filtered.map(model => <ModelRow key={model.id} model={model} disabled={ai.busy} onChange={ai.setModelEnabled} />)}
      {!filtered.length && <SettingsRow title={ai.state.models.length ? 'No matching models' : 'No models loaded'} description={ai.state.models.length ? 'Try a different search.' : 'The account catalog is not available yet.'}>{!ai.state.models.length && !ai.busy ? <Button variant="outline" size="sm" onClick={() => void ai.refresh()}>Retry</Button> : null}</SettingsRow>}
    </SettingsSection> : <SettingsSection title="Available models"><SettingsRow title="No connected providers" description="Connect your ChatGPT account in Providers to find available models.">{null}</SettingsRow></SettingsSection>}
    {ai.error && <p className={styles.empty} role="alert">{ai.error}</p>}
  </SettingsPanel>
}

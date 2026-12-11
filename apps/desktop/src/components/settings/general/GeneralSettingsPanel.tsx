import type { AppSettings, Appearance, AppLanguage, FollowUpBehavior } from '../../../hooks/useAppSettings'
import { Select } from '../../ui/components/select/Select'
import { Tabs } from '../../ui/components/tabs/Tabs'
import { SettingsPanel, SettingsRow, SettingsSection } from '../shared/SettingsPanel'
import styles from './GeneralSettingsPanel.module.css'

export interface SettingsPageProps {
  settings: AppSettings
  onUpdate: (patch: Partial<AppSettings>) => void
}

const appearances = [{ value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }, { value: 'system', label: 'System' }]
const languages = [{ value: 'en-US', label: 'English (United States)' }, { value: 'en-GB', label: 'English (United Kingdom)' }, { value: 'fil-PH', label: 'Filipino (Philippines)' }]
const followUps = [{ value: 'queue', label: 'Queue' }, { value: 'steer', label: 'Steer' }]
const booleanOptions = [{ value: 'off', label: 'Off' }, { value: 'on', label: 'On' }]

export function GeneralSettingsPanel({ settings, onUpdate }: SettingsPageProps) {
  return (
    <SettingsPanel>
      <SettingsSection title="Appearance">
        <SettingsRow title="Theme" description="Choose the app theme or follow your system appearance automatically.">
          <Tabs selectionOnly selectedStyle="ghost" className={styles.segmented} label="Theme" items={appearances} value={settings.appearance}
            onValueChange={(value) => { if (value) onUpdate({ appearance: value as Appearance }) }} />
        </SettingsRow>
      </SettingsSection>
      <SettingsSection title="Preferences">
        <SettingsRow title="Language" description="Set the interface language used for date and time labels across the app.">
          <Select className={styles.language} label="Language" variant="outline" options={languages} value={settings.language}
            onValueChange={(value) => onUpdate({ language: value as AppLanguage })} />
        </SettingsRow>
        <SettingsRow title="Follow-up behavior" description="Queue waits for the full turn. Steer sends after the next successful tool call, or when the turn ends. This preference will apply when the agent runtime is connected.">
          <Tabs selectionOnly selectedStyle="ghost" className={styles.segmented} label="Follow-up behavior" items={followUps} value={settings.followUpBehavior}
            onValueChange={(value) => { if (value) onUpdate({ followUpBehavior: value as FollowUpBehavior }) }} />
        </SettingsRow>
        <SettingsRow title="Send on Enter" description="Press Enter to send messages. When off, use Ctrl+Enter or Cmd+Enter to send.">
          <Tabs selectionOnly selectedStyle="ghost" className={styles.segmented} label="Send on Enter" items={booleanOptions} value={settings.sendMessageOnEnter ? 'on' : 'off'}
            onValueChange={(value) => { if (value) onUpdate({ sendMessageOnEnter: value === 'on' }) }} />
        </SettingsRow>
      </SettingsSection>
    </SettingsPanel>
  )
}

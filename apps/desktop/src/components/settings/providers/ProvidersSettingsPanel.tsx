import { Dialog } from '../../ui/components/dialog/Dialog'
import type { SettingsPageProps } from '../general/GeneralSettingsPanel'
import { Badge } from '../../ui/components/badge/Badge'
import { Button } from '../../ui/components/button/Button'
import { SettingsPanel, SettingsRow, SettingsSection } from '../shared/SettingsPanel'
import styles from './ProvidersSettingsPanel.module.css'

export function ProvidersSettingsPanel({ ai }: SettingsPageProps) {
  const active = ai.state.profiles.find(p => p.id === ai.state.activeId)
  return <SettingsPanel>
    <SettingsSection title="Connections">
      <SettingsRow title="ChatGPT" description="Use your ChatGPT plan for eligible AI requests in TideCode. Manage usage in ChatGPT.">
        <div className={styles.actions}>
          <Badge>{active?.planEnabled ? 'Connected' : active?.connected ? 'Plan usage off' : 'Not connected'}</Badge>
          <Button size="sm" variant="primary" disabled={ai.busy} onClick={() => void ai.signIn(active && !active.connected ? active.id : undefined)}>{active?.connected ? 'Add account' : 'Continue with ChatGPT'}</Button>
          {ai.signingIn && <Button size="sm" variant="outline" onClick={() => void ai.cancelSignIn()}>Cancel</Button>}
        </div>
      </SettingsRow>
      {ai.state.profiles.map(profile => <SettingsRow key={profile.id} title={profile.email ?? profile.label} description={profile.planEnabled ? 'ChatGPT plan usage enabled' : profile.connected ? 'Plan usage not enabled' : 'Signed out'}>
        <div className={styles.actions}>
          {profile.id === ai.state.activeId ? <Badge>Selected</Badge> : <Button size="sm" disabled={ai.busy} variant="outline" onClick={() => void ai.select(profile.id)}>Select</Button>}
          {!profile.planEnabled && <Button size="sm" disabled={ai.busy} variant="outline" onClick={() => void ai.signIn(profile.id)}>{profile.connected ? 'Enable plan usage' : 'Continue with ChatGPT'}</Button>}
          {profile.connected && <Button size="sm" disabled={ai.busy} variant="ghost" onClick={() => void ai.disconnect(profile.id)}>Disconnect</Button>}
        </div>
      </SettingsRow>)}
      {active?.planEnabled && <SettingsRow title="ChatGPT plan usage" description="View plan allowance and limits for connected apps.">
        <Button size="sm" variant="outline" onClick={() => void ai.manageUsage()}>Manage usage</Button>
      </SettingsRow>}
    </SettingsSection>
    {ai.error && <p role="alert" className={styles.preview}>{ai.error}</p>}
    {ai.signingIn && <p role="status" className={styles.preview}>Complete sign-in and consent in your browser.</p>}
    <Dialog open={ai.welcome} onOpenChange={open => { if (!open) ai.dismissWelcome() }} title="You’re using your ChatGPT plan" description="Eligible AI requests in TideCode use your ChatGPT plan. You can review usage and set limits in ChatGPT settings." actions={<Button size="sm" variant="primary" onClick={ai.dismissWelcome}>Got it</Button>} />
    <p className={styles.preview}>Credentials stay encrypted on this device. Messages you send are processed by OpenAI using your own account and allowance.</p>
  </SettingsPanel>
}

import type { AppSettings } from '../../hooks/useAppSettings'
import { ChatHeader } from '../chat/ChatHeader'
import { settingsPages } from './settingsPages'
import styles from './SettingsScreen.module.css'

export function SettingsScreen({ pageId, settings, onUpdate }: { pageId: string; settings: AppSettings; onUpdate: (patch: Partial<AppSettings>) => void }) {
  const page = settingsPages.find((item) => item.id === pageId) ?? settingsPages[0]
  const Panel = page.panel
  return (
    <>
      <ChatHeader title={page.label} />
      <main className={styles.content} aria-label="Settings content">
        <Panel settings={settings} onUpdate={onUpdate} />
      </main>
    </>
  )
}

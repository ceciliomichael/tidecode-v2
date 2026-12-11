import { GeneralSettingsPanel, type SettingsPageProps } from './general/GeneralSettingsPanel'
import type { ComponentType } from 'react'

interface SettingsPage {
  id: string
  label: string
  description: string
  panel: ComponentType<SettingsPageProps>
}

export const settingsPages: SettingsPage[] = [
  { id: 'general', label: 'General', description: 'Theme, language, and preferences for this client.', panel: GeneralSettingsPanel },
]

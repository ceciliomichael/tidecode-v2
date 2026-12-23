import { ConfigurationsSettingsPanel } from './configurations/ConfigurationsSettingsPanel'
import { ModelsSettingsPanel } from './models/ModelsSettingsPanel'
import { ProvidersSettingsPanel } from './providers/ProvidersSettingsPanel'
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
  { id: 'providers', label: 'Providers', description: 'Connect AI providers and accounts.', panel: ProvidersSettingsPanel },
  { id: 'models', label: 'Models', description: 'Browse available AI models.', panel: ModelsSettingsPanel },
  { id: 'configurations', label: 'Configurations', description: 'Choose models for AI-powered workflows.', panel: ConfigurationsSettingsPanel },
]

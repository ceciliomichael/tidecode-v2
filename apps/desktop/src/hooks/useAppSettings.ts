import { useEffect, useState } from 'react'

export type Appearance = 'light' | 'dark' | 'system'
export type AppLanguage = 'en-US' | 'en-GB' | 'fil-PH'
export type FollowUpBehavior = 'queue' | 'steer'

export interface AppSettings {
  appearance: Appearance
  language: AppLanguage
  followUpBehavior: FollowUpBehavior
  sendMessageOnEnter: boolean
}

const STORAGE_KEY = 'tidecode.app-settings.v1'
const defaults: AppSettings = {
  appearance: 'light',
  language: 'en-US',
  followUpBehavior: 'queue',
  sendMessageOnEnter: true,
}

function loadSettings(): AppSettings {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}')
    return {
      appearance: ['light', 'dark', 'system'].includes(stored?.appearance) ? stored.appearance : defaults.appearance,
      language: ['en-US', 'en-GB', 'fil-PH'].includes(stored?.language) ? stored.language : defaults.language,
      followUpBehavior: ['queue', 'steer'].includes(stored?.followUpBehavior) ? stored.followUpBehavior : defaults.followUpBehavior,
      sendMessageOnEnter: typeof stored?.sendMessageOnEnter === 'boolean' ? stored.sendMessageOnEnter : defaults.sendMessageOnEnter,
    }
  } catch {
    return defaults
  }
}

declare global {
  interface Window {
    tidecodeAppearance?: { setTheme: (theme: 'light' | 'dark') => void }
  }
}

export function useAppSettings() {
  const [settings, setSettings] = useState(loadSettings)

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    function apply() {
      const theme = settings.appearance === 'system' ? (media.matches ? 'dark' : 'light') : settings.appearance
      document.documentElement.dataset.theme = theme
      window.tidecodeAppearance?.setTheme(theme)
    }
    apply()
    media.addEventListener('change', apply)
    return () => media.removeEventListener('change', apply)
  }, [settings.appearance])

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(settings))
    } catch {
      // Settings remain usable for this session if storage is unavailable.
    }
  }, [settings])

  function updateSettings(patch: Partial<AppSettings>) {
    setSettings((previous) => ({ ...previous, ...patch }))
  }

  return { settings, updateSettings }
}

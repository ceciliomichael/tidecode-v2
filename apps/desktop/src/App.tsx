import { useState } from 'react'
import { ChatComposer } from './components/chat/ChatComposer'
import { ChatHeader } from './components/chat/ChatHeader'
import { ChatMessages } from './components/chat/ChatMessages'
import { WorkspaceShell } from './components/layout/WorkspaceShell'
import { ChatSidebar } from './components/sidebar/ChatSidebar'
import { Button } from './components/ui/components/button/Button'
import { SettingsScreen } from './components/settings/SettingsScreen'
import { SettingsSidebar } from './components/settings/SettingsSidebar'
import { useConversations } from './hooks/useConversations'
import { useAppSettings } from './hooks/useAppSettings'
import styles from './App.module.css'

export default function App() {
  const chat = useConversations()
  const { settings, updateSettings } = useAppSettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsPage, setSettingsPage] = useState('general')

  return (
    <WorkspaceShell
      sidebarTitle={settingsOpen ? 'Settings' : 'Chats'}
      onNewChat={settingsOpen ? undefined : chat.newChat}
      sidebar={settingsOpen ? (
        <SettingsSidebar activeId={settingsPage} onSelect={setSettingsPage} onBack={() => setSettingsOpen(false)} />
      ) : (
        <ChatSidebar
          conversations={chat.conversations}
          projects={chat.projects}
          projectId={chat.projectId}
          activeId={chat.active?.id}
          language={settings.language}
          onPin={chat.togglePin}
          onArchive={chat.toggleArchive}
          onSelectProject={chat.setProjectId}
          onSelectChat={chat.selectChat}
          onCreateProject={chat.createProject}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}
    >
      <div className={styles.chatScreen} hidden={settingsOpen}>
        <ChatHeader
          key={chat.active?.id ?? 'new'}
          title={chat.active?.title ?? 'New conversation'}
          onRenameTitle={chat.active ? (title) => chat.renameChat(chat.active!.id, title) : undefined}
        />
        <main className={styles.chat}>
          <ChatMessages messages={chat.active?.messages ?? []} />
          <footer className={styles.footer}>
            {chat.active?.archived ? (
              <div className={styles.archived}>
                <span>This thread is archived.</span>
                <Button variant="outline" onClick={() => chat.toggleArchive(chat.active!.id)}>Restore thread</Button>
              </div>
            ) : (
              <>
                <ChatComposer key={chat.draftVersion} onSend={chat.send} sendOnEnter={settings.sendMessageOnEnter} />
                <p className={styles.hint}>{settings.sendMessageOnEnter ? 'Enter to send · Shift + Enter for a new line' : 'Ctrl/Cmd + Enter to send · Enter for a new line'}</p>
              </>
            )}
          </footer>
        </main>
      </div>
      {settingsOpen && <SettingsScreen pageId={settingsPage} settings={settings} onUpdate={updateSettings} />}
    </WorkspaceShell>
  )
}

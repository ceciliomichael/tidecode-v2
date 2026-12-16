import { useState } from 'react'
import { EditorWorkspace } from './components/layout/EditorWorkspace'
import { ChatComposer } from './components/chat/ChatComposer'
import { ChatHeader } from './components/chat/ChatHeader'
import { ChatMessages } from './components/chat/ChatMessages'
import { WorkspaceShell } from './components/layout/WorkspaceShell'
import { ChatSidebar } from './components/sidebar/ChatSidebar'
import { ChatHistoryDialog } from './components/sidebar/ChatHistoryDialog'
import { NewChatDialog } from './components/sidebar/NewChatDialog'
import { CreateProjectDialog, ProjectPickerDialog } from './components/sidebar/ProjectPickerDialog'
import { Button } from './components/ui/components/button/Button'
import { SettingsScreen } from './components/settings/SettingsScreen'
import { SettingsSidebar } from './components/settings/SettingsSidebar'
import { ALL_PROJECTS, ARCHIVED_PROJECT, useConversations } from './hooks/useConversations'
import { useAppSettings } from './hooks/useAppSettings'
import styles from './App.module.css'

export default function App() {
  const chat = useConversations()
  const { settings, updateSettings } = useAppSettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsPage, setSettingsPage] = useState('general')
  const [dialog, setDialog] = useState<'projects' | 'newChat' | 'createProject' | 'history' | null>(null)
  const [sidebarQuery, setSidebarQuery] = useState('')
  const editorView = settings.workspaceView === 'editor'
  const editorVisible = editorView && !settingsOpen

  function openSettings() {
    setDialog(null)
    setSettingsOpen(true)
  }

  function startChat(projectId: string) {
    chat.newChat(projectId)
    setSidebarQuery('')
    setDialog(null)
  }

  function openRecentChat(id: string) {
    const conversation = chat.conversations.find((item) => item.id === id)
    if (!conversation) return
    if (conversation.archived) {
      chat.setProjectId(ARCHIVED_PROJECT)
    } else if (chat.projectId !== ALL_PROJECTS) {
      chat.setProjectId(conversation.projectId)
    }
    chat.selectChat(id)
    setSidebarQuery('')
    setDialog(null)
  }

  function createProject(name: string) {
    chat.createProject(name)
    setSidebarQuery('')
    setDialog(null)
  }

  const history = (
    <ChatSidebar
      conversations={chat.conversations} projects={chat.projects} projectId={chat.projectId}
      activeId={chat.active?.id} language={settings.language} onPin={chat.togglePin} onArchive={chat.toggleArchive}
      query={sidebarQuery} onQueryChange={setSidebarQuery} onOpenProjects={() => setDialog('projects')}
      onSelectChat={chat.selectChat}
      onAddProject={() => setDialog('createProject')} onOpenSettings={editorVisible ? undefined : openSettings}
    />
  )

  return (
    <WorkspaceShell
      sidebarTitle={settingsOpen ? 'Settings' : editorView ? 'Workspace' : 'Chats'}
      compact={editorVisible}
      onNewChat={settingsOpen || editorView ? undefined : () => setDialog('newChat')}
      sidebar={settingsOpen ? (
        <SettingsSidebar activeId={settingsPage} onSelect={setSettingsPage} onBack={() => setSettingsOpen(false)} />
      ) : (
        editorVisible ? null : history
      )}
    >
      <EditorWorkspace wordWrap={settings.editorWordWrap} enabled={editorView} hidden={settingsOpen}
        onSettings={openSettings} onNewChat={() => setDialog('newChat')} onHistory={() => setDialog('history')}>
      {(actions) => <div className={styles.chatScreen} hidden={settingsOpen}>
        <ChatHeader
          key={chat.active?.id ?? 'new'}
          actions={actions}
          title={chat.active?.title ?? (chat.draftTitle || 'New conversation')}
          onRenameTitle={chat.active ? (title) => chat.renameChat(chat.active!.id, title) : chat.setDraftTitle}
        />
        <main className={styles.chat}>
          <ChatMessages key={chat.active?.id ?? 'new'} messages={chat.active?.messages ?? []} />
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
      </div>}
      </EditorWorkspace>
      {settingsOpen && <SettingsScreen pageId={settingsPage} settings={settings} onUpdate={updateSettings} />}
      {dialog === 'projects' && (
        <ProjectPickerDialog
          projects={chat.projects}
          selectedId={chat.projectId}
          onSelect={(id) => {
            chat.setProjectId(id)
            setDialog(null)
          }}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'history' && <ChatHistoryDialog conversations={chat.conversations} projects={chat.projects} language={settings.language} onSelectChat={openRecentChat} onClose={() => setDialog(null)} />}
      {dialog === 'newChat' && (
        <NewChatDialog
          conversations={chat.conversations}
          projects={chat.projects}
          projectId={chat.projectId}
          activeProjectId={chat.active?.projectId}
          language={settings.language}
          onNewChat={startChat}
          onSelectChat={openRecentChat}
          onAddProject={() => setDialog('createProject')}
          onOpenSettings={openSettings}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'createProject' && (
        <CreateProjectDialog onCreate={createProject} onClose={() => setDialog(null)} />
      )}
    </WorkspaceShell>
  )
}

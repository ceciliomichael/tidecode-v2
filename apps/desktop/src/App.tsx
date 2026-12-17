import { useRef, useState } from 'react'
import { EditorWorkspace } from './components/layout/EditorWorkspace'
import { ChatComposer, type ChatComposerHandle } from './components/chat/ChatComposer'
import { ChatHeader } from './components/chat/ChatHeader'
import { ChatMessages } from './components/chat/ChatMessages'
import { WorkspaceShell } from './components/layout/WorkspaceShell'
import { ChatSidebar } from './components/sidebar/ChatSidebar'
import { NewChatDialog } from './components/sidebar/NewChatDialog'
import { CreateProjectDialog, ProjectPickerDialog } from './components/sidebar/ProjectPickerDialog'
import { Dialog } from './components/ui/components/dialog/Dialog'
import { Button } from './components/ui/components/button/Button'
import { SettingsScreen } from './components/settings/SettingsScreen'
import { SettingsSidebar } from './components/settings/SettingsSidebar'
import { ALL_PROJECTS, ARCHIVED_PROJECT, useConversations } from './hooks/useConversations'
import { useAppSettings } from './hooks/useAppSettings'
import styles from './App.module.css'

export default function App() {
  const chat = useConversations()
  const composer = useRef<ChatComposerHandle>(null)
  const [pendingSwitch, setPendingSwitch] = useState<(() => void) | null>(null)
  const { settings, updateSettings } = useAppSettings()
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsPage, setSettingsPage] = useState('general')
  const [dialog, setDialog] = useState<'projects' | 'editorProjects' | 'newChat' | 'createProject' | 'createEditorProject' | 'history' | null>(null)
  const [sidebarQuery, setSidebarQuery] = useState('')
  const editorView = settings.workspaceView === 'editor'
  const editorVisible = editorView && !settingsOpen
  const editorProject = chat.projects.find(project => project.id === chat.currentProjectId)
  const hasProjects = chat.projects.length > 0

  function openSettings() {
    setDialog(null)
    setSettingsOpen(true)
  }

  function changeContext(action: () => void) {
    if (editorView && composer.current?.hasDraft) {
      setPendingSwitch(() => action)
      return
    }
    action()
  }

  function switchEditorProject(id: string) {
    setDialog(null)
    if (id === editorProject?.id) return
    changeContext(() => {
      chat.switchProject(id)
      setSidebarQuery('')
    })
  }

  function startChat(projectId: string) {
    changeContext(() => {
      chat.newChat(projectId)
      setSidebarQuery('')
      setDialog(null)
    })
  }

  function openRecentChat(id: string) {
    const conversation = chat.conversations.find(item => item.id === id)
    if (!conversation) return
    if (id === chat.active?.id) {
      setDialog(null)
      return
    }
    changeContext(() => {
      const threadFilter = chat.projects.some(project => project.id === conversation.projectId)
        ? conversation.projectId : ALL_PROJECTS
      if (editorView) {
        chat.setProjectId(threadFilter)
      } else if (conversation.archived) {
        chat.setProjectId(ARCHIVED_PROJECT)
      } else if (chat.projectId !== ALL_PROJECTS) {
        chat.setProjectId(threadFilter)
      }
      chat.selectChat(id)
      setSidebarQuery('')
      setDialog(null)
    })
  }

  function createProject(name: string) {
    changeContext(() => {
      chat.createProject(name)
      setSidebarQuery('')
      setDialog(null)
    })
  }

  function toggleEditorArchive(id: string) {
    if (id !== chat.active?.id) {
      chat.toggleArchive(id)
      return
    }
    changeContext(() => {
      chat.setProjectId(editorProject?.id ?? ALL_PROJECTS)
      chat.toggleArchive(id)
    })
  }

  function isRecentHistoryThread(id: string) {
    const thread = chat.conversations.find(item => item.id === id)
    return editorView && dialog === 'history' && editorProject && thread &&
      !thread.archived && thread.projectId === editorProject.id
  }

  function pinHistoryThread(id: string) {
    if (isRecentHistoryThread(id)) chat.togglePin(id)
  }

  function archiveHistoryThread(id: string) {
    if (isRecentHistoryThread(id)) toggleEditorArchive(id)
  }

  const history = (
    <ChatSidebar
      conversations={chat.conversations} projects={chat.projects} projectId={chat.projectId}
      activeId={chat.active?.id} language={settings.language} onPin={chat.togglePin} onArchive={chat.toggleArchive}
      query={sidebarQuery} onQueryChange={setSidebarQuery} onOpenProjects={() => setDialog('projects')}
      onSelectChat={chat.selectChat} onFilterChange={chat.setProjectId}
      onAddProject={() => setDialog('createProject')} onOpenSettings={openSettings}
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
      <EditorWorkspace projectId={editorProject?.id ?? null} hasProjects={hasProjects}
        onProjects={() => setDialog('editorProjects')} onAddProject={() => setDialog('createProject')}
        wordWrap={settings.editorWordWrap} enabled={editorView} hidden={settingsOpen}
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
                <Button variant="outline" onClick={() => (editorView ? toggleEditorArchive : chat.toggleArchive)(chat.active!.id)}>Restore thread</Button>
              </div>
            ) : (
              <>
                <ChatComposer ref={composer} key={chat.draftVersion} onSend={chat.send} sendOnEnter={settings.sendMessageOnEnter} />
                {!editorView && <p className={styles.hint}>{settings.sendMessageOnEnter ? 'Enter to send · Shift + Enter for a new line' : 'Ctrl/Cmd + Enter to send · Enter for a new line'}</p>}
              </>
            )}
          </footer>
        </main>
      </div>}
      </EditorWorkspace>
      {settingsOpen && <SettingsScreen pageId={settingsPage} settings={settings} onUpdate={updateSettings} />}
      {(dialog === 'projects' || dialog === 'editorProjects') && (
        <ProjectPickerDialog
          projects={chat.projects}
          selectedId={dialog === 'editorProjects' ? editorProject?.id ?? null : chat.projectId}
          onSelect={dialog === 'editorProjects' ? switchEditorProject : id => {
            chat.setProjectId(id)
            setDialog(null)
          }}
          onAddProject={() => setDialog(dialog === 'editorProjects' ? 'createEditorProject' : 'createProject')}
          onClose={() => setDialog(null)}
        />
      )}
      {(dialog === 'newChat' || dialog === 'history') && (
        <NewChatDialog
          editorView={editorView} initialPage={dialog === 'history' ? 'history' : 'commands'}
          conversations={chat.conversations}
          projects={chat.projects}
          projectId={editorView ? editorProject?.id ?? ALL_PROJECTS : chat.projectId}
          language={settings.language}
          onNewChat={startChat}
          onChooseProject={() => setDialog('editorProjects')}
          onSelectChat={openRecentChat}
          activeThreadId={chat.active?.id}
          onPinThread={pinHistoryThread}
          onArchiveThread={archiveHistoryThread}
          onAddProject={() => setDialog('createProject')}
          onOpenSettings={openSettings}
          onClose={() => setDialog(null)}
        />
      )}
      {(dialog === 'createProject' || dialog === 'createEditorProject') && (
        <CreateProjectDialog
          onCreate={createProject}
          onClose={() => setDialog(dialog === 'createEditorProject' ? 'editorProjects' : null)}
        />
      )}
      {pendingSwitch && (
        <Dialog open role="alertdialog" title="Discard unsent message?" size="sm" hideClose
          description="Your message won’t be carried into the next conversation."
          onOpenChange={open => { if (!open) setPendingSwitch(null) }}
          actions={<>
            <Button autoFocus variant="ghost" onClick={() => setPendingSwitch(null)}>Cancel</Button>
            <Button variant="primary" onClick={() => {
              setPendingSwitch(null)
              pendingSwitch()
            }}>Discard</Button>
          </>}
        />
      )}
    </WorkspaceShell>
  )
}

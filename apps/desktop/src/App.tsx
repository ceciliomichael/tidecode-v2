import { useRef, useState } from 'react'
import { EditorWorkspace } from './components/layout/EditorWorkspace'
import { ChatWorkspacePanelActions, type ChatWorkspaceTool } from './components/layout/ChatWorkspacePanels'
import { ChatComposer, type ChatComposerHandle } from './components/chat/ChatComposer'
import { defaultMockModelSelection } from './components/chat/mockModelOptions'
import { ChatHeader } from './components/chat/ChatHeader'
import { ChatMessages } from './components/chat/ChatMessages'
import { WorkspaceShell } from './components/layout/WorkspaceShell'
import { ChatSidebar } from './components/sidebar/ChatSidebar'
import { NewChatDialog } from './components/sidebar/NewChatDialog'
import { ProjectPickerDialog } from './components/sidebar/ProjectPickerDialog'
import { Dialog } from './components/ui/components/dialog/Dialog'
import { Button } from './components/ui/components/button/Button'
import { SettingsScreen } from './components/settings/SettingsScreen'
import { SettingsSidebar } from './components/settings/SettingsSidebar'
import { ALL_PROJECTS, ARCHIVED_PROJECT, useConversations } from './hooks/useConversations'
import { useAppSettings, type AppSettings } from './hooks/useAppSettings'
import { useSaveWorkspace, useWorkspaceStartup, useWorkspaceState } from './hooks/useWorkspaceState'
import styles from './App.module.css'

interface ContextSwitch {
  run: () => void
  cancel?: () => void
}

export default function App() {
  const appSettings = useAppSettings()
  const startup = useWorkspaceStartup(window.tidecodeProjects)
  if (!startup) return <main aria-busy="true" />
  return <AppWorkspace startup={startup} {...appSettings} />
}

interface AppWorkspaceProps {
  startup: NonNullable<ReturnType<typeof useWorkspaceStartup>>
  settings: AppSettings
  updateSettings: (patch: Partial<AppSettings>) => void
}

function AppWorkspace({ startup, settings: appSettings, updateSettings: updateAppSettings }: AppWorkspaceProps) {
  const { workspace, setView, updateLayout, updateProjectTabs } = useWorkspaceState(startup.state, appSettings.workspaceView)
  const settings = { ...appSettings, workspaceView: workspace.view }
  const chat = useConversations(startup.projects, workspace.projectId)
  const composer = useRef<ChatComposerHandle>(null)
  const [modelSelection, setModelSelection] = useState(defaultMockModelSelection)
  const pickingProject = useRef(false)
  const [pendingSwitch, setPendingSwitch] = useState<ContextSwitch | null>(null)
  const [projectsError, setProjectsError] = useState(startup.projectsError)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsPage, setSettingsPage] = useState('general')
  const [chatTool, setChatTool] = useState<ChatWorkspaceTool | null>(null)
  const [chatSourceOpen, setChatSourceOpen] = useState(false)
  const [dialog, setDialog] = useState<'projects' | 'editorProjects' | 'newChat' | 'history' | null>(null)
  const [sidebarQuery, setSidebarQuery] = useState('')
  const editorView = settings.workspaceView === 'editor'
  const editorVisible = editorView && !settingsOpen
  const editorProject = chat.projects.find(project => project.id === chat.currentProjectId)
  const hasProjects = chat.projects.length > 0
  const bridge = window.tidecodeProjects
  useSaveWorkspace(workspace, editorProject?.id ?? null)

  function updateSettings(patch: Partial<AppSettings>) {
    if (patch.workspaceView) setView(patch.workspaceView)
    updateAppSettings(patch)
  }

  function openSettings() {
    setDialog(null)
    setSettingsOpen(true)
  }

  function changeContext(action: () => void, guardDraft = editorView) {
    if (guardDraft && (composer.current?.hasDraft || chat.draftTitle.trim())) {
      setPendingSwitch({ run: action })
      return
    }
    action()
  }

  function cancelSwitch() {
    pendingSwitch?.cancel?.()
    setPendingSwitch(null)
  }

  function switchEditorProject(id: string) {
    setDialog(null)
    if (id === editorProject?.id) return
    changeContext(() => {
      chat.switchProject(id)
      setSidebarQuery('')
    }, true)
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

  async function addProject() {
    if (!bridge) {
      setProjectsError('Open TideCode Desktop to choose a project folder.')
      return
    }
    if (pickingProject.current || pendingSwitch) return
    pickingProject.current = true
    const api = bridge
    function release() { pickingProject.current = false }

    async function selectProject(token: string) {
      try {
        const result = await api.saveProject(token)
        if (!result.ok) {
          setProjectsError(result.message)
          return
        }
        chat.rememberProject(result.value)
        chat.switchProject(result.value.id)
        setSidebarQuery('')
        setDialog(null)
      } catch {
        setProjectsError('This folder could not be added. Choose it again to retry.')
      } finally {
        release()
      }
    }

    try {
      const result = await api.pickProject()
      if (!result.ok) {
        setProjectsError(result.message)
      } else if (result.value) {
        const { token, existingProjectId } = result.value
        if (existingProjectId === chat.currentProjectId) {
          await api.cancelProject(token)
          setDialog(null)
        } else if (composer.current?.hasDraft || chat.draftTitle.trim()) {
          setPendingSwitch({
            run: () => { void selectProject(token) },
            cancel: () => { void api.cancelProject(token).catch(() => undefined).finally(release) },
          })
          return
        } else {
          await selectProject(token)
        }
      }
    } catch {
      setProjectsError('The folder chooser is unavailable. Try opening it again.')
    }
    release()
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
      onAddProject={addProject} onOpenSettings={openSettings}
    />
  )

  return (
    <WorkspaceShell
      layout={workspace.layout}
      onLayoutChange={updateLayout}
      sidebarTitle={settingsOpen ? 'Settings' : editorView ? 'Workspace' : 'Chats'}
      compact={editorVisible}
      onNewChat={settingsOpen || editorView ? undefined : () => setDialog('newChat')}
      sidebar={settingsOpen ? (
        <SettingsSidebar activeId={settingsPage} onSelect={setSettingsPage} onBack={() => setSettingsOpen(false)} />
      ) : (
        editorVisible ? null : history
      )}
    >
      <EditorWorkspace project={editorProject} hasProjects={hasProjects}
        layout={workspace.layout} onLayoutChange={updateLayout}
        projectTabs={workspace.projectTabs} onChangeProjectTabs={updateProjectTabs}
        onProjects={() => setDialog('editorProjects')} onAddProject={addProject}
        wordWrap={settings.editorWordWrap} enabled={editorView} hidden={settingsOpen}
        onSettings={openSettings} onNewChat={() => setDialog('newChat')} onHistory={() => setDialog('history')}
        chatViewActions={<ChatWorkspacePanelActions active={chatTool}
          onToggle={() => {
            if (chatTool) setChatTool(null)
            else { setChatSourceOpen(true); setChatTool('source') }
          }} />}
        chatTool={chatTool} chatSourceOpen={chatSourceOpen}
        onOpenChatSourcePanel={() => { setChatSourceOpen(true); setChatTool('source') }}
        onCloseChatSourceTab={hasDiff => {
          setChatSourceOpen(false)
          setChatTool(previous => previous === 'source' ? (hasDiff ? 'diff' : null) : previous)
        }}
        onOpenChatDiffPanel={() => { setChatSourceOpen(true); setChatTool('diff') }}
        onCloseChatDiffPanel={() => setChatTool(previous => previous === 'diff' ? (chatSourceOpen ? 'source' : null) : previous)}
        renderHeader={actions => <ChatHeader
          key={chat.active?.id ?? 'new'}
          actions={actions}
          title={chat.active?.title ?? (chat.draftTitle || 'New conversation')}
          onRenameTitle={chat.active ? (title) => chat.renameChat(chat.active!.id, title) : chat.setDraftTitle}
        />}>
      <div className={styles.chatScreen} hidden={settingsOpen}>
        <main className={styles.chat}>
          <ChatMessages key={chat.active?.id ?? 'new'} messages={chat.active?.messages ?? []}
            onDecision={chat.decideMockAction}
            emptyStateFolderName={editorView ? editorProject?.name ?? 'Chats' : undefined} />
          <footer className={styles.footer}>
            {chat.active?.archived ? (
              <div className={styles.archived}>
                <span>This thread is archived.</span>
                <Button variant="outline" onClick={() => (editorView ? toggleEditorArchive : chat.toggleArchive)(chat.active!.id)}>Restore thread</Button>
              </div>
            ) : (
              <>
                <ChatComposer ref={composer} key={chat.draftVersion} onSend={chat.send} sendOnEnter={settings.sendMessageOnEnter}
                  approvalMode={chat.approvalMode} onApprovalMode={chat.setApprovalMode}
                  modelSelection={modelSelection} onModelSelection={setModelSelection} />
                {!editorView && <p className={styles.hint}>{settings.sendMessageOnEnter ? 'Enter to send · Shift + Enter for a new line' : 'Ctrl/Cmd + Enter to send · Enter for a new line'}</p>}
              </>
            )}
          </footer>
        </main>
      </div>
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
          onAddProject={addProject}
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
          onAddProject={addProject}
          onOpenSettings={openSettings}
          onClose={() => setDialog(null)}
        />
      )}
      {projectsError && (
        <Dialog open role="alertdialog" title="Projects unavailable" description={projectsError} size="sm" hideClose
          onOpenChange={open => { if (!open) setProjectsError(undefined) }}
          actions={<Button autoFocus onClick={() => setProjectsError(undefined)}>OK</Button>} />
      )}
      {pendingSwitch && (
        <Dialog open role="alertdialog" title="Discard unsent message?" size="sm" hideClose
          description="Your message won’t be carried into the next conversation."
          onOpenChange={open => { if (!open) cancelSwitch() }}
          actions={<>
            <Button autoFocus variant="ghost" onClick={cancelSwitch}>Cancel</Button>
            <Button variant="primary" onClick={() => {
              setPendingSwitch(null)
              pendingSwitch.run()
            }}>Discard</Button>
          </>}
        />
      )}
    </WorkspaceShell>
  )
}

import { Activity, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useMessageEdit } from './hooks/useMessageEdit'
import { EditorWorkspace } from './components/layout/EditorWorkspace'
import { ChatWorkspacePanelActions, type ChatWorkspaceTool } from './components/layout/ChatWorkspacePanels'
import { ChatComposer, type ChatComposerHandle } from './components/chat/ChatComposer'
import { useAiProvider } from './hooks/useAiProvider'
import { useContextEstimate } from './hooks/useContextEstimate'
import { ChatHeader } from './components/chat/ChatHeader'
import { EditorChatTabHeader } from './components/chat/EditorChatTabHeader'
import { ChatMessages, mockRunEndAt, type ChatMessagesHandle } from './components/chat/ChatMessages'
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
import { useTabRetention } from './hooks/useTabRetention'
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
  const editorView = settings.workspaceView === 'editor'
  const chat = useConversations(startup.projects, workspace.projectId, editorView)
  const activeChatTab = editorView && workspace.layout.editorChatOpen ? chat.editorTabs.activeId : undefined
  // Weight rich output conservatively by source size; never evict the active surface.
  const chatBytes = useMemo(() => 64 * 1024 + JSON.stringify(chat.active?.messages ?? []).length * 12, [chat.active?.messages])
  const retainedChats = useTabRetention(activeChatTab ? { key: activeChatTab, value: activeChatTab, bytes: chatBytes } : undefined,
    new Set(chat.editorTabs.allIds))
  const composer = useRef<ChatComposerHandle>(null)
  const activeMessages = useRef<ChatMessagesHandle>(null)
  const [composerMenuOpen, setComposerMenuOpen] = useState(false)
  const editing = useMessageEdit(chat.active, editorView, chat.cancelThread)
  useLayoutEffect(() => { if (chat.focusComposer) composer.current?.focus() }, [chat.focusComposer])
  const ai = useAiProvider()
  const sameAccount = !chat.active?.providerProfileId || chat.active.providerProfileId === ai.state.activeId
  const modelOptions = (sameAccount ? ai.state.models : []).filter(model => model.enabled).map(model => ({ value: model.id, label: model.name, efforts: model.efforts, defaultEffort: model.efforts.includes('medium') ? 'medium' : model.efforts[0] ?? '' }))
  const [chosenModel, setModelSelection] = useState({ model: '', effort: '' })
  const selectedModel = modelOptions.find(model => model.value === chosenModel.model) ?? modelOptions[0]
  const modelSelection = selectedModel ? { model: selectedModel.value, effort: selectedModel.efforts.includes(chosenModel.effort) ? chosenModel.effort : selectedModel.defaultEffort } : { model: '', effort: '' }
  const contextUsage = useContextEstimate(chat.active?.id, modelSelection.model, chat.active?.messages)
  const running = chat.active?.messages.some(message => message.live?.status === 'running') ?? false
  const pickingProject = useRef(false)
  const [pendingSwitch, setPendingSwitch] = useState<ContextSwitch | null>(null)
  const [deletingThread, setDeletingThread] = useState<string | null>(null)
  const [deleteBusy, setDeleteBusy] = useState(false)
  const [projectsError, setProjectsError] = useState(startup.projectsError)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsLayout, setSettingsLayout] = useState(() => ({ ...workspace.layout, chatSidebarOpen: true }))
  const lastWorkspaceFocus = useRef<HTMLElement | null>(null)
  const restoreWorkspaceFocus = useRef(false)
  useLayoutEffect(() => {
    if (settingsOpen || !restoreWorkspaceFocus.current) return
    restoreWorkspaceFocus.current = false
    const target = lastWorkspaceFocus.current
    if (target?.isConnected && target.getClientRects().length) target.focus({ preventScroll: true })
  }, [settingsOpen])
  const [settingsPage, setSettingsPage] = useState('general')
  const [chatTool, setChatTool] = useState<ChatWorkspaceTool | null>(null)
  const [chatSourceOpen, setChatSourceOpen] = useState(false)
  const [dialog, setDialog] = useState<'projects' | 'editorProjects' | 'newChat' | 'history' | null>(null)
  const [sidebarQuery, setSidebarQuery] = useState('')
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
    restoreWorkspaceFocus.current = true
    setSettingsOpen(true)
  }

  function cancelSwitch() {
    pendingSwitch?.cancel?.()
    setPendingSwitch(null)
  }

  function switchEditorProject(id: string) {
    setDialog(null)
    if (id === editorProject?.id) return
    chat.switchProject(id)
    setSidebarQuery('')
  }

  function startChat(projectId: string) {
    chat.newChat(projectId)
    setSidebarQuery('')
    setDialog(null)
  }

  function openRecentChat(id: string) {
    const conversation = chat.conversations.find(item => item.id === id)
    if (!conversation) return
    if (id === chat.active?.id) {
      setDialog(null)
      return
    }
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
        } else if (!editorView && (composer.current?.hasDraft || chat.draftTitle.trim())) {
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
    const action = () => {
      if (id === chat.active?.id) chat.setProjectId(editorProject?.id ?? ALL_PROJECTS)
      chat.toggleArchive(id)
    }
    const draft = chat.editorTabs.draftFor(id)
    if (draft.text.trim() || draft.title.trim()) setPendingSwitch({ run: action })
    else action()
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
    if (chat.conversations.some(thread => thread.id === id && thread.projectId === editorProject?.id)) toggleEditorArchive(id)
  }

  function closeChatTab(id: string) {
    const draft = chat.editorTabs.draftFor(id)
    if (draft.text.trim() || draft.title.trim()) {
      setPendingSwitch({ run: () => chat.editorTabs.close(id) })
    } else chat.editorTabs.close(id)
  }

  function renameChatTab(id: string, title: string) {
    if (chat.conversations.some(thread => thread.id === id)) chat.renameChat(id, title)
    else chat.editorTabs.renameDraft(id, title)
  }

  const chatTabs = chat.editorTabs.ids.map(id => {
    const thread = chat.conversations.find(item => item.id === id)
    const draft = chat.editorTabs.draftFor(id)
    return {
      id,
      label: thread?.title ?? (draft.title || 'New conversation'),
      runningUntil: thread?.messages.reduce((end, message) => message.demo ? Math.max(end, mockRunEndAt(message.demo)) : message.live?.status === 'running' ? Infinity : end, 0) ?? 0,
    }
  })

  const composerProps = {
    models: modelOptions, historyLoading: chat.historyLoading, contextUsage, sendOnEnter: settings.sendMessageOnEnter,
    projectId: chat.projects.find(project => project.id === chat.currentProjectId)?.id,
    approvalMode: chat.approvalMode, onApprovalMode: chat.setApprovalMode, modelSelection, onModelSelection: setModelSelection,
    onStop: () => { activeMessages.current?.pauseFollow(); chat.cancelActive() },
  }
  const editProps = {
    onBranchMessage: chat.active && typeof window.tidecodeChatHistory?.branch === 'function' && !editing.edit?.busy
      ? (turnId: string) => chat.branchChat(chat.active!.id,turnId) : undefined,
    onEditMessage: chat.active && !chat.active.archived && !editing.edit?.busy ? editing.begin : undefined,
    editingTurnId: editing.edit?.turnId,
    editComposer: editing.edit ? <ChatComposer key={editing.edit.turnId} {...composerProps} running={false}
      draft={{ ...editing.edit.draft, onChange: editing.change }} onSend={editing.request} onCancelEdit={editing.dismiss}
      editingDialogOpen={editing.edit.confirming} historyLoading={chat.historyLoading || editing.edit.busy} /> : undefined,
  }
  const history = (
    <ChatSidebar
      conversations={chat.conversations} projects={chat.projects} projectId={chat.projectId}
      activeId={chat.active?.id} language={settings.language} onPin={chat.togglePin} onArchive={chat.toggleArchive} onDelete={setDeletingThread}
      query={sidebarQuery} onQueryChange={setSidebarQuery} onOpenProjects={() => setDialog('projects')}
      onSelectChat={chat.selectChat} onFilterChange={chat.setProjectId}
      onAddProject={addProject} onOpenSettings={openSettings}
    />
  )

  return (
    <div className={styles.appFrame}>
      <div className={styles.workspaceLayer} data-covered={settingsOpen} inert={settingsOpen} aria-hidden={settingsOpen || undefined}
        onFocusCapture={event => {
          const target = event.target
          if (!(target instanceof HTMLElement) || target.closest('dialog')) return
          const button = target.closest('button')
          if (button?.getAttribute('aria-label') === 'Settings' || button?.textContent?.trim() === 'Settings') return
          lastWorkspaceFocus.current = target
        }}>
    <WorkspaceShell
      layout={workspace.layout}
      onLayoutChange={updateLayout}
      sidebarTitle={editorView ? 'Workspace' : 'Chats'}
      compact={editorView}
      onNewChat={editorView ? undefined : () => setDialog('newChat')}
      sidebar={editorView ? null : history}
    >
      <EditorWorkspace project={editorProject} hasProjects={hasProjects}
        layout={workspace.layout} onLayoutChange={updateLayout}
        projectTabs={workspace.projectTabs} onChangeProjectTabs={updateProjectTabs}
        onProjects={() => setDialog('editorProjects')} onAddProject={addProject}
        wordWrap={settings.editorWordWrap} enabled={editorView} covered={settingsOpen}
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
        renderHeader={actions => editorView
          ? <EditorChatTabHeader tabs={chatTabs} active={chat.editorTabs.activeId} actions={actions}
              onSelect={chat.editorTabs.select} onClose={closeChatTab} onRename={renameChatTab} />
          : <ChatHeader key={chat.active?.id ?? 'new'} actions={actions}
              title={chat.active?.title ?? (chat.draftTitle || 'New conversation')}
              onRenameTitle={chat.active ? (title) => chat.renameChat(chat.active!.id, title) : chat.setDraftTitle} />}>
      <div className={styles.chatScreen}>
        <main className={styles.chat}>
          {retainedChats.map(({ key: id }) => {
            const selected = editorView && id === activeChatTab
            const thread = chat.conversations.find(item => item.id === id)
            return <Activity key={id} mode={selected ? 'visible' : 'hidden'}>
              <ChatMessages ref={selected ? activeMessages : undefined} messages={thread?.messages ?? []} loading={thread?.loaded === false} visible={selected} tabId={id}
                {...(selected ? editProps : {})}
                onDecision={chat.decideMockAction}
                composerMenuOpen={selected && composerMenuOpen} scrollState={chat.editorTabs.scrollFor(id)} approvalState={chat.editorTabs.approvalFor(id)}
                emptyStateFolderName={chat.projects.find(project => project.id === chat.editorTabs.projectFor(id))?.name ?? 'Chats'} />
            </Activity>
          })}
          {!editorView && <ChatMessages ref={activeMessages} key={chat.active?.id ?? 'new'} messages={chat.active?.messages ?? []} loading={chat.historyLoading}
            {...editProps}
            onDecision={chat.decideMockAction}
            composerMenuOpen={composerMenuOpen} approvalState={chat.active ? chat.editorTabs.approvalFor(chat.active.id) : undefined} />}
          <footer className={styles.footer}>
            {chat.historyError && <div role="alert" className={styles.archived}><span>{chat.historyError}</span><Button variant="ghost" onClick={chat.retryHistory}>Dismiss / retry</Button></div>}
            {chat.active?.archived ? (
              <div className={styles.archived}>
                <span>This thread is archived.</span>
                <Button variant="outline" onClick={() => (editorView ? toggleEditorArchive : chat.toggleArchive)(chat.active!.id)}>Restore thread</Button>
              </div>
            ) : (
              <>
                <ChatComposer ref={composer} key={editorView ? chat.editorTabs.activeId : chat.draftVersion}
                  {...composerProps} running={running} historyLoading={chat.historyLoading || !!editing.edit}
                  onSend={(text,draft) => chat.send(text,draft,ai.state.activeId ?? '',modelSelection.model,modelSelection.effort || undefined)}
                  draft={chat.composerDraft} onMenuOpenChange={setComposerMenuOpen} />
              </>
            )}
          </footer>
        </main>
      </div>
      </EditorWorkspace>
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
          onArchiveThread={archiveHistoryThread} onDeleteThread={setDeletingThread}
          onAddProject={addProject}
          onOpenSettings={openSettings}
          onClose={() => setDialog(null)}
        />
      )}
      {editing.edit?.confirming && <Dialog open role="alertdialog" title="Replace this message?"
        description="TideCode will replace this message and remove its reply and any later messages from this chat. Your project files won't change." size="sm" hideClose
        onOpenChange={open => { if (!open) editing.cancelConfirmation() }} actions={<>
          <Button autoFocus variant="ghost" disabled={editing.edit.busy} onClick={editing.cancelConfirmation}>Cancel</Button>
          <Button variant="destructive" disabled={editing.edit.busy} onClick={() => { void editing.confirm((text,draft,guard) =>
            chat.replaceTurn(text,draft,ai.state.activeId ?? '',modelSelection.model,modelSelection.effort || undefined,guard)) }}>Replace and send</Button>
        </>} />}
      {deletingThread && <Dialog open role="alertdialog" title="Permanently delete thread?" description="This chat and its messages will be permanently removed from TideCode. This cannot be undone." size="sm" hideClose
        onOpenChange={open => { if (!open && !deleteBusy) setDeletingThread(null) }} actions={<>
          <Button autoFocus variant="ghost" disabled={deleteBusy} onClick={() => setDeletingThread(null)}>Cancel</Button>
          <Button variant="destructive" disabled={deleteBusy} onClick={async () => { setDeleteBusy(true); await chat.deleteArchived(deletingThread); setDeleteBusy(false); setDeletingThread(null) }}>Delete permanently</Button>
        </>} />}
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
      </div>
      {settingsOpen && <div className={styles.settingsLayer}>
        <WorkspaceShell layout={settingsLayout} onLayoutChange={patch => setSettingsLayout(previous => ({ ...previous, ...patch }))}
          sidebarTitle="Settings" sidebar={<SettingsSidebar activeId={settingsPage} onSelect={setSettingsPage} onBack={() => setSettingsOpen(false)} />}>
          <SettingsScreen pageId={settingsPage} settings={settings} onUpdate={updateSettings} ai={ai} />
        </WorkspaceShell>
      </div>}
    </div>
  )
}

import { useLayoutEffect, useState } from 'react'
import { useEditorChatTabs } from './useEditorChatTabs'
import type { ChatMessage } from '../components/chat/ChatMessages'
import type { ApprovalDecision, ApprovalMode } from '../components/chat/ChatApproval'

export interface Conversation {
  id: string
  title: string
  projectId: string
  updatedAt: number
  messages: ChatMessage[]
  pinned: boolean
  archived: boolean
}

export type ChatProject = import('../shared/projectWorkspace').WorkspaceProject

export const ALL_PROJECTS = 'all'
// Internal conversation bucket; it never appears in the project list.
export const UNASSIGNED_PROJECT = 'chats'
export const ARCHIVED_PROJECT = 'archived'

const exampleBefore = [
  ...Array.from({ length: 10 }, (_, i) => 'const initial' + (i + 1) + ' = ' + (i + 1)),
  'const [fullWidth, setFullWidth] = useState(true)',
  ...Array.from({ length: 85 }, (_, i) => 'const value' + (i + 1) + ' = ' + (i + 1)),
  'const props = {',
  '  fullWidth,',
  '}',
  ...Array.from({ length: 10 }, (_, i) => 'const final' + (i + 1) + ' = ' + (i + 1)),
].join('\n')
const exampleAfter = exampleBefore
  .replace('useState(true)', 'useState(true)\nconst [selectionOnly, setSelectionOnly] = useState(false)')
  .replace('  fullWidth,', '  fullWidth,\n  selectionOnly,')

const readExcerpt = "  const [fullWidth, setFullWidth] = useState(true)\n  const [disabled, setDisabled] = useState(false)\n\n  const actionLabel = `Full width`"
const fullExampleBefore = [
  ...Array.from({ length: 70 }, (_, i) => 'const initialContext' + (i + 1) + ' = ' + (i + 1)),
  ...exampleBefore.split('\n').slice(0, 10),
  readExcerpt,
  ...exampleBefore.split('\n').slice(14),
].join('\n')
const fullExampleAfter = fullExampleBefore.replace('useState(true)', 'useState(true)\n  const [selectionOnly, setSelectionOnly] = useState(false)')

const mockResponse: ChatMessage = {
  role: 'assistant',
  activity: {
    summary: 'I’ll look at the action bar example and show how the proposed changes would affect the selection controls.',
    explore: [
      { result: { kind: 'list', path: 'src/examples', entries: ['actionCustomizations.tsx', 'example.ts'] } },
      { label: 'Searched for fullWidth', result: { kind: 'search', summary: 'Two matches in one example file.', matches: [
        { path: 'src/examples/actionCustomizations.tsx', line: 81, text: 'const [fullWidth, setFullWidth] = useState(true)' },
        { path: 'src/examples/actionCustomizations.tsx', line: 168, text: 'fullWidth,' },
      ] } },
      { label: 'Read actionCustomizations.tsx', result: { kind: 'read',
        path: 'src/examples/actionCustomizations.tsx', startLine: 81, endLine: 84,
        text: readExcerpt } },
    ],
    changes: [
      { label: 'Edit actionCustomizations.tsx', result: { kind: 'diff', summary: 'Proposed: add a selection-only control alongside the full-width option.', addedLines: 1, removedLines: 0, file: {
        filename: 'src/examples/actionCustomizations.tsx',
        oldContent: fullExampleBefore,
        newContent: fullExampleAfter,
        status: 'modified',
      } } },
      { label: 'Write selectionNotes.md', result: { kind: 'diff', summary: 'Proposed: create a short note about the selection control.', addedLines: 3, removedLines: 0, file: {
        filename: 'docs/selectionNotes.md', oldContent: '', newContent: '# Selection-only actions\n\nThe new option limits actions to selected items.', status: 'added',
      } } },
      { label: 'Delete examples/obsolete', result: { kind: 'delete', summary: 'Proposed: remove the obsolete example folder.', path: 'examples/obsolete', folder: true, entries: [
        { kind: 'text', path: 'examples/obsolete/legacy.ts', before: 'export function legacy() {\n  return false\n}', removedLines: 3 },
        { kind: 'binary', path: 'examples/obsolete/preview.png' },
      ] } },
    ],
  },
  fileDiffs: [
    {
      filename: 'actionCustomizations.tsx',
      status: 'modified',
      startLineNumber: 71,
      oldContent: exampleBefore,
      newContent: exampleAfter,
    },
    {
      filename: 'example.ts',
      status: 'modified',
      startLineNumber: 5,
      oldContent: "function update() {\n  const status = 'pending'\n  return status\n}",
      newContent: "function update() {\n  const status = 'ready'\n  return status\n}",
    },
  ],
  text: [
    "## Markdown rendering preview",
    "",
    "This is a **mock assistant response**, not a real agent result. It demonstrates *formatted text*, ***combined emphasis***, ~~removed text~~, and `inline code`.",
    "",
    "# Heading 1",
    "## Heading 2",
    "### Heading 3",
    "#### Heading 4",
    "##### Heading 5",
    "###### Heading 6",
    "",
    "## Implementation checklist",
    "",
    "1. Inspect the existing project.",
    "2. Review the implementation.",
    "   - Read relevant source files.",
    "   - Identify dependencies.",
    "     - Keep changes focused.",
    "3. Verify the result.",
    "",
    "- [x] Markdown rendering sample",
    "- [ ] Connect the coding agent",
    "",
    "> A useful change should be easy to understand and verify.",
    ">",
    "> > Nested quotations are supported too.",
    "",
    "> [!NOTE]",
    "> This is a demonstration using SoftSurfaceUI.",
    "",
    "> [!WARNING]",
    "> No actual project files were analyzed by this mock response.",
    "",
    "---",
    "",
    "## Summary table",
    "",
    "| Feature | Status | Count |",
    "| :--- | :---: | ---: |",
    "| Markdown | Ready | 1 |",
    "| Code highlighting | Demo | 3 |",
    "| Agent integration | Pending | 0 |",
    "",
    "Status badges: :badge[Ready]{tone=success} :badge[Needs review]{tone=warning}.",
    "",
    "## Links and images",
    "",
    "See the [Markdown guide](https://commonmark.org/help/) or the [GFM specification][gfm].",
    "",
    "[gfm]: https://github.github.com/gfm/",
    "",
    "![TideCode wordmark](./assets/tidecode-wordmark.svg)",
    "",
    "## Mathematics",
    "",
    "Inline math: $E = mc^2$.",
    "",
    "$$",
    "\\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}",
    "$$",
    "",
    "## Workflow diagram",
    "",
    "```mermaid",
    "flowchart TD",
    "  A[Request] --> B[Inspect project]",
    "  B --> C[Implement changes]",
    "  C --> D[Verify result]",
    "```",
    "",
    "## Verification diagram",
    "",
    "```mermaid",
    "flowchart TD",
    "  A[Run checks] --> B{Checks passed?}",
    "  B -->|Yes| C[Report result]",
    "  B -->|No| D[Review errors]",
    "```",
    "",
    "## Footnotes and line breaks",
    "",
    "Markdown supports references.[^demo]",
    "",
    "First line.  ",
    "Second line.",
    "",
    "[^demo]: This sample is illustrative. It does not report completed agent work.",
    "",
    "## Code examples",
    "",
    "```typescript filename=\"example.ts\"",
    "interface Project {",
    "  name: string",
    "  ready: boolean",
    "}",
    "",
    "function describe(project: Project): string {",
    "  return `${project.name}: ${project.ready ? 'ready' : 'pending'}`",
    "}",
    "",
    "console.log(describe({ name: 'TideCode', ready: true }))",
    "```",
    "",
    "```bash",
    "pnpm install",
    "pnpm build",
    "```",
    "",
    "## File change preview",
  ].join('\n'),
}

export function useConversations(initialProjects: ChatProject[], initialProjectId: string | null, editorView = false) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [projects, setProjects] = useState(initialProjects)
  const [projectId, setProjectId] = useState(() =>
    initialProjectId && initialProjects.some(project => project.id === initialProjectId) ? initialProjectId : ALL_PROJECTS)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draftVersion, setDraftVersion] = useState(0)
  const [chatDraftTitle, setChatDraftTitle] = useState('')
  const editorTabs = useEditorChatTabs()
  const [approvalMode, setApprovalMode] = useState<ApprovalMode>('Manual')

  const active = conversations.find((conversation) => conversation.id === activeId)

  // Chat sidebar filters are not workspaces. An open thread owns its Editor context.
  const currentProjectId = active?.projectId ?? (
    projectId === ALL_PROJECTS || projectId === ARCHIVED_PROJECT ? UNASSIGNED_PROJECT : projectId
  )

  const deck = editorTabs.decks[currentProjectId]
  const editorDraft = activeId ? editorTabs.draftFor(activeId) : { text: '', title: '' }
  const draftTitle = editorView ? editorDraft.title : chatDraftTitle

  // Entering Editor from Chat opens the selected conversation, or restores
  // the project's last tab. Exiting with a blank tab keeps it in its deck.
  useLayoutEffect(() => {
    if (!editorView) {
      if (activeId && !active) setActiveId(null)
      return
    }
    if (activeId && (active || deck?.tabs.includes(activeId))) {
      editorTabs.open(currentProjectId, activeId)
      return
    }
    const id = deck?.active ?? crypto.randomUUID()
    editorTabs.open(currentProjectId, id)
    setActiveId(id)
  }, [editorView, activeId, active, currentProjectId, deck, editorTabs.open])

  function setDraftTitle(title: string) {
    if (editorView && activeId) editorTabs.updateDraft(activeId, { title })
    else setChatDraftTitle(title)
  }

  function activateEditorTab(id: string, targetProjectId = currentProjectId) {
    editorTabs.open(targetProjectId, id)
    setProjectId(targetProjectId === UNASSIGNED_PROJECT ? ALL_PROJECTS : targetProjectId)
    setActiveId(id)
  }

  function closeEditorTab(id: string) {
    const next = editorTabs.close(currentProjectId, id)
    if (activeId === id && next) setActiveId(next)
  }

  function switchProject(id: string) {
    if (id === currentProjectId) return
    const previous = editorTabs.decks[id]
    if (editorView && previous) {
      activateEditorTab(previous.active, id)
      return
    }
    const latest = conversations
      .filter(conversation => conversation.projectId === id && !conversation.archived)
      .sort((a, b) => b.updatedAt - a.updatedAt)[0]
    if (latest) {
      setProjectId(id)
      selectChat(latest.id)
    } else {
      newChat(id)
    }
  }

  function newChat(targetProjectId: string) {
    if (editorView) {
      activateEditorTab(crypto.randomUUID(), targetProjectId)
      return
    }
    setProjectId(targetProjectId === UNASSIGNED_PROJECT ? ALL_PROJECTS : targetProjectId)
    setActiveId(null)
    setChatDraftTitle('')
    setDraftVersion((version) => version + 1)
  }

  function selectChat(id: string) {
    if (id === activeId) return
    if (editorView) {
      const conversation = conversations.find(item => item.id === id)
      if (conversation) activateEditorTab(id, conversation.projectId)
      else if (deck?.tabs.includes(id)) activateEditorTab(id)
      return
    }
    setActiveId(id)
    setChatDraftTitle('')
    setDraftVersion((version) => version + 1)
  }

  function rememberProject(project: ChatProject) {
    setProjects(previous => previous.some(item => item.id === project.id) ? previous : [...previous, project])
  }

  function renameChat(id: string, title: string) {
    const nextTitle = title.trim()
    if (!nextTitle) return

    setConversations((previous) => previous.map((conversation) =>
      conversation.id === id && conversation.title !== nextTitle
        ? { ...conversation, title: nextTitle }
        : conversation,
    ))
  }

  function togglePin(id: string) {
    setConversations((previous) => previous.map((conversation) =>
      conversation.id === id && !conversation.archived
        ? { ...conversation, pinned: !conversation.pinned }
        : conversation,
    ))
  }

  function toggleArchive(id: string) {
    setConversations((previous) => previous.map((conversation) =>
      conversation.id === id
        ? { ...conversation, archived: !conversation.archived, pinned: false }
        : conversation,
    ))
    if (editorView && deck?.tabs.includes(id)) closeEditorTab(id)
    else if (activeId === id) {
      setActiveId(null)
      setChatDraftTitle('')
      setDraftVersion((version) => version + 1)
    }
  }

  function send(text: string) {
    if (active?.archived) return
    const updatedAt = Date.now()
    const messages: ChatMessage[] = [{ role: 'user', text }, {
      ...mockResponse, demo: { id: crypto.randomUUID(), startedAt: updatedAt, mode: approvalMode },
    }]

    if (active) {
      setConversations((previous) =>
        previous.map((conversation) => {
          if (conversation.id !== activeId) return conversation
          return {
            ...conversation,
            updatedAt,
            messages: [...conversation.messages, ...messages],
          }
        }),
      )
      return
    }

    const id = editorView && activeId ? activeId : crypto.randomUUID()
    const title = draftTitle.trim() || text.replace(/\s+/g, ' ').slice(0, 100)
    const conversation: Conversation = {
      id,
      title,
      projectId: currentProjectId,
      updatedAt,
      messages,
      pinned: false,
      archived: false,
    }
    setConversations((previous) => [conversation, ...previous])
    if (editorView) {
      editorTabs.open(currentProjectId, id)
      editorTabs.updateDraft(id, { title: '' })
    }
    setActiveId(id)
    if (projectId === ARCHIVED_PROJECT) setProjectId(ALL_PROJECTS)
  }

  function decideMockAction(id: string, decision: ApprovalDecision) {
    const decidedAt = Date.now()
    setConversations(previous => previous.map(conversation => conversation.id !== activeId ? conversation : ({
      ...conversation,
      messages: conversation.messages.map(message => message.demo?.id === id && !message.demo.decision ?
        { ...message, demo: { ...message.demo, decision, decidedAt } } : message),
    })))
  }

  return {
    conversations,
    projects,
    projectId,
    currentProjectId,
    switchProject,
    setProjectId,
    active,
    editorTabs: {
      ids: deck?.tabs ?? [],
      activeId: editorView ? activeId ?? undefined : undefined,
      allIds: Object.values(editorTabs.decks).flatMap(deck => deck.tabs),
      projectFor: (id: string) => Object.entries(editorTabs.decks).find(([, deck]) => deck.tabs.includes(id))?.[0],
      draft: editorDraft,
      draftFor: editorTabs.draftFor,
      scrollFor: editorTabs.scrollFor,
      approvalFor: editorTabs.approvalFor,
      setDraftText: (text: string) => { if (activeId) editorTabs.updateDraft(activeId, { text }) },
      renameDraft: (id: string, title: string) => editorTabs.updateDraft(id, { title }),
      select: (id: string) => { if (deck?.tabs.includes(id)) activateEditorTab(id) },
      close: closeEditorTab,
    },
    draftVersion,
    draftTitle,
    setDraftTitle,
    newChat,
    selectChat,
    rememberProject,
    renameChat,
    togglePin,
    toggleArchive,
    send,
    approvalMode,
    setApprovalMode,
    decideMockAction,
  }
}

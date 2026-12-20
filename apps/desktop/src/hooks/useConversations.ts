import { useState } from 'react'
import type { ChatMessage } from '../components/chat/ChatMessages'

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

const mockResponse: ChatMessage = {
  role: 'assistant',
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

export function useConversations(initialProjects: ChatProject[], initialProjectId: string | null) {
  const [conversations, setConversations] = useState<Conversation[]>([])
  const [projects, setProjects] = useState(initialProjects)
  const [projectId, setProjectId] = useState(() =>
    initialProjectId && initialProjects.some(project => project.id === initialProjectId) ? initialProjectId : ALL_PROJECTS)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [draftVersion, setDraftVersion] = useState(0)
  const [draftTitle, setDraftTitle] = useState('')

  const active = conversations.find((conversation) => conversation.id === activeId)

  // Chat sidebar filters are not workspaces. An open thread owns its Editor context.
  const currentProjectId = active?.projectId ?? (
    projectId === ALL_PROJECTS || projectId === ARCHIVED_PROJECT ? UNASSIGNED_PROJECT : projectId
  )

  function switchProject(id: string) {
    if (id === currentProjectId) return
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
    setProjectId(targetProjectId === UNASSIGNED_PROJECT ? ALL_PROJECTS : targetProjectId)
    setActiveId(null)
    setDraftTitle('')
    setDraftVersion((version) => version + 1)
  }

  function selectChat(id: string) {
    if (id === activeId) return
    setActiveId(id)
    setDraftTitle('')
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
    if (activeId === id) {
      setActiveId(null)
      setDraftTitle('')
      setDraftVersion((version) => version + 1)
    }
  }

  function send(text: string) {
    if (active?.archived) return
    const messages: ChatMessage[] = [{ role: 'user', text }, mockResponse]
    const updatedAt = Date.now()

    if (activeId) {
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

    const id = crypto.randomUUID()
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
    setActiveId(id)
    if (projectId === ARCHIVED_PROJECT) setProjectId(ALL_PROJECTS)
  }

  return {
    conversations,
    projects,
    projectId,
    currentProjectId,
    switchProject,
    setProjectId,
    active,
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
  }
}

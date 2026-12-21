export type FileStatus = 'A' | 'M' | 'D' | 'R'
export interface MockFile {
  path: string
  status: FileStatus
  before: string
  after: string
}
export interface MockCommit {
  id: string
  subject: string
  parents: string[]
  files: MockFile[]
  author: string
  authoredAt?: string
  body?: string
}
export interface Lane { id: string; color: string }
export const laneColors = ['#FFB000', '#DC267F', '#994F00', '#40B0A6', '#B66DFF', '#4ea1ff']
export const laneWidth = 11
export const laneHeight = 32

const additionalStagedFiles: MockFile[] = [
  'navigation', 'editor-tabs', 'file-preview', 'keyboard-shortcuts',
  'project-search', 'terminal', 'chat-history', 'workspace-settings',
  ...Array.from({ length: 90 }, (_, index) => 'examples/guide-' + String(index + 1).padStart(3, '0')),
].map(name => ({
  path: 'docs/' + name + '.md',
  status: 'A',
  before: '',
  after: '# ' + name.replaceAll('-', ' ') + '\n',
}))

export const mockFiles: MockFile[] = [
  { path: 'src/editor/SearchPanel.tsx', status: 'M', before: 'const label = "Find";', after: 'const label = "Search files";' },
  { path: 'docs/workspace.md', status: 'A', before: '', after: '# Workspace\n\nFind and replace text across a project.\n' },
  { path: 'src/editor/SourceControl.tsx', status: 'M', before: 'export const preview = null;', after: 'export const preview = "Source Control";' },
  { path: 'src/legacy/toolbar.ts', status: 'D', before: 'export const legacyToolbar = true;', after: '' },
  ...additionalStagedFiles,
]
export const initiallyStagedPaths = [...mockFiles.slice(0, 2), ...additionalStagedFiles].map(file => file.path)
export const initialHistory: MockCommit[] = [
  {
    id: 'eacfa27',
    subject: 'feat(desktop): add project search and guarded replacement',
    body: [
      'Project search: Match Case, Whole Word, and Regex.',
      'Group by file and jump to the matching line.',
      'Replace one or all; preserve case and regex captures.',
      'Protect unsaved drafts and skip stale files.',
    ].join('\n'),
    parents: ['ac93b17'],
    files: [mockFiles[0]],
    author: 'Alex Rivera',
    authoredAt: '2026-12-21T02:27:56+08:00',
  },
  { id: 'ac93b17', subject: 'Merge branch feature/workspace-search', parents: ['b46024a', 'c242380'],
    files: [mockFiles[0], mockFiles[1]], author: 'Alex Rivera', authoredAt: '2026-12-18T09:00:00Z' },
  { id: 'b46024a', subject: 'Refine the editor layout', parents: ['cb058ae'], files: [mockFiles[2]], author: 'Morgan Lee', authoredAt: '2026-12-17T08:00:00Z' },
  { id: 'c242380', subject: 'Add project-wide literal search', parents: ['0c719be'], files: [mockFiles[0]], author: 'Sam Chen', authoredAt: '2026-12-16T10:00:00Z' },
  { id: '0c719be', subject: 'Document search and replacement', parents: ['cb058ae'], files: [mockFiles[1]], author: 'Sam Chen', authoredAt: '2026-12-16T10:00:00Z' },
  { id: 'cb058ae', subject: 'Remove the legacy editor toolbar', parents: ['51ba02e'], files: [mockFiles[3]], author: 'Morgan Lee', authoredAt: '2026-12-17T08:00:00Z' },
  { id: '51ba02e', subject: 'Initialize the editor workspace', parents: [], files: [mockFiles[2]], author: 'Alex Rivera', authoredAt: '2026-12-18T09:00:00Z' },
]

function lines(text: string) {
  return text ? text.replace(/\r?\n$/, '').split(/\r?\n/) : []
}

export function countSampleChanges(files: MockFile[]) {
  let added = 0
  let removed = 0
  for (const file of files) {
    const before = lines(file.before)
    const after = lines(file.after)
    if (file.before === file.after) continue
    // Sample fixtures contain one contiguous change per file.
    let start = 0
    while (start < before.length && start < after.length && before[start] === after[start]) start++
    let end = 0
    while (end < before.length - start && end < after.length - start &&
      before[before.length - 1 - end] === after[after.length - 1 - end]) end++
    added += after.length - start - end
    removed += before.length - start - end
  }
  return { added, removed }
}

export function graphRows(commits: readonly MockCommit[]) {
  let nextColor = 0
  let lanes: Lane[] = []
  return commits.map((commit, index) => {
    const incoming = lanes
    const activeIndex = incoming.findIndex(lane => lane.id === commit.id)
    const column = activeIndex < 0 ? incoming.length : activeIndex
    const outgoing = incoming.filter(lane => lane.id !== commit.id)
    commit.parents.forEach((id, parentIndex) => {
      if (outgoing.some(lane => lane.id === id)) return
      const keepLane = parentIndex === 0 && activeIndex >= 0
      const color = keepLane ? incoming[activeIndex].color : laneColors[nextColor++ % laneColors.length]
      outgoing.splice(keepLane ? activeIndex : outgoing.length, 0, { id, color })
    })
    const color = incoming[activeIndex]?.color ?? outgoing.find(lane => lane.id === commit.parents[0])?.color ?? laneColors[0]
    lanes = outgoing
    return { commit, incoming, outgoing, column, color, head: index === 0 }
  })
}
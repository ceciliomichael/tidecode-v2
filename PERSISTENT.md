# Persistent Context

Read this with [AGENTS.md](AGENTS.md) at the start of a session. Use the indexes below for task-specific details; do not load all historical memory.

## Project

TideCode V2 is a desktop coding-agent interface under development in `C:\Users\Admin\Desktop\tidecode-v2`. The current Electron/React/TypeScript renderer is a chat-first prototype with a mock assistant, not a connected coding agent. The V1 reference is `C:\Users\Admin\Desktop\tidecode`; the canonical SoftSurfaceUI (SSUI) workspace is `D:\templates\softsurface`.

## Durable preferences and decisions

- Use native tools on the attached Windows computer for local inspection, changes, Git and verification. Do not use the Tidecode connector. Michael requests Astra 6.3 high for this work and file-by-file plans before nontrivial changes.
- Use source-owned SSUI components, shared tokens and documented customization. Improve reusable missing capabilities in canonical SSUI and synchronize through its local registry instead of accumulating consumer-only patches. Keep TideCode-specific composition in TideCode.
- Maintain V1's light/dark palette, compact density and consistent control borders; retain accessible focus and high-contrast feedback. Use plain CSS and CSS Modules.
- Keep changes focused, avoid speculative complexity or compatibility layers, and distinguish verified results from assumptions. Do not commit or push unless requested.
- Chat View is the first-run default. Editor View has a permanent activity rail, one shared left sidebar (Explorer, Search, Source Control), center file tabs, and a collapsible right AI conversation. The clock opens project-scoped History in the existing palette; Chat View keeps cross-project browsing.

## Active work and handoff

- Branch `main`. Editor navigation and history baseline: `e5e83f0`. Local commits after that baseline contain the native workspace, Explorer, editor and terminal work described below. Do not push without explicit approval.
- Add Project opens the Windows folder picker and selects or reuses the folder. The Electron main process owns project roots and guarded reads, caps live watches to the root and relevant visible folders, and keeps Explorer reads lazy. A Windows descendant watcher can prevent an external move of its whole ancestor; switch away first. Right-click actions include exclusive New File/Folder, file Cut/Copy/Paste and immediate drag-to-move without confirmation, Copy Path, safe regular-file Rename and confirmed Recycle Bin Delete. Monaco edits supported UTF-8 with quiet autosave, conflicts keep the user's drafts. V2 Explorer logic is fresh; V1 is a visual/behavior reference.
- Explorer and Editor tabs use V1 file glyphs sized to sit alongside filename text without changing row or tab geometry. Explorer folders use only chevrons; they align with file glyphs at the same nesting level. Common tooling names get their existing-library glyph before extension fallback, and project-scoped selection dims when unfocused. Inline regular-file Rename keeps its label position: Enter submits, Escape or blur cancels before submission, and the affected Editor file is protected while the guarded rename runs. On a focused regular-file row, F2 opens inline Rename and Delete sends the file directly to the Recycle Bin; the right-click Delete action still confirms. F2 also renames folders below the project root: clean open tabs, selection, expanded paths and live watches follow the new path. Folders with pending descendant edits cannot be renamed. New File and New Folder use inline naming rows and create on confirmation without replacing existing items.
- Windows home `~/.tidecode/v2/projects.json` retains project links; `workspace-state.json` separately restores the view, named project, panel settings and ordered file refs on restart. Only the active file opens on startup. Up to ten recent text tabs retain bounded text, Monaco models and view state after use, while disk changes still revalidate and unsaved drafts stay independent. Raster images open directly. Ctrl+Shift+V opens SVGs in a separate session-only preview tab with just the filename and an accent-colored eye icon, with zoom and folder-only paging in one bottom bar. Markdown still toggles preview in its source tab. The file editor detects the source file’s indentation, shows guides and V1-style gutter folding with SoftSurface tooltips, and uses the breadcrumb surface color in both themes; shared code viewers keep their defaults. Chats, unsent drafts and file contents are not persisted by it. [Desktop architecture](docs/architecture/desktop.md) and [chat workspace design](docs/design/chat-workspace.md) describe the implementation and limits.
- Both views have a real Windows PowerShell terminal through ConPTY with a V1-style strip and independent in-memory tabs for each project. Launches are serialized with no fixed tab cap. Editor docks it only below the center; Chat puts its trigger in the title row. Top-edge resize and body-only maximize retain the same process. Tabs stay alive when hidden, switching views or switching projects; quit ends them. No AI connection or saved terminal history. Chat Source Control and Diff are placeholders; Git/Search, a connected agent and persistent conversations are not implemented. Divider grab areas leave scrollbars uncovered; xterm's unused gutter matches the pane background.
- Verification entry points are Vite production build, targeted ESLint, `tests/project-restart-smoke.cjs`, `tests/workspace-smoke.cjs` and `tests/terminal-smoke.cjs`. Full TypeScript has four known unused-symbol errors in installed SSUI files. Hidden-window Monaco keyboard input can be intermittent in the full smoke. Terminal fixtures must isolate Electron home/userData **and** Windows shell profile/temp environment; do not restart the user's live window.

## Knowledge

- [Current architecture and design](docs/index.md)
- [Historical memory](.memory/index.md)
- [Latest handoff and migration](.memory/2026-12-15/index.md)
- [SSUI quickstart](docs/softsurface/llms-quickstart.txt)

# Persistent Context

Read with [AGENTS.md](AGENTS.md). Use the [dated project history](.memory/index.md) for details rather than loading every note.

## Project and working agreement

TideCode V2 is an Electron/React/TypeScript desktop app in `C:\Users\Admin\Desktop\tidecode-v2`. Its assistant is mocked; the editor, terminal, Search and Source Control are real. V1 (`C:\Users\Admin\Desktop\tidecode`) is the visual and behavioral reference. Canonical SoftSurfaceUI is `D:\templates\softsurface`. Compose installed primitives and tokens; develop reusable improvements upstream and sync through the registry. Keep TideCode-specific composition local.

- Work in native Windows tools; don't use the TideCode connector. Michael specifies Astra 6.2 Extra High, not 6.3. For nontrivial work, show the file-by-file plan and wait for approval. Don't commit without a request or push without explicit approval.
- Update detailed dated project memory on each meaningful TideCode workday, in Philippine local time. Use Git hashes and verification evidence; mark unverified points and older decisions that no longer apply. Keep this file a current summary, not a running transcript.
- When Michael asks to hang up after working on TideCode, refresh the project handoff and dated note with any material decisions or unfinished work before ending the call.
- Preserve V1's compact feel, palette and consistent control borders. Keep keyboard focus visible and test actual Windows rendering and interactions. Don't restart the user's running app for tests.

## Current workspace

- Chat View is the first-run default, browsing across projects; Editor History is project-scoped. Editor has a fixed activity rail, a shared Explorer/Search/Source Control sidebar, a center editor, and a collapsible right AI panel. Startup selects Explorer unless the sidebar was intentionally collapsed. Visited panels preserve session state without keeping hidden effects active.
- Native project records and workspace state are separate. Only the active restored file opens up front; Explorer restores saved expansion and revalidates lazily. A shared Git snapshot drives root/folder/file/tab colors; startup skeletons avoid neutral-to-colored flashes. Editor focus marks the matching Explorer row gray, direct Explorer selection green; clicking away clears focus highlight. Creating a file places it below the folders and moves the cursor into the editor.
- Explorer uses V1-style external copy and internal move, full-subtree gray drag highlight, inline naming, silent success, cut dimming, recycle-only Delete, and guarded session undo. Do not reintroduce per-delete PowerShell or a permanent delete fallback. Keep data validation and collision safeguards. See [Dec 22](.memory/2026-12-22/index.md).
- Source Control is real Git in both views. Editor uses full-file inline diffs with unchanged regions folded by default; branch is in the status bar. Both discard actions require confirmation. The centered clean-worktree state was explicitly kept. Explicit remote actions are separate; AI commit generation remains out of scope.
- Search uses guarded project reads and replacement without a persistent index. Explorer paging and selective syntax warm-up avoid reading unseen subtrees. Terminal is real PowerShell with per-project in-memory sessions; no saved shell history or AI connection. See [desktop architecture](docs/architecture/desktop.md) and [measured Dec 21 findings](.memory/2026-12-21/index.md).

## Handoff: AI chat is next

- Latest committed TideCode changes: `f176e37` (workspace polish), `3f1f91d` (Source Control clean state). `test.md` was subsequently deleted in the worktree; leave that separate change alone.
- Review only: six AI chat UI components are proposed and none are approved or implemented yet. Scope is Thinking, waiting, streaming reply, follow-scroll, tool activity, and human-readable tool results. The scope is mock-only; the agent runtime roadmap is deferred. See the [V1 review and latest decisions](.memory/2026-12-22/v1-ai-chat-review.md).
- Verification uses Vite builds and targeted Windows workspace/restart/terminal/performance smoke tests. Full TypeScript has existing unused declarations in installed SSUI; distinguish those from new errors. Use disposable test repos/user profiles.

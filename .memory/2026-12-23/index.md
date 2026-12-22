# 2026-12-23 – Nested diff scrollbar and editor tab cache

- [Diff scrollbar wall](diff-scrollbar-wall.md): exact physical edge in real file-change preview.
- [Editor recent tab cache](editor-tab-cache.md): approved shared idle retention, implementation and measured checks.

- [Markdown preview](markdown-preview.md): safe tab navigation, YAML properties, shared flat compact rendering and showcase.

- Local checkpoint requested after the diagram menu polish: includes all pending Settings retention, approvals, mixed line endings, Editor chat tabs, shared scrollbars, expiring tab cache, Markdown preview and diagram menu changes. Final targeted Windows regressions, 32-tab benchmark and Vite build passed; strict TypeScript retains four known unused declarations. No push.

- External Git commit color refresh: after local checkpoint 21ace06, Michael noticed clean files still colored because Editor's existing eight-second/focus refresh read only the branch. It now refreshes the shared Git snapshot while Editor is visible, using the branch fallback on error, and defers to visible Source Control instead of duplicating its poll. Real disposable Git commit cleared file/tab/folder/root colors without opening Source Control; Explorer Git and retained sidebar Windows regressions passed, Vite build passed. Included in the local follow-up checkpoint; no push.

- Source Control clean-state polish: remove only the commit area's bottom divider when the adjacent list is clean; both views share the change, ordinary Changes/History boundaries stay. Windows Source Control regression and Vite build passed. Uncommitted.

- Michael then removed the clean-worktree illustration and wording entirely. The confirmed clean list is blank with no divider; history, commit controls, error/no-repository messages and actual changed-file groups remain. Updated source-control smoke and handoff; Vite and Windows regression passed. Included in the follow-up local checkpoint.

- AI planning: Michael prefers Vercel AI SDK for model communication and TideCode-owned orchestration (prompts, tool behavior, discovery and agent loop to be designed later). V1's OAuth adapter uses a private endpoint; the official Sign in with ChatGPT local dynamic registration and public Responses API are preferred for the new provider. Official DevKit is a reference, but its public streaming abstraction is text-only and keeps tokens internal; do not extract its credentials. First Settings Providers page is a visual-only prototype with mock connection and Models section, no real model/credentials/network. Vite build and new isolated Windows Providers preview test passed. Uncommitted.

- Settings preview follow-up: Michael wants Providers exclusively for authentication/API connections and a separate Models navigation item. All page titles removed while retaining the original 40px top spacing. Shared Button now supports inherited shadow override in canonical SoftSurfaceUI; TideCode sets it to none globally (fields and popovers unaffected). Preview state transfers between Providers and Models without real auth. Vite build and isolated Windows Settings checks passed including flat primary button, no header title, 64px content inset, and model navigation. Uncommitted.

- [ChatGPT provider foundation](ai-provider-foundation.md): approved fresh V2 implementation, official local OAuth, protected credentials, live catalog/cache, Vercel AI SDK streaming, synthetic tests and pending real sign-in. Supersedes provider/model mock preview.

- [Durable chat history](chat-history.md): SQLite, crash-safe streaming checkpoints, archive/restore and validated permanent deletion; compact symmetric command-menu action styling.

- Michael approved committing the verified AI-provider foundation, model capabilities, local tokenizer/context breakdown, durable SQLite history and final command-menu refinements together as a local checkpoint. No push; image attachments remain a future discussion.

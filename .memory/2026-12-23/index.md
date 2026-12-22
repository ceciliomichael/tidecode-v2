# 2026-12-23 – Nested diff scrollbar and editor tab cache

- [Diff scrollbar wall](diff-scrollbar-wall.md): exact physical edge in real file-change preview.
- [Editor recent tab cache](editor-tab-cache.md): approved shared idle retention, implementation and measured checks.

- [Markdown preview](markdown-preview.md): safe tab navigation, YAML properties, shared flat compact rendering and showcase.

- Local checkpoint requested after the diagram menu polish: includes all pending Settings retention, approvals, mixed line endings, Editor chat tabs, shared scrollbars, expiring tab cache, Markdown preview and diagram menu changes. Final targeted Windows regressions, 32-tab benchmark and Vite build passed; strict TypeScript retains four known unused declarations. No push.

- External Git commit color refresh: after local checkpoint 21ace06, Michael noticed clean files still colored because Editor's existing eight-second/focus refresh read only the branch. It now refreshes the shared Git snapshot while Editor is visible, using the branch fallback on error, and defers to visible Source Control instead of duplicating its poll. Real disposable Git commit cleared file/tab/folder/root colors without opening Source Control; Explorer Git and retained sidebar Windows regressions passed, Vite build passed. Included in the local follow-up checkpoint; no push.

- Source Control clean-state polish: remove only the commit area's bottom divider when the adjacent list is clean; both views share the change, ordinary Changes/History boundaries stay. Windows Source Control regression and Vite build passed. Uncommitted.

- Michael then removed the clean-worktree illustration and wording entirely. The confirmed clean list is blank with no divider; history, commit controls, error/no-repository messages and actual changed-file groups remain. Updated source-control smoke and handoff; Vite and Windows regression passed. Included in the follow-up local checkpoint.

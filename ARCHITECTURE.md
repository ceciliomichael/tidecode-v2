---
name: ARCHITECTURE
description: Record useful, durable knowledge about the system's structure, major components, responsibilities, and important dependencies or data flows. Keep the current implementation distinct from confirmed decisions or intended direction. Update this document whenever there is useful information to preserve, whether or not implementation work has occurred.
---

## Desktop app

`apps/desktop` is a standalone Electron package. `electron/main.ts` creates the window and loads the Vite development server during development or `dist/index.html` in a packaged build. `src/main.tsx` mounts the React renderer in that window.

The renderer uses React 19 and source-owned SoftSurfaceUI components in `apps/desktop/src/components/ui`, managed by `softsurface.json`. `App.tsx` composes the workspace, sidebar, chat and settings placeholder. `components/layout/WorkspaceShell.tsx` owns shell layout, sidebar collapse/resizing and narrow-window drawer presentation, using SoftSurfaceUI Resizable and Sidebar. `components/sidebar/ChatSidebar.tsx` composes SoftSurfaceUI navigation, search, selection and dialogs. `hooks/useConversations.ts` owns in-memory project groups, conversation selection, titles, timestamps and role-based messages, appending a labeled mock assistant response on submission. `components/chat/ChatComposer.tsx` manages draft text and submission; `ChatMessages.tsx` presents messages by role. The Windows Electron window uses a native title-bar overlay with renderer branding. No agent backend, attachment handling, real workspace connection, mode or model selection, or persistent chat storage exists yet.

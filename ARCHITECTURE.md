---
name: ARCHITECTURE
description: Record useful, durable knowledge about the system's structure, major components, responsibilities, and important dependencies or data flows. Keep the current implementation distinct from confirmed decisions or intended direction. Update this document whenever there is useful information to preserve, whether or not implementation work has occurred.
---

## Desktop app

`apps/desktop` is a standalone Electron package. `electron/main.ts` creates the window and loads the Vite development server during development or `dist/index.html` in a packaged build. `src/main.tsx` mounts the React renderer in that window.

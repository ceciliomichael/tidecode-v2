# Persistent Context

Read this with [AGENTS.md](AGENTS.md) at the start of a session. Use the indexes below for task-specific details; do not load all historical memory.

## Project

TideCode V2 is a desktop coding-agent interface under development in `C:\Users\Admin\Desktop\tidecode-v2`. The current Electron/React/TypeScript renderer is a chat-first prototype with a mock assistant, not a connected coding agent. The V1 reference is `C:\Users\Admin\Desktop\tidecode`; the canonical SoftSurfaceUI (SSUI) workspace is `D:\templates\softsurface`.

## Durable preferences and decisions

- Use the Tidecode connector on the explicitly selected workspace for local inspection, changes, Git and verification. Follow the current connector instructions and project approval workflow.
- Use source-owned SSUI components, shared tokens and documented customization. Improve reusable missing capabilities in canonical SSUI and synchronize through its local registry instead of accumulating consumer-only patches. Keep TideCode-specific composition in TideCode.
- Maintain V1's light/dark palette, compact density and consistent control borders; retain accessible focus and high-contrast feedback. Use plain CSS and CSS Modules.
- Keep changes focused, avoid speculative complexity or compatibility layers, and distinguish verified results from assumptions. Do not commit or push unless requested.
- Preserve Chat View as the default. Editor View has a permanent activity rail, one shared left sidebar (Chats, Explorer, Search, Source Control), central file preview tabs, and a collapsible right AI conversation. History does not replace the conversation.

## Active work and handoff

- Branch `main`, last committed checkpoint `c8d5769` (refine chat workspace and integrate rich message rendering).
- Uncommitted UI work includes removing the thread title tooltip, resetting diagram pan/zoom when switching chats, 360px inline diagram previews, and SSUI project/new-chat palettes with custom labels, relative date metadata, content-sized results and rounded navigation chevrons. Existing changes were retained during the documentation migration.
- The desktop foundation, sidebar, title editing, chat composer, Markdown, Monaco code/diff previews, diagram gallery/fullscreen, settings and local project/thread interactions are implemented. Conversations/projects are in-memory; settings persist locally. Editor View can open a user-selected folder and preview text files in read-only Monaco. No real agent backend, attachments, file-write integration, terminal, model/mode selection or persistent conversation storage exists yet.
- Previous checks (before the documentation migration): Vite production build, targeted ESLint, Electron interaction smoke tests and narrow-window dialog sizing passed. TypeScript still reported four unused-symbol errors in installed SSUI sources; full packaged build was not verified. Previous full lint reported 22 errors and 26 warnings, not rerun after the dialog changes. Visual parity with V1 and diagram interaction changes still need visual confirmation.
- Latest checks (2026-12-16): SSUI command-palette tests (5/5) and source/documentation typechecks passed; V2 targeted lint and Vite production build passed. V2 full typecheck still reports the same four unused-symbol errors. Visual parity and packaged build remain unverified.
- Next action: continue from the current working tree according to the user's next request. Verify existing behavior before further implementation; do not assume a backend or redesign has been approved.

## Knowledge

- [Current architecture and design](docs/index.md)
- [Historical memory](.memory/index.md)
- [Latest handoff and migration](.memory/2026-12-15/index.md)
- [SSUI quickstart](docs/softsurface/llms-quickstart.txt)

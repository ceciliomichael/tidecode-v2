# TideCode V2 desktop

Electron desktop application with a React and TypeScript renderer and source-owned SoftSurfaceUI components. The current chat workspace uses local, in-memory conversations and mock assistant responses. Settings are persisted locally.

See [project documentation](../../docs/index.md) and [persistent project context](../../PERSISTENT.md).

From `apps/desktop`, run:

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

`src/App.tsx` composes the workspace, chat, sidebar dialogs and settings. Put page-wide styles in `src/index.css` and add CSS Modules when a component needs its own styles. Electron creates the app window in `electron/main.ts`.

Run `pnpm lint` to check the source and `pnpm build` to type-check, bundle, and package the app. The bundles go in `dist/` and `dist-electron/`. Electron Builder writes packages to `release/<version>/` using the settings in `electron-builder.json5`. Update the app ID and product name there when naming your app.

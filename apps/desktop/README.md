# Desktop starter

A minimal Electron app with a React and TypeScript renderer.

From `apps/desktop`, run:

```powershell
pnpm install --frozen-lockfile
pnpm dev
```

Edit `src/App.tsx` to build the first screen. Put page-wide styles in `src/index.css` and add CSS Modules when a component needs its own styles. Electron creates the app window in `electron/main.ts`.

Run `pnpm lint` to check the source and `pnpm build` to type-check, bundle, and package the app. The bundles go in `dist/` and `dist-electron/`. Electron Builder writes packages to `release/<version>/` using the settings in `electron-builder.json5`. Update the app ID and product name there when naming your app.

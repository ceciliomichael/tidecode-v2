import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import electron from 'vite-plugin-electron'

export default defineConfig({
  base: './',
  plugins: [
    react(),
    electron([
      {
        entry: 'electron/main.ts',
        vite: {
          build: {
            emptyOutDir: false,
            lib: { entry: 'electron/main.ts', formats: ['cjs'], fileName: () => 'main.cjs' },
            rollupOptions: { external: ['node-pty', '@vscode/ripgrep'] },
          },
        },
      },
      {
        entry: 'electron/preload.ts',
        onstart: ({ reload }) => reload(),
        vite: {
          build: {
            emptyOutDir: false,
            lib: { entry: 'electron/preload.ts', formats: ['cjs'], fileName: () => 'preload.cjs' },
          },
        },
      },
    ]),
  ],
})

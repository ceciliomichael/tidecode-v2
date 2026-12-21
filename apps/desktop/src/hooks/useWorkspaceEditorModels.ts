import { useEffect, useLayoutEffect, useState } from 'react'
import type { editor } from 'monaco-editor'
import type { CodeEditorModelRetention } from '../components/ui/components/code-editor/CodeEditor'
import { documentKey, recentDocumentBytes, recentDocumentLimit } from '../shared/documentCache'
import type { ProjectTabs } from '../shared/workspaceState'

interface RetainedModel {
  model: editor.ITextModel
  viewState: editor.ICodeEditorViewState | null
  bytes: number
}

function createModelPool() {
  const models = new Map<string, RetainedModel>()
  let open = new Set<string>()
  let active = false

  function discard(key: string) {
    models.get(key)?.model.dispose()
    models.delete(key)
  }

  return {
    start() { active = true },
    stop() {
      active = false
      for (const key of models.keys()) discard(key)
    },
    keep(keys: Set<string>) {
      open = keys
      for (const key of models.keys()) if (!open.has(key)) discard(key)
    },
    position(key: string) {
      return models.get(key)?.viewState?.cursorState[0]?.position
    },
    forDocument(key: string): CodeEditorModelRetention {
      return {
        peek: () => models.get(key)?.model,
        acquire(create) {
          const retained = models.get(key)
          models.delete(key)
          return retained ?? { model: create() }
        },
        release(model, viewState) {
          const bytes = model.getValueLength() * 2
          if (!active || !open.has(key) || bytes > recentDocumentBytes) {
            model.dispose()
            return
          }
          discard(key)
          models.set(key, { model, viewState, bytes })
          let used = [...models.values()].reduce((sum, entry) => sum + entry.bytes, 0)
          // The live editor plus these detached models never exceeds ten.
          for (const [oldest, entry] of models) {
            if (models.size < recentDocumentLimit && used <= recentDocumentBytes) break
            used -= entry.bytes
            discard(oldest)
          }
        },
      }
    },
  }
}

export function useWorkspaceEditorModels(projectTabs: ProjectTabs[]) {
  const [pool] = useState(createModelPool)
  useEffect(() => {
    pool.start()
    return () => pool.stop()
  }, [pool])
  useLayoutEffect(() => {
    pool.keep(new Set(projectTabs.flatMap(project => project.tabs.map(relative => documentKey(project.projectId, relative)))))
  }, [pool, projectTabs])
  return pool
}

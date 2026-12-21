import { useEffect, useRef } from 'react'
import { loadEditorEngine } from '../components/ui/components/code-editor/editorEngine'
import { warmEditorGrammar } from '../components/ui/components/markdown/code/highlight'
import { resolveCodeLanguage } from '../components/ui/components/markdown/code/language'
import type { DirectoryListing, WorkspaceResult } from '../shared/projectWorkspace'

/** Use the listings Explorer already owns, including its live updates. */
export function useExplorerGrammarWarmup(directories: Readonly<Record<string, WorkspaceResult<DirectoryListing>>>) {
  const visited = useRef(new WeakSet<DirectoryListing>())
  const engine = useRef<{ started: boolean; idleTask?: number }>({ started: false })
  useEffect(() => {
    const warmup = engine.current
    return () => {
      if (warmup.idleTask !== undefined) window.cancelIdleCallback(warmup.idleTask)
      warmup.idleTask = undefined
    }
  }, [])
  useEffect(() => {
    const languages = new Set<string>()
    for (const listing of Object.values(directories)) {
      if (!listing.ok || visited.current.has(listing.value)) continue
      visited.current.add(listing.value)
      for (const entry of listing.value.entries) {
        if (entry.kind === 'file') languages.add(resolveCodeLanguage(undefined, entry.name))
      }
    }
    // Never read documents, add watches, or start semantic workers for warmup.
    // A foreground open can join the same promise if warming is still in progress.
    let needsEditor = false
    for (const language of languages) {
      const grammar = warmEditorGrammar(language)
      if (!grammar) continue
      needsEditor = true
      void grammar.catch(() => {})
    }
    const warmup = engine.current
    if (!needsEditor || warmup.started || warmup.idleTask !== undefined) return
    warmup.idleTask = window.requestIdleCallback(() => {
      warmup.idleTask = undefined
      warmup.started = true
      // Prepare the reusable editor shell too, but not an editor instance or
      // unrelated grammars. Keep its first-use parse off the file-open path.
      void loadEditorEngine().catch(() => { warmup.started = false })
    }, { timeout: 750 })
  }, [directories])
}

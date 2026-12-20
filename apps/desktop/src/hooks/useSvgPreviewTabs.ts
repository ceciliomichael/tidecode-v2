import { useState } from 'react'

interface SvgPreviewTab {
  projectId: string
  source: string
  path: string
}

export function svgPreviewTabId(source: string) { return 'svg-preview:' + source }

export function useSvgPreviewTabs(projectId: string | null, sources: readonly string[], activeSource?: string) {
  const [previews, setPreviews] = useState<SvgPreviewTab[]>([])
  const [selected, setSelected] = useState<{ projectId: string; source: string }>()
  const tabs = previews.filter(tab => tab.projectId === projectId && sources.includes(tab.source))
  const active = selected && selected.projectId === projectId && selected.source === activeSource
    ? tabs.find(tab => tab.source === selected.source) : undefined

  function show(source: string, reset = false) {
    if (!projectId) return
    setPreviews(previous => {
      const entry = previous.find(tab => tab.projectId === projectId && tab.source === source)
      if (!entry) return [...previous, { projectId, source, path: source }]
      return reset && entry.path !== source ? previous.map(tab => tab === entry ? { ...tab, path: source } : tab) : previous
    })
    setSelected({ projectId, source })
  }

  function close(source: string, descendants = false) {
    const matches = (tab: { projectId: string; source: string }) => tab.projectId === projectId &&
      (tab.source === source || (descendants && tab.source.startsWith(source + '/')))
    setPreviews(previous => previous.filter(tab => !matches(tab)))
    setSelected(previous => previous && matches(previous) ? undefined : previous)
  }

  function page(path: string) {
    if (!active) return
    setPreviews(previous => previous.map(tab => tab === active ? { ...tab, path } : tab))
  }

  return { tabs, active, show, close, page, deselect: () => setSelected(undefined) }
}

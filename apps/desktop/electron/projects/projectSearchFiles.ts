import { opendir } from 'node:fs/promises'
import { inspectProjectTarget, maxPreviewBytes, parseProjectReference, readProjectBytes } from './projectFilesystem'

const skipDirectories = new Set(['.git', '.hg', '.svn', 'node_modules', '.pnpm-store', 'dist', 'build', 'coverage', '.next'])
const maxEntries = 12_000
const maxBytes = 64 * 1024 * 1024
const parallelReads = 4

// Fresh enumeration and the regular guarded file reader still own path containment and file identity.
// Batches overlap I/O, but reservations can never exceed the remaining budget and results stay in tree order.
export async function* projectSearchFiles(root: string, signal: AbortSignal, budget: { limited: boolean }) {
  let entries = 0
  let remaining = maxBytes
  const folders: string[][] = [[]]
  const pending: string[] = []

  async function* drain() {
    while (pending.length && !signal.aborted) {
      if (!remaining) { budget.limited = true; return }
      const allowance = Math.min(maxPreviewBytes, remaining)
      const paths = pending.splice(0, Math.max(1, Math.floor(remaining / maxPreviewBytes)))
      const batch = await Promise.all(paths.map(async path => {
        try { return { path, read: await readProjectBytes(root, path, allowance) } }
        catch { return undefined }
      }))
      for (const file of batch) {
        if (signal.aborted) return
        if (!file) { budget.limited ||= allowance < maxPreviewBytes; continue }
        remaining -= file.read.bytes.length
        yield { ...file, partialAllowance: allowance < maxPreviewBytes }
      }
    }
  }

  while (folders.length && !signal.aborted) {
    const parts = folders.pop()!
    try {
      const { target } = await inspectProjectTarget(root, parts)
      const directory = await opendir(target)
      for await (const entry of directory) {
        if (signal.aborted) return
        if (++entries > maxEntries) { budget.limited = true; break }
        if (entry.isSymbolicLink() || entry.name.startsWith('.tidecode-save-')) continue
        const relative = [...parts, entry.name].join('/')
        let ref: string[]
        try { ref = parseProjectReference(relative) } catch { continue }
        if (entry.isDirectory()) {
          if (!skipDirectories.has(entry.name.toLowerCase())) folders.push(ref)
        } else if (entry.isFile()) {
          pending.push(relative)
          if (pending.length === parallelReads) {
            yield* drain()
            if (!remaining && pending.length) return
          }
        }
      }
    } catch (error) {
      if (!parts.length) throw error
    }
    yield* drain()
    if (entries > maxEntries || (!remaining && pending.length)) return
  }
}

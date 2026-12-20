import { opendir } from 'node:fs/promises'
import type { ProjectSearchMatch, ProjectSearchOptions, ProjectSearchResults } from '../../src/shared/projectWorkspace'
import { decodeProjectText, inspectProjectTarget, maxPreviewBytes, parseProjectReference, readProjectBytes, WorkspaceAccessError } from './projectFilesystem'
import { projectDocumentVersion } from './projectDocuments'
import { createProjectRegexScanner, ProjectRegexScanError, type RegexScanMatch } from './projectRegexWorker'

const skipDirectories = new Set(['.git', '.hg', '.svn', 'node_modules', '.pnpm-store', 'dist', 'build', 'coverage', '.next'])
const maxEntries = 12_000
const maxBytes = 64 * 1024 * 1024
const maxMatches = 500

export interface ProjectSearchSnapshot {
  results: ProjectSearchResults
  versions: Map<string, string>
  regexDetails?: Map<ProjectSearchMatch, RegexScanMatch>
}

export async function searchProject(root: string, query: unknown, raw: unknown, signal: AbortSignal): Promise<ProjectSearchSnapshot> {
  const options = raw as Partial<ProjectSearchOptions> | undefined
  if (typeof query !== 'string' || !query.trim() || query.length > 256 || /[\r\n]/.test(query) ||
      typeof options?.matchCase !== 'boolean' || typeof options.wholeWord !== 'boolean' || typeof options.regex !== 'boolean') {
    throw new WorkspaceAccessError('Enter a single search term of up to 256 characters.')
  }
  const literal = query.replace(/[.*+?^$\x7b\x7d()|[\]\\]/g, '\\$&')
  const source = options.regex ? query : literal
  const boundary = '[\\p{L}\\p{M}\\p{N}_]'
  const expression = options.wholeWord ? '(?<!' + boundary + ')(?:' + source + ')(?!' + boundary + ')' : source
  const flags = options.matchCase ? 'gu' : 'giu'
  let pattern: RegExp
  try { pattern = new RegExp(expression, flags) }
  catch { throw new WorkspaceAccessError('Invalid regular expression.') }
  const scanner = options.regex && !signal.aborted ? createProjectRegexScanner(expression, flags + 'd', signal) : undefined
  const matches: ProjectSearchMatch[] = []
  const versions = new Map<string, string>()
  const regexDetails = scanner ? new Map<ProjectSearchMatch, RegexScanMatch>() : undefined
  const folders: string[][] = [[]]
  let entries = 0
  let bytesRead = 0
  let limited = false

  try {
    scan: while (folders.length && !signal.aborted) {
      const parts = folders.pop()!
      try {
        const { target } = await inspectProjectTarget(root, parts)
        const directory = await opendir(target)
        for await (const entry of directory) {
          if (signal.aborted) break scan
          if (++entries > maxEntries) { limited = true; break scan }
          if (entry.isSymbolicLink() || entry.name.startsWith('.tidecode-save-')) continue
          const relative = [...parts, entry.name].join('/')
          let ref: string[]
          try { ref = parseProjectReference(relative) } catch { continue }
          if (entry.isDirectory()) {
            if (!skipDirectories.has(entry.name.toLowerCase())) folders.push(ref)
            continue
          }
          if (!entry.isFile()) continue
          const allowance = Math.min(maxPreviewBytes, maxBytes - bytesRead)
          if (allowance <= 0) { limited = true; break scan }
          let text: string
          let read: Awaited<ReturnType<typeof readProjectBytes>>
          try {
            read = await readProjectBytes(root, relative, allowance)
            bytesRead += read.bytes.length
            text = decodeProjectText(read.bytes)
          } catch {
            limited ||= allowance < maxPreviewBytes
            continue
          }
          if (signal.aborted) break scan
          const append = (line: number, start: number, end: number, offset: number, length: number, detail?: RegexScanMatch) => {
            if (matches.length >= maxMatches) return false
            if (!versions.has(relative)) versions.set(relative, projectDocumentVersion(read))
            const beforeStart = Math.max(start, offset - 60)
            const matchedEnd = Math.min(offset + 256, offset + length)
            const afterEnd = Math.min(end, offset + length + 100)
            const item = {
              path: relative, line, column: offset - start + 1, length,
              before: (beforeStart > start ? '…' : '') + text.slice(beforeStart, offset),
              match: text.slice(offset, matchedEnd),
              after: (matchedEnd < offset + length ? '…' : '') + text.slice(offset + length, afterEnd) + (afterEnd < end ? '…' : ''),
            }
            matches.push(item)
            if (detail) regexDetails?.set(item, detail)
            return true
          }
          if (scanner) {
            const found = await scanner.scan(text, maxMatches - matches.length + 1)
            for (const item of found) {
              const start = item.offset - item.column + 1
              const newline = text.indexOf('\n', start)
              const end = newline < 0 ? text.length : newline
              if (!append(item.line, start, text[end - 1] === '\r' ? end - 1 : end, item.offset, item.length, item)) {
                limited = true
                break scan
              }
            }
          } else {
            for (let start = 0, line = 1; start < text.length; line++) {
              const newline = text.indexOf('\n', start)
              const end = newline < 0 ? text.length : newline
              const limit = text[end - 1] === '\r' ? end - 1 : end
              for (const match of text.slice(start, limit).matchAll(pattern)) {
                if (!append(line, start, limit, start + match.index, match[0].length)) {
                  limited = true
                  break scan
                }
              }
              start = end + 1
            }
          }
        }
      } catch (error) {
        if (!parts.length || error instanceof ProjectRegexScanError) throw error
      }
    }
    return { results: { matches, limited }, versions, regexDetails }
  } finally {
    scanner?.stop()
  }
}
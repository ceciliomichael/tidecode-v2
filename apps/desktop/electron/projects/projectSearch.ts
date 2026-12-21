import { createHash } from 'node:crypto'
import type { ProjectSearchMatch, ProjectSearchOptions, ProjectSearchResults } from '../../src/shared/projectWorkspace'
import { decodeProjectText, WorkspaceAccessError } from './projectFilesystem'
import { projectDocumentVersion } from './projectDocuments'
import { createProjectRegexScanner, type RegexScanMatch } from './projectRegexWorker'
import { projectSearchFiles } from './projectSearchFiles'

const maxMatches = 500
const minRememberedBytes = 8 * 1024
const maxRememberedMisses = 2048

// Only digests, never file bodies. A stricter literal query can reuse a negative only after a
// fresh guarded read proves the entire content is identical, even if file timestamps were restored.
interface LiteralMisses {
  query: string
  matchCase: boolean
  hashes: Set<string>
}

export interface ProjectSearchSnapshot {
  results: ProjectSearchResults
  versions: Map<string, string>
  regexDetails?: Map<ProjectSearchMatch, RegexScanMatch>
  misses?: LiteralMisses
}

export async function searchProject(root: string, query: unknown, raw: unknown, signal: AbortSignal, previous?: LiteralMisses): Promise<ProjectSearchSnapshot> {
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
  const misses = !options.regex && !options.wholeWord && !/[\uD800-\uDFFF]/u.test(query) ? { query, matchCase: options.matchCase, hashes: new Set<string>() } : undefined
  const reuse = !options.regex && previous && (!previous.matchCase || options.matchCase) && query.includes(previous.query) ? previous.hashes : undefined
  const budget = { limited: false }

  try {
    scan: for await (const { path, read, partialAllowance } of projectSearchFiles(root, signal, budget)) {
      let hash: string | undefined
      const digest = () => hash ??= createHash('sha256').update(read.bytes).digest('base64')
      const worthRemembering = read.bytes.length >= minRememberedBytes
      const rememberMiss = () => {
        if (misses && worthRemembering && misses.hashes.size < maxRememberedMisses) misses.hashes.add(digest())
      }
      if (worthRemembering && reuse?.size && reuse.has(digest())) { rememberMiss(); continue }
      let text: string
      try { text = decodeProjectText(read.bytes) }
      catch { budget.limited ||= partialAllowance; continue }
      const append = (line: number, start: number, end: number, offset: number, length: number, detail?: RegexScanMatch) => {
        if (matches.length >= maxMatches) return false
        if (!versions.has(path)) versions.set(path, projectDocumentVersion(read))
        const beforeStart = Math.max(start, offset - 60)
        const matchedEnd = Math.min(offset + 256, offset + length)
        const afterEnd = Math.min(end, offset + length + 100)
        const item = {
          path, line, column: offset - start + 1, length,
          before: (beforeStart > start ? '.' : '') + text.slice(beforeStart, offset),
          match: text.slice(offset, matchedEnd),
          after: (matchedEnd < offset + length ? '.' : '') + text.slice(offset + length, afterEnd) + (afterEnd < end ? '.' : ''),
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
            budget.limited = true
            break scan
          }
        }
      } else {
        // A literal cannot span lines. Find it once across the file; locate lines only for actual hits.
        let start = 0, line = 1, end = -1
        for (const match of text.matchAll(pattern)) {
          while (match.index > end) {
            if (end >= 0) { start = end + 1; line++ }
            const newline = text.indexOf('\n', start)
            end = newline < 0 ? text.length : newline
          }
          if (!append(line, start, text[end - 1] === '\r' ? end - 1 : end, match.index, match[0].length)) {
            budget.limited = true
            break scan
          }
        }
        if (!versions.has(path)) rememberMiss()
      }
    }
    return { results: { matches, limited: budget.limited }, versions, regexDetails, misses }
  } finally {
    scanner?.stop()
  }
}

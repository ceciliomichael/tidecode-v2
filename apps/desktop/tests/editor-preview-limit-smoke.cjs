// Editor-only limits and protections; files are generated in a disposable project.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { registerHooks } = require('node:module')
registerHooks({ resolve(specifier, context, next) {
  if (specifier.startsWith('.') && !path.extname(specifier)) return next(specifier + '.ts', context)
  return next(specifier, context)
} })
const { readProjectDocument, saveProjectDocument } = require('../electron/projects/projectDocuments.ts')
const { retainDocument } = require('../src/shared/documentCache.ts')
const MiB = 1024 * 1024
const base = fs.realpathSync(os.tmpdir())
const root = fs.mkdtempSync(path.join(base, 'tidecode-editor-limit-'))
const name = 'fixture.md'
const sample = path.join(root, name)
async function main() {
  fs.writeFileSync(sample, Buffer.alloc(2 * MiB, 65))
  assert.equal((await readProjectDocument(root, name, true)).readOnlyReason, undefined)
  for (const size of [2 * MiB + 1, 16 * MiB]) {
    fs.writeFileSync(sample, Buffer.alloc(size, 65))
    const preview = await readProjectDocument(root, name, true)
    assert.equal(preview.text.length, size)
    assert.equal(preview.largePreview, true)
    assert.match(preview.readOnlyReason, /read-only/)
    await assert.rejects(() => readProjectDocument(root, name), /2 MiB/)
    await assert.rejects(() => saveProjectDocument(root, name, preview.version, 'overwrite'))
    assert.equal(fs.statSync(sample).size, size)
    assert.equal(retainDocument([], name, preview).length, 0)
  }
  // Detect by raw byte size, not JavaScript string length.
  fs.writeFileSync(sample, '水'.repeat(Math.ceil((2 * MiB + 1) / 3)))
  assert.equal(retainDocument([], name, await readProjectDocument(root, name, true)).length, 0)
  fs.writeFileSync(sample, Buffer.alloc(16 * MiB + 1, 65))
  await assert.rejects(() => readProjectDocument(root, name, true), /16 MiB/)
  fs.writeFileSync(sample, Buffer.alloc(2 * MiB + 1, 0))
  await assert.rejects(() => readProjectDocument(root, name, true), /not supported as a text preview/)
  fs.writeFileSync(sample, Buffer.alloc(2 * MiB + 1, 255))
  await assert.rejects(() => readProjectDocument(root, name, true), /not supported as a text preview/)
  await assert.rejects(() => readProjectDocument(root, '../outside.md', true))
  console.log('PASS: editable through 2 MiB; editor-only read-only limit 16 MiB; legacy reads, writes, cache, UTF-8, NUL and traversal guards.')
}
main().catch(error => { console.error(error); process.exitCode = 1 }).finally(() => {
  const target = fs.realpathSync(root)
  if (path.dirname(target) === base && path.basename(target).startsWith('tidecode-editor-limit-')) {
    fs.rmSync(target, { recursive: true, force: true })
  }
})

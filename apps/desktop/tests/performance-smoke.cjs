const { app, dialog, ipcMain } = require('electron')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { pathToFileURL } = require('node:url')

delete process.env.VITE_DEV_SERVER_URL
const verify = process.argv.includes('--verify-warmup')
const stress = process.argv.includes('--stress')
const retention = process.argv.includes('--retention')
const began = performance.now()
const tempRoot = fs.realpathSync(os.tmpdir())
const scratch = fs.mkdtempSync(path.join(tempRoot, 'tidecode-perf-'))
const folder = path.join(scratch, 'Performance fixture')
const home = path.join(scratch, 'home')
const profile = path.join(scratch, 'profile')
for (const dir of [folder, home, profile]) fs.mkdirSync(dir)
app.setPath('home', home)
app.setPath('userData', profile)

function typescript(prefix) {
  return Array.from({ length: 800 }, (_, i) => 'export const ' + prefix + i + ' = ' + i + ';').join('\n')
}
fs.writeFileSync(path.join(folder, 'alpha.ts'), typescript('alphaProbe'))
fs.writeFileSync(path.join(folder, 'beta.ts'), typescript('betaProbe'))
fs.writeFileSync(path.join(folder, 'Dockerfile'), 'FROM scratch\nLABEL sample=\\"true\\"\n')
const nested = path.join(folder, 'collapsed')
fs.mkdirSync(nested)
fs.writeFileSync(path.join(nested, 'untouched.rs'), 'pub const COLLAPSED: usize = 42;\n')
if (stress) {
  const many = path.join(folder, 'many')
  fs.mkdirSync(many)
  for (let i = 0; i < 2100; i++) {
    fs.writeFileSync(path.join(many, 'sample' + String(i).padStart(4, '0') + '.txt'),
      i === 2099 ? 'tidecode_probe_single_hit\n' : 'ordinary fixture\n')
  }
  for (let i = 0; i < 12; i++) fs.writeFileSync(path.join(folder, 'stress' + i + '.ts'), typescript('stress' + i + 'Probe'))
}
if (retention) {
  for (let group=0; group<3; group++) {
    const dir=path.join(folder,'retention-'+group); fs.mkdirSync(dir)
    for(let i=0;i<10;i++) fs.writeFileSync(path.join(dir,`warm-${group}-${i}.ts`),typescript(`warm${group}_${i}_`))
  }
}
dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [folder] })
const reads = { documents: [], directories: [] }
const register = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, callback) => register(channel, (event, ...args) => {
  if (channel === 'tidecode:projects:directory') reads.directories.push(args[1] ?? '')
  if (channel === 'tidecode:projects:document') reads.documents.push(args[1])
  return callback(event, ...args)
})
const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
const ms = from => Math.round(performance.now() - from)
function memory() {
  const rows = app.getAppMetrics()
  const total = filter => Math.round(rows.filter(filter).reduce((sum, row) =>
    sum + (row.memory.privateBytes ?? row.memory.workingSetSize), 0) / 1024)
  return { appMiB: total(() => true), rendererMiB: total(row => row.type === 'Tab') }
}
function cleanup() {
  try {
    const target = fs.realpathSync(scratch)
    if (path.dirname(target) === tempRoot && path.basename(target).startsWith('tidecode-perf-')) {
      fs.rmSync(target, { recursive: true, force: true })
    }
  } catch { /* Windows may still be closing the isolated profile. */ }
}
app.on('quit', cleanup)

async function run() {
  await app.whenReady()
  const opened = new Promise(resolve => app.once('browser-window-created', (_, win) => {
    win.hide()
    win.setSize(1280, 800)
    win.webContents.setBackgroundThrottling(false)
    const loaded = new Promise((done, reject) => {
      win.webContents.once('did-finish-load', done)
      win.webContents.once('did-fail-load', (_, code, reason) => reject(Error(code + ': ' + reason)))
    })
    resolve({ win, loaded })
  }))
  await import(pathToFileURL(path.join(__dirname, '../dist-electron/main.cjs')).href)
  const { win, loaded } = await opened
  const js = (fn, ...args) => win.webContents.executeJavaScript('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')')
  const until = async (fn, ...args) => {
    const end = performance.now() + 12_000
    while (performance.now() < end) {
      const result = await js(fn, ...args)
      if (result) return result
      await wait(8)
    }
    throw Error('Timed out waiting for ' + fn + ' with ' + JSON.stringify(args))
  }
  const click = async (selector, text = null) => {
    assert.ok(await js((selector, text) => {
      const item = [...document.querySelectorAll(selector)]
        .find(node => node.getClientRects().length && (text === null || node.textContent.trim() === text))
      item?.click()
      return !!item
    }, selector, text), 'Missing click target: ' + selector + ' ' + (text ?? ''))
  }
  const label = name => click('button[aria-label="' + name + '"]')
  const explored = '[aria-label="Project files"] button'
  const entry = name => until((selector, title) => [...document.querySelectorAll(selector)]
    .some(el => el.getClientRects().length && el.textContent.trim() === title), explored, name)
  const chunks = new Map()
  if (verify) {
    win.webContents.debugger.attach('1.3')
    win.webContents.debugger.on('message', (_, method, args) => {
      if (method !== 'Network.requestWillBeSent' || !args.request.url.startsWith('file:')) return
      const name = path.basename(new URL(args.request.url).pathname)
      chunks.set(name, (chunks.get(name) ?? 0) + 1)
    })
    await win.webContents.debugger.sendCommand('Network.enable')
  }
  function loadedGrammar(name) {
    return [...chunks.keys()].some(asset => asset.startsWith(name + '-') && asset.endsWith('.js'))
  }
  async function waitForGrammar(name) {
    const end = performance.now() + 10_000
    while (!loadedGrammar(name) && performance.now() < end) await wait(12)
    assert.ok(loadedGrammar(name), name + ' grammar not seen in production resource requests: ' + [...chunks.keys()])
  }
  async function openColored(name, marker) {
    const started = performance.now()
    await js((selector, name, marker) => {
      window.__tidecodePerfFirstPaint = undefined
      const entry = [...document.querySelectorAll(selector)].find(el => el.textContent.trim() === name)
      if (!entry) throw Error('Missing ' + name)
      const deadline = performance.now() + 8000
      const observe = () => {
        const line = [...document.querySelectorAll('main .monaco-editor .view-line')]
          .find(el => el.getClientRects().length && el.textContent.includes(marker))
        if (line) {
          window.__tidecodePerfFirstPaint = {
            colors: new Set([...line.querySelectorAll('span')].map(el => getComputedStyle(el).color)).size,
          }
        } else if (performance.now() < deadline) requestAnimationFrame(observe)
      }
      requestAnimationFrame(observe)
      entry.click()
    }, explored, name, marker)
    const observed = await until(() => window.__tidecodePerfFirstPaint)
    if (verify) assert.ok(observed.colors > 1, 'First visible ' + name + ' frame must be highlighted')
    await js(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))))
    return ms(started)
  }

  await loaded
  await until(() => !!document.querySelector('textarea[aria-label="Message"]'))
  const startupMs = ms(began)
  await wait(450)
  const chat = memory()
  await label('New chat')
  await click('[data-command-id="settings"]')
  await click('button', 'Editor View')
  await click('button', 'Back to app')
  await until(() => !!document.querySelector('nav[aria-label="Workspace activity"]'))
  await label('Projects')
  const beforeProject = performance.now()
  await click('[data-command-id="add-project"]')
  await entry('alpha.ts')
  const projectMs = ms(beforeProject)
  await wait(1500)
  const idleProject = memory()
  if (verify) {
    await waitForGrammar('typescript')
    await waitForGrammar('dockerfile')
    assert.ok(!loadedGrammar('python') && !loadedGrammar('rust') && !loadedGrammar('yaml'),
      'Do not warm languages absent from the discovered listings')
    assert.deepEqual(reads.documents, [], 'Do not open documents in order to warm syntax')
    assert.ok(!reads.directories.includes('collapsed'), 'Do not scan collapsed folders in order to warm syntax')
  }
  if (retention) await js(() => { const now=Date.now.bind(Date), later=window.setTimeout.bind(window); let offset=0; Date.now=()=>now()+offset; window.advanceRetentionClock=()=>{offset+=300100}; window.setTimeout=(callback,delay,...args)=>later(callback,delay>=290000&&delay<=300000?80:delay,...args) })
  const firstTsMs = await openColored('alpha.ts', 'alphaProbe0')
  await wait(650)
  const oneTab = memory()
  const firstModel = retention ? await js(() => document.querySelector('main .monaco-editor[data-uri]')?.dataset.uri) : undefined
  const secondTsMs = await openColored('beta.ts', 'betaProbe0')
  const cachedTabsMs = []
  for (let i = 0; i < 8; i++) {
    const name = i % 2 ? 'beta' : 'alpha'
    const started = performance.now()
    await click('[aria-label="Open files"] button[data-tab-id="' + name + '.ts"]')
    await until(marker => [...document.querySelectorAll('main .monaco-editor .view-line')]
      .some(el => el.getClientRects().length && el.textContent.includes(marker)), name + 'Probe0')
    cachedTabsMs.push(ms(started))
  }
  await wait(650)
  console.log(JSON.stringify({ startupMs, projectMs, firstTsMs, secondTsMs, cachedTabsMs, chat, idleProject, oneTab, twoTabs: memory() }))
  if (verify) {
    const before = reads.documents.length
    const grammarBefore = loadedGrammar('python')
    assert.equal(grammarBefore, false)
    fs.writeFileSync(path.join(folder, 'newly-created.py'), 'def created_probe(x):\n    return x + 1\n')
    await entry('newly-created.py')
    await waitForGrammar('python')
    assert.equal(reads.documents.length, before, 'A new language should warm before the new file is opened')
    await openColored('newly-created.py', 'created_probe')
    assert.ok(!loadedGrammar('rust'), 'Collapsed folder remains cold after an outside create')
    console.log('PASS: Explorer warmed TypeScript, Dockerfile and later Python before opening those files')
  }
  if (retention) {
    if (verify) await label('Close newly-created.py')
    for (let group=0;group<3;group++) {
      await entry('retention-'+group)
      await click(explored,'retention-'+group)
      for(let i=0;i<10;i++) { await entry(`warm-${group}-${i}.ts`); await openColored(`warm-${group}-${i}.ts`,`warm${group}_${i}_0`) }
      await click(explored,'retention-'+group)
    }
    // Diagnostic GC only in this disposable benchmark: report live JS heap
    // alongside private RSS, which allocators need not immediately return.
    if (!win.webContents.debugger.isAttached()) win.webContents.debugger.attach('1.3')
    const sampleRetainedMemory=async()=>{
      await win.webContents.debugger.sendCommand('HeapProfiler.collectGarbage')
      const heap=await win.webContents.debugger.sendCommand('Runtime.getHeapUsage')
      return {...memory(), liveHeapMiB:Math.round(heap.usedSize/1048576)}
    }
    const beforeExpiration = await sampleRetainedMemory()
    await click('[aria-label="Open files"] button[data-tab-id="alpha.ts"]')
    await until(()=>document.querySelector('main .monaco-editor .view-lines')?.textContent.includes('alphaProbe0'))
    assert.equal(await js(()=>document.querySelector('main .monaco-editor[data-uri]')?.dataset.uri),firstModel,'First of 32 visited files stays warm before the deadline')
    await click('[aria-label="Open files"] button[data-tab-id="beta.ts"]')
    const betaModel=await until(()=>{const view=document.querySelector('main .monaco-editor'); return view?.textContent.includes('betaProbe0') && view.dataset.uri})
    await js(()=>window.advanceRetentionClock())
    await wait(1200)
    const afterExpiration=await sampleRetainedMemory()
    assert.equal(await js(()=>document.querySelector('main .monaco-editor[data-uri]')?.dataset.uri),betaModel,'Active editor never expires')
    assert.equal(await js(()=>document.querySelectorAll('[aria-label="Open files"] button[data-tab-id]').length),32,'All tab labels survive expiration')
    await click('[aria-label="Open files"] button[data-tab-id="alpha.ts"]')
    await until(()=>document.querySelector('main .monaco-editor .view-lines')?.textContent.includes('alphaProbe0'))
    assert.notEqual(await js(()=>document.querySelector('main .monaco-editor[data-uri]')?.dataset.uri),firstModel,'Expired editor model is recreated')
    console.log(JSON.stringify({visitedTabs:32,beforeExpiration,afterExpiration,afterReopen:memory()}))
    console.log('PASS: 32 visited tabs retain beyond prior count; idle model expires, active editor/tab labels survive')
  }
  if (stress) {
    for (let i = 0; i < 12; i++) await openColored('stress' + i + '.ts', 'stress' + i + 'Probe0')
    await wait(1000)
    const fourteenTabs = memory()
    for (const name of ['alpha.ts', 'beta.ts', ...Array.from({ length: 12 }, (_, i) => 'stress' + i + '.ts')]) {
      await label('Close ' + name)
    }
    await wait(2000)
    const afterClose = memory()
    const projectId = await js(() => window.tidecodeProjects.listProjects().then(result => result.value[0].id))
    const searches = []
    for (const regex of [false, true, false, true]) {
      const started = performance.now()
      const result = await js((id, regex) => window.tidecodeProjects.searchProject(id, crypto.randomUUID(),
        'tidecode_probe_single_hit', { regex, matchCase: true, wholeWord: false }), projectId, regex)
      assert.ok(result.ok, result.message)
      assert.equal(result.value.matches.length, 1)
      searches.push({ regex, ms: ms(started) })
    }
    console.log(JSON.stringify({ fourteenTabs, afterClose, searches }))
  }
}

run().then(() => app.exit(0), error => { console.error(error); app.exit(1) })

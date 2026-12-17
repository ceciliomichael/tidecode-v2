const { app, BrowserWindow } = require('electron')
const assert = require('node:assert/strict')
const { mkdtempSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const path = require('node:path')
const temp = mkdtempSync(path.join(tmpdir(), 'tidecode-workspace-'))
app.setPath('userData', temp)
app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, width: 1280, height: 800, webPreferences: { contextIsolation: true } })
  const errors = []
  win.webContents.on('console-message', details => { if (details.level === 'error') errors.push(details.message) })
  win.webContents.on('render-process-gone', (_event, details) => errors.push(JSON.stringify(details)))
  const js = code => win.webContents.executeJavaScript(code)
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms))
  const click = async label => {
    await js(`(() => { const b = [...document.querySelectorAll('button')].find(b => b.getAttribute('aria-label') === ${JSON.stringify(label)} && b.getClientRects().length); if (!b) throw new Error('Missing button: ' + ${JSON.stringify(label)}); b.click() })()`)
    await wait(100)
  }
  const until = async (expression, message) => {
    for (let i = 0; i < 60; i++) {
      if (await js(expression)) return
      await wait(100)
    }
    throw new Error(message)
  }
  const clickText = async (selector, label) => {
    await js(`(() => {
      const item = [...document.querySelectorAll(${JSON.stringify(selector)})].find(el =>
        el.textContent.trim() === ${JSON.stringify(label)} && el.getClientRects().length)
      if (!item) throw new Error('Missing item: ' + ${JSON.stringify(label)})
      item.click()
    })()`)
    await wait(120)
  }
  const type = async (label, value) => {
    await js(`(() => {
      const field = document.querySelector('[aria-label="' + ${JSON.stringify(label)} + '"]')
      const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set
      setter.call(field, ${JSON.stringify(value)})
      field.dispatchEvent(new Event('input', { bubbles: true }))
    })()`)
    await wait(80)
  }
  const projectRows = '[data-command-id]:not([data-command-id="add-project"])'
  const projectNames = () => js(`[...document.querySelectorAll('${projectRows} [data-command-label]')]
    .map(label => label.textContent)`)
  const currentProject = async () => js(`[...document.querySelectorAll('${projectRows}')].find(row =>
    row.textContent.includes('Current project'))?.querySelector('[data-command-label]')?.textContent`)
  const switchProject = async (from, to) => {
    await click('Projects')
    assert.equal(await currentProject(), from)
    const row = await js(`[...document.querySelectorAll('${projectRows}')].find(item =>
      item.querySelector('[data-command-label]')?.textContent === ${JSON.stringify(to)})?.getAttribute('data-command-id')`)
    assert.ok(row, 'Missing project: ' + to)
    await js(`document.querySelector('[data-command-id="' + ${JSON.stringify(row)} + '"]').click()`)
    await wait(120)
  }
  const closeDialog = async () => {
    await win.webContents.sendInputEvent({ type: 'keyDown', keyCode: 'Escape' })
    await wait(150)
    assert.ok(await js("!document.querySelector('dialog[open]')"))
  }
  const launcherRecent = () => js(`[...document.querySelectorAll('[data-command-id^="thread-"] [data-command-label]')]
    .map(row => row.textContent)`)
  const pressPaletteKey = async key => {
    await js(`document.querySelector('dialog[open] [role=combobox]').dispatchEvent(
      new KeyboardEvent('keydown', { key: ${JSON.stringify(key)}, bubbles: true, cancelable: true }))`)
    await wait(100)
  }
  const paletteRow = selector => `document.querySelector(${JSON.stringify('dialog[open] ' + selector)})`
  const waitForRowLayout = selector => until(`(() => {
    const row = ${paletteRow(selector)}
    return row && Math.abs(row.getBoundingClientRect().height - row.offsetHeight) < 0.05
  })()`, 'Palette row should settle after its opening animation')
  const rowSize = async selector => {
    await waitForRowLayout(selector)
    return js(`(() => {
      const row = ${paletteRow(selector)}
      return [Math.round(row.getBoundingClientRect().height), getComputedStyle(row).borderRadius]
    })()`)
  }
  const threadIconMetrics = async () => {
    const selector = '[data-command-id^="thread-"]'
    await waitForRowLayout(selector)
    return js(`(() => {
      const row = ${paletteRow(selector)}
      const icon = row.querySelector('svg')
      const bounds = row.getBoundingClientRect()
      const glyph = icon.getBoundingClientRect()
      const label = row.querySelector('[data-command-label]')
      const range = document.createRange()
      range.selectNodeContents(label)
      const line = range.getBoundingClientRect()
      const font = getComputedStyle(label)
      const ink = icon.getBBox()
      const matrix = icon.getScreenCTM()
      const rowCenter = bounds.top + bounds.height / 2
      const round = value => Math.round(value * 100) / 100
      return {
        glyph: icon.getAttribute('class'),
        iconSize: [round(glyph.width), round(glyph.height)],
        leftPadding: getComputedStyle(row).paddingLeft,
        iconInset: round(glyph.left - bounds.left),
        iconGap: round(line.left - glyph.right),
        iconColor: getComputedStyle(icon).color,
        iconCenter: round(glyph.top + glyph.height / 2 - rowCenter),
        inkCenter: round(matrix.f + matrix.d * (ink.y + ink.height / 2) - rowCenter),
        textCenter: round(line.top + line.height / 2 - rowCenter),
        font: [font.fontFamily, font.fontWeight, font.fontSize, font.lineHeight, font.color],
      }
    })()`)
  }
  const historyActionCenters = () => js(`[...document.querySelectorAll(
    'dialog[open] [data-command-id^="pin-thread-"] svg, dialog[open] [data-command-id^="archive-thread-"] svg'
  )].map(icon => {
    const row = icon.closest('[role=option]').getBoundingClientRect()
    const iconBox = icon.getBoundingClientRect()
    const ink = icon.getBBox()
    const matrix = icon.getScreenCTM()
    const center = row.top + row.height / 2
    return [iconBox.top + iconBox.height / 2 - center, matrix.f + matrix.d * (ink.y + ink.height / 2) - center]
  })`)
  const assertHistoryActionCenter = async mode => {
    const centers = await historyActionCenters()
    assert.equal(centers.length, 2)
    assert.ok(centers.flat().every(delta => Math.abs(delta) < 1),
      `History ${mode} action glyphs must be vertically centered: ${JSON.stringify(centers)}`)
  }
  const activePaletteOption = () => js(`
    document.getElementById(document.activeElement.getAttribute('aria-activedescendant')).getAttribute('data-command-id')`)
  const clickHistoryAction = async label => {
    await js(`[...document.querySelectorAll('dialog[open] [role=option]')]
      .find(row => row.getAttribute('aria-label') === ${JSON.stringify(label)}).click()`)
    await wait(160)
  }
  const selectView = async (label, value) => {
    await click('Settings')
    await clickText('button', label)
    assert.equal(await js("JSON.parse(localStorage.getItem('tidecode.app-settings.v1')).workspaceView"), value)
    await clickText('button', 'Back to app')
  }
  const dialogTextHas = value => js(`document.querySelector('dialog[open]').textContent.includes(${JSON.stringify(value)})`)
  const loadFolder = async (source, defer = false, replace = false) => {
    // Verify that the visible action invokes the picker, then supply deterministic test files.
    await js(`{ document.querySelector('input[type=file]').click = () => { window.folderPickerOpened = true }; void 0 }`)
    await clickText('button', replace ? 'Change folder…' : 'Open folder')
    assert.ok(await js('window.folderPickerOpened'))
    await js(`delete window.folderPickerOpened`)
    await js(`(() => {
      const file = new File([${JSON.stringify(source)}], 'main.ts', { type: 'text/plain' })
      Object.defineProperty(file, 'webkitRelativePath', { value: 'project/src/main.ts' })
      if (${defer}) {
        file.text = () => new Promise(resolve => {
          window.finishOldPreview = () => resolve(${JSON.stringify(source)})
        })
      }
      const data = new DataTransfer()
      data.items.add(file)
      const input = document.querySelector('input[type=file]')
      input.files = data.files
      input.dispatchEvent(new Event('change', { bubbles: true }))
    })()`)
    await wait(100)
    await clickText('button', 'src')
    await clickText('button', 'main.ts')
  }
  const previewHas = value => `[...document.querySelectorAll('main .monaco-editor .view-lines')].some(el =>
    !el.closest('[aria-label="AI conversation"]') && el.textContent.includes(${JSON.stringify(value)}))`
  const waitForThread = async title => {
    await until(`document.querySelector('[aria-label="You"]')?.textContent === ${JSON.stringify(title)}`,
      'Expected selected thread: ' + title)
    // Wait for both async mock diff calculations before unmounting the thread.
    await until(`[...document.querySelectorAll('[data-diff-viewer]')].filter(viewer =>
      viewer.querySelector('.line-insert, .char-insert')).length === 2`, 'Mock file diffs did not finish rendering')
  }
  const historyTitles = launcherRecent
  const noMockComposerControls = () => js(`!document.querySelector(
    '[aria-label="Terminal execution mode (UI only)"], [aria-label="Git branch (UI preview)"]')`)
  const composerHasHint = () => js(`document.querySelector('textarea[aria-label="Message"]').closest('footer').textContent.includes('Enter to send')`)
  try {
    await win.loadFile(path.join(__dirname, '../dist/index.html'))
    await wait(500)
    assert.ok(await js("document.body.innerText.includes('New conversation')"))
    assert.ok(await noMockComposerControls())
    assert.ok(await composerHasHint())
    await click('Projects (All threads)')
    assert.ok(await dialogTextHas('No projects yet'))
    assert.deepEqual(await projectNames(), [])
    assert.ok(await dialogTextHas('Add project'))
    assert.equal(await js(`document.querySelector('[aria-label="Search projects"]').placeholder`), 'Search projects')
    assert.deepEqual(await rowSize('[data-command-id="add-project"]'), [44, '12px'])
    await closeDialog()
    await click('New chat')
    assert.deepEqual(await js(`document.querySelector('[data-command-id="new-thread"] [data-command-label]').textContent`), 'New thread')
    assert.ok(!await js(`document.querySelector('[data-command-id="choose-project"]')`))
    await clickText('[data-command-id]', 'New thread')
    await type('Message', 'Unassigned thread')
    await click('Send message')
    await waitForThread('Unassigned thread')

    await selectView('Editor View', 'editor')
    assert.ok(await js("!!document.querySelector('nav[aria-label=\"Workspace activity\"]')"))
    const railButtons = await js(`[...document.querySelectorAll('[aria-label="Workspace activity"] button')]
      .map(button => button.getAttribute('aria-label'))`)
    assert.deepEqual(railButtons, ['Explorer', 'Search', 'Source Control', 'Projects', 'Settings'])
    const explorerHeader = await js(`[...document.querySelectorAll('header')].find(header =>
      header.textContent.trim() === 'Explorer')?.querySelectorAll('button').length`)
    assert.equal(explorerHeader, 0)
    assert.ok(await noMockComposerControls())
    assert.ok(!await composerHasHint())
    await click('Projects')
    assert.ok(await dialogTextHas('No projects yet'))
    assert.deepEqual(await projectNames(), [])
    await closeDialog()
    await click('Chat history')
    assert.ok(await dialogTextHas('No projects yet'))
    assert.ok(!await dialogTextHas('Back to New chat'))
    assert.ok(await js(`!!document.querySelector('dialog[open] [data-command-palette]')`))
    assert.deepEqual(await historyTitles(), [])
    await closeDialog()
    assert.ok(await js("document.body.innerText.includes('No projects yet')"))
    assert.ok(!await js("document.querySelector('input[type=file]')"))
    await waitForThread('Unassigned thread')
    await click('New chat')
    assert.ok(!await js(`document.querySelector('[data-command-id="choose-project"]')`))
    await clickText('[data-command-id]', 'New thread')
    assert.ok(await js("!document.querySelector('dialog[open]')"))
    assert.ok(await js("document.body.innerText.includes('New conversation')"))
    assert.ok(await js("document.body.innerText.includes('No projects yet')"))

    await click('Projects')
    await clickText('[data-command-id]', 'Add project')
    await clickText('dialog[open] button', 'Cancel')
    assert.ok(await dialogTextHas('No projects yet'))
    await clickText('[data-command-id]', 'Add project')
    await type('Project name', 'Alpha')
    await clickText('dialog[open] button', 'Create project')
    assert.ok(await js("document.body.innerText.includes('No folder open')"))
    await click('Explorer')
    assert.ok(await js("document.querySelector('nav[aria-label=\"Workspace activity\"]').getClientRects().length > 0"))
    await click('Explorer')
    await loadFolder('const answer = 42;')
    await until(previewHas('42'), 'Expected first folder preview')
    assert.ok(await js("!!document.querySelector('[aria-label=\"Open files\"] button[aria-pressed=true]')"))
    assert.ok(await js("!!document.querySelector('.monaco-editor')"))
    await click('Chat history')
    assert.equal(await js(`document.querySelector('[aria-label="Search chat history in Alpha"]').placeholder`), 'Search chat history in Alpha')
    assert.ok(!await dialogTextHas('Project: Alpha'))
    assert.ok(await dialogTextHas('No conversations yet'))
    assert.ok(await js(`document.activeElement.getAttribute('aria-label') === 'Search chat history in Alpha'`))
    assert.ok(await js(`!!document.querySelector('dialog[open] [data-command-results]')`))
    await win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'})
    await wait(150)
    assert.ok(await js("!document.querySelector('dialog[open]')"))
    assert.ok(await js("document.querySelector('section[aria-label=\"AI conversation\"]').getBoundingClientRect().width > 250"))
    assert.ok(await js("!!document.querySelector('.monaco-editor')"))
    if (process.env.TIDECODE_SMOKE_SCREENSHOT) require('node:fs').writeFileSync(process.env.TIDECODE_SMOKE_SCREENSHOT, (await win.webContents.capturePage()).toPNG())
    win.setSize(760, 720)
    await wait(200)
    assert.ok(await js("document.querySelector('section[aria-label=\"AI conversation\"]').getBoundingClientRect().height > 100"))
    assert.ok(await js("document.querySelector('nav[aria-label=\"Workspace activity\"]').getBoundingClientRect().width > 30"))
    await click('Chat history')
    assert.ok(await js(`document.querySelector('dialog[open]').getBoundingClientRect().width <= 768`))
    await closeDialog()
    win.setSize(1280, 800)
    await wait(150)
    await click('Collapse AI chat')
    await click('Open AI chat')
    await type('Message', 'Alpha thread')
    const letDefaultRun = await js(`document.querySelector('[aria-label="Message"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', shiftKey: true, bubbles: true, cancelable: true }))`)
    assert.ok(letDefaultRun, 'Shift+Enter should retain the browser’s newline action')
    assert.equal(await js(`document.querySelector('[aria-label="Message"]').value`), 'Alpha thread')
    const enterHandled = await js(`!document.querySelector('[aria-label="Message"]').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }))`)
    assert.ok(enterHandled, 'Enter should submit the composer')
    await waitForThread('Alpha thread')
    await click('New chat')
    assert.ok(!await js(`document.querySelector('[data-command-id="choose-project"]')`))
    assert.ok(!await js(`document.querySelector('[data-command-id="add-project"]')`))
    assert.equal(await js(`document.querySelector('[data-command-id="new-thread"] [data-command-label]').textContent`), 'New thread')
    assert.ok(!await js(`document.querySelector('[data-command-id="new-thread"] [data-command-trailing]')`))
    assert.equal(await js(`document.querySelector('[aria-label="Search commands and threads"]').placeholder`), 'Search commands and threads')
    assert.deepEqual(await launcherRecent(), ['Alpha thread'])
    for (const selector of ['[data-command-id="new-thread"]', '[data-command-id="settings"]', '[data-command-id^="thread-"]']) {
      assert.deepEqual(await rowSize(selector), [44, '12px'])
    }
    const launcherThreadIcon = await threadIconMetrics()
    assert.ok(launcherThreadIcon.glyph.includes('lucide-message-square-text'))
    assert.equal(launcherThreadIcon.iconCenter, -0.5)
    await pressPaletteKey('ArrowDown')
    assert.equal(await activePaletteOption(), 'settings')
    await pressPaletteKey('ArrowDown')
    assert.match(await activePaletteOption(), /^thread-/)
    const launcherHighlight = await js(`getComputedStyle(document.querySelector(
      'dialog[open] [data-command-id^="thread-"]')).backgroundColor`)
    assert.notEqual(launcherHighlight, 'rgba(0, 0, 0, 0)')
    assert.ok(await js(`!document.querySelector('[data-command-id^="thread-"] [data-command-description], [data-command-id^="thread-"] [data-command-trailing]')`))
    assert.ok(await js(`[...document.querySelectorAll('dialog[open] [data-command-id]')].every(row => {
      const rect = row.getBoundingClientRect()
      const center = rect.top + rect.height / 2
      return [...row.children].every(child => {
        const box = child.getBoundingClientRect()
        return Math.abs(box.top + box.height / 2 - center) < 1
      })
    })`), 'Editor New Chat icons and titles should be vertically centered')
    assert.ok(!await js(`document.querySelector('[data-command-id="history"]')`))
    await closeDialog()
    await switchProject('Alpha', 'Alpha')
    assert.ok(!await js(`document.querySelector('dialog[open]')`))
    await waitForThread('Alpha thread')
    await click('Projects')
    assert.deepEqual(await rowSize('[data-command-id="add-project"]'), [44, '12px'])
    await clickText('[data-command-id]', 'Add project')
    await clickText('dialog[open] button', 'Cancel')
    assert.equal(await currentProject(), 'Alpha')
    assert.deepEqual(await rowSize(projectRows), [44, '12px'])
    assert.ok(await js(`(() => {
      const row = ${paletteRow(projectRows)}
      const bounds = row.getBoundingClientRect()
      return row.querySelector('svg.lucide-check') && [...row.children].every(child => {
        const rect = child.getBoundingClientRect()
        return Math.abs((rect.top + rect.height / 2) - (bounds.top + bounds.height / 2)) < 1
      })
    })()`), 'Projects should center the active checkmark, title, and trailing status')
    await type('Search projects', 'not a project')
    assert.ok(await dialogTextHas('No matching projects.'))
    await type('Search projects', '')
    await pressPaletteKey('ArrowDown')
    assert.equal(await activePaletteOption(), 'add-project')
    await pressPaletteKey('Enter')
    assert.ok(await js(`!!document.querySelector('dialog[open] [aria-label="Project name"]')`))
    await clickText('dialog[open] button', 'Cancel')
    await clickText('[data-command-id]', 'Add project')
    await type('Project name', 'Beta')
    await clickText('dialog[open] button', 'Create project')
    assert.ok(await js("document.body.innerText.includes('No folder open')"))
    assert.ok(await js("document.body.innerText.includes('No file open')"))
    await click('Chat history')
    assert.deepEqual(await historyTitles(), [])
    await closeDialog()
    await type('Message', 'Beta thread')
    await click('Send message')
    await waitForThread('Beta thread')
    await loadFolder('const answer = 73;')
    await until(previewHas('73'), 'Same path must show Beta content')
    await click('Chat history')
    assert.deepEqual(await historyTitles(), ['Beta thread'])
    assert.deepEqual(await rowSize('[data-command-id="history-view"]'), [44, '12px'])
    assert.equal((await rowSize('[data-command-id^="thread-"]'))[0], 44)
    assert.deepEqual(await threadIconMetrics(), launcherThreadIcon)
    assert.ok(Math.abs(launcherThreadIcon.textCenter) < 1)
    await assertHistoryActionCenter('selected')
    assert.equal(await activePaletteOption(), 'history-view')
    await pressPaletteKey('Enter')
    assert.ok(await dialogTextHas('Show recent threads'))
    assert.deepEqual(await rowSize('[data-command-id="history-view"]'), [44, '12px'])
    await pressPaletteKey('Enter')
    assert.deepEqual(await historyTitles(), ['Beta thread'])
    assert.ok(await js(`!document.querySelector('[data-command-id^="thread-"] [data-command-description], [data-command-id^="thread-"] [data-command-trailing]')`))
    await type('Search chat history in Beta', 'Alpha')
    assert.deepEqual(await historyTitles(), [])
    assert.ok(await dialogTextHas('Show archived threads'))
    await closeDialog()

    // Archive Alpha in Chat View to check that Beta History never exposes it.
    await selectView('Chat View', 'chat')
    await click('Filter threads')
    await clickText('[role=menuitem]', 'All threads')
    const focusSidebarThread = async title => js(`[...document.querySelectorAll('[data-sidebar-item]')]
      .find(row => row.getAttribute('aria-label') === ${JSON.stringify(title)}).focus()`)
    const chatViewRadius = await js(`getComputedStyle(
      document.querySelector('[data-sidebar-item][aria-label="Beta thread"]').parentElement).borderRadius`)
    assert.equal(chatViewRadius, '12px')
    await focusSidebarThread('Alpha thread')
    await click('Archive thread Alpha thread')
    await selectView('Editor View', 'editor')
    await waitForThread('Beta thread')
    await type('Message', 'Archive draft in Beta')
    await click('Chat history')
    assert.deepEqual(await historyTitles(), ['Beta thread'])
    assert.ok(await js(`(() => {
      const cells = ['thread-', 'pin-thread-', 'archive-thread-'].map(prefix =>
        document.querySelector('dialog[open] [data-command-id^="' + prefix + '"]'))
      if (cells.some(cell => !cell) || cells.some(cell => cell.parentElement !== cells[0].parentElement)) return false
      const [title, pin, archive] = cells.map(cell => cell.getBoundingClientRect())
      const fill = cells.map(cell => getComputedStyle(cell).backgroundColor)
      return Math.abs(title.top - pin.top) < 1 && Math.abs(pin.top - archive.top) < 1 &&
        Math.abs(title.right - pin.left) < 1 && Math.abs(pin.right - archive.left) < 1 &&
        Math.abs(title.height - archive.height) < 1 &&
        fill.every(color => color === 'rgba(0, 0, 0, 0)') &&
        cells[1].innerText === '' && cells[2].innerText === ''
    })()`), 'Title, Pin, and Archive should share one compact row with no detached fills')

    const historyRadii = await js(`(() => {
      const first = document.querySelector('dialog[open] [data-command-id^="thread-"]')
      const last = document.querySelector('dialog[open] [data-command-id^="archive-thread-"]')
      return [getComputedStyle(first).borderTopLeftRadius, getComputedStyle(last).borderTopRightRadius,
        getComputedStyle(first, '::after').content, getComputedStyle(first, '::before').content]
    })()`)
    assert.deepEqual(historyRadii, [chatViewRadius, chatViewRadius, 'none', 'none'])
    const assertHistoryPaint = async () => {
      const paint = await js(`(() => {
        const row = document.querySelector('dialog[open] [data-command-id^="thread-"]')
        const right = document.querySelector('dialog[open] [data-command-id^="archive-thread-"]')
        const fill = getComputedStyle(row, '::before')
        const wholeWidth = right.getBoundingClientRect().right - row.getBoundingClientRect().left
        return [fill.backgroundColor, fill.borderRadius, fill.boxShadow, fill.borderTopWidth,
          Math.abs(parseFloat(fill.width) - wholeWidth) < 1]
      })()`)
      assert.deepEqual(paint, [launcherHighlight, '12px', 'none', '0px', true])
    }
    console.log('Measured Chat View row radius:', chatViewRadius, '; History outside edges:', historyRadii.slice(0, 2).join(', '))
    const finePointer = await js("matchMedia('(hover: hover) and (pointer: fine)').matches")
    const archiveIcon = 'dialog[open] [data-command-id^="archive-thread-"] svg'
    const archiveOpacity = `getComputedStyle(document.querySelector(${JSON.stringify(archiveIcon)})).opacity`
    if (finePointer) {
      assert.equal(await js(archiveOpacity), '0')
      const moveTo = async selector => {
        const point = await js(`(() => {
          const bounds = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect()
          return { x: Math.round(bounds.x + bounds.width / 2), y: Math.round(bounds.y + bounds.height / 2) }
        })()`)
        await win.webContents.sendInputEvent({ type: 'mouseMove', ...point })
      }
      await moveTo(archiveIcon)
      await until(`${archiveOpacity} === '1' && document.querySelector(${JSON.stringify(archiveIcon)}).closest('[role=option]').matches(':hover')`,
        'Mouse hover should reveal and highlight the Archive action')
      await assertHistoryActionCenter('hovered')
      await assertHistoryPaint()
      assert.deepEqual(await threadIconMetrics(), launcherThreadIcon)
      await moveTo('[aria-label="Search chat history in Beta"]')
      await until(`${archiveOpacity} === '0'`, 'Leaving the row should hide Archive')
      await type('Search chat history in Beta', 'Beta')
      await type('Search chat history in Beta', '')
    }
    await pressPaletteKey('ArrowDown')
    await pressPaletteKey('ArrowDown')
    if (finePointer) await until(`${archiveOpacity} === '1'`, 'Arrow navigation should reveal the row actions')
    assert.equal(await js(`document.getElementById(document.activeElement.getAttribute('aria-activedescendant')).getAttribute('aria-label')`),
      'Pin thread Beta thread')
    await assertHistoryPaint()
    await pressPaletteKey('Enter')
    assert.ok(await js(`!!document.querySelector('dialog[open] [aria-label="Unpin thread Beta thread"]')`))
    await clickHistoryAction('Unpin thread Beta thread')
    assert.ok(await js(`!!document.querySelector('dialog[open] [aria-label="Pin thread Beta thread"]')`))

    await clickHistoryAction('Archive thread Beta thread')
    await clickText('dialog[role=alertdialog] button', 'Cancel')
    assert.deepEqual(await historyTitles(), ['Beta thread'])
    assert.equal(await js(`document.querySelector('[aria-label="Message"]').value`), 'Archive draft in Beta')
    await clickHistoryAction('Archive thread Beta thread')
    await clickText('dialog[role=alertdialog] button', 'Discard')
    assert.deepEqual(await historyTitles(), [])
    assert.ok(await js(`!!document.querySelector('dialog[open] [aria-label="Search chat history in Beta"]')`))
    await clickText('[data-command-id]', 'Show archived threads')
    assert.deepEqual(await historyTitles(), ['Beta thread'])
    await type('Search chat history in Beta', 'Alpha')
    assert.deepEqual(await historyTitles(), [])
    assert.ok(await dialogTextHas('Show recent threads'))
    await type('Search chat history in Beta', '')
    assert.ok(await js(`!document.querySelector('dialog[open] [data-command-id^="pin-thread-"], dialog[open] [data-command-id^="archive-thread-"]')`))
    await clickText('[data-command-id^="thread-"] [data-command-label]', 'Beta thread')
    assert.ok(await js(`!document.querySelector('dialog[open]')`))
    assert.ok(await js(`document.body.textContent.includes('This thread is archived.')`))
    await waitForThread('Beta thread')
    await clickText('button', 'Restore thread')

    await selectView('Chat View', 'chat')
    await click('Filter threads')
    await clickText('[role=menuitem]', 'Archived')
    await focusSidebarThread('Alpha thread')
    await click('Restore thread Alpha thread')
    await click('Filter threads')
    await clickText('[role=menuitem]', 'All threads')
    await selectView('Editor View', 'editor')
    await switchProject(undefined, 'Beta')
    await waitForThread('Beta thread')

    await type('Message', 'Unsent in Beta')
    await click('Chat history')
    assert.deepEqual(await historyTitles(), ['Beta thread'])
    await closeDialog()
    await click('New chat')
    assert.deepEqual(await launcherRecent(), ['Beta thread'])
    await closeDialog()
    assert.equal(await js(`document.querySelector('[aria-label="Message"]').value`), 'Unsent in Beta')
    await switchProject('Beta', 'Alpha')
    await clickText('dialog[role=alertdialog] button', 'Cancel')
    assert.equal(await js(`document.querySelector('[aria-label="Message"]').value`), 'Unsent in Beta')
    assert.ok(await js(previewHas('73')))
    await switchProject('Beta', 'Alpha')
    await clickText('dialog[role=alertdialog] button', 'Discard')
    await until(previewHas('42'), 'Alpha tree and active tab should be restored')
    assert.equal(await js(`document.querySelector('[aria-label="Message"]').value`), '')
    await waitForThread('Alpha thread')
    await click('Chat history')
    assert.deepEqual(await historyTitles(), ['Alpha thread'])
    await closeDialog()

    await switchProject('Alpha', 'Beta')
    await until(previewHas('73'), 'Restored Beta preview')
    await waitForThread('Beta thread')
    await loadFolder('const late = 999;', true, true)
    await until('typeof window.finishOldPreview === "function"', 'Expected preview to be pending')
    await switchProject('Beta', 'Alpha')
    await until(previewHas('42'), 'Alpha preview after switching during a read')
    await js('window.finishOldPreview()')
    await wait(250)
    assert.ok(await js(previewHas('42')))
    assert.ok(!await js(previewHas('999')))
    await waitForThread('Alpha thread')
    await switchProject('Alpha', 'Beta')
    await waitForThread('Beta thread')
    await type('Message', 'Draft before new thread')
    await click('New chat')
    await clickText('[data-command-id]', 'New thread')
    await clickText('dialog[role=alertdialog] button', 'Cancel')
    assert.equal(await js(`document.querySelector('[aria-label="Message"]').value`), 'Draft before new thread')
    assert.ok(await js(`!!document.querySelector('dialog[open] [data-command-id="new-thread"]')`))
    await clickText('[data-command-id]', 'New thread')
    await clickText('dialog[role=alertdialog] button', 'Discard')
    assert.ok(await js("!document.querySelector('dialog[open]')"))
    assert.equal(await js(`document.querySelector('[aria-label="Message"]').value`), '')
    await click('Projects')
    assert.equal(await currentProject(), 'Beta')
    await closeDialog()
    assert.ok(await js("document.body.innerText.includes('New conversation')"))
    await click('Chat history')
    await clickText('[data-command-id^="thread-"] [data-command-label]', 'Beta thread')
    assert.ok(await js("!document.querySelector('dialog[open]')"))
    await waitForThread('Beta thread')
    await switchProject('Beta', 'Alpha')
    await until(previewHas('42'), 'Switching back from New Chat restores the preview')
    await click('Close main.ts')
    assert.ok(await js("document.body.innerText.includes('No file open')"))
    await selectView('Chat View', 'chat')
    assert.ok(await js("!document.querySelector('nav[aria-label=\"Workspace activity\"]')"))
    assert.ok(await js("document.querySelector('textarea[aria-label=\"Message\"]').getClientRects().length > 0"))
    assert.ok(await composerHasHint())
    assert.ok(await noMockComposerControls())
    await click('Filter threads')
    await clickText('[role=menuitem]', 'All threads')
    const sidebarTitles = () => js(`[...document.querySelectorAll('[aria-label="Conversation history"] [data-sidebar-item]')]
      .map(el => el.getAttribute('aria-label')).sort()`)
    assert.deepEqual(await sidebarTitles(), ['Alpha thread', 'Beta thread', 'Unassigned thread'])
    await click('Projects (All threads)')
    assert.deepEqual(await projectNames(), ['Alpha', 'Beta'])
    assert.equal(await currentProject(), undefined)
    await closeDialog()
    await click('New chat')
    assert.ok(await js(`!!document.querySelector('[data-command-id="new-thread"]')`))
    assert.ok(!await js(`document.querySelector('[data-command-id="history"]')`))
    assert.equal(await js(`document.querySelector('[data-command-id="choose-project"] [data-command-label]').textContent`), 'New thread in...')
    assert.ok(await js(`!!document.querySelector('[data-command-id="add-project"]')`))
    assert.deepEqual((await launcherRecent()).sort(), ['Alpha thread', 'Beta thread', 'Unassigned thread'])
    await clickText('[data-command-id]', 'New thread in...')
    assert.deepEqual(await projectNames(), ['Alpha', 'Beta'])
    await clickText('[data-command-id]', 'Beta')
    assert.ok(await js("!document.querySelector('dialog[open]')"))
    await click('Filter threads')
    await clickText('[role=menuitem]', 'All threads')
    await click('Unassigned thread')
    await waitForThread('Unassigned thread')
    await selectView('Editor View', 'editor')
    assert.ok(await js("document.body.innerText.includes('No project selected')"))
    assert.ok(!await js("document.querySelector('input[type=file]')"))
    await click('Chat history')
    assert.ok(await dialogTextHas('No project selected'))
    assert.deepEqual(await historyTitles(), [])
    await closeDialog()
    await switchProject(undefined, 'Alpha')
    assert.ok(await js("!!document.querySelector('input[type=file]')"))
    await waitForThread('Alpha thread')
    assert.deepEqual(errors, [])
    console.log('PASS: Electron Editor palette 44px/12px metrics, arrow and Enter navigation, grouped History actions, project scope, drafts, and Chat View; no renderer errors')
    app.exit(0)
  } catch (error) { console.error(error, errors); app.exit(1) }
  finally {
    win.destroy()
    try {
      rmSync(temp, { recursive: true, force: true })
    } catch {
      // Electron may still have temporary profile files locked during shutdown.
    }
  }
}).catch(error => { console.error(error); app.exit(1) })

// The Kata Library page with its library in a Google Drive folder, against a stand-in Drive connector.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { canonical } from '../../scripts/drive-snapshot-core.mjs'
import { chromium } from 'playwright'

const page0 = readFileSync(new URL('../../', import.meta.url).pathname + 'artifact/kata-library.html', 'utf8')
const hash = (l) => createHash('sha256').update(canonical(l)).digest('hex')
const lib = { version: 1, commands: { hello: { title: 'Say hello', gate: 'continue', instruction: 'Print hello.' }, bye: { title: 'Say bye', gate: 'continue', instruction: 'Print bye.' } }, modes: { greet: { name: 'Greet', steps: ['hello', 'bye'] } } }
const snap = (seq, library, by, basedOn) => ({ title: `kata-library ${String(seq).padStart(6, '0')} 2026-12-18T10-0${seq}-00Z 000${seq}.json`, text: JSON.stringify({ kata: 'library-snapshot', format: 1, sequence: seq, savedAt: '2026-12-18T10:00:00Z', basedOn, libraryHash: hash(library), savedBy: by, library }) })
const first = snap(1, lib, 'mac-b', null)

function stub({ files, canAdd = true, failFirst = null, tools = ['search_files', 'download_file_content', 'create_file', 'get_file_metadata', 'trash_file'] }) {
  return `<script>(() => {
  const drive = window.__drive = { files: new Map(${JSON.stringify(files.map((f, i) => [`f${i + 1}`, f]))}), n: ${files.length}, created: [], failFirst: ${JSON.stringify(failFirst)},
    folders: { mydrive: { title: 'My Drive' }, folder1: { title: 'Kata', parent: 'mydrive' }, team: { title: 'Team', parent: 'mydrive' }, shared1: { title: 'Shared Kata', parent: 'elsewhere', shared: true } } };
  const FOLDER = 'application/vnd.google-apps.folder';
  const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const mcp = {
    listTools: async () => ({ servers: [{ server: 'Google Drive', authStatus: 'connected', tools: (window.__tools || ${JSON.stringify(tools)}).map(name => ({ name })) }] }),
    callTool: async (server, tool, input) => {
      if (drive.failFirst) { const code = drive.failFirst; drive.failFirst = null; throw { code, message: code }; }
      if (tool === 'search_files' && input.query.includes(FOLDER)) {
        const parent = input.query.includes('sharedWithMe') ? null : (/parentId = '([^']+)'/.exec(input.query) || [])[1];
        const at = parent === 'root' ? 'mydrive' : parent;
        return { payload: { files: Object.entries(drive.folders).filter(([, f]) => parent ? f.parent === at : f.shared).map(([id, f]) => ({ id, title: f.title, mimeType: FOLDER })) } };
      }
      if (tool === 'search_files') return { payload: { files: [...drive.files].map(([id, f]) => ({ id, title: f.title })) } };
      if (tool === 'download_file_content') return { payload: { id: input.fileId, content: b64(drive.files.get(input.fileId).text) } };
      if (tool === 'get_file_metadata') {
        if (input.fileId === 'elsewhere') throw { code: 'tool_error', message: 'File not found' };
        const f = drive.folders[input.fileId];
        return { payload: { ...(f ? { title: f.title, mimeType: FOLDER, ...(f.parent ? { parentId: f.parent } : {}) } : {}), capabilities: { canAddChildren: ${canAdd}, canTrash: true } } };
      }
      if (tool === 'trash_file') { drive.files.delete(input.fileId); return { payload: {} }; }
      if (tool === 'create_file' && input.contentMimeType === FOLDER) { const id = 'nf' + (++drive.n); drive.folders[id] = { title: input.title, parent: input.parentId || 'mydrive' }; return { payload: { id, title: input.title, mimeType: FOLDER } }; }
      if (tool === 'create_file') { drive.files.set('f' + (++drive.n), { title: input.title, text: input.textContent }); drive.created.push(input.title); return { payload: { id: 'f' + drive.n } }; }
    },
  };
  const db = {
    collection: () => ({ onSnapshot: () => { window.__dbSubscribed = true; return () => {}; } }),
    doc: (path) => ({ get: async () => ({ exists: path === 'settings/storage', data: () => ({ kind: 'drive', folder: 'https://drive.google.com/drive/folders/folder1', folderId: 'folder1' }) }), set: async () => { (window.__dbWrites ||= []).push(path); }, delete: async () => { (window.__dbWrites ||= []).push(path); } }),
  };
  window.claude = { use: async (n) => n === 'db' ? db : n === 'mcp' ? mcp : n === 'user' ? { canEdit: async () => true } : n === 'permissions' ? { manage: async () => {} } : null };
})();</script>`
}

const b = await chromium.launch()
let failed = 0
const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok  ' : 'FAIL', m) }
async function open(opts) {
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 }, locale: 'en-US' })
  const errors = []; p.on('pageerror', e => errors.push(String(e)))
  // A secure origin, as a claude.ai artifact has: crypto.subtle exists only there.
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>${stub(opts)}${page0}</body></html>`
  await p.route('https://kata.test/', r => r.fulfill({ status: 200, contentType: 'text/html', body: html }))
  await p.goto('https://kata.test/', { waitUntil: 'networkidle' })
  await p.waitForTimeout(300)
  return { p, errors }
}

// 1. Load, edit, save as a new snapshot
{
  const { p, errors } = await open({ files: [first] })
  ok((await p.textContent('#status')).includes('Google Drive 000001, mac-b, synced'), `status names the snapshot: ${await p.textContent('#status')}`)
  ok(await p.$('[data-kind="mode"][data-id="greet"]') !== null, 'the mode from Drive is listed')
  ok(!(await p.evaluate(() => window.__dbSubscribed)), 'the page database is not subscribed in Drive mode')
  await p.click('[data-kind="command"][data-id="hello"]'); await p.click('[data-act="edit"]')
  await p.fill('#f-title', 'Say hello there'); await p.click('[data-act="save"]'); await p.waitForTimeout(300)
  const created = await p.evaluate(() => window.__drive.created)
  ok(created.length === 1 && created[0].startsWith('kata-library 000002 '), `a save writes snapshot 000002: ${created}`)
  const saved = await p.evaluate(() => JSON.parse([...window.__drive.files.values()].find(f => f.title.startsWith('kata-library 000002')).text))
  ok(saved.library.commands.hello.title === 'Say hello there' && saved.basedOn === 'kata-library 000001 2026-12-18T10-01-00Z 0001.json' && saved.savedBy === 'Kata Library page', 'the snapshot carries the edit, its base and the label')
  const dbWrites = await p.evaluate(() => (window.__dbWrites || []).filter(w => w !== 'settings/page'))
  ok(dbWrites.length === 0, `nothing of the library is written to the page database, only its version: ${dbWrites}`)
  // Someone else saves; this page's next edit merges onto it
  await p.evaluate(({ t }) => { const s = JSON.parse(t); window.__drive.files.set('other', { title: 'kata-library 000003 2026-12-18T10-09-00Z 0099.json', text: t }); }, { t: snap(3, { ...lib, commands: { ...lib.commands, hello: { ...lib.commands.hello, title: 'Say hello there' }, bye: { title: 'Bye bye', gate: 'continue', instruction: 'Print bye.' } } }, 'mac-c', 'x').text })
  await p.click('[data-kind="mode"][data-id="greet"]'); await p.click('[data-act="edit"]')
  await p.fill('#f-desc', 'Hello, then bye'); await p.click('[data-act="save"]'); await p.waitForTimeout(400)
  const newest = await p.evaluate(() => JSON.parse([...window.__drive.files.values()].sort((a, b) => a.title < b.title ? 1 : -1)[0].text))
  ok(newest.sequence === 4 && newest.library.commands.bye.title === 'Bye bye' && newest.library.modes.greet.description === 'Hello, then bye', `the next save merges the other save in: ${newest.sequence}`)
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
}

// 2. A clash shows the conflict panel and writes nothing
{
  const { p, errors } = await open({ files: [first] })
  await p.evaluate(({ t }) => window.__drive.files.set('other', { title: 'kata-library 000002 2026-12-18T10-09-00Z 0099.json', text: t }), { t: snap(2, { ...lib, commands: { ...lib.commands, hello: { title: 'Theirs', gate: 'continue', instruction: 'Print hello.' } } }, 'mac-c', null).text })
  await p.click('[data-kind="command"][data-id="hello"]'); await p.click('[data-act="edit"]')
  await p.fill('#f-title', 'Mine'); await p.click('[data-act="save"]'); await p.waitForTimeout(400)
  ok((await p.textContent('#editor')).includes('Someone else changed the same thing'), 'the conflict panel shows')
  ok((await p.evaluate(() => window.__drive.created.length)) === 0, 'nothing was written')
  await p.click('[data-act="drive-reload"]'); await p.waitForTimeout(300)
  await p.click('[data-kind="command"][data-id="hello"]')
  ok((await p.textContent('#editor')).includes('Theirs'), 'loading the newest shows their version')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
}

// 3. Permission first refused, then allowed; and a read-only folder
{
  const { p, errors } = await open({ files: [first], failFirst: 'approval_required' })
  ok((await p.textContent('#editor')).includes('Kata needs your permission'), 'a refused permission explains itself')
  await p.click('[data-act="drive-retry"]'); await p.waitForTimeout(300)
  ok(await p.$('[data-kind="mode"][data-id="greet"]') !== null, 'Allow Google Drive loads the library')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
  const r = await open({ files: [first], canAdd: false })
  await r.p.click('[data-kind="command"][data-id="hello"]')
  ok((await r.p.textContent('#status')).includes('View only') && (await r.p.$('[data-act="edit"]')) === null, 'a folder this viewer cannot add to is read only')
  await r.p.close()
}

// 3b. Sync: picks up someone else's save and keeps an open edit; says so when nothing is new; a failure keeps the library
{
  const { p, errors } = await open({ files: [first] })
  ok(await p.isVisible('#btn-sync'), 'Sync is in the toolbar in Drive mode')
  ok(/synced \d/.test(await p.textContent('#status')), `the status says when it synced: ${await p.textContent('#status')}`)
  await p.click('#btn-sync'); await p.waitForTimeout(200)
  ok((await p.textContent('#toasts, body')).includes('Already up to date'), 'a sync with nothing new says so')
  await p.click('[data-kind="command"][data-id="hello"]'); await p.click('[data-act="edit"]'); await p.fill('#f-title', 'Draft title')
  await p.evaluate(({ t }) => window.__drive.files.set('other', { title: 'kata-library 000002 2026-12-18T10-09-00Z 0099.json', text: t }), { t: snap(2, { ...lib, commands: { ...lib.commands, bye: { title: 'Bye from mac-c', gate: 'continue', instruction: 'Print bye.' } } }, 'mac-c', null).text })
  await p.click('#btn-sync'); await p.waitForTimeout(300)
  ok((await p.textContent('body')).includes('Synced snapshot 000002 by mac-c'), 'a sync names the newer snapshot and who saved it')
  ok((await p.textContent('#status')).includes('000002, mac-c'), 'the status shows the new snapshot')
  ok(await p.inputValue('#f-title') === 'Draft title', 'an edit in progress stays open through a sync')
  ok(await p.$('[data-sync-notice]') === null, 'a sync that did not touch the open item adds no notice')
  await p.click('[data-act="save"]'); await p.waitForTimeout(300)
  await p.click('[data-kind="command"][data-id="bye"]'); await p.click('[data-act="edit"]'); await p.fill('#f-title', 'My bye')
  await p.evaluate(({ t }) => window.__drive.files.set('other2', { title: 'kata-library 000009 2026-12-18T11-00-00Z 0099.json', text: t }), { t: snap(9, { ...lib, commands: { ...lib.commands, hello: { title: 'Draft title', gate: 'continue', instruction: 'Print hello.' }, bye: { title: 'Their bye', gate: 'continue', instruction: 'Print bye.' } } }, 'mac-c', null).text })
  await p.click('#btn-sync'); await p.waitForTimeout(300)
  ok((await p.textContent('[data-sync-notice]') || '').includes('mac-c changed this command in snapshot 000009') && await p.inputValue('#f-title') === 'My bye', 'a sync that changed the open item says so and keeps the edit')
  await p.click('[data-act="cancel"]'); await p.waitForTimeout(100)
  const kept = await p.evaluate(() => JSON.parse([...window.__drive.files.values()].find(f => f.title.startsWith('kata-library 000003')).text))
  ok(kept.library.commands.bye.title === 'Bye from mac-c' && kept.library.commands.hello.title === 'Draft title', 'the save after a sync keeps both changes')
  ok(!(await p.textContent('#status')).includes('(you)'), 'without a label of your own, nobody is marked (you)')
  await p.evaluate(() => localStorage.setItem('kata.savedBy', 'Kata Library page'))
  await p.click('[data-kind="command"][data-id="hello"]'); await p.click('[data-act="edit"]'); await p.fill('#f-title', 'Hello again'); await p.click('[data-act="save"]'); await p.waitForTimeout(300)
  ok((await p.textContent('#status')).includes('(you)'), 'with your own label, your snapshot is marked (you)')
  await p.evaluate(() => { window.__drive.failFirst = 'rate_limited' })
  await p.click('#btn-sync'); await p.waitForTimeout(200)
  ok((await p.textContent('body')).includes('Sync failed: Google Drive is busy') && await p.$('[data-kind="mode"][data-id="greet"]') !== null, 'a failed sync explains itself and keeps the library')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
}

// ----- Settings: where the library lives -----
function stub2({ settings, pageEditor = true, settingsFail = false, failFirst = null, coll = null, canAdd = true }) {
  return `<script>(() => {
  const drive = window.__drive = { files: new Map(${JSON.stringify([['f1', first]])}), n: 1, created: [], failFirst: ${JSON.stringify(failFirst)} };
  const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const mcp = {
    listTools: async () => ({ servers: [] }),
    callTool: async (server, tool, input) => {
      if (drive.failFirst) { const code = drive.failFirst; drive.failFirst = null; throw { code, message: code }; }
      if (tool === 'search_files') return { payload: { files: [...drive.files].map(([id, f]) => ({ id, title: f.title })) } };
      if (tool === 'download_file_content') return { payload: { content: b64(drive.files.get(input.fileId).text) } };
      if (tool === 'get_file_metadata') return { payload: { mimeType: input.fileId === 'folder1' ? 'application/vnd.google-apps.folder' : 'application/json', capabilities: { canAddChildren: ${canAdd}, canTrash: true } } };
      if (tool === 'trash_file') { drive.files.delete(input.fileId); return { payload: {} }; }
      if (tool === 'create_file') { drive.files.set('f' + (++drive.n), { title: input.title, text: input.textContent }); drive.created.push(input.title); return { payload: {} }; }
    },
  };
  const coll = window.__coll = ${JSON.stringify(coll || { commands: { old: { title: 'Old command', gate: 'continue', instruction: 'Old.' } }, modes: {} })};
  const subs = window.__subs = [];
  window.__settings = ${JSON.stringify(settings)};
  window.__notify = () => subs.forEach(([c, cb]) => cb({ docs: Object.entries(coll[c]).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: false } }));
  const db = {
    collection: (c) => ({ onSnapshot: (cb) => { window.__dbSubscribed = (window.__dbSubscribed || 0) + 1; subs.push([c, cb]); setTimeout(() => cb({ docs: Object.entries(coll[c]).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: false } }), 0); return () => { const i = subs.findIndex(x => x[1] === cb); if (i >= 0) subs.splice(i, 1); }; } }),
    doc: (path) => ({
      get: async () => { if (${settingsFail}) throw new Error('down'); return { exists: path === 'settings/storage' && !!window.__settings, data: () => window.__settings }; },
      set: async (d) => { if (path === 'settings/storage') window.__settings = d; else { const [c, id] = path.split('/'); coll[c][id] = d; } },
      delete: async () => {},
    }),
  };
  window.claude = { use: async (n) => n === 'db' ? db : n === 'mcp' ? mcp : n === 'user' ? { canEdit: async () => ${pageEditor} } : null };
})();</script>`
}
async function open2(opts) {
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 }, locale: 'en-US' })
  const errors = []; p.on('pageerror', e => errors.push(String(e)))
  const html = `<!doctype html><html><head><meta charset="utf-8"></head><body>${stub2(opts)}${page0}</body></html>`
  await p.route('https://kata.test/', r => r.fulfill({ status: 200, contentType: 'text/html', body: html }))
  await p.goto('https://kata.test/', { waitUntil: 'networkidle' })
  await p.waitForTimeout(300)
  return { p, errors }
}

// 3d. Choosing a folder: browse My Drive, make a new folder, use it; the folder's path shows in Settings
{
  const { p, errors } = await open({ files: [first] })
  await p.click('#btn-settings'); await p.waitForTimeout(400)
  ok((await p.textContent('[data-folder-path]')).includes('My Drive › Kata') && (await p.$('a[href*="drive.google.com/drive/folders/folder1"]')) !== null, 'Settings shows the folder as a path, with Open in Google Drive')
  await p.click('[data-act="picker-open-root"]'); await p.waitForTimeout(200)
  ok((await p.textContent('[data-picker]')).includes('Kata') && (await p.textContent('[data-picker]')).includes('Team') && await p.isDisabled('[data-act="picker-use"]'), 'the chooser lists My Drive folders, and My Drive itself cannot be used')
  await p.click('[data-act="picker-open"][data-id="team"]'); await p.waitForTimeout(200)
  await p.click('[data-act="picker-naming"]'); await p.fill('#f-newfolder', 'Kata library'); await p.click('[data-act="picker-create"]'); await p.waitForTimeout(300)
  const crumbs = await p.textContent('.crumbs')
  ok(crumbs.includes('My Drive') && crumbs.includes('Team') && crumbs.includes('Kata library'), 'a new folder is made inside the open one, and opened')
  await p.click('[data-act="picker-use"]'); await p.waitForTimeout(200)
  const id = await p.evaluate(() => Object.keys(window.__drive.folders).find(k => k.startsWith('nf')))
  ok((await p.inputValue('#f-folder')).endsWith(`/folders/${id}`) && (await p.textContent('#editor')).includes('Chosen: My Drive › Team › Kata library'), 'Use fills in the folder and shows its path')
  await p.uncheck('#f-copy'); await p.click('[data-act="settings-save"]'); await p.waitForTimeout(500)
  ok((await p.textContent('[data-folder-path]')).includes('My Drive › Team › Kata library'), 'after Save, Settings shows the new folder by its path')
  await p.click('[data-act="picker-open-root"]'); await p.waitForTimeout(200); await p.click('[data-act="picker-scope"][data-scope="shared"]'); await p.waitForTimeout(200)
  ok((await p.textContent('[data-picker]')).includes('Shared Kata'), 'Shared with me lists folders others shared')
  await p.click('[data-act="picker-open"][data-id="shared1"]'); await p.waitForTimeout(200); await p.click('[data-act="picker-use"]'); await p.waitForTimeout(100)
  ok((await p.textContent('#editor')).includes('Chosen: … › Shared Kata'), 'a shared folder shows from where it is visible')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
}

// 3c. claude.ai offers the page no Drive tools, or only some: say which, and where to turn them on, before any call fails
{
  const { p, errors } = await open({ files: [first], tools: [] })
  const text = await p.textContent('#editor')
  ok(text.includes('does not let this page use search_files, download_file_content, create_file, get_file_metadata, trash_file') && await p.$('a[href="https://claude.ai/settings/connectors"]') !== null, 'no tools offered: the page names them and links to the connector settings')
  ok((await p.evaluate(() => window.__drive.created.length)) === 0 && (await p.textContent('#status')).includes('tools turned off'), 'and calls nothing')
  ok((await p.$$('ol.help-steps li')).length === 3 && await p.$('[data-act="drive-manage"]') !== null && await p.$('ol.help-steps [data-act="drive-retry"]') !== null, 'the help walks through the page permission, the connector tools, and Try again')
  await p.click('#btn-settings')
  const check = await p.textContent('#editor')
  ok(check.includes('Where your commands and modes are stored') && check.includes('5 of the 5 tools Kata uses are not allowed for this page') && (await p.$$('ul.tool-check .no')).length === 5, 'Settings shows where they are stored and which Google Drive tools are not allowed')
  await p.click('[data-kind="mode"][data-id="greet"]').catch(() => {})
  // The viewer turns the tools on, then presses Try again: the page starts over and loads the library.
  await p.evaluate(() => { window.__tools = ['search_files', 'download_file_content', 'create_file', 'get_file_metadata', 'trash_file'] })
  await p.click('[data-act="drive-retry"]'); await p.waitForTimeout(400)
  ok(await p.$('[data-kind="mode"][data-id="greet"]') !== null && (await p.textContent('#status')).includes('000001'), 'after the tools are turned on, Try again loads the library')
  // Saving the folder it already uses checks Google Drive again instead of stopping.
  await p.click('#btn-settings'); await p.click('[data-act="settings-save"]'); await p.waitForTimeout(400)
  ok((await p.textContent('#toast')).includes('Checking Google Drive again') && (await p.textContent('#status')).includes('000001'), 'saving the same folder re-checks Google Drive')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
  const r = await open({ files: [first], tools: ['search_files', 'download_file_content'] })
  ok(await r.p.$('[data-kind="mode"][data-id="greet"]') !== null && (await r.p.textContent('#toast')).includes('Read only here: turn on create_file, get_file_metadata, trash_file'), 'read tools only: the library shows, read only, and the page says what to turn on')
  await r.p.close()
}
// 4. An editor moves the page to a Drive folder; a late database update cannot bring the old library back
{
  const { p, errors } = await open2({ settings: null })
  ok(await p.$('[data-kind="command"][data-id="old"]') !== null && !(await p.isVisible('#btn-sync')), 'the page starts on its own database, with no Sync button')
  await p.click('#btn-settings')
  await p.check('input[name="f-store"][value="drive"]')
  await p.fill('#f-folder', 'https://drive.google.com/drive/folders/folder1')
  await p.uncheck('#f-copy')
  await p.click('[data-act="settings-save"]'); await p.waitForTimeout(500)
  const saved = await p.evaluate(() => window.__settings)
  ok(saved && saved.kind === 'drive' && saved.folderId === 'folder1', `the setting is saved: ${JSON.stringify(saved)}`)
  ok(await p.$('[data-kind="mode"][data-id="greet"]') !== null && await p.$('[data-kind="command"][data-id="old"]') === null, 'the library now comes from Drive')
  await p.evaluate(() => window.__notify()); await p.waitForTimeout(100)
  ok(await p.$('[data-kind="command"][data-id="old"]') === null, 'a late database update does not bring the old library back')
  ok((await p.textContent('#editor')).includes('/kata-setup --drive https://drive.google.com/drive/folders/folder1'), 'Settings gives the terminal line')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
}

// 5. A file, not a folder, is refused and nothing is saved
{
  const { p } = await open2({ settings: null })
  await p.click('#btn-settings'); await p.check('input[name="f-store"][value="drive"]')
  await p.fill('#f-folder', 'https://drive.google.com/file/d/notafolder/view?id=notafolder123')
  await p.click('[data-act="settings-save"]'); await p.waitForTimeout(300)
  ok((await p.evaluate(() => window.__settings)) === null, 'a link to a file is refused and nothing is saved')
  await p.close()
}

// 6. Someone who is not a page editor, and a setting that could not be read, cannot change where the library lives
{
  const r1 = await open2({ settings: null, pageEditor: false })
  await r1.p.click('#btn-settings')
  ok(await r1.p.$('[data-act="settings-save"]') === null && (await r1.p.textContent('#editor')).includes('Only people with edit access'), 'a viewer who is not a page editor cannot save it')
  await r1.p.close()
  const r2 = await open2({ settings: null, settingsFail: true })
  await r2.p.click('#btn-settings')
  ok(await r2.p.$('[data-act="settings-save"]') === null && (await r2.p.textContent('#editor')).includes('could not read this setting'), 'a setting that could not be read cannot be overwritten')
  await r2.p.close()
}

// 7. The label reaches the next snapshot; Settings opens while Drive fails; moving back reconnects the database
{
  const { p, errors } = await open2({ settings: { kind: 'drive', folder: 'folder1', folderId: 'folder1', updatedAt: 't0' } })
  await p.click('#btn-settings'); await p.fill('#f-label', 'studio-mac'); await p.click('[data-act="settings-label"]')
  await p.click('#btn-home'); await p.click('[data-kind="command"][data-id="hello"]'); await p.click('[data-act="edit"]')
  await p.fill('#f-title', 'Hi'); await p.click('[data-act="save"]'); await p.waitForTimeout(400)
  const last = await p.evaluate(() => JSON.parse([...window.__drive.files.values()].sort((a, b) => a.title < b.title ? 1 : -1)[0].text))
  ok(last.savedBy === 'studio-mac', `the label reaches the next snapshot: ${last.savedBy}`)
  const before = await p.evaluate(() => window.__dbSubscribed || 0)
  await p.click('#btn-settings'); await p.check('input[name="f-store"][value="db"]'); await p.uncheck('#f-copy')
  await p.click('[data-act="settings-save"]'); await p.waitForTimeout(400)
  ok((await p.evaluate(() => window.__dbSubscribed || 0)) > before && await p.$('[data-kind="command"][data-id="old"]') !== null, 'moving back to the page reconnects its database')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
  const f = await open2({ settings: { kind: 'drive', folder: 'folder1', folderId: 'folder1' }, failFirst: 'server_not_connected' })
  ok((await f.p.textContent('#editor')).includes('Connect Google Drive'), 'a Drive problem shows its fix')
  await f.p.click('#btn-settings')
  ok((await f.p.textContent('#editor')).includes('/kata-setup --drive folder1'), 'Settings still opens while Drive fails')
  await f.p.close()
}

// 8. Move with a copy: the page's library into the folder and back, every field kept, nothing deleted, a dry run first
{
  const rich = {
    commands: {
      hello: { title: 'Say hello', gate: 'continue', instruction: 'Print hello.' },
      ship: { title: 'Ship it', slash: 'kata-ship', gate: 'stop-on-fail', instruction: 'Run {{param.checks}} then ship.', params: { checks: { default: 'mise run ci', description: 'What to run' } } },
    },
    modes: { release: { name: 'Release', slash: 'kata-release', description: 'Ship a release', argsHint: '<version>', steps: ['hello', { command: 'ship', gate: 'confirm', when: 'args.version', params: { checks: 'npm test' } }] } },
  }
  const { p, errors } = await open2({ settings: null, coll: rich })
  const pageBefore = await p.evaluate(() => JSON.stringify(window.__coll))
  await p.click('#btn-settings'); await p.check('input[name="f-store"][value="drive"]')
  await p.fill('#f-folder', 'https://drive.google.com/drive/folders/folder1'); await p.click('[data-act="settings-save"]'); await p.waitForTimeout(400)
  const plan = await p.textContent('[data-move-plan]')
  ok(/Commands: 1 new.*ship.*0 replaced.*1 already the same.*1 only there, kept.*bye/s.test(plan) && /Modes: 1 new.*release.*1 only there, kept.*greet/s.test(plan), `the dry run lists what the copy does: ${plan.replace(/\s+/g, ' ')}`)
  ok((await p.evaluate(() => window.__settings)) === null && (await p.evaluate(() => window.__drive.created.length)) === 0, 'the dry run writes nothing')
  await p.click('[data-act="move-confirm"]'); await p.waitForTimeout(500)
  const snapDoc = await p.evaluate(() => JSON.parse([...window.__drive.files.values()].sort((a, b) => a.title < b.title ? 1 : -1)[0].text))
  const strip = (o) => JSON.parse(JSON.stringify(o, (k, v) => k === 'updatedAt' ? undefined : v))
  ok(JSON.stringify(strip(snapDoc.library.commands.ship)) === JSON.stringify(rich.commands.ship) && JSON.stringify(strip(snapDoc.library.modes.release)) === JSON.stringify(rich.modes.release) && snapDoc.library.commands.bye && snapDoc.library.modes.greet, 'the folder gets every field, and keeps its own items')
  ok((await p.evaluate(() => window.__settings))?.kind === 'drive' && await p.$('[data-kind="command"][data-id="ship"]') !== null, 'then the page switches to the folder')
  ok((await p.evaluate(() => JSON.stringify(window.__coll))) === pageBefore, 'nothing in the page itself was changed or deleted')
  // and back
  const filesBefore = await p.evaluate(() => window.__drive.files.size)
  await p.click('#btn-settings'); await p.check('input[name="f-store"][value="db"]'); await p.click('[data-act="settings-save"]'); await p.waitForTimeout(400)
  const back = await p.textContent('[data-move-plan]')
  ok(/Commands: 1 new.*bye/s.test(back) && /Modes: 1 new.*greet/s.test(back), `the way back has its own dry run: ${back.replace(/\s+/g, ' ')}`)
  await p.click('[data-act="move-confirm"]'); await p.waitForTimeout(500)
  const coll = await p.evaluate(() => window.__coll)
  ok(coll.commands.bye && coll.modes.greet && JSON.stringify(strip(coll.commands.ship)) === JSON.stringify(rich.commands.ship) && JSON.stringify(strip(coll.modes.release)) === JSON.stringify(rich.modes.release), 'the page gets the folder library back with every field')
  ok((await p.evaluate(() => window.__drive.files.size)) === filesBefore && (await p.evaluate(() => window.__settings)).kind === 'db', 'nothing in the folder was deleted, and the page lives in itself again')
  // Cancel writes nothing
  await p.click('#btn-settings'); await p.check('input[name="f-store"][value="drive"]'); await p.fill('#f-folder', 'https://drive.google.com/drive/folders/folder1'); await p.click('[data-act="settings-save"]'); await p.waitForTimeout(300)
  const n = await p.evaluate(() => window.__drive.files.size)
  await p.click('[data-act="move-cancel"]')
  ok(await p.$('[data-move-plan]') === null && (await p.evaluate(() => window.__drive.files.size)) === n && (await p.evaluate(() => window.__settings)).kind === 'db', 'Cancel writes nothing')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
}

// 9. The move's safety: a stale dry run is shown again, a folder you cannot write to is refused, the backup holds both sides
{
  const { p, errors } = await open2({ settings: null })
  await p.click('#btn-settings'); await p.check('input[name="f-store"][value="drive"]')
  await p.fill('#f-folder', 'https://drive.google.com/drive/folders/folder1'); await p.click('[data-act="settings-save"]'); await p.waitForTimeout(400)
  await p.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('no clipboard')) })
  await p.click('[data-act="move-backup"]'); await p.waitForTimeout(200)
  const backup = JSON.parse(await p.textContent('[data-move-backup]'))
  ok(backup.shown.commands.old && backup.destination.commands.hello && backup.destination.modes.greet, 'the backup holds the shown library and the destination')
  await p.evaluate(({ t }) => window.__drive.files.set('late', { title: 'kata-library 000002 2026-12-18T12-00-00Z 0099.json', text: t }), { t: snap(2, { ...lib, commands: { ...lib.commands, old: { title: 'Their old', gate: 'continue', instruction: 'X.' } } }, 'mac-c', null).text })
  const created = await p.evaluate(() => window.__drive.created.length)
  await p.click('[data-act="move-confirm"]'); await p.waitForTimeout(400)
  ok((await p.evaluate(() => window.__drive.created.length)) === created && (await p.evaluate(() => window.__settings)) === null && /1 replaced.*old/s.test(await p.textContent('[data-move-plan]')), 'a dry run that went stale copies nothing and shows the new plan')
  ok((await p.textContent('[data-move-plan]')).includes('Back up first'), 'replacing something asks for a backup first')
  ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
  await p.close()
  const r = await open2({ settings: null, canAdd: false })
  await r.p.click('#btn-settings'); await r.p.check('input[name="f-store"][value="drive"]')
  await r.p.fill('#f-folder', 'https://drive.google.com/drive/folders/folder1'); await r.p.click('[data-act="settings-save"]'); await r.p.waitForTimeout(400)
  ok(await r.p.$('[data-move-plan]') === null && (await r.p.textContent('#toast')).includes('cannot add files to that folder'), 'a folder you cannot add to is refused before any dry run')
  await r.p.close()
  const f = await open2({ settings: { kind: 'drive', folder: 'folder1', folderId: 'folder1', updatedAt: 't' }, failFirst: 'server_unavailable' })
  await f.p.click('#btn-settings'); await f.p.check('input[name="f-store"][value="db"]'); await f.p.click('[data-act="settings-save"]'); await f.p.waitForTimeout(300)
  ok(await f.p.$('[data-move-plan]') === null && (await f.p.textContent('#toast')).includes('not loaded'), 'a library that did not load is never copied')
  await f.p.close()
}

await b.close()
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1) }

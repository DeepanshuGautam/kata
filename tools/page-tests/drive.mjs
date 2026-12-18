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

function stub({ files, canAdd = true, failFirst = null }) {
  return `<script>(() => {
  const drive = window.__drive = { files: new Map(${JSON.stringify(files.map((f, i) => [`f${i + 1}`, f]))}), n: ${files.length}, created: [], failFirst: ${JSON.stringify(failFirst)} };
  const b64 = (s) => btoa(String.fromCharCode(...new TextEncoder().encode(s)));
  const mcp = {
    listTools: async () => ({ servers: [{ server: 'Google Drive', authStatus: 'connected', tools: [] }] }),
    callTool: async (server, tool, input) => {
      if (drive.failFirst) { const code = drive.failFirst; drive.failFirst = null; throw { code, message: code }; }
      if (tool === 'search_files') return { payload: { files: [...drive.files].map(([id, f]) => ({ id, title: f.title })) } };
      if (tool === 'download_file_content') return { payload: { id: input.fileId, content: b64(drive.files.get(input.fileId).text) } };
      if (tool === 'get_file_metadata') return { payload: { capabilities: { canAddChildren: ${canAdd}, canTrash: true } } };
      if (tool === 'trash_file') { drive.files.delete(input.fileId); return { payload: {} }; }
      if (tool === 'create_file') { drive.files.set('f' + (++drive.n), { title: input.title, text: input.textContent }); drive.created.push(input.title); return { payload: { id: 'f' + drive.n } }; }
    },
  };
  const db = {
    collection: () => ({ onSnapshot: () => { window.__dbSubscribed = true; return () => {}; } }),
    doc: (path) => ({ get: async () => ({ exists: path === 'settings/storage', data: () => ({ kind: 'drive', folder: 'x', folderId: 'folder1' }) }), set: async () => { window.__dbWrite = true; }, delete: async () => {} }),
  };
  window.claude = { use: async (n) => n === 'db' ? db : n === 'mcp' ? mcp : n === 'user' ? { canEdit: async () => true } : n === 'permissions' ? { manage: async () => {} } : null };
})();</script>`
}

const b = await chromium.launch()
let failed = 0
const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok  ' : 'FAIL', m) }
async function open(opts) {
  const p = await b.newPage({ viewport: { width: 1280, height: 1000 } })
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
  ok((await p.textContent('#status')).includes('Google Drive · 000001 · mac-b · you can edit'), `status names the snapshot: ${await p.textContent('#status')}`)
  ok(await p.$('[data-kind="mode"][data-id="greet"]') !== null, 'the mode from Drive is listed')
  ok(!(await p.evaluate(() => window.__dbSubscribed)), 'the page database is not subscribed in Drive mode')
  await p.click('[data-kind="command"][data-id="hello"]'); await p.click('[data-act="edit"]')
  await p.fill('#f-title', 'Say hello there'); await p.click('[data-act="save"]'); await p.waitForTimeout(300)
  const created = await p.evaluate(() => window.__drive.created)
  ok(created.length === 1 && created[0].startsWith('kata-library 000002 '), `a save writes snapshot 000002: ${created}`)
  const saved = await p.evaluate(() => JSON.parse([...window.__drive.files.values()].find(f => f.title.startsWith('kata-library 000002')).text))
  ok(saved.library.commands.hello.title === 'Say hello there' && saved.basedOn === 'kata-library 000001 2026-12-18T10-01-00Z 0001.json' && saved.savedBy === 'Kata Library page', 'the snapshot carries the edit, its base and the label')
  ok(!(await p.evaluate(() => window.__dbWrite)), 'nothing is written to the page database')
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
  ok((await r.p.textContent('#status')).includes('read only') && (await r.p.$('[data-act="edit"]')) === null, 'a folder this viewer cannot add to is read only')
  await r.p.close()
}
await b.close()
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1) }

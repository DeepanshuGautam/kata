// The Kata Library page with its library in the page's database, against an in-memory store: editing,
// params and conditions, modes as steps, export and import, rename and delete. `mise run test:page`.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'
const root = new URL('../../', import.meta.url).pathname.replace(/\/$/, '')
const lib = JSON.parse(readFileSync(`${root}/schemas/samples/library-v2.json`, 'utf8'))
const page0 = readFileSync(`${root}/artifact/kata-library.html`, 'utf8')
const stub = `<script>(() => { const store = ${JSON.stringify({ commands: lib.commands, modes: lib.modes })}; window.__store = store; const subs = [];
 const snap = (c) => ({ docs: Object.entries(store[c] || {}).map(([id, d]) => ({ id, exists: true, data: () => d })), metadata: { fromCache: false } });
 const notify = () => subs.forEach(([c, cb]) => cb(snap(c)));
 const db = { collection: (c) => ({ onSnapshot: (cb) => { subs.push([c, cb]); setTimeout(() => cb(snap(c)), 0); return () => {}; } }),
   doc: (path) => { const [c, id] = path.split('/'); return { set: async (d) => { (store[c] ||= {})[id] = JSON.parse(JSON.stringify(d)); notify(); }, update: async (d) => { store[c][id] = { ...store[c][id], ...d }; notify(); }, delete: async () => { delete store[c][id]; notify(); } }; } };
 window.claude = { use: async (n) => n === 'db' ? db : n === 'user' ? { canEdit: async () => true } : null }; })();</script>`
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 1000 } })
const errors = []; p.on('pageerror', e => errors.push(String(e)))
await p.setContent(`<!doctype html><html><head><meta charset="utf-8"></head><body>${stub}${page0}</body></html>`, { waitUntil: 'networkidle' })
await p.click('[data-kind="mode"][data-id="release"]')
const text = await p.textContent('#editor')
let failed = 0
const ok = (c, m) => { if (!c) failed++; console.log(c ? 'ok  ' : 'FAIL', m) }
ok(text.includes('Runs its steps here: verify'), 'mode step shows the mode it runs')
ok(text.includes('when param:docs=yes'), 'condition pill')
ok(text.includes('check=mise run test'), 'step params shown')
ok(text.includes('confirm · step'), 'gate override marked')
ok(!!(await p.$('[data-copy="/kata release"]')), 'copy button on the mode run line')
// edit: condition and params on step 4, add the check mode as a step, save
await p.click('[data-act="edit"]')
await p.fill('[data-when="3"]', 'issues:none')
await p.fill('[data-params="3"]', 'target=main; bad name=x')
await p.selectOption('#f-add', 'mode:check'); await p.click('[data-act="addstep"]')
await p.click('[data-act="save"]')
let steps = await p.evaluate(() => window.__store.modes.release.steps)
ok(JSON.stringify(steps[3]) === JSON.stringify({ command: 'ship', gate: 'confirm', when: 'issues:none', params: { target: 'main' } }), `step 4 saved: ${JSON.stringify(steps[3])}`)
ok(JSON.stringify(steps[4]) === JSON.stringify({ mode: 'check' }), `mode step added: ${JSON.stringify(steps[4])}`)
ok(JSON.stringify(steps[0]) === JSON.stringify({ mode: 'check' }), 'existing mode step kept')
// command params
await p.click('[data-kind="command"][data-id="verify"]')
ok((await p.textContent('#editor')).includes('check = mise run ci'), 'command params listed')
await p.click('[data-act="edit"]')
await p.fill('#f-params', 'check = npm test  # the checks\nlevel = full')
await p.click('[data-act="save"]')
const params = await p.evaluate(() => window.__store.commands.verify.params)
ok(JSON.stringify(params) === JSON.stringify({ check: { default: 'npm test', description: 'the checks' }, level: { default: 'full' } }), `command params saved: ${JSON.stringify(params)}`)
// export and import
await p.click('#btn-export')
const exported = JSON.parse(await p.textContent('#export-json'))
ok(exported.version === 2 && exported.modes.release.steps[0].mode === 'check' && exported.commands.verify.params.level, 'export is version 2 with steps and params')
await p.fill('#import-json', JSON.stringify({ version: 2, commands: { hello: { title: 'Hello', instruction: 'Say hi.', gate: 'continue' } }, modes: {} }))
await p.click('[data-act="import"]'); ok(!(await p.evaluate(() => 'hello' in window.__store.commands)), 'first import click only asks')
await p.click('[data-act="import"]'); await p.waitForTimeout(100)
ok(await p.evaluate(() => window.__store.commands.hello?.title === 'Hello'), 'second click imports')
await p.fill('#import-json', '{"version":3,"commands":{},"modes":{}}'); await p.click('[data-act="import"]')
ok((await p.textContent('#toast')).includes('newer Kata'), 'version 3 refused')
// rename a command that a mode uses: the mode is repointed, the old id is gone
await p.click('[data-kind="command"][data-id="docs"]')
await p.click('[data-act="edit"]')
await p.fill('#f-id', 'write-docs')
await p.click('[data-act="rename"]'); await p.click('[data-act="rename"]'); await p.waitForTimeout(150)
const after = await p.evaluate(() => ({ old: 'docs' in window.__store.commands, nu: 'write-docs' in window.__store.commands, step: JSON.stringify(window.__store.modes.release.steps) }))
ok(!after.old && after.nu && after.step.includes('"write-docs"') && !after.step.includes('"docs"'), `rename repoints the mode: ${after.step}`)
// delete with the second click
await p.click('[data-kind="command"][data-id="hello"]')
await p.click('[data-act="edit"]')
await p.click('[data-act="delete"]'); await p.click('[data-act="delete"]'); await p.waitForTimeout(100)
ok(await p.evaluate(() => !('hello' in window.__store.commands)), 'delete removes the command')
ok(errors.length === 0, `no page errors ${errors.join(' | ')}`)
await b.close()
if (failed) { console.error(`${failed} check(s) failed`); process.exit(1) }

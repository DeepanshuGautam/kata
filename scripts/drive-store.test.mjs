// Tests for scripts/drive-store.mjs against a fake Google Drive folder. `node --test scripts/drive-store.test.mjs`.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { test } from 'node:test'

import { canonical } from './drive-snapshot-core.mjs'
import { applyChanges, createDriveStore, INLINE_LIMIT, payloadText } from './drive-store.mjs'

const sha256 = async (t) => createHash('sha256').update(t).digest('hex')
const hashLib = (l) => createHash('sha256').update(canonical(l)).digest('hex')
const b64 = (s) => Buffer.from(s, 'utf8').toString('base64')
const cmd = (title) => ({ title, gate: 'continue', instruction: `Do ${title}.` })
const lib = (commands) => ({ version: 1, commands: Object.fromEntries(Object.entries(commands).map(([k, v]) => [k, cmd(v)])), modes: {} })

/** A fake folder behind the connector's tools, with hooks to fail or to race. */
function fakeDrive({ pageSize = 100 } = {}) {
  const files = new Map() // id -> { title, text, canTrash }
  let n = 0
  const drive = {
    files, calls: [], failCreate: null, beforeCreate: null, foreignTrash: false,
    put(title, text, canTrash = true) { const id = `f${++n}`; files.set(id, { title, text, canTrash }); return id },
    snapshot(sequence, library, by = 'other', basedOn = null, damaged = false) {
      const title = `kata-library ${String(sequence).padStart(6, '0')} 2026-12-18T10-0${sequence % 10}-00Z ${String(sequence).padStart(4, '0')}.json`
      this.put(title, JSON.stringify({ kata: 'library-snapshot', format: 1, sequence, savedAt: '2026-12-18T10:00:00Z', basedOn, libraryHash: damaged ? '0'.repeat(64) : hashLib(library), savedBy: by, library }))
      return title
    },
    titles() { return [...files.values()].map(f => f.title).sort() },
    async callTool(tool, input) {
      drive.calls.push(tool)
      if (tool === 'search_files') {
        const all = [...files.entries()].map(([id, f]) => ({ id, title: f.title }))
        const start = Number(input.pageToken ?? 0)
        const page = all.slice(start, start + pageSize)
        return { files: page, ...(start + pageSize < all.length ? { nextPageToken: String(start + pageSize) } : {}) }
      }
      if (tool === 'download_file_content') return { id: input.fileId, mimeType: 'application/json', content: b64(files.get(input.fileId).text) }
      if (tool === 'get_file_metadata') {
        const f = files.get(input.fileId)
        return { capabilities: { canAddChildren: true, canTrash: f ? f.canTrash : true } }
      }
      if (tool === 'trash_file') { files.delete(input.fileId); return {} }
      if (tool === 'create_file') {
        if (drive.beforeCreate) { const b = drive.beforeCreate; drive.beforeCreate = null; await b() }
        const text = input.textContent ?? (input.base64Content ? '<file route>' : '')
        if (drive.failCreate) { const f = drive.failCreate; drive.failCreate = null; if (f.landed) drive.put(input.title, text); throw { code: f.code } }
        drive.put(input.title, text)
        drive.lastCreate = input
        return { id: 'new' }
      }
      throw new Error(`unknown tool ${tool}`)
    },
  }
  return drive
}

const store = (drive, extra = {}) => createDriveStore({ callTool: drive.callTool, sha256, folderId: 'folder1', label: 'page-a', now: () => new Date('2026-12-18T11:00:00Z'), random: 0xabc, ...extra })

test('payloadText reads every form the download can take, non-ASCII included', () => {
  const text = JSON.stringify({ kata: 'library-snapshot', title: 'こんにちは · ナマステ' })
  assert.equal(payloadText({ id: 'x', content: b64(text) }), text)
  assert.equal(payloadText(b64(text)), text)
  assert.equal(payloadText({ content: [{ type: 'resource', resource: { blob: b64(text) } }] }), text)
  assert.equal(payloadText(JSON.parse(text)), text)
  assert.equal(payloadText({ content: 'not base64 at all!' }), undefined)
})

test('an empty folder is an empty library, and the first save is snapshot 000001 based on nothing', async () => {
  const d = fakeDrive()
  const s = store(d)
  assert.deepEqual((await s.load()).library, { version: 1, commands: {}, modes: {} })
  const r = await s.save([{ op: 'set', coll: 'commands', id: 'hello', doc: cmd('Hello') }])
  assert.equal(r.written, 'kata-library 000001 2026-12-18T11-00-00Z 0abc.json')
  assert.equal(JSON.parse(d.files.get('f1').text).basedOn, null)
})

test('load takes the newest valid snapshot, passes a damaged one over, and never reads damage as empty', async () => {
  const d = fakeDrive()
  const first = d.snapshot(1, lib({ a: 'A' }))
  d.snapshot(2, lib({ a: 'tampered' }), 'other', first, true)
  const r = await store(d).load()
  assert.equal(r.name, first)
  assert.equal(r.skipped[0].problems[0], 'libraryHash does not match the library')

  const bad = fakeDrive()
  bad.snapshot(1, lib({ a: 'A' }), 'other', null, true)
  await assert.rejects(() => store(bad).load(), e => e.code === 'no_valid_snapshot')
})

test('a save that changes nothing writes nothing', async () => {
  const d = fakeDrive()
  d.snapshot(1, lib({ a: 'A' }))
  const s = store(d)
  await s.load()
  assert.equal((await s.save([{ op: 'set', coll: 'commands', id: 'a', doc: cmd('A') }])).written, null)
  assert.equal(d.files.size, 1)
})

test('a save merges onto a snapshot someone else wrote meanwhile', async () => {
  const d = fakeDrive()
  const first = d.snapshot(1, lib({ a: 'A', b: 'B' }))
  const s = store(d)
  await s.load()
  d.snapshot(2, lib({ a: 'A', b: 'B2' }), 'mac-b', first)
  const r = await s.save([{ op: 'set', coll: 'commands', id: 'c', doc: cmd('C') }])
  assert.equal(r.merged, true)
  assert.match(r.written, /^kata-library 000003 /)
  assert.deepEqual(Object.keys(r.library.commands).sort(), ['a', 'b', 'c'])
  assert.equal(r.library.commands.b.title, 'B2')
})

test('a conflict is returned and nothing is written', async () => {
  const d = fakeDrive()
  const first = d.snapshot(1, lib({ a: 'A' }))
  const s = store(d)
  await s.load()
  d.snapshot(2, lib({ a: 'A2' }), 'mac-b', first)
  const r = await s.save([{ op: 'set', coll: 'commands', id: 'a', doc: cmd('A1') }])
  assert.equal(r.conflicts[0].id, 'a')
  assert.equal(d.files.size, 2)
})

test('a write that fails ambiguously counts when the listing shows it, and fails when it does not', async () => {
  const d = fakeDrive()
  d.snapshot(1, lib({ a: 'A' }))
  const s = store(d)
  await s.load()
  d.failCreate = { code: 'upstream_error', landed: true }
  assert.match((await s.save([{ op: 'set', coll: 'commands', id: 'b', doc: cmd('B') }])).written, /^kata-library 000002 /)

  const d2 = fakeDrive()
  d2.snapshot(1, lib({ a: 'A' }))
  const s2 = store(d2)
  await s2.load()
  d2.failCreate = { code: 'server_unavailable', landed: false }
  await assert.rejects(() => s2.save([{ op: 'set', coll: 'commands', id: 'b', doc: cmd('B') }]), e => e.code === 'server_unavailable')
  d2.failCreate = { code: 'not_granted', landed: false }
  await assert.rejects(() => s2.save([{ op: 'set', coll: 'commands', id: 'b', doc: cmd('B') }]), e => e.code === 'not_granted')
})

test('a large library goes through the file route, or is refused without it', async () => {
  const big = lib({ a: 'A' })
  big.commands.a.instruction = 'x'.repeat(INLINE_LIMIT)
  const d = fakeDrive()
  await assert.rejects(() => store(d).save([{ op: 'set', coll: 'commands', id: 'a', doc: big.commands.a }]), e => e.code === 'too_large')
  const d2 = fakeDrive()
  await store(d2, { fileArgs: true }).save([{ op: 'set', coll: 'commands', id: 'a', doc: big.commands.a }])
  assert.equal(d2.lastCreate.textContent, undefined)
  assert.equal(d2.lastCreate.base64Content.$file.type, 'application/json')
})

test('the folder keeps the newest two; a snapshot this viewer may not trash is left and reported', async () => {
  const d = fakeDrive()
  const first = d.snapshot(1, lib({ a: 'A' }))
  d.files.get('f1').canTrash = false
  const second = d.snapshot(2, lib({ a: 'A', b: 'B' }), 'other', first)
  const s = store(d)
  await s.load()
  const r = await s.save([{ op: 'set', coll: 'commands', id: 'c', doc: cmd('C') }])
  assert.deepEqual(r.keptForOthers, [first])
  assert.deepEqual(r.pruned, [])
  await s.save([{ op: 'set', coll: 'commands', id: 'd', doc: cmd('D') }])
  assert.equal(d.titles().includes(second), false)
})

test('a listing that spans several pages is read whole', async () => {
  const d = fakeDrive({ pageSize: 1 })
  d.snapshot(1, lib({ a: 'A' }))
  const third = d.snapshot(3, lib({ a: 'A3' }))
  d.snapshot(2, lib({ a: 'A2' }))
  assert.equal((await store(d).load()).name, third)
})

test('applyChanges sets and deletes without touching the original', () => {
  const l = lib({ a: 'A' })
  const out = applyChanges(l, [{ op: 'delete', coll: 'commands', id: 'a' }, { op: 'set', coll: 'modes', id: 'm', doc: { name: 'M', steps: [] } }])
  assert.equal(l.commands.a.title, 'A')
  assert.deepEqual(Object.keys(out.commands), [])
  assert.deepEqual(Object.keys(out.modes), ['m'])
})

test('a label given as a function is read at each save', async () => {
  const d = fakeDrive()
  let label = 'first'
  const s = store(d, { label: () => label })
  await s.save([{ op: 'set', coll: 'commands', id: 'a', doc: cmd('A') }])
  label = 'second'
  const r = await s.save([{ op: 'set', coll: 'commands', id: 'b', doc: cmd('B') }])
  const saved = [...d.files.values()].map(f => JSON.parse(f.text))
  assert.deepEqual(saved.map(x => x.savedBy).sort(), ['first', 'second'])
  assert.match(r.written, /^kata-library 000002 /)
})

test('a copy plan says what a copy adds, replaces and leaves, and deletes nothing', async () => {
  const { copyPlan } = await import('./drive-snapshot-core.mjs')
  const src = { version: 1, commands: { a: cmd('A'), b: cmd('B'), c: cmd('C') }, modes: { m: { name: 'M', steps: ['a'] } } }
  const dst = { version: 1, commands: { b: cmd('B'), c: cmd('Other C'), d: cmd('D') }, modes: { m: { name: 'M', steps: ['a'], updatedAt: 'x' } } }
  const plan = copyPlan(src, dst)
  assert.deepEqual(plan.commands, { add: ['a'], replace: ['c'], same: ['b'], keep: ['d'] })
  assert.deepEqual(plan.modes, { add: [], replace: [], same: ['m'], keep: [] })
  assert.deepEqual(copyPlan(src, { commands: {}, modes: {} }).commands.add, ['a', 'b', 'c'])
})

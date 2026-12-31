// Tests for scripts/drive-snapshot.mjs: names, ordering, canonical form, merge, retention and the command line.
// `node --test scripts/drive-snapshot.test.mjs`.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { compareVersions } from './drive-snapshot-core.mjs'
import { canonical, checkFolder, folderId, libraryHash, makeSnapshot, merge, newestName, newestValid, nextName, parseName, prunable } from './drive-snapshot.mjs'

const HERE = dirname(fileURLToPath(import.meta.url))
const SAMPLES = join(HERE, '..', 'schemas', 'samples', 'drive')
const SCRIPT = join(HERE, 'drive-snapshot.mjs')
const cli = (...args) => { const r = spawnSync('node', [SCRIPT, ...args], { encoding: 'utf8' }); return { code: r.status, out: r.stdout ? JSON.parse(r.stdout) : null } }

const cmd = (title, extra = {}) => ({ title, gate: 'continue', instruction: `Do ${title}.`, ...extra })
const lib = (commands, modes = {}) => ({ version: 1, commands, modes })
const BASE = lib({ a: cmd('A'), b: cmd('B'), c: cmd('C') }, { m: { name: 'M', steps: ['a', 'b'] } })

test('a snapshot name parses; conflict copies and temp files do not', () => {
  assert.deepEqual(parseName('kata-library 000124 2026-12-18T10-05-09Z 7f3a.json'), { sequence: 124, time: '2026-12-18T10-05-09Z', random: '7f3a' })
  assert.equal(parseName('kata-library 000124 2026-12-18T10-05-09Z 7f3a (1).json'), null)
  assert.equal(parseName('.kata-library 000124 2026-12-18T10-05-09Z 7f3a.json.tmp'), null)
  assert.equal(parseName('kata-library 000124 2026-12-18T10:05:09.123Z 7f3a.json'), null)
})

test('the next name follows the newest sequence, whatever the clock says', () => {
  const newest = 'kata-library 000124 2026-12-18T10-05-09Z 7f3a.json'
  const behind = nextName(newest, new Date('2026-12-18T09:00:00.456Z'), 0x0b1)
  assert.equal(behind, 'kata-library 000125 2026-12-18T09-00-00Z 00b1.json')
  assert.equal(newestName([newest, behind, 'kata-library 000125 2026-12-18T09-00-00Z 00b1 (1).json', 'notes.txt']), behind)
  assert.equal(nextName(null, new Date('2026-12-18T10:00:00Z'), 1), 'kata-library 000001 2026-12-18T10-00-00Z 0001.json')
  // A sibling with the same sequence from another machine: the next save still goes one past it.
  assert.equal(nextName(newestName([newest, 'kata-library 000124 2026-12-18T10-05-10Z 0001.json']), new Date('2026-12-18T10:06:00Z'), 2).slice(13, 19), '000125')
})

test('canonical form ignores timestamps, step shorthand and key order, and hashes non-ASCII text the same way twice', () => {
  const a = { version: 2, exportedAt: 'x', commands: { r: { title: 'R', instruction: 'Do.', updatedAt: '1' } }, modes: { m: { name: 'M', steps: [{ command: 'r' }] } } }
  const b = { modes: { m: { steps: ['r'], name: 'M' } }, commands: { r: { instruction: 'Do.', title: 'R', updatedAt: '2' } }, version: 2 }
  assert.equal(canonical(a), canonical(b))
  assert.equal(libraryHash(a), libraryHash(b))
  assert.notEqual(libraryHash(b), libraryHash({ ...b, modes: { m: { name: 'M', steps: [{ command: 'r', gate: 'confirm' }] } } }))
  const jp = lib({ r: cmd('レビュー · Überprüfung') })
  assert.equal(libraryHash(JSON.parse(JSON.stringify(jp))), libraryHash(jp))
})

test('merge takes each side\'s own changes and the higher version', () => {
  const mine = lib({ a: cmd('A', { gate: 'confirm' }), b: cmd('B'), c: cmd('C'), d: cmd('D') }, BASE.modes)
  const theirs = { ...lib({ a: cmd('A'), b: cmd('B2'), c: cmd('C') }, BASE.modes), version: 2 }
  delete theirs.commands.c
  theirs.modes = { m: { name: 'M', steps: ['a', 'b'] } }
  const r = merge(BASE, mine, theirs)
  assert.ok(r.library, JSON.stringify(r.conflicts))
  assert.equal(r.library.commands.a.gate, 'confirm')      // mine
  assert.equal(r.library.commands.b.title, 'B2')           // theirs
  assert.equal(r.library.commands.c, undefined)            // their delete
  assert.equal(r.library.commands.d.title, 'D')            // my add
  assert.equal(r.library.version, 2)
})

test('merge reports every kind of conflict and writes nothing', () => {
  const both = merge(BASE, lib({ ...BASE.commands, a: cmd('A1') }, BASE.modes), lib({ ...BASE.commands, a: cmd('A2') }, BASE.modes))
  assert.equal(both.conflicts[0].why, 'changed differently on both sides')
  const { a: _a, ...noA } = BASE.commands
  const delChange = merge(BASE, lib({ ...noA }, { m: { name: 'M', steps: ['b'] } }), lib({ ...BASE.commands, a: cmd('A2') }, BASE.modes))
  assert.equal(delChange.conflicts.find(c => c.id === 'a').why, 'deleted here, changed there')
  const added = merge(BASE, lib({ ...BASE.commands, z: cmd('Z1') }, BASE.modes), lib({ ...BASE.commands, z: cmd('Z2') }, BASE.modes))
  assert.equal(added.conflicts[0].why, 'added by both, differently')
  // Their delete of c is fine on its own, but my new mode needs c: a dangling step.
  const { c: _c, ...noC } = BASE.commands
  const dangling = merge(BASE, lib(BASE.commands, { ...BASE.modes, n: { name: 'N', steps: ['c'] } }), lib(noC, BASE.modes))
  assert.match(dangling.conflicts[0].why, /mode n has a step for command c, which does not exist/)
  const slash = merge(BASE, lib({ ...BASE.commands, a: cmd('A', { slash: 'go' }) }, BASE.modes), lib({ ...BASE.commands, b: cmd('B', { slash: 'go' }) }, BASE.modes))
  assert.match(slash.conflicts[0].why, /slash \/go is used by/)
})

test('the newest valid snapshot is used; a damaged newer one is skipped with its reason', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kata-drive-'))
  const first = makeSnapshot(BASE, null, 'test', new Date('2026-12-18T10:00:00Z'), 1)
  writeFileSync(join(dir, first.name), JSON.stringify(first.snapshot))
  const second = makeSnapshot(lib({ a: cmd('A') }), first.name, 'test', new Date('2026-12-18T10:01:00Z'), 2)
  writeFileSync(join(dir, second.name), JSON.stringify({ ...second.snapshot, library: lib({ a: cmd('tampered') }) }))
  writeFileSync(join(dir, 'kata-library 000003 2026-12-18T10-02-00Z 0003.json'), '{ half a fi')
  const r = newestValid(dir)
  assert.equal(r.name, first.name)
  assert.deepEqual(r.skipped.map(s => s.name.slice(13, 19)), ['000003', '000002'])
  assert.match(r.skipped[1].problems[0], /libraryHash does not match/)
  rmSync(dir, { recursive: true })
})

test('retention keeps the newest two snapshots and ignores other files', () => {
  const names = ['kata-library 000001 2026-12-18T10-00-00Z 0001.json', 'kata-library 000002 2026-12-18T10-01-00Z 0002.json', 'kata-library 000003 2026-12-18T10-02-00Z 0003.json', 'kata-library 000003 2026-12-18T10-02-00Z 0003 (1).json', 'notes.md']
  assert.deepEqual(prunable(names), ['kata-library 000001 2026-12-18T10-00-00Z 0001.json'])
})

test('a folder id comes out of every kind of Drive link', () => {
  assert.equal(folderId('https://drive.google.com/drive/folders/1AbC-dEf_GhIjKlMnOp'), '1AbC-dEf_GhIjKlMnOp')
  assert.equal(folderId('https://drive.google.com/drive/u/0/folders/1AbC-dEf_GhIjKlMnOp?resourcekey=0-xyz'), '1AbC-dEf_GhIjKlMnOp')
  assert.equal(folderId('https://drive.google.com/open?id=1AbC-dEf_GhIjKlMnOp'), '1AbC-dEf_GhIjKlMnOp')
  assert.equal(folderId('1AbC-dEf_GhIjKlMnOp'), '1AbC-dEf_GhIjKlMnOp')
  assert.equal(folderId('my library'), null)
})

test('the command line writes, reads, merges and prunes a local folder', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kata-drive-cli-'))
  const work = mkdtempSync(join(tmpdir(), 'kata-drive-work-'))
  writeFileSync(join(work, 'base.json'), JSON.stringify(BASE))
  assert.equal(cli('newest', dir).code, 1)
  for (let i = 0; i < 3; i++) assert.equal(cli('write', dir, '--library', join(work, 'base.json'), '--by', 'test').code, 0)
  assert.equal(readdirSync(dir).filter(n => parseName(n)).length, 3)
  assert.equal(readdirSync(dir).some(n => n.endsWith('.tmp')), false)
  const newest = cli('newest', dir)
  assert.equal(newest.out.sequence, 3)
  assert.equal(cli('prune', dir, '--delete').out.deleted.length, 1)
  assert.equal(readdirSync(dir).filter(n => parseName(n)).length, 2)
  writeFileSync(join(work, 'mine.json'), JSON.stringify(lib({ ...BASE.commands, a: cmd('A1') }, BASE.modes)))
  writeFileSync(join(work, 'theirs.json'), JSON.stringify(lib({ ...BASE.commands, a: cmd('A2') }, BASE.modes)))
  const clash = cli('merge', '--base', join(work, 'base.json'), '--mine', join(work, 'mine.json'), '--theirs', join(work, 'theirs.json'))
  assert.equal(clash.code, 2)
  assert.equal(clash.out.conflicts[0].id, 'a')
  const snapFile = join(dir, newest.out.name)
  assert.equal(cli('base', '--snapshot', snapFile, '--name', newest.out.name, '--out', join(work, 'drive-base.json')).code, 0)
  assert.equal(JSON.parse(readFileSync(join(work, 'drive-base.json'), 'utf8')).name, newest.out.name)
  rmSync(dir, { recursive: true }); rmSync(work, { recursive: true })
})

test('the sample snapshots form a valid chain with matching hashes', () => {
  assert.deepEqual(checkFolder(SAMPLES), [])
})

test('compareVersions orders X.Y.Z versions and refuses anything else', () => {
  assert.ok(compareVersions('0.2.0', '0.2.1') < 0)
  assert.ok(compareVersions('0.10.0', '0.9.9') > 0)
  assert.equal(compareVersions('0.2.1', '0.2.1'), 0)
  assert.equal(compareVersions('0.2', '0.2.1'), null)
  assert.equal(compareVersions(undefined, '0.2.1'), null)
})

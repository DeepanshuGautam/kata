// Tests for scripts/drive-snapshot.mjs: names, ordering, canonical form and the sample folder. `node --test scripts/drive-snapshot.test.mjs`.
import assert from 'node:assert/strict'
import { dirname, join } from 'node:path'
import { test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { canonical, checkFolder, libraryHash, newestName, nextName, parseName } from './drive-snapshot.mjs'

const SAMPLES = join(dirname(fileURLToPath(import.meta.url)), '..', 'schemas', 'samples', 'drive')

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
})

test('canonical form ignores timestamps, step shorthand and key order', () => {
  const a = { version: 2, exportedAt: 'x', commands: { r: { title: 'R', instruction: 'Do.', updatedAt: '1' } }, modes: { m: { name: 'M', steps: [{ command: 'r' }] } } }
  const b = { modes: { m: { steps: ['r'], name: 'M' } }, commands: { r: { instruction: 'Do.', title: 'R', updatedAt: '2' } }, version: 2 }
  assert.equal(canonical(a), canonical(b))
  assert.equal(libraryHash(a), libraryHash(b))
  const c = { ...b, modes: { m: { name: 'M', steps: [{ command: 'r', gate: 'confirm' }] } } }
  assert.notEqual(libraryHash(b), libraryHash(c))
})

test('the sample snapshots form a valid chain with matching hashes', () => {
  assert.deepEqual(checkFolder(SAMPLES), [])
})

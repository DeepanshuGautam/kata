// Tests for scripts/typecheck.mjs: which declarations it picks, and the tsconfig it writes. `node --test scripts/typecheck.test.mjs`.
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'

import { choose, findCandidates, tsconfigFor, writtenBy } from './typecheck.mjs'

const header = (v) => `// Written by Claude Code ${v}.\ndeclare module 'claude-code' {}\n`

function fixture() {
  const base = mkdtempSync(join(tmpdir(), 'kata-tc-test-'))
  const repo = join(base, 'repo'), temp = join(base, 'tmp')
  const skill = (ver, hash) => {
    const dir = join(temp, 'bundled-skills', ver, hash, 'plugin-authoring', 'types')
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, 'claude-code.d.ts'), header(ver))
    return join(dir, 'claude-code.d.ts')
  }
  const plugin = (ver) => {
    mkdirSync(join(repo, '.claude-plugin', 'types', 'claude-code'), { recursive: true })
    writeFileSync(join(repo, '.claude-plugin', 'types', 'claude-code', 'index.d.ts'), header(ver))
  }
  mkdirSync(repo, { recursive: true })
  return { base, repo, temp, skill, plugin, done: () => rmSync(base, { recursive: true, force: true }) }
}

test('writtenBy reads the version from the first line', () => {
  const f = fixture()
  const file = f.skill('2.1.308', 'abc')
  assert.equal(writtenBy(file), '2.1.308')
  assert.equal(writtenBy(join(f.base, 'missing.d.ts')), null)
  f.done()
})

test('the installed version wins over a newer one', () => {
  const f = fixture()
  f.skill('2.1.400', 'new')
  const mine = f.skill('2.1.308', 'mine')
  const chosen = choose(findCandidates({ repo: f.repo, tempRoots: [f.temp] }), '2.1.308')
  assert.equal(chosen.path, mine)
  assert.equal(chosen.warning, null)
  f.done()
})

test('with no match, the highest version is used with a warning, and stale plugin types lose to a newer skill file', () => {
  const f = fixture()
  f.plugin('2.1.100')
  const newest = f.skill('2.1.300', 'x')
  const chosen = choose(findCandidates({ repo: f.repo, tempRoots: [f.temp] }), '2.1.308')
  assert.equal(chosen.path, newest)
  assert.match(chosen.warning, /2\.1\.300.*2\.1\.308 is installed/)
  f.done()
})

test('plugin types matching the installed version are preferred, and checked as a folder', () => {
  const f = fixture()
  f.plugin('2.1.308')
  f.skill('2.1.308', 'x')
  const chosen = choose(findCandidates({ repo: f.repo, tempRoots: [f.temp] }), '2.1.308')
  assert.equal(chosen.kind, 'plugin')
  const cfg = tsconfigFor(chosen, f.repo)
  assert.equal(cfg.include[0], join(f.repo, '.claude-plugin', 'types'))
  assert.equal(cfg.files, undefined)
  f.done()
})

test('a skill file is checked as one file, with the repository tsconfig extended', () => {
  const f = fixture()
  const file = f.skill('2.1.308', 'x')
  const cfg = tsconfigFor(choose(findCandidates({ repo: f.repo, tempRoots: [f.temp] }), '2.1.308'), f.repo)
  assert.deepEqual(cfg.files, [file])
  assert.equal(cfg.extends, join(f.repo, 'tsconfig.json'))
  assert.deepEqual(cfg.include, [join(f.repo, 'hooks'), join(f.repo, 'types')])
  f.done()
})

test('no declarations at all chooses nothing', () => {
  const f = fixture()
  assert.equal(choose(findCandidates({ repo: f.repo, tempRoots: [f.temp] }), '2.1.308'), null)
  f.done()
})

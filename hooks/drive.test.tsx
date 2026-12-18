// The mod and a Kata library in a Google Drive folder on this computer (Google Drive for desktop): it picks up
// the newest snapshot at the start and on the clock, says when someone else saved, and never goes backwards.
import { expect, test } from 'claude-code/testing'

import { canonical } from '../scripts/drive-snapshot-core.mjs'
import type { Library } from '../scripts/drive-snapshot-core.mjs'
import { CACHE, HOME, engine, newSeen, newWorld, setFile, start } from './engine.testkit'
import type { World } from './engine.testkit'

const FOLDER = '/drive/Kata Library'
const BASE = `${HOME}/.claude/kata/drive-base.json`
const PANE = {
  plugin: 'kata', component: 'Pane', requestId: 'kata',
  props: { title: 'Kata', isFocused: false, bodyColumns: 72, placement: 'dock', scroll: { offset: 0, bodyRows: 40 }, view: {} },
} as const

const lib = (commands: Record<string, string>): Library => ({
  version: 1,
  commands: Object.fromEntries(Object.entries(commands).map(([id, title]) => [id, { title, slash: `kata-${id}`, gate: 'continue', instruction: `Do ${id}.` }])),
  modes: {},
})

async function snapshot(world: World, sequence: number, library: Library, by: string, basedOn: string | null, damaged = false): Promise<string> {
  const name = `kata-library ${String(sequence).padStart(6, '0')} 2026-12-18T10-0${sequence}-00Z 00${String(sequence).padStart(2, '0')}.json`
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(library)))
  const hash = [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
  const snap = { kata: 'library-snapshot', format: 1, sequence, savedAt: '2026-12-18T10:00:00Z', basedOn, libraryHash: damaged ? '0'.repeat(64) : hash, savedBy: by, library }
  setFile(world, `${FOLDER}/${name}`, JSON.stringify(snap))
  return name
}

const DRIVE = { options: { source: 'drive', driveLabel: 'mac-a' } }
const ENV = { KATA_DRIVE_PATH: FOLDER }

test('the first sync takes the newest snapshot, registers its slash commands and writes the base, without a toast', DRIVE, async ($, on) => {
  const world = newWorld()
  const first = await snapshot(world, 1, lib({ hello: 'Say hello' }), 'mac-b', null)
  const seen = newSeen()
  engine(on, world, seen, ENV)
  await start($)

  expect(seen.registered).toContain('kata-hello')
  expect(JSON.parse(world.files.get(CACHE)?.text ?? '{}').commands.hello.title).toBe('Say hello')
  expect(JSON.parse(world.files.get(BASE)?.text ?? '{}').name).toBe(first)
  expect(seen.toasts.filter(t => t.includes('Google Drive'))).toEqual([])
  const pane = await $.ui.mount({ ...PANE, surface: 'terminal' })
  expect(await pane.find({ type: 'Text', text: /Google Drive · 000001 · mac-b/ })).toBeDefined()
  const sync = await pane.find({ type: 'Button', key: 'refresh' }) as { props?: { label?: string } } | undefined
  expect(sync?.props?.label).toBe('Sync')
  await pane.unmount()
})

test('a save from another account is picked up within one tick, with a toast naming it and what changed', DRIVE, async ($, on) => {
  const world = newWorld()
  const first = await snapshot(world, 1, lib({ hello: 'Say hello' }), 'mac-a', null)
  const seen = newSeen()
  const clock = engine(on, world, seen, ENV)
  await start($)
  await snapshot(world, 2, lib({ hello: 'Greet the user', bye: 'Say goodbye' }), 'mac-b', first)
  await clock.advance(2000)

  expect(seen.toasts).toContain('⛩ Kata library updated from Google Drive (000002, mac-b): 2 commands, 0 modes changed')
  expect(seen.registered).toContain('kata-bye')
})

test('this computer\'s own save is taken in quietly', DRIVE, async ($, on) => {
  const world = newWorld()
  const first = await snapshot(world, 1, lib({ hello: 'Say hello' }), 'mac-b', null)
  const seen = newSeen()
  const clock = engine(on, world, seen, ENV)
  await start($)
  await snapshot(world, 2, lib({ hello: 'Mine' }), 'mac-a', first)
  await clock.advance(2000)

  expect(seen.toasts.filter(t => t.includes('Google Drive'))).toEqual([])
  expect(JSON.parse(world.files.get(CACHE)?.text ?? '{}').commands.hello.title).toBe('Mine')
})

test('a damaged newest snapshot is retried once, then passed over, and the library never goes backwards', DRIVE, async ($, on) => {
  const world = newWorld()
  const first = await snapshot(world, 1, lib({ hello: 'Say hello' }), 'mac-b', null)
  const seen = newSeen()
  const clock = engine(on, world, seen, ENV)
  await start($)
  await snapshot(world, 2, lib({ hello: 'Tampered' }), 'mac-b', first, true)
  await clock.advance(2000)
  await clock.advance(2000)

  expect(JSON.parse(world.files.get(CACHE)?.text ?? '{}').commands.hello.title).toBe('Say hello')
  expect(JSON.parse(world.files.get(BASE)?.text ?? '{}').name).toBe(first)
  expect(seen.toasts.filter(t => t.includes('Google Drive'))).toEqual([])
})

test('with the artifact as the source, a Drive folder in the environment is left alone', { options: { source: 'artifact' } }, async ($, on) => {
  const world = newWorld()
  await snapshot(world, 1, lib({ hello: 'Say hello' }), 'mac-b', null)
  const seen = newSeen()
  engine(on, world, seen, ENV)
  await start($)

  expect(world.files.has(BASE)).toBe(false)
  expect(seen.writes.filter(w => w.path === CACHE)).toEqual([])
})

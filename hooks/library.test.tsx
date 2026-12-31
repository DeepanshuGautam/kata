import { expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { CACHE, PR_LIBRARY, ROOT, engine, library, newSeen, newWorld, setFile, start, typed } from './engine.testkit'
import type { Command, Mode, World } from './engine.testkit'

const REVIEW: Command = { title: 'Full self-review', slash: 'kata-review', gate: 'continue', instruction: 'Review.' }
const DOCS: Command = { title: 'Write the docs', slash: 'docs', gate: 'confirm', instruction: 'Write them.' }
const SHIP: Mode = { name: 'Ship it', slash: 'ship', steps: ['review', 'docs'] }
const URL = 'https://claude.ai/artifact/abc'

test('every command and mode with a slash name becomes a slash command', async ($, on) => {
  const world = newWorld()
  setFile(world, CACHE, library({ review: REVIEW, docs: DOCS }, { ship: SHIP, plain: { name: 'Plain', steps: ['review'] } }))
  const seen = newSeen()
  engine(on, world, seen)
  await start($)

  expect(seen.registered).toEqual(expect.arrayContaining(['kata-panel', 'kata-refresh', 'kata-review', 'docs', 'ship']))
  expect(seen.registered).not.toContain('plain')
})

test("a project's .claude/kata/library.json overrides the user's library by id and adds its own", async ($, on) => {
  const world = newWorld()
  setFile(world, CACHE, library({ review: REVIEW, docs: DOCS }, { ship: SHIP }))
  // The project runs its own docs step under another slash name, and brings a mode only it has.
  setFile(world, `${ROOT}/.claude/kata/library.json`, library(
    { docs: { ...DOCS, slash: 'project-docs', instruction: 'Write the project docs.' } },
    { release: { name: 'Release', slash: 'release', steps: ['review', 'docs'] } },
  ))
  const seen = newSeen()
  engine(on, world, seen)
  on('prompt.compose', () => ({ sections: [] }))
  await start($)

  expect(seen.registered).toEqual(expect.arrayContaining(['kata-review', 'project-docs', 'ship', 'release']))
  expect(seen.registered).not.toContain('docs')
  const run = await $.command.run(typed('release', 'v3'))
  expect(run.text).toContain('release v3')
  const composed = await $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [] })
  const config = composed.sections.find(s => s.id === 'kata:config')?.text ?? ''
  expect(config).toContain("+ 2 from the project's .claude/kata/library.json")
  expect(config).toContain('modes release, ship')
})

test('a step command runs /kata run with its arguments, a mode command runs /kata with the mode', async ($, on) => {
  const world = newWorld()
  setFile(world, CACHE, library({ review: REVIEW, docs: DOCS }, { ship: SHIP }))
  const seen = newSeen()
  const clock = engine(on, world, seen)
  await start($)

  const step = await $.command.run(typed('kata-review', '  the logging package '))
  await $.command.run(typed('ship', 'v2'))
  await clock.advance(100)

  expect(step.text).toBe('⛩ /kata run review the logging package')
  expect(seen.kataRuns).toEqual(['run review the logging package', 'ship v2'])
})

test('a namespaced /kata:kata gets /kata as a short name, and step commands run through it', async ($, on) => {
  const world = newWorld({ kataName: 'kata:kata', hasPlainKata: false })
  setFile(world, CACHE, library({ review: REVIEW }))
  const seen = newSeen()
  const clock = engine(on, world, seen)
  await start($)

  expect(seen.registered).toContain('kata')
  await $.command.run(typed('kata', 'pr toy change'))
  await $.command.run(typed('kata-review'))
  await clock.advance(100)
  expect(seen.kataRuns).toEqual(['pr toy change', 'run review'])
})

test('a renamed slash name is registered within one tick, and the old one says it is gone', async ($, on) => {
  const world = newWorld()
  setFile(world, CACHE, library({ review: REVIEW }))
  const seen = newSeen()
  const clock = engine(on, world, seen)
  await start($)

  setFile(world, CACHE, library({ review: { ...REVIEW, slash: 'self-review' } }))
  await clock.advance(2000)
  expect(seen.registered).toContain('self-review')

  await $.command.run(typed('self-review', 'x'))
  await clock.advance(100)
  expect(seen.kataRuns).toEqual(['run review x'])
  expect((await $.command.run(typed('kata-review'))).text).toMatch(/no longer in the Kata library/)
})

test('a command or mode added to the library shows up without a reload', async ($, on) => {
  const world = newWorld()
  setFile(world, CACHE, library({ review: REVIEW }))
  const seen = newSeen()
  const clock = engine(on, world, seen)
  await start($)
  expect(seen.registered).not.toContain('docs')

  setFile(world, CACHE, library({ review: REVIEW, docs: DOCS }, { ship: SHIP }))
  await clock.advance(2000)
  expect(seen.registered).toEqual(expect.arrayContaining(['docs', 'ship']))
})

test('reserved and malformed slash names are not registered', async ($, on) => {
  const world = newWorld()
  const bad = (slash: string | undefined): Command => ({ ...REVIEW, slash })
  setFile(world, CACHE, library({ a: bad('kata'), b: bad('kata-panel'), c: bad('Bad Name'), d: bad(undefined), e: bad('kata-setup') }))
  const seen = newSeen()
  engine(on, world, seen)
  await start($)
  expect(seen.registered.filter(n => !['kata-panel', 'kata-refresh'].includes(n))).toEqual([])
})

test('KATA_HOME moves the local library copy', async ($, on) => {
  const world = newWorld()
  setFile(world, '/elsewhere/kata/library.json', library({ review: REVIEW }))
  const seen = newSeen()
  engine(on, world, seen, { KATA_HOME: '/elsewhere/kata/' })
  await start($)
  expect(seen.registered).toContain('kata-review')
})

test('a fresh install has an empty library: only Kata\'s own commands are registered', async ($, on) => {
  const seen = newSeen()
  engine(on, newWorld(), seen)
  await start($)
  expect(seen.registered).toEqual(['kata-panel', 'kata-refresh'])
})

test('the example pr workflow, once in the library, registers its eight step commands', async ($, on) => {
  const world = newWorld()
  setFile(world, CACHE, PR_LIBRARY)
  const seen = newSeen()
  engine(on, world, seen)
  await start($)
  expect(seen.registered).toEqual(expect.arrayContaining(['kata-read', 'kata-implement', 'kata-review', 'kata-fix', 'kata-verify', 'kata-commit', 'kata-acceptance', 'kata-pr']))
})

test("a page whose library moved to Google Drive is not pulled, and kata:config says where it went", { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const world = newWorld({
    artifact: { decision: 'allow', commands: { docs: DOCS }, modes: { ship: SHIP }, settings: { storage: { kind: 'drive', folder: 'https://drive.google.com/drive/folders/1Moved', folderId: '1Moved' } } },
  })
  const seen = newSeen()
  const clock = engine(on, world, seen)
  on('prompt.compose', () => ({ sections: [] }))
  await start($)
  await clock.advance(3000)
  await clock.advance(2000)

  expect(seen.artifactCalls).toBe(1)
  expect(seen.writes.find(w => w.path === CACHE)).toBeUndefined()
  const composed = await $.prompt.compose({ model: 'm', promptModel: 'm', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [] })
  const config = composed.sections.find(s => s.id === 'kata:config')?.text ?? ''
  expect(config).toContain('now lives in the Google Drive folder 1Moved')
  expect(config).toContain('/kata-setup --drive 1Moved')
})

const COMPOSE = { model: 'm', promptModel: 'm', surfaces: ['terminal'], tools: [], outputStyle: null, traits: [] } as const

/** kata:config after the mod pulled a page whose settings collection holds `settings` (or failed to answer). */
async function configAfterPull($: Engine, on: On, world: World) {
  const clock = engine(on, world, newSeen())
  on('prompt.compose', () => ({ sections: [] }))
  await start($)
  await clock.advance(3000)
  await clock.advance(2000)
  const composed = await $.prompt.compose(COMPOSE)
  return composed.sections.find(s => s.id === 'kata:config')?.text ?? ''
}

test('a page that records no Kata version is called out of date, with /kata-setup --update', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const config = await configAfterPull($, on, newWorld({ artifact: { decision: 'allow', commands: { docs: DOCS }, modes: {} } }))
  expect(config).toContain('comes from a Kata older than 0.2.1')
  expect(config).toContain('this plugin is Kata 0.2.1')
  expect(config).toContain('/kata-setup --update')
})

test('a page older than the plugin is called out of date', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const older = await configAfterPull($, on, newWorld({ pluginVersion: '0.3.0', artifact: { decision: 'allow', commands: { docs: DOCS }, modes: {}, settings: { page: { kata: '0.2.1' } } } }))
  expect(older).toContain('comes from Kata 0.2.1; this plugin is Kata 0.3.0')
})

test('a page as new as the plugin gets no note', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const same = await configAfterPull($, on, newWorld({ artifact: { decision: 'allow', commands: { docs: DOCS }, modes: {}, settings: { page: { kata: '0.2.1' } } } }))
  expect(same).not.toContain('/kata-setup --update')
})

test('a page newer than the plugin (a development copy) gets no note', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const newer = await configAfterPull($, on, newWorld({ artifact: { decision: 'allow', commands: { docs: DOCS }, modes: {}, settings: { page: { kata: '0.3.0' } } } }))
  expect(newer).not.toContain('/kata-setup --update')
})

test('a page the mod could not read gets no version note', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const config = await configAfterPull($, on, newWorld({ artifact: { decision: 'ask', commands: { docs: DOCS }, modes: {} } }))
  expect(config).not.toContain('/kata-setup --update')
})

test('a page whose library moved to Google Drive is still called out of date when it is', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const config = await configAfterPull($, on, newWorld({ artifact: { decision: 'allow', commands: {}, modes: {}, settings: { storage: { kind: 'drive', folderId: '1Moved' } } } }))
  expect(config).toContain('/kata-setup --drive 1Moved')
  expect(config).toContain('comes from a Kata older than 0.2.1')
})

test('with the artifact configured and readable, the mod pulls it into the cache and registers its commands', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const world = newWorld({
    artifact: { decision: 'allow', commands: { docs: { ...DOCS, updatedAt: '2026-11-15T00:00:00Z' } }, modes: { ship: { name: 'Ship it', slash: 'ship', steps: ['docs'] } } },
  })
  const seen = newSeen()
  const clock = engine(on, world, seen)
  await start($)
  await clock.advance(3000)
  await clock.advance(2000)

  expect(seen.artifactCalls).toBe(3) // the storage setting, then commands and modes
  const written = seen.writes.find(w => w.path === CACHE)
  expect(written).toBeDefined()
  expect(JSON.parse(written?.text ?? '{}')).toEqual({ version: 1, commands: { docs: DOCS }, modes: { ship: { name: 'Ship it', slash: 'ship', steps: ['docs'] } } })
  expect(seen.registered).toEqual(expect.arrayContaining(['docs', 'ship']))
})

test('the mod never asks for permission to read the artifact', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const world = newWorld({ artifact: { decision: 'ask', commands: { docs: DOCS }, modes: {} } })
  const seen = newSeen()
  const clock = engine(on, world, seen)
  await start($)
  await clock.advance(3000)

  expect(seen.artifactCalls).toBe(0)
  const result = await $.command.run(typed('kata-refresh'))
  expect(result.text).toMatch(/could not pull the artifact here: reading the artifact would ask for permission/)
})

test('/kata-refresh pulls the artifact on demand and reports the counts', { options: { source: 'artifact', artifactUrl: URL } }, async ($, on) => {
  const world = newWorld({ artifact: { decision: 'allow', commands: { docs: DOCS }, modes: { ship: SHIP } } })
  engine(on, world, newSeen())
  await start($)

  const first = await $.command.run(typed('kata-refresh'))
  expect(first.text).toBe('Kata library pulled from the artifact: 1 modes, 1 commands.')
  const second = await $.command.run(typed('kata-refresh'))
  expect(second.text).toBe('Kata library is up to date with the artifact: 1 modes, 1 commands.')
})

/** How /config shows one of Kata's rows, after the mod's config.describe hook. */
async function row($: Engine, on: On, field: string) {
  engine(on, newWorld(), newSeen())
  await start($)
  return $.config.describe({ key: `kata.${field}`, label: field, description: 'from the manifest', isHidden: false, provider: { plugin: 'kata', tier: 'user' } } as never)
}

test('/config names the three library sources and the installed Kata', async ($, on) => {
  const source = await row($, on, 'source')
  expect(source.description).toContain('artifact: a Kata Library page on claude.ai. drive: a Google Drive folder. local:')
  expect(source.description).toContain('Installed: Kata 0.2.1.')
  expect(source.isHidden).toBe(false)
})

test('with the page as the source, /config hides the Google Drive fields and shows the page link', { options: { source: 'artifact' } }, async ($, on) => {
  expect((await row($, on, 'artifactUrl')).isHidden).toBe(false)
  for (const field of ['driveFolder', 'drivePath', 'driveLabel']) expect((await $.config.describe({ key: `kata.${field}`, label: field, isHidden: false, provider: { plugin: 'kata', tier: 'user' } } as never)).isHidden).toBe(true)
})

test('with Google Drive as the source, /config shows the Drive fields and hides an empty page link', { options: { source: 'drive' } }, async ($, on) => {
  expect((await row($, on, 'driveFolder')).isHidden).toBe(false)
  for (const field of ['drivePath', 'driveLabel']) expect((await $.config.describe({ key: `kata.${field}`, label: field, isHidden: false, provider: { plugin: 'kata', tier: 'user' } } as never)).isHidden).toBe(false)
  expect((await $.config.describe({ key: 'kata.artifactUrl', label: 'artifactUrl', isHidden: false, provider: { plugin: 'kata', tier: 'user' } } as never)).isHidden).toBe(true)
})

test('a field that holds a value stays in /config whatever the source', { options: { source: 'local', artifactUrl: URL, driveFolder: '1Folder' } }, async ($, on) => {
  expect((await row($, on, 'artifactUrl')).isHidden).toBe(false)
  expect((await $.config.describe({ key: 'kata.driveFolder', label: 'driveFolder', isHidden: false, provider: { plugin: 'kata', tier: 'user' } } as never)).isHidden).toBe(false)
  expect((await $.config.describe({ key: 'kata.drivePath', label: 'drivePath', isHidden: false, provider: { plugin: 'kata', tier: 'user' } } as never)).isHidden).toBe(true)
})

test("/config rows of other plugins and Kata's other settings are left as they are", async ($, on) => {
  const other = await row($, on, 'notify')
  expect(other).toEqual({ label: 'notify', description: 'from the manifest', isHidden: false })
  const theirs = await $.config.describe({ key: 'other.source', label: 'Source', isHidden: false, provider: { plugin: 'other', tier: 'user' } } as never)
  expect(theirs.description).toBeUndefined()
})

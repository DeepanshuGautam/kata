// A stand-in for the engine beneath the Kata mod in tests: a project folder, a home folder with an
// optional library cache, git, the /kata skill and the ArtifactData tool, each recorded for assertions.
import { mock } from 'claude-code/testing'
import type { Engine, MockClock } from 'claude-code/testing'
import type { On } from 'claude-code'

import type { KataState } from '../types'

export const ROOT = '/proj'
export const HOME = '/home/me'
export const CACHE = `${HOME}/.claude/kata/library.json`
export const STATE = `${ROOT}/.kata/state.json`

export type Command = { title: string; slash?: string; gate: string; instruction: string }
export type Mode = { name: string; slash?: string; steps: string[] }

export const library = (commands: Record<string, Command>, modes: Record<string, Mode> = {}) =>
  JSON.stringify({ version: 1, commands, modes })

const STEP_IDS = ['read', 'implement', 'review', 'fix', 'verify', 'commit', 'acceptance', 'pr']
/** The bundled library: empty. A new user starts from nothing, or from the steps library. */
export const BUNDLED = library({})

/** The example `pr` workflow's shape: the pr mode and its eight commands, each with a kata-<id> slash name. */
export const PR_LIBRARY = library(
  Object.fromEntries(STEP_IDS.map(id => [id, { title: id, slash: `kata-${id}`, gate: 'continue', instruction: `Do ${id}.` }])),
  { pr: { name: 'PR implementation', steps: STEP_IDS } },
)

export type World = {
  files: Map<string, { text: string; mtimeMs: number }>
  branch: string
  /** The /kata skill's name in the session; `kata:kata` when plugin skills are namespaced. */
  kataName: string
  /** Whether a command named `kata` already exists (the skill itself, un-namespaced). */
  hasPlainKata: boolean
  /** The version in the plugin's own manifest, `.claude-plugin/plugin.json`. */
  pluginVersion: string
  artifact?: { commands: Record<string, unknown>; modes: Record<string, unknown>; settings?: Record<string, unknown>; decision: 'allow' | 'ask' | 'deny' }
  /** A Google Drive folder behind the connector: file name -> id and text; how the download answers. */
  drive?: { files: Record<string, { id: string; text: string }>; decision: 'allow' | 'ask' | 'deny'; shape: 'base64' | 'wrapper' | 'resource' }
}

export type Seen = {
  registered: string[]
  kataRuns: string[]
  toasts: string[]
  notifications: string[]
  statuses: Array<string | undefined>
  opened: string[]
  writes: Array<{ path: string; text: string }>
  artifactCalls: number
  /** Drive connector tools the mod called through the engine's MCP client. */
  driveCalls: string[]
}

export const newWorld = (over: Partial<World> = {}): World => ({
  files: new Map(),
  branch: 'feat/logging',
  kataName: 'kata',
  hasPlainKata: true,
  pluginVersion: '0.2.1',
  ...over,
})

export const newSeen = (): Seen => ({ registered: [], kataRuns: [], toasts: [], notifications: [], statuses: [], opened: [], writes: [], artifactCalls: 0, driveCalls: [] })

let clockMs = 1000
export const setState = (world: World, state: KataState | null): void => {
  clockMs += 1000
  if (state) world.files.set(STATE, { text: JSON.stringify(state), mtimeMs: clockMs })
  else world.files.delete(STATE)
}
export const setFile = (world: World, path: string, text: string): void => {
  clockMs += 1000
  world.files.set(path, { text, mtimeMs: clockMs })
}

const lines = (docs: Record<string, unknown>) =>
  ['=== BEGIN ARTIFACT DB x ===', ...Object.entries(docs).map(([id, data]) => JSON.stringify({ id, data, version: 1 })), '=== END ARTIFACT DB x ==='].join('\n')

export function engine(on: On, world: World, seen: Seen, env: Record<string, string> = {}): MockClock {
  const clock = mock.clock(on)
  mock.env(on, { HOME, ...env })
  on('session.root', () => ({ value: ROOT }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('ui.status', (_, e) => {
    seen.statuses.push(e.text)
    return { value: undefined }
  })
  on('ui.toast', (_, e) => {
    seen.toasts.push(e.text)
    return { value: undefined }
  })
  on('ui.notify', (_, e) => {
    seen.notifications.push(e.text)
    return { value: { isSent: true, channel: 'terminal_bell' } }
  })
  // The /config menu beneath the mod: a row presents as the manifest declares it.
  on('config.describe', (_, e) => ({ label: e.label, ...(e.description === undefined ? {} : { description: e.description }), isHidden: e.isHidden }))
  on('ui.invalidate', () => ({ value: undefined }))
  on('ui.open', (_, e) => {
    seen.opened.push(e.id)
    return { value: { isPlaced: true } }
  })
  const bundled = (path: string) => world.files.has(path) ? undefined
    : path.endsWith('/library/default.json') ? { text: BUNDLED, mtimeMs: 1 }
    : path.endsWith('/.claude-plugin/plugin.json') ? { text: JSON.stringify({ name: 'kata', version: world.pluginVersion }), mtimeMs: 1 }
    : undefined
  on('fs.stat', (_, e) => {
    const f = world.files.get(e.path) ?? bundled(e.path)
    // A folder is any path some file lives under.
    if (!f && [...world.files.keys()].some(p => p.startsWith(`${e.path.replace(/\/$/, '')}/`))) return { value: { kind: 'dir', size: 0, mtimeMs: 0, isLink: false } }
    if (!f) throw new Error('ENOENT')
    return { value: { kind: 'file', size: f.text.length, mtimeMs: f.mtimeMs, isLink: false } }
  })
  on('fs.read', (_, e) => {
    const f = world.files.get(e.path) ?? bundled(e.path)
    if (!f) throw new Error('ENOENT')
    return { value: f.text }
  })
  on('fs.list', (_, e) => {
    const dir = `${(e.path ?? ROOT).replace(/\/$/, '')}/`
    const entries = [...world.files.entries()].filter(([p]) => p.startsWith(dir) && !p.slice(dir.length).includes('/'))
    return { value: entries.map(([p, f]) => ({ name: p.slice(dir.length), kind: 'file' as const, size: f.text.length, mtimeMs: f.mtimeMs, isLink: false })) }
  })
  on('fs.write', (_, e) => {
    seen.writes.push({ path: e.path, text: e.text })
    setFile(world, e.path, e.text)
    return { value: undefined }
  })
  on('process.run', (_, e) => {
    if (e.argv.join(' ') === 'git branch --show-current') return { value: { exitCode: 0, stdout: `${world.branch}\n`, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    return { value: { exitCode: 1, stdout: '', stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('command.register', (_, e) => {
    seen.registered.push(e.name)
    return { value: { command: e.name } }
  })
  on('command.list', () => ({
    value: [
      ...(world.hasPlainKata ? [{ name: 'kata', description: 'Run a Kata', source: 'plugin' as const, plugin: 'kata' }] : []),
      ...(world.kataName !== 'kata' ? [{ name: world.kataName, description: 'Run a Kata', source: 'plugin' as const, plugin: 'kata' }] : []),
    ],
  }))
  on('command.run', (_, e) => {
    if (e.command === world.kataName) seen.kataRuns.push(e.args)
    return { text: '' }
  })
  on('tool.list', () => ({
    value: [
      ...(world.artifact ? [{ name: 'ArtifactData', description: 'Artifact database', mcp: false }] : []),
      ...(world.drive ? ['search_files', 'download_file_content'].map(t => ({ name: `mcp__claude_ai_Google_Drive__${t}`, description: t, mcp: true })) : []),
    ],
  }))
  on('tool.check', (_, e) => ({
    decision: String((e as { tool?: unknown }).tool).startsWith('mcp__claude_ai_Google_Drive__') ? world.drive?.decision ?? 'deny' : world.artifact?.decision ?? 'deny',
  }))
  on('mcp.call', (_, e) => {
    const d = world.drive
    const call = e as { server: string; tool: string; args?: Record<string, unknown> }
    if (!d || call.server !== 'claude_ai_Google_Drive') return { value: { content: [{ type: 'text', text: 'not connected' }], isError: true } }
    seen.driveCalls.push(call.tool)
    if (call.tool === 'search_files') {
      const files = Object.entries(d.files).map(([title, f]) => ({ id: f.id, title }))
      return { value: { content: [{ type: 'text', text: JSON.stringify({ files }) }], isError: false } }
    }
    const entry = Object.values(d.files).find(f => f.id === call.args?.fileId)
    if (!entry) return { value: { content: [{ type: 'text', text: 'not found' }], isError: true } }
    const b64 = btoa(String.fromCharCode(...new TextEncoder().encode(entry.text)))
    const content = d.shape === 'resource' ? [{ type: 'resource', resource: { uri: `googledrive://file/${entry.id}`, mimeType: 'application/json', blob: b64 } }]
      : d.shape === 'wrapper' ? [{ type: 'text', text: JSON.stringify({ id: entry.id, mimeType: 'application/json', content: b64 }) }]
      : [{ type: 'text', text: b64 }]
    return { value: { content, isError: false } }
  })
  on('tool.call', (_, e) => {
    if (e.tool === 'ArtifactData' && world.artifact) {
      seen.artifactCalls += 1
      const collection = String((e as { collection?: unknown }).collection)
      const docs = collection === 'modes' ? world.artifact.modes : collection === 'settings' ? world.artifact.settings ?? {} : world.artifact.commands
      return { result: lines(docs), text: lines(docs) }
    }
    return { result: {} }
  })
  return clock
}

export const start = ($: Engine) => $.session.start({ cwd: ROOT, surface: 'terminal', isInteractive: true })

export const typed = (command: string, args = '') =>
  ({ command, args, origin: { kind: 'composer' }, presentation: { isFullscreen: false, columns: 120 } }) as const

export const running = (over: Partial<KataState> = {}): KataState => ({
  version: 1,
  mode: 'pr',
  modeName: 'PR implementation',
  args: 'toy change',
  status: 'running',
  startedAt: '2026-11-15T09:00:00Z',
  updatedAt: '2026-11-15T09:20:00Z',
  current: 3,
  steps: [
    { command: 'read', title: 'Read the plan', status: 'done', note: 'scope written' },
    { command: 'implement', title: 'Implement the scope', status: 'done' },
    { command: 'review', title: 'Full self-review', status: 'done', note: '10 issues found' },
    { command: 'fix', title: 'Fix every issue', status: 'running', activity: 'fixing #6 in src/log.ts', progress: { done: 5, total: 10, label: 'fixed' } },
    { command: 'verify', title: 'Lint, tests, architecture check', status: 'pending' },
  ],
  lastCommand: { command: 'review', title: 'Full self-review', finishedAt: '2026-11-15T09:15:00Z', status: 'done' },
  scope: 'Add a logging package',
  issues: Array.from({ length: 10 }, (_, i) => ({
    id: String(i + 1),
    title: `issue ${i + 1}`,
    file: 'src/log.ts',
    line: 10 + i,
    severity: i < 2 ? ('high' as const) : ('low' as const),
    status: i < 5 ? ('fixed' as const) : ('open' as const),
    step: 'review',
  })),
  ...over,
})

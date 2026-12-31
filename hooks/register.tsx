import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import { canonical, compareVersions, countChanges, parseName, snapshotShapeProblems } from '../scripts/drive-snapshot-core.mjs'
import type { Snapshot } from '../scripts/drive-snapshot-core.mjs'

import type { KataIssue, KataLibraryInfo, KataParkedRun, KataProgress, KataSeverity, KataState, KataStep, KataStepStatus, KataVerdict } from '../types'

// ---------------------------------------------------------------------------------------------
// Kata mod. It never runs a step: the /kata skill does, writing <project>/.kata/state.json.
// The mod mirrors that file into a band, the status line, a pane, toasts and notifications; keeps
// the library's commands and modes registered as slash commands; and guards commit trailers.
// ---------------------------------------------------------------------------------------------

const PANE = 'kata'
/** A project's own commands and modes, committed with it; they override the user's library by id. */
const PROJECT_LIBRARY = '.claude/kata/library.json'
const STATE_FILE = '.kata/state.json'
/** Runs set aside while another run has the project, one file per run; `/kata resume` brings one back. */
const PARKED_DIR = '.kata/parked'
const run = atom({ plugin: 'kata', key: 'run' } as const, null)
const isBandHidden = atom({ plugin: 'kata', key: 'isBandHidden' } as const, false)
const library = atom({ plugin: 'kata', key: 'library' } as const, null)
const branch = atom({ plugin: 'kata', key: 'branch' } as const, null)
const minute = atom({ plugin: 'kata', key: 'minute' } as const, 0)
const parked = atom({ plugin: 'kata', key: 'parked' } as const, [] as KataParkedRun[])

const COMMIT = /\bgit\b[^|;&\n]*\bcommit\b/
const TRAILER = /co-authored-by|generated[- ]with|generated-by|signed-off-by/i
/** A simple command that is itself a commit: its first line runs git (after any VAR=value) with `commit`. Heredoc text that only mentions one does not count. */
const COMMIT_HEAD = /^(?:(?:env|command)\s+)?(?:[A-Za-z_][A-Za-z0-9_]*=\S*\s+)*git\b[^|;&\n]*\bcommit\b/
const SLASH = /^[a-z0-9][a-z0-9_-]{0,63}$/
const OWN_COMMANDS = ['kata-panel', 'kata-refresh'] as const
const RESERVED = new Set(['kata', 'kata-sync', 'kata-edit', 'kata-setup', ...OWN_COMMANDS])
const ARTIFACT_EVERY_MS = 10 * 60 * 1000

// ----- formatting ---------------------------------------------------------------------------

const GLYPH: Record<KataStepStatus, string> = { done: '✓', running: '▶', failed: '✗', skipped: '–', pending: '○' }
const COLOR: Record<KataStepStatus, string> = { done: 'success', running: 'claude', failed: 'error', skipped: 'inactive', pending: 'inactive' }
const SEVERITY_COLOR: Record<KataSeverity, string> = { high: 'error', medium: 'warning', low: 'inactive', major: 'error', minor: 'warning', nit: 'inactive' }
const SEVERITY_ORDER: KataSeverity[] = ['major', 'minor', 'nit', 'high', 'medium', 'low']
const VERDICT_COLOR: Record<KataVerdict, string> = { approve: 'success', comment: 'warning', 'request changes': 'error' }

const hhmm = (iso?: string): string => {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
}

const duration = (fromIso?: string, toIso?: string, nowMs = Date.now()): string => {
  const from = fromIso ? Date.parse(fromIso) : NaN
  if (Number.isNaN(from)) return ''
  const to = toIso ? Date.parse(toIso) : nowMs
  const mins = Math.max(0, Math.round(((Number.isNaN(to) ? nowMs : to) - from) / 60000))
  return mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h${String(mins % 60).padStart(2, '0')}m`
}

const bar = (done: number, total: number, width = 10): string => {
  const n = total > 0 ? Math.round((Math.min(done, total) / total) * width) : 0
  return `${'█'.repeat(n)}${'░'.repeat(width - n)}`
}

const cut = (s: string, n: number): string => (s.length > n ? `${s.slice(0, Math.max(0, n - 1))}…` : s)

type ActiveKataState = KataState & { status: 'running' | 'paused' }
const isActive = (s: KataState | null): s is ActiveKataState => s !== null && (s.status === 'running' || s.status === 'paused')

const issueCounts = (issues: readonly KataIssue[] | undefined) => {
  const list = issues ?? []
  const fixed = list.filter(i => i.status === 'fixed').length
  const skipped = list.filter(i => i.status === 'skipped').length
  return { total: list.length, fixed, skipped, open: list.length - fixed - skipped }
}

/** `2 major · 1 minor · 3 nits`, while nothing is fixed or skipped yet and every issue has a severity; else null. */
const severitySummary = (issues: readonly KataIssue[] | undefined): string | null => {
  const list = issues ?? []
  if (!list.length || list.some(i => !i.severity || i.status !== 'open')) return null
  return SEVERITY_ORDER
    .map(sev => [sev, list.filter(i => i.severity === sev).length] as const)
    .filter(([, n]) => n > 0)
    .map(([sev, n]) => `${n} ${sev === 'nit' && n !== 1 ? 'nits' : sev}`)
    .join(' · ')
}

/** The countable progress of a step: its own, or, while it works through the run's issues, fixed of found. */
const stepProgress = (s: KataState, step: KataStep | undefined): KataProgress | undefined => {
  if (!step) return undefined
  if (step.progress && step.progress.total > 0) return step.progress
  return undefined
}

const headline = (s: KataState, br: string | null): string => {
  const total = s.steps.length
  const where = br ? ` ⎇ ${br}` : ''
  if (!isActive(s)) return `⛩ kata ${s.mode} · ${s.status}${where}`
  const step = s.steps[s.current]
  const p = stepProgress(s, step)
  const extra = p ? ` · ${p.done}/${p.total}${p.label ? ` ${p.label}` : ''}` : ''
  const paused = s.status === 'paused' ? ' · waiting for you' : ''
  return `⛩ kata ${s.mode} · ${Math.min(s.current + 1, total)}/${total} ${step?.title ?? ''}${extra}${paused}${where}`
}

// ----- state file mirror ----------------------------------------------------------------------

let stateMtime = -1

/**
 * Splits a Bash command into its simple commands at `;`, `&`, `|` and newlines outside quotes and `$(…)`.
 * A heredoc's body stays with the command that opened it, so a `git commit -F - <<EOF` keeps its message.
 */
function shellCommands(command: string): string[] {
  const parts: string[] = []
  const stack: string[] = []
  const pending: { word: string; strip: boolean }[] = []
  let start = 0
  let i = 0
  const cut = (end: number) => { parts.push(command.slice(start, end)); start = end + 1 }
  while (i < command.length) {
    const c = command[i]
    const top = stack[stack.length - 1]
    if (top === "'") { if (c === "'") stack.pop(); i++; continue }
    if (c === '\\') { i += 2; continue }
    if (top === '"') {
      if (c === '"') stack.pop()
      else if (c === '$' && command[i + 1] === '(') { stack.push('('); i++ }
      i++
      continue
    }
    if (c === "'" || c === '"') stack.push(c)
    else if (c === '$' && command[i + 1] === '(') { stack.push('('); i++ }
    else if (c === ')' && top === '(') stack.pop()
    else if (c === '<' && command[i + 1] === '<' && command[i + 2] !== '<') {
      const m = /^<<(-?)\s*(['"]?)([A-Za-z0-9_]+)\2/.exec(command.slice(i))
      if (m?.[3]) { pending.push({ word: m[3], strip: m[1] === '-' }); i += m[0].length; continue }
    } else if (c === '\n' && pending.length) {
      // The heredoc bodies follow this line; skip past each terminator.
      let at = i + 1
      for (const { word, strip } of pending.splice(0)) {
        while (at < command.length) {
          const eol = command.indexOf('\n', at)
          const line = command.slice(at, eol < 0 ? command.length : eol)
          at = eol < 0 ? command.length : eol + 1
          if ((strip ? line.replace(/^\t+/, '') : line) === word) break
        }
      }
      i = at - 1
      if (!stack.length) cut(i)
    } else if (!stack.length && (c === ';' || c === '&' || c === '|' || c === '\n')) cut(i)
    i++
  }
  parts.push(command.slice(start))
  return parts.map((p) => p.trim()).filter(Boolean)
}

/** The files a `git commit` takes its message from (`-F path`, `--file path`, `--file=path`), not stdin. */
function commitMessageFiles(commit: string): string[] {
  const files: string[] = []
  for (const m of commit.matchAll(/(?:^|\s)(?:-[a-zA-Z]*F|--file)(?:=|\s+)(?:"([^"]+)"|'([^']+)'|(\S+))/g)) {
    const file = m[1] ?? m[2] ?? m[3]
    if (file && file !== '-') files.push(file)
  }
  return files
}

/**
 * Whether a Bash command makes a commit whose message carries a trailer. Only the `git commit` itself is read: its
 * `-m` text, heredoc body, `--trailer` values and any `-F` file, never a grep or other command chained after it.
 */
async function commitCarriesTrailer($: EngineInterface, command: string): Promise<boolean> {
  for (const part of shellCommands(command)) {
    if (!COMMIT_HEAD.test(part.split('\n')[0] ?? '')) continue
    if (TRAILER.test(part) || /(?:^|\s)--trailer\b/.test(part)) return true
    for (const file of commitMessageFiles(part)) {
      const path = file.startsWith('/') ? file : `${await root($)}/${file}`
      const text = await $.fs.read(path).catch(() => '')
      if (TRAILER.test(text)) return true
    }
  }
  return false
}

async function root($: EngineInterface): Promise<string> {
  return $.session.root()
}

/** What the person chose in /config for announcements: native notifications, and opening the pane when a run starts. */
type Prefs = { notify: boolean; autoPanel: boolean }

/** Re-reads the state file when it changed, mirrors it into $.state and announces transitions. */
async function refresh($: EngineInterface, prefs: Prefs): Promise<void> {
  await refreshParked($)
  const path = `${await root($)}/${STATE_FILE}`
  const stat = await $.fs.stat(path).catch(() => undefined)
  if (!stat) {
    if (stateMtime !== 0) {
      stateMtime = 0
      await update($, run, () => null)
      $.ui.status(undefined)
    }
    return
  }
  if (stat.mtimeMs === stateMtime) return
  stateMtime = stat.mtimeMs
  const text = await $.fs.read(path).catch(() => undefined)
  if (typeof text !== 'string') return
  let next: KataState
  try {
    next = JSON.parse(text) as KataState
  } catch {
    return
  }
  if (!next || !Array.isArray(next.steps)) return
  const before = await read($, run)
  await update($, run, () => next)
  $.ui.status(isActive(next) ? headline(next, await read($, branch)) : undefined)
  await announce($, before, next, prefs)
}

let parkedKey = ''

/** Mirrors the runs parked in `.kata/parked/` into $.state when a file there was added, changed or removed. */
async function refreshParked($: EngineInterface): Promise<void> {
  const dir = `${await root($)}/${PARKED_DIR}`
  const entries = await $.fs.list(dir).catch(() => [])
  const files = entries.filter(f => f.kind === 'file' && f.name.endsWith('.json')).map(f => f.name).sort()
  const stats = await Promise.all(files.map(f => $.fs.stat(`${dir}/${f}`).then(s => s.mtimeMs, () => 0)))
  const key = files.map((f, i) => `${f}:${stats[i]}`).join('|')
  if (key === parkedKey) return
  parkedKey = key
  const runs: KataParkedRun[] = []
  for (const file of files) {
    const text = await $.fs.read(`${dir}/${file}`).catch(() => undefined)
    try {
      const s = JSON.parse(String(text)) as KataState
      if (!s || !Array.isArray(s.steps)) continue
      runs.push({
        file,
        mode: s.mode,
        modeName: s.modeName || s.mode,
        status: s.status,
        updatedAt: s.updatedAt,
        ...(s.branch ? { branch: s.branch } : {}),
        ...(s.waitingFor ? { waitingFor: s.waitingFor } : {}),
      })
    } catch {
      // not a run
    }
  }
  runs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  await update($, parked, () => runs)
}

/** Toasts for steps and runs, and a native notification when a run waits for the person or ends. */
async function announce($: EngineInterface, before: KataState | null, now: KataState, prefs: Prefs): Promise<void> {
  const name = now.modeName || now.mode
  const sameRun = before !== null && before.startedAt === now.startedAt
  if (isActive(now) && !(sameRun && isActive(before))) {
    $.ui.toast(`⛩ Kata ${name} started · ${now.steps.length} steps`)
    // Unasked, the engine places the pane only where it fits beside the chat; elsewhere it waits for /kata-panel.
    if (prefs.autoPanel) void $.ui.open({ id: PANE, title: 'Kata' }).catch(() => undefined)
  }
  if (sameRun) {
    now.steps.forEach((step, i) => {
      const was = before.steps[i]?.status
      if (was !== step.status && (step.status === 'done' || step.status === 'failed')) {
        $.ui.toast(`${GLYPH[step.status]} ${step.title}${step.note ? ` · ${step.note}` : ''}`)
      }
    })
  }
  const send = (text: string) => {
    if (prefs.notify) void $.ui.notify(text, { title: `Kata ${name}` }).catch(() => undefined)
  }
  if (now.status === 'paused' && before?.status !== 'paused') {
    send(`Waiting for you after “${now.steps[now.current]?.title ?? 'a step'}”.`)
  }
  if (!isActive(now) && isActive(before)) {
    const c = issueCounts(now.issues)
    const found = severitySummary(now.issues)
    const tail = (now.status === 'waiting' && now.waitingFor ? ` for ${now.waitingFor}` : '') + (found ? ` · ${found}` : c.total ? ` · ${c.fixed}/${c.total} issues fixed` : '') + (now.verdict ? ` · ${now.verdict}` : '')
    $.ui.toast(`⛩ Kata ${name}: ${now.status}${tail}`)
    send(`Run ${now.status}${tail}.`)
  }
}

// ----- git branch -----------------------------------------------------------------------------

async function refreshBranch($: EngineInterface): Promise<void> {
  const cwd = await root($)
  const head = await $.process.run(['git', 'branch', '--show-current'], { cwd, timeoutMs: 5000 }).catch(() => undefined)
  let name = head && head.exitCode === 0 ? head.stdout.trim() : ''
  if (head && head.exitCode === 0 && !name) {
    const sha = await $.process.run(['git', 'rev-parse', '--short', 'HEAD'], { cwd, timeoutMs: 5000 }).catch(() => undefined)
    name = sha && sha.exitCode === 0 ? `detached ${sha.stdout.trim()}` : ''
  }
  const value = name || null
  if ((await read($, branch)) !== value) {
    await update($, branch, () => value)
    const s = await read($, run)
    if (isActive(s)) $.ui.status(headline(s, value))
  }
}

// ----- library: artifact, local cache, bundled default ----------------------------------------

type LibCommand = { title?: unknown; slash?: unknown; gate?: unknown; instruction?: unknown }
type LibMode = { name?: unknown; slash?: unknown; steps?: unknown; description?: unknown; argsHint?: unknown }
type Library = { version: 1; commands: Record<string, LibCommand>; modes: Record<string, LibMode> }

let cacheKey = ''
let lastArtifactPull = 0
/** slash name -> what it runs, as `/kata <args>` */
let slashTargets = new Map<string, { kind: 'command' | 'mode'; id: string }>()
const registered = new Set<string>()
let kataCommand: string | undefined
let kataAliased = false

/** The folder of the local library copy: $KATA_HOME, else ~/.claude/kata. */
async function kataHome($: EngineInterface): Promise<string> {
  const path = await cachePath($)
  return path ? path.replace(/\/library\.json$/, '') : ''
}

/** The local library copy, one path for the skills and the mod: $KATA_HOME/library.json, else ~/.claude/kata/library.json. */
async function cachePath($: EngineInterface): Promise<string | undefined> {
  const kataHome = await $.env.get('KATA_HOME').catch(() => undefined)
  if (kataHome) return `${kataHome.replace(/\/+$/, '')}/library.json`
  const home = await $.env.get('HOME').catch(() => undefined)
  return home ? `${home}/.claude/kata/library.json` : undefined
}

const parseLibrary = (text: string): Library | undefined => {
  try {
    const lib = JSON.parse(text) as Partial<Library>
    if (!lib || typeof lib !== 'object') return undefined
    const commands = lib.commands && typeof lib.commands === 'object' ? lib.commands : {}
    const modes = lib.modes && typeof lib.modes === 'object' ? lib.modes : {}
    return { version: 1, commands, modes }
  } catch {
    return undefined
  }
}

/** The documents an ArtifactData `list` answered with: one JSON object per line, `{ id, data, ... }`. */
const documentsOf = (answer: unknown): Record<string, Record<string, unknown>> => {
  const out: Record<string, Record<string, unknown>> = {}
  const texts: string[] = []
  const collect = (v: unknown) => {
    if (typeof v === 'string') texts.push(v)
    else if (Array.isArray(v)) v.forEach(collect)
    else if (v && typeof v === 'object') Object.values(v as Record<string, unknown>).forEach(collect)
  }
  collect(answer)
  for (const text of texts) {
    for (const line of text.split('\n')) {
      const t = line.trim()
      if (!t.startsWith('{"id"')) continue
      try {
        const doc = JSON.parse(t) as { id?: unknown; data?: unknown }
        if (typeof doc.id === 'string' && doc.data && typeof doc.data === 'object') out[doc.id] = doc.data as Record<string, unknown>
      } catch {
        // a line that is not one document
      }
    }
  }
  return out
}

/**
 * Reads the library from the Kata Library artifact through the ArtifactData tool, when this session has
 * the tool and may call it without asking. Writes the local cache when it changed. Never prompts.
 */
async function pullArtifact($: EngineInterface, url: string): Promise<'pulled' | 'unchanged' | string> {
  const tools = await $.tool.list().catch(() => [])
  if (!tools.some(t => t.name === 'ArtifactData')) return 'the ArtifactData tool is not available in this session'
  const input = (collection: string) => ({ action: 'list', url, collection, query: { limit: 1000 } })
  const verdict = await $.tool.check({ tool: 'ArtifactData', input: input('commands') }).catch(() => undefined)
  if (!verdict || verdict.decision !== 'allow') return 'reading the artifact would ask for permission'
  // A page whose library moved to a Google Drive folder keeps old collections behind: never run those.
  const settings = await $.tool.call({ tool: 'ArtifactData', ...input('settings') } as never).then(r => documentsOf(r), () => undefined)
  // The Kata version the page comes from (ADR 16); a page from before 0.2.1 records none.
  if (settings) {
    const kata = (settings.page as { kata?: unknown } | undefined)?.kata
    pageKata = typeof kata === 'string' ? kata : 'none'
  }
  const storage = settings?.storage as { kind?: unknown; folder?: unknown; folderId?: unknown } | undefined
  if (storage?.kind === 'drive') {
    pageMovedTo = String(storage.folderId ?? storage.folder ?? '')
    lastArtifactPull = Date.now()
    return `the page's library lives in a Google Drive folder (${pageMovedTo}); run /kata-setup --drive ${pageMovedTo}`
  }
  pageMovedTo = ''
  const [commands, modes] = await Promise.all(
    ['commands', 'modes'].map(c => $.tool.call({ tool: 'ArtifactData', ...input(c) } as never).then(r => documentsOf(r), () => undefined)),
  )
  if (!commands || !modes) return 'the artifact could not be read'
  const strip = (docs: Record<string, Record<string, unknown>>) =>
    Object.fromEntries(Object.entries(docs).sort(([a], [b]) => a.localeCompare(b)).map(([id, d]) => {
      const { updatedAt: _u, ...rest } = d
      return [id, rest]
    }))
  const lib = { version: 1, commands: strip(commands), modes: strip(modes) }
  lastArtifactPull = Date.now()
  const path = await cachePath($)
  if (!path) return 'no place for the local cache'
  const text = `${JSON.stringify(lib, null, 2)}\n`
  const current = await $.fs.read(path).catch(() => undefined)
  if (typeof current === 'string' && JSON.stringify(parseLibrary(current)) === JSON.stringify(parseLibrary(text))) {
    await markSynced($)
    return 'unchanged'
  }
  await $.fs.write(path, text)
  cacheKey = ''
  syncedAt = new Date().toISOString()
  return 'pulled'
}

let syncedAt: string | undefined
/** The Drive folder a connected Kata Library page says its library moved to, when it says so. */
let pageMovedTo = ''
/** The Kata version the connected page records in settings/page: '' until read, 'none' when it records none. */
let pageKata = ''
let pluginVersion: string | undefined

/** This plugin's own version, from its manifest (the engine does not pass it). */
async function ownVersion($: EngineInterface): Promise<string> {
  if (pluginVersion === undefined) {
    const text = await $.fs.read(`${$.plugin.root}/.claude-plugin/plugin.json`).catch(() => undefined)
    try { pluginVersion = String((JSON.parse(String(text)) as { version?: unknown }).version ?? '') } catch { pluginVersion = '' }
  }
  return pluginVersion
}

/** The line kata:config adds when the connected page is older than the plugin (or records no version). */
function pageUpdateNote(page: string, plugin: string): string | undefined {
  if (!page || !plugin) return undefined
  if (page !== 'none' && (compareVersions(page, plugin) ?? 0) >= 0) return undefined
  const was = page === 'none' ? 'a Kata older than 0.2.1 (it records no version)' : `Kata ${page}`
  return `- note: the Kata Library page comes from ${was}; this plugin is Kata ${plugin}. Its commands and modes run as they are. Its screens are out of date: tell the user once, at the next /kata or /kata doctor, that /kata-setup --update brings the page up to date (it backs up the library, publishes the new page to the same link and checks nothing was lost).`
}
let librarySource: KataLibraryInfo['source'] = 'bundled'

async function markSynced($: EngineInterface): Promise<void> {
  syncedAt = new Date().toISOString()
  librarySource = 'artifact'
  const info = await read($, library)
  if (info) await update($, library, () => ({ ...info, source: 'artifact' as const, syncedAt }))
}

/** Reads the newest local library (cache, else bundled) when it changed, and registers its slash commands. */
async function refreshLibrary($: EngineInterface): Promise<void> {
  let newest: { path: string; mtime: number; source: KataLibraryInfo['source'] } | undefined
  const local = await cachePath($)
  const st = local ? await $.fs.stat(local).catch(() => undefined) : undefined
  if (local && st && st.kind === 'file') newest = { path: local, mtime: st.mtimeMs, source: 'cache' }
  if (!newest) {
    const path = `${$.plugin.root}/library/default.json`
    const st = await $.fs.stat(path).catch(() => undefined)
    if (st && st.kind === 'file') newest = { path, mtime: st.mtimeMs, source: 'bundled' }
  }
  if (!newest) return
  // A project's own library, committed with it, overrides the user's by id.
  const projectPath = `${await root($)}/${PROJECT_LIBRARY}`
  const pst = await $.fs.stat(projectPath).catch(() => undefined)
  const key = `${newest.mtime}|${pst && pst.kind === 'file' ? pst.mtimeMs : 0}`
  if (key === cacheKey) return
  cacheKey = key
  const text = await $.fs.read(newest.path).catch(() => undefined)
  const lib = typeof text === 'string' ? parseLibrary(text) : undefined
  if (!lib) return
  const projectText = pst && pst.kind === 'file' ? await $.fs.read(projectPath).catch(() => undefined) : undefined
  const project = typeof projectText === 'string' ? parseLibrary(projectText) : undefined
  if (newest.source === 'bundled') librarySource = 'bundled'
  else if (driveSnapshot) librarySource = 'drive'
  else if (librarySource === 'bundled') librarySource = 'cache'
  await registerLibrary($, project ? layer(lib, project) : lib, project ? Object.keys(project.commands).length + Object.keys(project.modes).length : 0)
}

/** The user's library with a project's commands and modes laid over it, id by id. */
function layer(user: Library, project: Library): Library {
  return { version: 1, commands: { ...user.commands, ...project.commands }, modes: { ...user.modes, ...project.modes } }
}

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

async function registerLibrary($: EngineInterface, lib: Library, fromProject = 0): Promise<void> {
  const next = new Map<string, { kind: 'command' | 'mode'; id: string }>()
  const take = (slash: string, kind: 'command' | 'mode', id: string) => {
    const name = slash.trim()
    if (SLASH.test(name) && !RESERVED.has(name) && !next.has(name)) next.set(name, { kind, id })
  }
  for (const [id, m] of Object.entries(lib.modes)) take(str(m?.slash), 'mode', id)
  for (const [id, c] of Object.entries(lib.commands)) take(str(c?.slash), 'command', id)
  slashTargets = next
  for (const [name, target] of next) {
    if (registered.has(name)) continue
    const label =
      target.kind === 'mode'
        ? `Kata mode: ${str(lib.modes[target.id]?.name) || target.id} (runs /kata ${target.id})`
        : `Kata step: ${str(lib.commands[target.id]?.title) || target.id} (runs /kata run ${target.id})`
    const hint = target.kind === 'mode' ? str(lib.modes[target.id]?.argsHint) || '[args]' : '[args]'
    const ok = await $.command.register({ name, description: label, argumentHint: hint }).then(() => true, () => false)
    if (ok) registered.add(name)
  }
  const info: KataLibraryInfo = {
    source: librarySource,
    ...(syncedAt ? { syncedAt } : {}),
    ...(fromProject ? { fromProject } : {}),
    ...(driveSnapshot ? { snapshot: driveSnapshot.name, ...(driveSnapshot.by ? { snapshotBy: driveSnapshot.by } : {}), ...(driveSnapshot.mine ? { snapshotMine: true } : {}) } : {}),
    modes: Object.entries(lib.modes)
      .map(([id, m]) => ({
        id,
        name: str(m?.name) || id,
        steps: Array.isArray(m?.steps) ? m.steps.length : 0,
        ...(SLASH.test(str(m?.slash)) ? { slash: str(m?.slash) } : {}),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
    commands: Object.entries(lib.commands)
      .map(([id, c]) => ({
        id,
        title: str(c?.title) || id,
        gate: str(c?.gate) || 'continue',
        ...(SLASH.test(str(c?.slash)) ? { slash: str(c?.slash) } : {}),
      }))
      .sort((a, b) => a.id.localeCompare(b.id)),
  }
  await update($, library, () => info)
}

/** Pulls the artifact (when configured) and re-reads the library; says what happened. */
/** The folder id in a Google Drive folder link, or the value itself when it already is an id (as scripts/drive-snapshot.mjs). */
function driveFolderId(value: string): string | null {
  const v = value.trim()
  const m = /\/folders\/([\w-]+)/.exec(v) ?? /[?&]id=([\w-]+)/.exec(v)
  if (m?.[1]) return m[1]
  return /^[\w-]{10,}$/.test(v) ? v : null
}

/** The Drive library settings, with KATA_DRIVE_FOLDER and KATA_DRIVE_PATH taking over (for tests and evals). */
async function driveSettings($: EngineInterface, folder: string, path: string): Promise<{ folder: string; folderId: string | null; path: string }> {
  const envFolder = await $.env.get('KATA_DRIVE_FOLDER').catch(() => undefined)
  const envPath = await $.env.get('KATA_DRIVE_PATH').catch(() => undefined)
  const f = (typeof envFolder === 'string' && envFolder.trim()) || folder
  const p = (typeof envPath === 'string' && envPath.trim()) || path
  return { folder: f, folderId: f ? driveFolderId(f) : null, path: p }
}

/** The Drive snapshot the local copy came from, as the mod last pulled or found it. */
let driveSnapshot: { name: string; by?: string; mine?: boolean } | undefined
/** Failed reads of a snapshot, by name: a read can fail while Google Drive for desktop is still downloading it. */
const driveFailures = new Map<string, number>()

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * Picks up the newest snapshot of a Google Drive library from its folder on this computer (Google Drive for
 * desktop). Lists only; reads a snapshot when its name is newer than drive-base.json's. Never writes a snapshot
 * older than the base; a read that fails is tried again on the next tick, and a snapshot that fails its checks
 * twice is passed over for the one before. Writes library.json and drive-base.json as the skills do.
 */
async function pullDrive($: EngineInterface, folder: string, label: string): Promise<DriveOutcome> {
  const entries = await $.fs.list(folder).catch(() => undefined)
  if (!entries) return 'the Google Drive folder on this computer cannot be read'
  const names = entries.filter(e => e.kind === 'file' && e.size > 0 && parseName(e.name)).map(e => e.name)
  return adoptNewest($, names, name => $.fs.read(`${folder}/${name}`).catch(() => undefined), label)
}

type DriveOutcome = 'pulled' | 'unchanged' | 'waiting' | string

/** The Google Drive connector's name as /mcp lists it, and the two tools the mod may call. */
const DRIVE_SERVER = 'claude_ai_Google_Drive'
const DRIVE_TOOLS = ['search_files', 'download_file_content'] as const
let lastDrivePull = 0

/** The JSON a tool result carries: its structured result, else a text block that parses. */
function resultJson(result: { content?: { type: string; text?: string }[]; structuredContent?: unknown }): unknown {
  if (result.structuredContent && typeof result.structuredContent === 'object') return result.structuredContent
  for (const block of result.content ?? []) {
    if (block.type === 'text' && typeof block.text === 'string') {
      try { return JSON.parse(block.text) } catch { /* not JSON */ }
    }
  }
  return undefined
}

const fromBase64 = (b64: string): string => new TextDecoder().decode(Uint8Array.from(atob(b64.replace(/\s+/g, '')), c => c.charCodeAt(0)))

/** A downloaded file's text from download_file_content's blocks, whichever form they take; undefined when none reads. */
function downloadedText(result: { content?: Record<string, unknown>[] }): string | undefined {
  const tryText = (t: unknown): string | undefined => {
    if (typeof t !== 'string' || !t.trim()) return undefined
    const s = t.trim()
    if (s.startsWith('{')) {
      try {
        const doc = JSON.parse(s) as Record<string, unknown>
        if (doc.kata === 'library-snapshot') return s
        if (typeof doc.content === 'string') return tryText(doc.content) ?? tryText(fromBase64(doc.content))
      } catch { /* not JSON */ }
      return undefined
    }
    try { return tryText(fromBase64(s)) } catch { return undefined }
  }
  for (const block of result.content ?? []) {
    const resource = (block.resource ?? block) as Record<string, unknown>
    if (typeof resource.blob === 'string') { const t = tryText(fromBase64(resource.blob)); if (t) return t }
    const t = tryText(resource.text) ?? tryText(block.text)
    if (t) return t
  }
  return undefined
}

/**
 * Picks up the newest snapshot through the Google Drive connector, only when this session's permissions let
 * both tools run without asking (ADR 5); the call then goes through the engine's MCP client, which asks nothing.
 */
async function pullDriveConnector($: EngineInterface, folderId: string, label: string): Promise<DriveOutcome> {
  lastDrivePull = Date.now()
  const listed = new Set((await $.tool.list().catch(() => [])).map(t => t.name))
  const search = { query: `parentId = '${folderId}' and trashed = false and title contains 'kata-library'`, orderBy: 'modifiedTime desc', excludeContentSnippets: true, pageSize: 100 }
  for (const tool of DRIVE_TOOLS) {
    const name = `mcp__${DRIVE_SERVER}__${tool}`
    if (!listed.has(name)) return 'the Google Drive connector is not connected in this session'
    const verdict = await $.tool.check({ tool: name, input: tool === 'search_files' ? search : { fileId: 'x' } } as never).catch(() => undefined)
    if (!verdict || verdict.decision !== 'allow') return 'reading Google Drive would ask for permission'
  }
  const found = await $.mcp.call(DRIVE_SERVER, 'search_files', search).catch(() => undefined)
  if (!found || found.isError) return 'the Google Drive folder could not be listed'
  const files = ((resultJson(found) as { files?: { id?: string; title?: string }[] } | undefined)?.files ?? []).filter(f => f.id && f.title && parseName(f.title))
  const ids = new Map(files.map(f => [f.title as string, f.id as string]))
  return adoptNewest($, [...ids.keys()], async name => {
    const got = await $.mcp.call(DRIVE_SERVER, 'download_file_content', { fileId: ids.get(name) }).catch(() => undefined)
    return got && !got.isError ? downloadedText(got as { content?: Record<string, unknown>[] }) : undefined
  }, label)
}

/**
 * Takes in the newest snapshot among `names` that passes its checks, read with `readFile`: never one older than
 * drive-base.json's, a failed read tried again next time, a snapshot that fails its checks twice passed over.
 * Writes library.json and drive-base.json as the skills do, and says when someone else saved.
 */
async function adoptNewest($: EngineInterface, found: string[], readFile: (name: string) => Promise<string | undefined>, label: string): Promise<DriveOutcome> {
  const names = found.filter(n => parseName(n)).sort().reverse()
  if (!names.length) return 'the Google Drive folder has no snapshot yet'
  const home = await kataHome($)
  const basePath = `${home}/drive-base.json`
  const baseText = await $.fs.read(basePath).catch(() => undefined)
  type DriveBase = { name?: string; sequence?: number; snapshot?: { savedBy?: string } }
  let base: DriveBase | null = null
  try { base = typeof baseText === 'string' ? JSON.parse(baseText) as DriveBase : null } catch { base = null }
  const newest = names[0] ?? ''
  if (base?.name === newest) {
    const by = typeof base.snapshot?.savedBy === 'string' ? base.snapshot.savedBy : undefined
    if (!driveSnapshot) driveSnapshot = { name: newest, ...(by ? { by, mine: !!label && by === label } : {}) }
    return 'unchanged'
  }
  for (const name of names) {
    if (base?.name === name || (parseName(name)?.sequence ?? 0) < (base?.sequence ?? 0)) return 'unchanged'
    const text = await readFile(name)
    if (typeof text !== 'string') return 'waiting'
    let snap: Snapshot | undefined
    let problems: string[] = []
    try {
      snap = JSON.parse(text) as Snapshot
      problems = snapshotShapeProblems(snap, name)
      if (!problems.length && (await sha256(canonical(snap.library))) !== snap.libraryHash) problems = ['libraryHash does not match the library']
    } catch {
      problems = ['does not parse']
    }
    if (problems.length || !snap) {
      const seen = (driveFailures.get(name) ?? 0) + 1
      driveFailures.set(name, seen)
      if (seen < 2) return 'waiting'
      continue
    }
    const localPath = await cachePath($)
    const before = localPath ? await $.fs.read(localPath).then(t => parseLibrary(t), () => undefined) : undefined
    if (localPath) await $.fs.write(localPath, `${JSON.stringify(snap.library, null, 2)}\n`)
    await $.fs.write(basePath, `${JSON.stringify({ name, sequence: snap.sequence, libraryHash: snap.libraryHash, syncedAt: new Date().toISOString(), snapshot: snap }, null, 2)}\n`)
    driveSnapshot = { name, ...(snap.savedBy ? { by: snap.savedBy, mine: !!label && snap.savedBy === label } : {}) }
    syncedAt = new Date().toISOString()
    cacheKey = ''
    await refreshLibrary($)
    // Someone else's save, not this computer's own, and not the first sync.
    const own = label ? snap.savedBy === label : snap.basedOn === base?.name
    if (base && !own) {
      const c = countChanges(before, snap.library)
      $.ui.toast(`⛩ Kata library updated from Google Drive (${String(snap.sequence).padStart(6, '0')}${snap.savedBy ? `, ${snap.savedBy}` : ''}): ${c.commands} command${c.commands === 1 ? '' : 's'}, ${c.modes} mode${c.modes === 1 ? '' : 's'} changed`)
    }
    return 'pulled'
  }
  return 'no snapshot in the Google Drive folder passes its checks'
}

async function syncFromArtifact($: EngineInterface, url: string): Promise<string> {
  if (!url) return 'the library source is local'
  const outcome = await pullArtifact($, url).catch((x: unknown) => `the artifact could not be read (${String(x)})`)
  if (outcome === 'pulled' || outcome === 'unchanged') {
    await refreshLibrary($)
    await markSynced($)
  }
  return outcome
}

/** A Kata skill's name as this session has it: `kata-sync`, or `kata:kata-sync` where plugin skills are namespaced. */
async function skillName($: EngineInterface, base: string): Promise<string> {
  const names = (await $.command.list().catch(() => [])).map(c => c.name)
  return names.find(n => n.endsWith(`:${base}`)) ?? base
}

/** The /kata skill's name: `kata`, or `kata:kata` where plugin skills are namespaced. */
async function kataName($: EngineInterface): Promise<string> {
  if (kataCommand) return kataCommand
  const names = (await $.command.list().catch(() => [])).map(c => c.name)
  const skill = names.find(n => n.endsWith(':kata'))
  kataCommand = names.includes('kata') && !kataAliased ? 'kata' : skill ?? 'kata'
  return kataCommand
}

/** Gives a namespaced /kata:kata the short name /kata too, when nothing else holds it. */
async function aliasKata($: EngineInterface): Promise<void> {
  const names = (await $.command.list().catch(() => [])).map(c => c.name)
  if (names.includes('kata')) return
  const skill = names.find(n => n.endsWith(':kata'))
  if (!skill) return
  kataCommand = skill
  const ok = await $.command
    .register({ name: 'kata', description: 'Run a Kata mode or command (/kata modes, /kata <mode> [args], /kata run <command>)', argumentHint: 'MODE [args] | run COMMAND | modes | commands | status | stop' })
    .then(() => true, () => false)
  kataAliased = ok
}

/** Runs `/kata <args>` after the current command has answered: a command hook cannot start another one. */
function runKata($: EngineInterface, name: string, args: string): void {
  $.clock.after(50, () => $.command.run({ command: name, args }).then(() => undefined, () => undefined))
}

// ----- registration ---------------------------------------------------------------------------

export const register: Register = (on, options) => {
  const prefs: Prefs = { notify: options.notify !== false, autoPanel: options.autoPanel !== false }
  const source = String(options.source ?? 'artifact')
  const artifactUrl = String(options.artifactUrl ?? '').trim()
  const useArtifact = source === 'artifact' && artifactUrl !== ''
  const driveFolder = String(options.driveFolder ?? '').trim()
  const drivePath = String(options.drivePath ?? '').trim()
  const driveLabel = String(options.driveLabel ?? '').trim()
  const syncUrl = useArtifact ? artifactUrl : ''

  // /config: the source row names its three choices and the installed Kata; the fields of the other sources hide.
  // Changing a field reloads this module with the new options, so the rows follow the source chosen.
  on('config.describe', async ($, e, next) => {
    const row = await next(e)
    const field = e.key.startsWith(`${$.plugin.name}.`) ? e.key.slice($.plugin.name.length + 1) : ''
    if (field === 'source') {
      const version = await ownVersion($)
      return { ...row, description: `artifact: a Kata Library page on claude.ai. drive: a Google Drive folder. local: only this computer's library file.${version ? ` Installed: Kata ${version}.` : ''}` }
    }
    const shown = { artifactUrl: source === 'artifact' || artifactUrl !== '', driveFolder: source === 'drive' || driveFolder !== '', drivePath: source === 'drive' || drivePath !== '', driveLabel: source === 'drive' || driveLabel !== '' } as Record<string, boolean>
    if (field in shown && !shown[field]) return { ...row, isHidden: true }
    return row
  })

  on('session.start', async ($, e, next) => {
    const started = await next(e)
    $.ui.invalidate('config.describe')
    await $.command.register({ name: 'kata-panel', description: 'Open the Kata pane: the run, its steps, issues and branch, and the library' })
    await $.command.register({ name: 'kata-refresh', description: 'Pull the Kata library from where it lives now and re-register its slash commands' })
    await aliasKata($).catch(() => undefined)
    await refreshLibrary($).catch(() => undefined)
    await refresh($, prefs).catch(() => undefined)
    await refreshBranch($).catch(() => undefined)
    const drive = source === 'drive' ? await driveSettings($, driveFolder, drivePath) : null
    const driveLocal = drive?.path && (await $.fs.stat(drive.path).catch(() => undefined))?.kind === 'dir' ? drive.path : ''
    if (driveLocal) await pullDrive($, driveLocal, driveLabel).catch(() => undefined)
    const driveRemote = !driveLocal && drive?.folderId ? drive.folderId : ''
    if (driveRemote) {
      lastDrivePull = Date.now()
      $.clock.after(3000, () => pullDriveConnector($, driveRemote, driveLabel).then(() => undefined, () => undefined))
    }
    if (useArtifact) {
      // The first pull waits for the session to settle; the clock below pulls again every ten minutes.
      lastArtifactPull = Date.now()
      $.clock.after(3000, () => syncFromArtifact($, syncUrl).then(() => undefined))
    }
    let ticks = 0
    $.clock.every(2000, async () => {
      ticks += 1
      await refresh($, prefs).catch(() => undefined)
      await refreshLibrary($).catch(() => undefined)
      if (ticks % 5 === 0) await refreshBranch($).catch(() => undefined)
      // A Google Drive for desktop folder lists from local metadata, so a look every tick costs little.
      if (driveLocal) await pullDrive($, driveLocal, driveLabel).catch(() => undefined)
      if (driveRemote && Date.now() - lastDrivePull > ARTIFACT_EVERY_MS) await pullDriveConnector($, driveRemote, driveLabel).catch(() => undefined)
      const m = Math.floor(Date.now() / 60000)
      if ((await read($, minute)) !== m) await update($, minute, () => m)
      if (useArtifact && Date.now() - lastArtifactPull > ARTIFACT_EVERY_MS) {
        lastArtifactPull = Date.now()
        await syncFromArtifact($, syncUrl).catch(() => undefined)
      }
    })
    return started
  })

  on('command.run', { command: 'kata-panel' }, async $ => {
    await $.ui.open({ id: PANE, title: 'Kata' })
    const state = await read($, run)
    return { text: state ? `Kata pane opened: ${headline(state, await read($, branch))}` : 'Kata pane opened. No run in this project yet.' }
  })

  on('command.run', { command: 'kata-refresh' }, async $ => {
    if (!useArtifact) {
      cacheKey = ''
      await refreshLibrary($)
      const info = await read($, library)
      const counts = `${info?.modes.length ?? 0} modes, ${info?.commands.length ?? 0} commands`
      if (source === 'drive') {
        const drive = await driveSettings($, driveFolder, drivePath)
        const local = drive.path && (await $.fs.stat(drive.path).catch(() => undefined))?.kind === 'dir' ? drive.path : ''
        const viaConnector = !local && drive.folderId ? await pullDriveConnector($, drive.folderId, driveLabel).catch(() => 'failed') : ''
        if (!local && !['pulled', 'unchanged', 'waiting'].includes(viaConnector)) {
          // The mod cannot reach Drive without asking: Claude syncs through the Drive connector.
          runKata($, await skillName($, 'kata-sync'), '')
          return { text: `Kata library: ${counts} in the local copy. Syncing with the Google Drive folder through /kata-sync (${viaConnector || 'no folder set'}).` }
        }
        const outcome = local ? await pullDrive($, local, driveLabel) : viaConnector
        const now = await read($, library)
        const latest = `${now?.modes.length ?? 0} modes, ${now?.commands.length ?? 0} commands`
        const snap = driveSnapshot ? ` (${driveSnapshot.name.slice(13, 19)}${driveSnapshot.by ? `, ${driveSnapshot.by}` : ''})` : ''
        if (outcome === 'pulled') return { text: `Kata library synced from Google Drive${snap}: ${latest}.` }
        if (outcome === 'unchanged') return { text: `Kata library is up to date with Google Drive${snap}: ${latest}.` }
        if (outcome === 'waiting') return { text: `Google Drive is still bringing the newest snapshot to this computer; Kata picks it up within seconds.` }
        return { text: `Kata could not sync with Google Drive here: ${outcome}. /kata-sync reads it through Claude.` }
      }
      return { text: `Kata library re-read from the ${info?.source ?? 'bundled'} copy: ${counts}. Set the artifact URL in /config to pull from a Kata Library page.` }
    }
    const outcome = await syncFromArtifact($, syncUrl)
    const info = await read($, library)
    const counts = `${info?.modes.length ?? 0} modes, ${info?.commands.length ?? 0} commands`
    if (outcome === 'pulled') return { text: `Kata library pulled from the artifact: ${counts}.` }
    if (outcome === 'unchanged') return { text: `Kata library is up to date with the artifact: ${counts}.` }
    return { text: `Kata could not pull the artifact here: ${outcome}. Run /kata commands, which reads it through Claude, or /kata-sync.` }
  })

  // /kata as a short name for a namespaced /kata:kata, and every library slash command.
  on('command.run', async ($, e, next) => {
    if (e.command === 'kata' && kataAliased) {
      runKata($, await kataName($), e.args.trim())
      return { text: '' }
    }
    if (!registered.has(e.command)) return next(e)
    const target = slashTargets.get(e.command)
    if (!target) return { text: `/${e.command} is no longer in the Kata library. Run /kata commands to see the current names.` }
    const rest = e.args.trim()
    const args = target.kind === 'mode' ? `${target.id}${rest ? ` ${rest}` : ''}` : `run ${target.id}${rest ? ` ${rest}` : ''}`
    const name = await kataName($)
    runKata($, name, args)
    return { text: `⛩ /${name} ${args}` }
  })

  // Guard: a git commit whose message carries a trailer is refused while a Kata run is active (or always).
  on('tool.call', { tool: 'Bash' }, async ($, e, next) => {
    const command = String((e as { command?: unknown }).command ?? '')
    const policy = String(options.blockTrailers ?? 'during-kata')
    const active = isActive(await read($, run))
    const guards = policy === 'always' || (policy === 'during-kata' && active)
    if (guards && COMMIT.test(command) && await commitCarriesTrailer($, command)) {
      return {
        deny: 'kata: commit messages carry no trailers (Co-Authored-By, Generated with, Signed-off-by). Rewrite the commit message without them and run the commit again.',
      }
    }
    const ran = await next(e)
    await refresh($, prefs).catch(() => undefined)
    if (/\bgit\b/.test(command)) await refreshBranch($).catch(() => undefined)
    return ran
  }).catch(($, e, next) => next(e))

  // Any other tool (the skill's Write of the state file) refreshes the mirror promptly.
  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    if (e.tool !== 'Bash') await refresh($, prefs).catch(() => undefined)
    return ran
  })

  // The model learns the configured library and its slash commands without reading settings itself.
  on('prompt.compose', async ($, e, next) => {
    const result = await next(e)
    const info = await read($, library)
    const lines = [
      'Kata plugin configuration (set in /config under the kata plugin):',
      `- library source: ${source}`,
      `- artifact URL: ${artifactUrl || '(not set)'}`,
      `- run state file: <project root>/${STATE_FILE}`,
      'The /kata, /kata-sync, /kata-edit and /kata-setup skills read these values; do not ask the user for them when they are set.',
    ]
    const drive = await driveSettings($, driveFolder, drivePath)
    if (source === 'drive' || drive.folder) {
      lines.push(`- Google Drive folder: ${drive.folder || '(not set)'}${drive.folderId ? ` (folder id: ${drive.folderId})` : ''}`)
      lines.push(`- Google Drive folder on this computer: ${drive.path || '(not set; use the Google Drive connector)'}`)
      lines.push(`- label on saves: ${driveLabel || '(none)'}`)
      lines.push(`- Drive snapshot tool: node ${$.plugin.root}/scripts/drive-snapshot.mjs`)
      if (driveSnapshot) lines.push(`- Drive snapshot the mod last synced: ${driveSnapshot.name}${driveSnapshot.by ? ` (saved by ${driveSnapshot.by})` : ''}`)
      if (source === 'drive' && !drive.folderId && !drive.path) lines.push('- warning: the library source is drive but no Google Drive folder is set; Kata falls back to the local file. Say so when you run /kata, and point to /kata-setup --drive.')
    }
    if (source === 'artifact' && pageMovedTo) {
      lines.push(`- warning: the Kata Library page says its library now lives in the Google Drive folder ${pageMovedTo}; the page's own commands and modes are out of date. Do not run them: follow the folder (the /kata skill's section 1a) and point to /kata-setup --drive ${pageMovedTo}.`)
    }
    const outdated = source === 'artifact' && artifactUrl ? pageUpdateNote(pageKata, await ownVersion($)) : undefined
    if (outdated) lines.push(outdated)
    if (source === 'artifact' && !artifactUrl) {
      lines.push('- warning: the library source is artifact but no artifact URL is set; Kata falls back to the local file, else the bundled (empty) library. Say so when you run /kata, and point to /kata-setup.')
    }
    if (info) {
      lines.push(`- library as the mod last read it (${info.source}${info.fromProject ? ` + ${info.fromProject} from the project's ${PROJECT_LIBRARY}` : ''}): modes ${info.modes.map(m => m.id).join(', ') || 'none'}; commands ${info.commands.map(c => c.id).join(', ') || 'none'}`)
    }
    return { sections: [...result.sections, { id: 'kata:config', text: lines.join('\n'), scope: 'session' }] }
  })

  // ----- band above the prompt -----------------------------------------------------------------
  on('ui.render', { component: 'AbovePrompt' }, async ($, e, next) => {
    const state = await read($, run)
    const hidden = await read($, isBandHidden)
    if (options.showBand === false || e.props.hasSurvey || !isActive(state) || hidden) return next(e)
    const br = await read($, branch)
    await read($, minute)
    const { Box, Text, Button } = $.ui.resolve(e)
    const total = state.steps.length
    const step = state.steps[state.current]
    const p = stepProgress(state, step)
    const issues = issueCounts(state.issues)
    const found = severitySummary(state.issues)
    // Newer engines tell the band it is collapsed; older ones do not carry the prop.
    const isCollapsed = (e.props as { isCollapsed?: boolean }).isCollapsed === true
    const twoRows = e.props.maxRows >= 2 && !isCollapsed
    return (
      <Box flexDirection="column">
        <Box gap={1}>
          <Text color="claude" bold>⛩ kata</Text>
          <Text bold>{state.mode}</Text>
          {br && <Text color="suggestion">⎇ {br}</Text>}
          <Text dimColor>│</Text>
          <Text dimColor>{Math.min(state.current + 1, total)}/{total}</Text>
          <Text bold wrap="truncate-end">{step?.title ?? ''}</Text>
          {p && <Text color={p.done >= p.total ? 'success' : 'warning'}>{bar(p.done, p.total, 8)} {p.done}/{p.total}{p.label ? ` ${p.label}` : ''}</Text>}
          {!p && step?.activity && <Text dimColor wrap="truncate-end">{step.activity}</Text>}
          {state.status === 'paused' && <Text color="warning" bold>⏸ waiting for you</Text>}
          <Text dimColor>{duration(state.startedAt)}</Text>
          <Button key="hide" plain dimColor label="hide" onPress={() => update($, isBandHidden, () => true)} />
        </Box>
        {twoRows && (
          <Box gap={1}>
            {state.steps.map((s, i) => (
              <Text color={COLOR[s.status]} bold={i === state.current} dimColor={s.status === 'pending' && i !== state.current}>
                {GLYPH[s.status]} {s.command}
              </Text>
            ))}
            {issues.total > 0 && (
              <Text color={issues.open ? 'warning' : 'success'}>
                ◆ {found ?? `${issues.total} found · ${issues.fixed} fixed${issues.open ? ` · ${issues.open} open` : ''}`}
              </Text>
            )}
            {state.verdict && <Text color={VERDICT_COLOR[state.verdict]} bold>verdict: {state.verdict}</Text>}
          </Box>
        )}
      </Box>
    )
  })

  // ----- pane --------------------------------------------------------------------------------
  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    const state = await read($, run)
    const info = await read($, library)
    const br = await read($, branch)
    const hidden = await read($, isBandHidden)
    const waiting = await read($, parked)
    await read($, minute)
    const width = Math.max(24, e.props.bodyColumns ?? 60)
    const rule = '─'.repeat(Math.min(width, 60))

    const librarySection = info && (
      <Box flexDirection="column">
        <Text bold>Library</Text>
        <Text dimColor>
          {info.source === 'artifact' ? 'Kata Library artifact' : info.source === 'drive' ? `Google Drive${info.snapshot ? ` · ${info.snapshot.slice(13, 19)}` : ''}${info.snapshotBy ? ` · ${info.snapshotBy}${info.snapshotMine ? ' (you)' : ''}` : ''}` : info.source === 'cache' ? 'local copy' : 'no library yet'}
          {info.syncedAt ? ` · synced ${hhmm(info.syncedAt)}` : ''}{info.fromProject ? ` + ${info.fromProject} from this project` : ''} · {info.modes.length} modes · {info.commands.length} commands
        </Text>
        {info.modes.length + info.commands.length === 0 && (
          <Box flexDirection="column">
            <Text>Your library is empty. Three ways to start:</Text>
            <Text dimColor>  /kata-setup              a Kata Library page to edit on claude.ai</Text>
            <Text dimColor>  /kata examples           the steps library: example commands to copy</Text>
            <Text dimColor>  /kata-edit new command   write one from the terminal</Text>
          </Box>
        )}
        {info.modes.map(m => (
          <Text>
            <Text color="claude">{m.slash ? `/${m.slash}` : `/kata ${m.id}`}</Text>
            <Text dimColor> {cut(m.name, width - 24)} · {m.steps} steps</Text>
          </Text>
        ))}
        {info.commands.map(c => (
          <Text>
            <Text color="suggestion">{c.slash ? `/${c.slash}` : `/kata run ${c.id}`}</Text>
            <Text dimColor> {cut(c.title, width - 24)}</Text>
          </Text>
        ))}
      </Box>
    )

    const waitingSection = waiting.length > 0 && (
      <Box flexDirection="column">
        <Text bold>Waiting runs</Text>
        {waiting.map(w => (
          <Text wrap="truncate-end">
            <Text color="warning">⏸</Text> {w.mode}
            {w.branch ? <Text color="suggestion"> ⎇ {w.branch}</Text> : ''}
            <Text dimColor> · {w.status === 'waiting' && w.waitingFor ? `waiting for ${w.waitingFor}` : w.status} · /kata resume {w.branch || w.file.replace(/\.json$/, '')}</Text>
          </Text>
        ))}
      </Box>
    )

    if (!state) {
      return (
        <Box flexDirection="column" gap={1}>
          <Box flexDirection="column">
            <Text color="claude" bold>⛩ Kata</Text>
            <Text dimColor>No run in this project{br ? ` · ⎇ ${br}` : ''}.</Text>
            <Text dimColor>Start one with /kata MODE [args], or one step with its slash command.</Text>
          </Box>
          {waitingSection}
          {librarySection}
          <Box gap={1}>
            <Button key="refresh" label={info?.source === 'drive' ? 'Sync' : 'Refresh library'} onPress={() => runKata($, 'kata-refresh', '')} />
          </Box>
        </Box>
      )
    }

    const issues = state.issues ?? []
    const counts = issueCounts(issues)
    const found = severitySummary(issues)
    const statusColor = state.status === 'done' ? 'success' : state.status === 'failed' ? 'error' : state.status === 'paused' ? 'warning' : state.status === 'stopped' ? 'inactive' : 'claude'
    return (
      <Box flexDirection="column" gap={1}>
        <Box flexDirection="column">
          <Box gap={1}>
            <Text color="claude" bold>⛩</Text>
            <Text bold>{state.modeName || state.mode}</Text>
            <Text color={statusColor} bold>{state.status === 'paused' ? '⏸ waiting for you' : state.status}</Text>
          </Box>
          <Text dimColor>
            {br ? `⎇ ${br} · ` : ''}started {hhmm(state.startedAt)} · {duration(state.startedAt, isActive(state) ? undefined : state.updatedAt)}
          </Text>
          {state.args !== '' && <Text dimColor>args: {cut(state.args, width - 8)}</Text>}
          {state.scope && <Text>scope: {cut(state.scope, width * 2 - 8)}</Text>}
          {state.verdict && <Text color={VERDICT_COLOR[state.verdict]} bold>verdict: {state.verdict}</Text>}
        </Box>
        <Text dimColor>{rule}</Text>
        <Box flexDirection="column">
          {state.steps.map((s, i) => {
            const current = i === state.current && isActive(state)
            const p = s.progress && s.progress.total > 0 ? s.progress : undefined
            return (
              <Box flexDirection="column">
                <Box gap={1}>
                  <Text color={COLOR[s.status]} bold={current}>{GLYPH[s.status]}</Text>
                  <Text dimColor>{String(i + 1).padStart(2, ' ')}</Text>
                  <Text bold={current} dimColor={s.status === 'pending' && !current} wrap="truncate-end">{cut(s.title, width - 18)}</Text>
                  {s.startedAt && <Text dimColor>{duration(s.startedAt, s.status === 'running' ? undefined : s.finishedAt)}</Text>}
                  {s.via && <Text dimColor>· {s.via}</Text>}
                </Box>
                {p && (
                  <Text color={p.done >= p.total ? 'success' : 'warning'}>
                    {'      '}{bar(p.done, p.total, 14)} {p.done}/{p.total}{p.label ? ` ${p.label}` : ''}
                  </Text>
                )}
                {current && s.activity && <Text dimColor wrap="truncate-end">{'      '}{cut(s.activity, width - 8)}</Text>}
                {s.note && <Text dimColor wrap="truncate-end">{'      '}{cut(s.note, width - 8)}</Text>}
              </Box>
            )
          })}
        </Box>
        {counts.total > 0 && (
          <Box flexDirection="column">
            <Text dimColor>{rule}</Text>
            <Box gap={1}>
              <Text bold>Issues</Text>
              {found
                ? <Text color="warning">{found}</Text>
                : <Text color={counts.open ? 'warning' : 'success'}>
                    {bar(counts.fixed, counts.total, 12)} {counts.fixed}/{counts.total} fixed{counts.skipped ? ` · ${counts.skipped} skipped` : ''}
                  </Text>}
            </Box>
            {issues.map(issue => {
              const where = issue.file ? `${issue.file}${issue.line ? `:${issue.line}` : ''}` : ''
              const mark = issue.status === 'fixed' ? '✓' : issue.status === 'skipped' ? '–' : '○'
              return (
                <Text dimColor={issue.status !== 'open'} wrap="truncate-end">
                  <Text color={issue.status === 'fixed' ? 'success' : issue.status === 'skipped' ? 'inactive' : 'warning'}>{mark}</Text>
                  {' '}
                  <Text color={issue.severity ? SEVERITY_COLOR[issue.severity] : 'inactive'}>{issue.severity ?? '·'}</Text>
                  {' '}
                  {cut(issue.title, width - 12 - where.length)}
                  {where ? <Text color="suggestion"> {where}</Text> : ''}
                </Text>
              )
            })}
          </Box>
        )}
        {state.lastCommand && (
          <Text dimColor>
            last: {state.lastCommand.command} {GLYPH[state.lastCommand.status]} at {hhmm(state.lastCommand.finishedAt)}
          </Text>
        )}
        <Box gap={1}>
          {isActive(state) && (
            <Button key="stop" label="Stop run" onPress={() => void kataName($).then(name => runKata($, name, 'stop'))} />
          )}
          {hidden ? (
            <Button key="unhide" label="Show band" onPress={() => update($, isBandHidden, () => false)} />
          ) : (
            <Button key="hideband" label="Hide band" onPress={() => update($, isBandHidden, () => true)} />
          )}
          <Button key="refresh" label={info?.source === 'drive' ? 'Sync' : 'Refresh library'} onPress={() => runKata($, 'kata-refresh', '')} />
        </Box>
        {waitingSection}
        {librarySection}
      </Box>
    )
  })
}

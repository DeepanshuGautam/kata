// Type-checks the mod (hooks/ and types/) against Claude Code's own declarations: `mise run typecheck`.
// The engine writes them in two places, and there is no command that writes them:
//   .claude-plugin/types/            when an interactive session hot-loads this plugin (claude-code/index.d.ts and more)
//   /tmp/claude-<uid>/bundled-skills/<version>/<hash>/plugin-authoring/types/claude-code.d.ts
//                                    when the plugin-authoring skill loads in any session (one combined file)
// Each starts with `// Written by Claude Code <version>.`; the one matching `claude --version` wins, else the highest
// version with a warning. With none: fail, or with --if-available (what `mise run ci` uses) skip with a notice.
// --print shows the choice without checking. The temporary tsconfig lives outside the repository and is removed.
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const TYPESCRIPT = 'typescript@5.7.3'

/** The version a declarations file says it was written by, or null. */
export function writtenBy(file) {
  try {
    const m = /^\/\/ Written by Claude Code (\d+\.\d+\.\d+)/.exec(readFileSync(file, 'utf8').slice(0, 200))
    return m ? m[1] : null
  } catch {
    return null
  }
}

const list = (dir) => { try { return readdirSync(dir) } catch { return [] } }

/** Every set of declarations on this machine: `{ kind: 'plugin' | 'skill', path, version }`. */
export function findCandidates({ repo = ROOT, tempRoots = defaultTempRoots() } = {}) {
  const found = []
  const pluginIndex = join(repo, '.claude-plugin', 'types', 'claude-code', 'index.d.ts')
  if (existsSync(pluginIndex)) found.push({ kind: 'plugin', path: join(repo, '.claude-plugin', 'types'), version: writtenBy(pluginIndex) })
  for (const root of tempRoots) {
    const skills = join(root, 'bundled-skills')
    for (const ver of list(skills)) {
      for (const hash of list(join(skills, ver))) {
        const file = join(skills, ver, hash, 'plugin-authoring', 'types', 'claude-code.d.ts')
        if (existsSync(file) && !found.some(f => f.path === file)) found.push({ kind: 'skill', path: file, version: writtenBy(file) })
      }
    }
  }
  return found
}

export function defaultTempRoots() {
  const uid = typeof process.getuid === 'function' ? process.getuid() : ''
  const real = (p) => { try { return realpathSync(p) } catch { return null } }
  return [...new Set([join('/tmp', `claude-${uid}`), join(tmpdir(), `claude-${uid}`)].map(real).filter(Boolean))]
}

const cmp = (a, b) => {
  const x = (a ?? '0.0.0').split('.').map(Number), y = (b ?? '0.0.0').split('.').map(Number)
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

/** The declarations to check against: the installed version's (plugin types first), else the highest, with a warning. */
export function choose(candidates, installed) {
  if (!candidates.length) return null
  const exact = candidates.filter(c => installed && c.version === installed)
  if (exact.length) return { ...(exact.find(c => c.kind === 'plugin') ?? exact[0]), warning: null }
  const best = [...candidates].sort((a, b) => cmp(b.version, a.version) || (a.kind === 'plugin' ? -1 : 1))[0]
  return { ...best, warning: `types are from Claude Code ${best.version ?? 'unknown'}, but ${installed ? `${installed} is installed` : 'claude --version did not answer'}` }
}

export function installedVersion() {
  const r = spawnSync('claude', ['--version'], { encoding: 'utf8' })
  const m = /(\d+\.\d+\.\d+)/.exec(r.stdout ?? '')
  return m ? m[1] : null
}

/** The tsconfig that checks this repository against `chosen`, extending the repository's own options. */
export function tsconfigFor(chosen, repo = ROOT) {
  const cfg = { extends: join(repo, 'tsconfig.json'), include: [join(repo, 'hooks'), join(repo, 'types')] }
  if (chosen.kind === 'plugin') cfg.include.unshift(chosen.path)
  else cfg.files = [chosen.path]
  return cfg
}

const HOW = 'No Claude Code type declarations on this machine. Open a session with `claude --plugin-dir .` (it writes .claude-plugin/types/), or load the plugin-authoring skill in any session, then run this again.'

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2)
  const installed = installedVersion()
  const chosen = choose(findCandidates(), installed)
  if (!chosen) {
    if (args.includes('--if-available')) { console.log(`typecheck: SKIPPED. ${HOW}`); process.exit(0) }
    console.error(`typecheck: ${HOW}`)
    process.exit(1)
  }
  console.log(`typecheck: against Claude Code ${chosen.version ?? '?'} (${chosen.kind === 'plugin' ? '.claude-plugin/types' : 'plugin-authoring skill'}): ${chosen.path}`)
  if (chosen.warning) console.warn(`typecheck: warning: ${chosen.warning}`)
  if (args.includes('--print')) process.exit(0)
  const dir = mkdtempSync(join(tmpdir(), 'kata-typecheck-'))
  try {
    writeFileSync(join(dir, 'tsconfig.json'), JSON.stringify(tsconfigFor(chosen), null, 2))
    const r = spawnSync('npx', ['--yes', '-p', TYPESCRIPT, 'tsc', '-p', join(dir, 'tsconfig.json')], { stdio: 'inherit' })
    if (r.status === 0) console.log('typecheck: no errors')
    process.exitCode = r.status ?? 1
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

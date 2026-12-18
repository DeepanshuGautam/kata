// Releases Kata: `mise run release X.Y.Z` (or `node scripts/release.mjs X.Y.Z`), `--dry-run` to see the plan only.
// Checks the repository is ready, runs the local CI, raises the version in plugin.json, turns the CHANGELOG's
// Unreleased section into `## [X.Y.Z] - <date>` with its compare link, commits `chore(release): kata X.Y.Z`,
// tags it with `claude plugin tag` (kata--vX.Y.Z), pushes main and the tag, and publishes the GitHub release
// with that section as its notes. Nothing is written before every check passes.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const version = args.find(a => !a.startsWith('--'))
const sh = (cmd, ...rest) => execFileSync(cmd, rest, { cwd: ROOT, encoding: 'utf8' }).trim()
const fail = (msg) => { console.error(`release: ${msg}`); process.exit(1) }

const MANIFEST = join(ROOT, '.claude-plugin', 'plugin.json')
const CHANGELOG = join(ROOT, 'CHANGELOG.md')
const REPO = 'https://github.com/DeepanshuGautam/kata'

// ----- checks ---------------------------------------------------------------------------------
if (!version || !/^\d+\.\d+\.\d+$/.test(version)) fail('usage: mise run release X.Y.Z [--dry-run]')
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
const current = manifest.version
const newer = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false }
if (!newer(version, current)) fail(`${version} is not newer than the current ${current}`)
const tag = `${manifest.name}--v${version}`
if (sh('git', 'tag', '--list', tag)) fail(`the tag ${tag} exists already`)
if (sh('git', 'branch', '--show-current') !== 'main') fail('release from main')
if (sh('git', 'status', '--porcelain')) fail('the working tree has changes; commit or stash them first')
spawnSync('git', ['fetch', '--quiet', 'origin', 'main'], { cwd: ROOT })
if (sh('git', 'rev-parse', 'HEAD') !== sh('git', 'rev-parse', 'origin/main')) fail('main is not the same as origin/main; pull or push first')

const changelog = readFileSync(CHANGELOG, 'utf8')
const start = changelog.indexOf('## [Unreleased]')
const next = changelog.indexOf('\n## [', start + 1)
if (start < 0 || next < 0) fail('CHANGELOG.md has no Unreleased section followed by a release')
const notes = changelog.slice(start + '## [Unreleased]'.length, next).trim()
if (!/^- /m.test(notes)) fail('the Unreleased section is empty; there is nothing to release')
const date = new Date().toISOString().slice(0, 10)

// ----- the new files ----------------------------------------------------------------------------
const released = changelog.slice(0, start) + `## [Unreleased]\n\n## [${version}] - ${date}\n\n${notes}\n` + changelog.slice(next)
const withLinks = released.replace(
  /^\[Unreleased\]: .*$/m,
  `[Unreleased]: ${REPO}/compare/${tag}...HEAD\n[${version}]: ${REPO}/compare/${manifest.name}--v${current}...${tag}`,
)
const manifestText = readFileSync(MANIFEST, 'utf8').replace(`"version": "${current}"`, `"version": "${version}"`)
if (!manifestText.includes(`"version": "${version}"`)) fail('could not find the version in plugin.json')

console.log(`Kata ${current} → ${version} (${tag}), ${date}`)
console.log(`  ${notes.split('\n').filter(l => l.startsWith('- ')).length} CHANGELOG entries become the release notes`)
console.log('  1. mise run typecheck (required) and mise run ci')
console.log(`  2. plugin.json version ${version}; CHANGELOG section [${version}] - ${date} and its compare link`)
console.log(`  3. commit "chore(release): kata ${version}", tag ${tag} (claude plugin tag), push main and the tag`)
console.log(`  4. GitHub release "Kata ${version}" with the section as notes`)
if (dryRun) {
  console.log('Dry run: nothing was run or written. Run it without --dry-run to release.')
  process.exit(0)
}

// ----- release ------------------------------------------------------------------------------------
const step = (cmd, ...rest) => { const r = spawnSync(cmd, rest, { cwd: ROOT, stdio: 'inherit' }); if (r.status !== 0) fail(`${cmd} ${rest.join(' ')} failed`) }
step('mise', 'run', 'typecheck') // strict here: a release is never cut without the type-check
step('mise', 'run', 'ci')
writeFileSync(MANIFEST, manifestText)
writeFileSync(CHANGELOG, withLinks)
step('git', 'add', MANIFEST, CHANGELOG)
step('git', 'commit', '--quiet', '-m', `chore(release): kata ${version}`)
step('claude', 'plugin', 'tag', '.')
step('git', 'push', '--quiet', 'origin', 'main')
step('git', 'push', '--quiet', 'origin', `refs/tags/${tag}`)
const notesDir = mkdtempSync(join(tmpdir(), 'kata-release-'))
const notesFile = join(notesDir, 'notes.md')
writeFileSync(notesFile, `${notes}\n`)
try { step('gh', 'release', 'create', tag, '--title', `Kata ${version}`, '--notes-file', notesFile) } finally { rmSync(notesDir, { recursive: true, force: true }) }
console.log(`Released ${tag}: ${REPO}/releases/tag/${tag}`)

// Releases Kata: `mise run release` (or `node scripts/release.mjs`), `--dry-run` to see the plan only.
// main always carries the next release's version, so the release is the version plugin.json holds. Checks the
// repository is ready, runs the local CI, turns the CHANGELOG's Unreleased section into `## [X.Y.Z] - <date>`
// with its compare link, commits `chore(release): kata X.Y.Z`, tags it with `claude plugin tag` (kata--vX.Y.Z),
// pushes main and the tag, publishes the GitHub release with that section as its notes, then commits and pushes
// `chore(release): start kata X.(Y+1).0` so main carries the next version. Nothing is written before every
// check passes.
import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const sh = (cmd, ...rest) => execFileSync(cmd, rest, { cwd: ROOT, encoding: 'utf8' }).trim()
const fail = (msg) => { console.error(`release: ${msg}`); process.exit(1) }

const MANIFEST = join(ROOT, '.claude-plugin', 'plugin.json')
const PAGE = join(ROOT, 'artifact', 'kata-library.html')
const CHANGELOG = join(ROOT, 'CHANGELOG.md')
const REPO = 'https://github.com/DeepanshuGautam/kata'

// ----- checks ---------------------------------------------------------------------------------
if (args.some(a => !a.startsWith('--'))) fail('usage: mise run release [--dry-run] (the version is the one plugin.json carries)')
const manifest = JSON.parse(readFileSync(MANIFEST, 'utf8'))
const version = manifest.version
if (!/^\d+\.\d+\.\d+$/.test(version)) fail(`plugin.json has the version ${version}; it must be X.Y.Z`)
const tag = `${manifest.name}--v${version}`
if (sh('git', 'tag', '--list', tag)) fail(`the tag ${tag} exists already; main should carry the next version`)
const [major, minor] = version.split('.').map(Number)
const nextVersion = `${major}.${minor + 1}.0`
const byVersion = (a, b) => { const x = a.split('.').map(Number), y = b.split('.').map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0 }
const previous = sh('git', 'tag', '--list', `${manifest.name}--v*`).split('\n').filter(Boolean)
  .map(t => t.slice(`${manifest.name}--v`.length)).filter(v => byVersion(v, version) < 0).sort(byVersion).pop()
if (!previous) fail('no earlier release tag to compare with')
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
  `[Unreleased]: ${REPO}/compare/${tag}...HEAD\n[${version}]: ${REPO}/compare/${manifest.name}--v${previous}...${tag}`,
)
const manifestText = readFileSync(MANIFEST, 'utf8').replace(`"version": "${version}"`, `"version": "${nextVersion}"`)
if (!manifestText.includes(`"version": "${nextVersion}"`)) fail('could not find the version in plugin.json')

console.log(`Kata ${version} (${tag}), ${date}, compared with ${previous}; main then carries ${nextVersion}`)
console.log(`  ${notes.split('\n').filter(l => l.startsWith('- ')).length} CHANGELOG entries become the release notes`)
console.log('  1. mise run typecheck (required) and mise run ci')
console.log(`  2. CHANGELOG section [${version}] - ${date} and its compare link`)
console.log(`  3. commit "chore(release): kata ${version}", tag ${tag} (claude plugin tag), push main and the tag`)
console.log(`  4. GitHub release "Kata ${version}" with the section as notes`)
console.log(`  5. plugin.json version ${nextVersion} (and the page's, embedded), commit "chore(release): start kata ${nextVersion}", push main`)
if (dryRun) {
  console.log('Dry run: nothing was run or written. Run it without --dry-run to release.')
  process.exit(0)
}

// ----- release ------------------------------------------------------------------------------------
const step = (cmd, ...rest) => { const r = spawnSync(cmd, rest, { cwd: ROOT, stdio: 'inherit' }); if (r.status !== 0) fail(`${cmd} ${rest.join(' ')} failed`) }
step('mise', 'run', 'typecheck') // strict here: a release is never cut without the type-check
step('mise', 'run', 'ci')
writeFileSync(CHANGELOG, withLinks)
step('git', 'add', CHANGELOG)
step('git', 'commit', '--quiet', '-m', `chore(release): kata ${version}`)
step('claude', 'plugin', 'tag', '.')
step('git', 'push', '--quiet', 'origin', 'main')
step('git', 'push', '--quiet', 'origin', `refs/tags/${tag}`)
const notesDir = mkdtempSync(join(tmpdir(), 'kata-release-'))
const notesFile = join(notesDir, 'notes.md')
writeFileSync(notesFile, `${notes}\n`)
try { step('gh', 'release', 'create', tag, '--title', `Kata ${version}`, '--notes-file', notesFile) } finally { rmSync(notesDir, { recursive: true, force: true }) }
writeFileSync(MANIFEST, manifestText)
step('node', 'scripts/embed-examples.mjs') // the page carries plugin.json's version (ADR 16)
step('git', 'add', MANIFEST, PAGE)
step('git', 'commit', '--quiet', '-m', `chore(release): start kata ${nextVersion}`)
step('git', 'push', '--quiet', 'origin', 'main')
console.log(`Released ${tag}: ${REPO}/releases/tag/${tag}; main carries ${nextVersion}`)

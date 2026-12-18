// Kata library snapshots in a Google Drive folder (docs/adr/0013-drive-library.md): the file name grammar,
// the canonical form and libraryHash, and the newest-snapshot rule. Run as a script it checks a folder of
// snapshots (by default schemas/samples/drive): every matching name parses, its sequence matches the content,
// basedOn names an earlier snapshot in the chain, and libraryHash matches the library.
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const NAME = /^kata-library (\d{6}) (\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}Z) ([0-9a-f]{4})\.json$/

/** `{ sequence, time, random }` for a snapshot file name, or null for anything else (conflict copies, temp files). */
export function parseName(name) {
  const m = NAME.exec(name)
  return m ? { sequence: Number(m[1]), time: m[2], random: m[3] } : null
}

/** The file name for a new snapshot after `newest` (a file name or null), saved at `date`. */
export function nextName(newest, date = new Date(), random = Math.floor(Math.random() * 0x10000)) {
  const seq = (newest ? parseName(newest)?.sequence ?? 0 : 0) + 1
  const time = date.toISOString().replace(/\.\d+Z$/, 'Z').replace(/:/g, '-')
  return `kata-library ${String(seq).padStart(6, '0')} ${time} ${random.toString(16).padStart(4, '0')}.json`
}

/** The newest snapshot among file names: the highest matching name. Others are ignored. */
export function newestName(names) {
  return names.filter(n => parseName(n)).sort().pop() ?? null
}

const shortStep = (s) => (s && typeof s === 'object' && !Array.isArray(s) && Object.keys(s).length === 1 && typeof s.command === 'string' ? s.command : s)
const sortKeys = (v) => Array.isArray(v) ? v.map(sortKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map(k => [k, sortKeys(v[k])])) : v

/** The library as compared and hashed: no updatedAt or exportedAt, steps in shortest form, keys sorted. */
export function canonical(library) {
  const { exportedAt: _e, ...lib } = library
  const strip = (coll, isMode) => Object.fromEntries(Object.entries(coll ?? {}).map(([id, d]) => {
    const { updatedAt: _u, ...rest } = d
    if (isMode && Array.isArray(rest.steps)) rest.steps = rest.steps.map(shortStep)
    return [id, rest]
  }))
  return JSON.stringify(sortKeys({ ...lib, commands: strip(lib.commands, false), modes: strip(lib.modes, true) }))
}

export const libraryHash = (library) => createHash('sha256').update(canonical(library)).digest('hex')

/** Problems with a folder of snapshot files: `[{ file, problem }]`, empty when all is well. */
export function checkFolder(dir) {
  const problems = []
  const names = readdirSync(dir).filter(n => parseName(n)).sort()
  const seen = new Set()
  for (const name of names) {
    const p = parseName(name)
    let snap
    try { snap = JSON.parse(readFileSync(join(dir, name), 'utf8')) } catch { problems.push({ file: name, problem: 'does not parse' }); continue }
    if (snap.sequence !== p.sequence) problems.push({ file: name, problem: `sequence ${snap.sequence} but the name says ${p.sequence}` })
    if (snap.basedOn !== null && !seen.has(snap.basedOn)) problems.push({ file: name, problem: `basedOn ${snap.basedOn} is not an earlier snapshot here` })
    if (snap.libraryHash !== libraryHash(snap.library)) problems.push({ file: name, problem: 'libraryHash does not match the library' })
    seen.add(name)
  }
  return problems
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '..', 'schemas', 'samples', 'drive')
  const problems = checkFolder(dir)
  for (const { file, problem } of problems) console.error(`${file}: ${problem}`)
  if (problems.length) process.exit(1)
  console.log(`drive snapshots: ${readdirSync(dir).filter(n => parseName(n)).length} checked, newest ${newestName(readdirSync(dir))}`)
}

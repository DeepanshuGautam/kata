// Kata library snapshots in a Google Drive folder (docs/adr/0013-drive-library.md): the file name grammar, the
// canonical form and libraryHash, the newest-snapshot rule, the three-way merge, and retention. The skills call it:
//
//   node drive-snapshot.mjs newest <dir>                  the newest valid snapshot in a folder (local, or connector
//                                                          downloads saved under their Drive names), as JSON
//   node drive-snapshot.mjs check <snapshot file>          is one snapshot valid (shape, name, hash)
//   node drive-snapshot.mjs hash <library file>            libraryHash of a library
//   node drive-snapshot.mjs merge --base B --mine M --theirs T [--out F]
//                                                          three-way merge of libraries (a snapshot or drive-base file
//                                                          works too); writes the merged library, or prints conflicts
//   node drive-snapshot.mjs snapshot --library L [--newest NAME] [--by LABEL] [--out F]
//                                                          the next snapshot's name and content
//   node drive-snapshot.mjs write <dir> --library L [--by LABEL]
//                                                          write the next snapshot into a local folder (temp, then rename)
//   node drive-snapshot.mjs prune <dir> [--keep 2] [--delete]
//                                                          the snapshots past the newest two; --delete removes them
//   node drive-snapshot.mjs base --snapshot S --name NAME --out F
//                                                          write drive-base.json: the snapshot this client last synced
//   node drive-snapshot.mjs folder-id <url or id>          the folder id in a Drive link
//
// Every command prints JSON on stdout and exits 1 on failure, with `{ "error": ... }`.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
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

/** One command or mode as compared: no updatedAt, steps in shortest form. */
function canonicalItem(item, isMode) {
  if (!item || typeof item !== 'object') return item
  const { updatedAt: _u, ...rest } = item
  if (isMode && Array.isArray(rest.steps)) rest.steps = rest.steps.map(shortStep)
  return rest
}

/** The library as compared and hashed: no updatedAt or exportedAt, steps in shortest form, keys sorted. */
export function canonical(library) {
  const { exportedAt: _e, ...lib } = library
  const strip = (coll, isMode) => Object.fromEntries(Object.entries(coll ?? {}).map(([id, d]) => [id, canonicalItem(d, isMode)]))
  return JSON.stringify(sortKeys({ ...lib, commands: strip(lib.commands, false), modes: strip(lib.modes, true) }))
}

export const libraryHash = (library) => createHash('sha256').update(canonical(library)).digest('hex')

const sameItem = (a, b, isMode) => JSON.stringify(sortKeys(canonicalItem(a, isMode))) === JSON.stringify(sortKeys(canonicalItem(b, isMode)))

/** Problems with a library's shape and references: missing fields, steps naming nothing, shared slash names. */
export function libraryProblems(lib) {
  const problems = []
  if (!lib || typeof lib !== 'object' || typeof lib.commands !== 'object' || typeof lib.modes !== 'object') return ['not a library: it needs commands and modes']
  if (![1, 2].includes(lib.version)) problems.push(`version ${lib.version} is not 1 or 2`)
  const slashes = new Map()
  const claim = (slash, who) => {
    if (!slash) return
    if (slashes.has(slash)) problems.push(`slash /${slash} is used by ${slashes.get(slash)} and ${who}`)
    else slashes.set(slash, who)
  }
  for (const [id, c] of Object.entries(lib.commands)) {
    if (!c || typeof c.title !== 'string' || typeof c.instruction !== 'string') problems.push(`command ${id} needs a title and an instruction`)
    else claim(c.slash, `command ${id}`)
  }
  for (const [id, m] of Object.entries(lib.modes)) {
    if (!m || typeof m.name !== 'string' || !Array.isArray(m.steps)) { problems.push(`mode ${id} needs a name and steps`); continue }
    claim(m.slash, `mode ${id}`)
    for (const s of m.steps) {
      const step = typeof s === 'string' ? { command: s } : s ?? {}
      if (step.mode !== undefined ? !lib.modes[step.mode] : !lib.commands[step.command]) problems.push(`mode ${id} has a step for ${step.mode !== undefined ? `mode ${step.mode}` : `command ${step.command}`}, which does not exist`)
    }
  }
  return problems
}

/** Problems with one snapshot (content, and its file name when given). */
export function snapshotProblems(snap, name) {
  const problems = []
  if (!snap || snap.kata !== 'library-snapshot' || snap.format !== 1) return ['not a Kata library snapshot (format 1)']
  if (name) {
    const p = parseName(name)
    if (!p) problems.push(`the name ${name} is not a snapshot name`)
    else if (snap.sequence !== p.sequence) problems.push(`sequence ${snap.sequence} but the name says ${p.sequence}`)
  }
  if (typeof snap.libraryHash !== 'string' || snap.libraryHash !== libraryHash(snap.library ?? {})) problems.push('libraryHash does not match the library: the file is damaged or was changed by hand')
  return problems.concat(libraryProblems(snap.library))
}

/** The library inside a library file, a snapshot, or a drive-base file. */
export function libraryOf(doc) {
  if (doc?.kata === 'library-snapshot') return doc.library
  if (doc?.snapshot?.kata === 'library-snapshot') return doc.snapshot.library
  return doc
}

/**
 * Three-way merge: `mine` and `theirs` both started from `base`. Returns `{ library }`, or `{ conflicts }` when
 * the two sides clash: the same item changed differently, one deleted what the other changed, both added an id
 * differently, or the result would break a reference or share a slash name.
 */
export function merge(base, mine, theirs) {
  const conflicts = []
  const out = { version: Math.max(mine.version ?? 1, theirs.version ?? 1), commands: {}, modes: {} }
  for (const [coll, isMode] of [['commands', false], ['modes', true]]) {
    const ids = new Set([...Object.keys(base[coll] ?? {}), ...Object.keys(mine[coll] ?? {}), ...Object.keys(theirs[coll] ?? {})])
    for (const id of [...ids].sort()) {
      const b = base[coll]?.[id], m = mine[coll]?.[id], t = theirs[coll]?.[id]
      const kind = coll === 'modes' ? 'mode' : 'command'
      let pick
      if (sameItem(m, b, isMode)) pick = t
      else if (sameItem(t, b, isMode)) pick = m
      else if (sameItem(m, t, isMode)) pick = m
      else {
        const why = b === undefined ? 'added by both, differently' : m === undefined ? 'deleted here, changed there' : t === undefined ? 'changed here, deleted there' : 'changed differently on both sides'
        conflicts.push({ kind, id, why, mine: m ?? null, theirs: t ?? null })
        continue
      }
      if (pick !== undefined) out[coll][id] = pick
    }
  }
  if (conflicts.length) return { conflicts }
  const problems = libraryProblems(out)
  if (problems.length) return { conflicts: problems.map(why => ({ kind: 'library', id: null, why })) }
  return { library: out }
}

/** The next snapshot after `newest`: `{ name, snapshot }`. */
export function makeSnapshot(library, newest, by, date = new Date(), random) {
  const name = nextName(newest, date, random)
  const snapshot = {
    kata: 'library-snapshot', format: 1, sequence: parseName(name).sequence,
    savedAt: date.toISOString().replace(/\.\d+Z$/, 'Z'), basedOn: newest ?? null,
    libraryHash: libraryHash(library), ...(by ? { savedBy: by } : {}), library,
  }
  return { name, snapshot }
}

/** The newest valid snapshot in a folder: `{ name, snapshot, skipped }`; skipped lists newer ones that failed. */
export function newestValid(dir) {
  const skipped = []
  for (const name of readdirSync(dir).filter(n => parseName(n)).sort().reverse()) {
    let snap
    try { snap = JSON.parse(readFileSync(join(dir, name), 'utf8')) } catch { skipped.push({ name, problems: ['does not read or parse'] }); continue }
    const problems = snapshotProblems(snap, name)
    if (problems.length) { skipped.push({ name, problems }); continue }
    return { name, snapshot: snap, skipped }
  }
  return { name: null, snapshot: null, skipped }
}

/** The snapshot names past the newest `keep`. */
export function prunable(names, keep = 2) {
  return names.filter(n => parseName(n)).sort().reverse().slice(keep).sort()
}

/** The folder id in a Google Drive folder link, or the value itself when it already is an id. */
export function folderId(value) {
  const v = String(value ?? '').trim()
  const m = /\/folders\/([\w-]+)/.exec(v) ?? /[?&]id=([\w-]+)/.exec(v)
  if (m) return m[1]
  return /^[\w-]{10,}$/.test(v) ? v : null
}

/** Problems with a folder of snapshot files, as a chain: `[{ file, problem }]`, empty when all is well. */
export function checkFolder(dir) {
  const problems = []
  const seen = new Set()
  for (const name of readdirSync(dir).filter(n => parseName(n)).sort()) {
    let snap
    try { snap = JSON.parse(readFileSync(join(dir, name), 'utf8')) } catch { problems.push({ file: name, problem: 'does not parse' }); continue }
    for (const problem of snapshotProblems(snap, name)) problems.push({ file: name, problem })
    if (snap.basedOn !== null && !seen.has(snap.basedOn)) problems.push({ file: name, problem: `basedOn ${snap.basedOn} is not an earlier snapshot here` })
    seen.add(name)
  }
  return problems
}

// ----- command line -------------------------------------------------------------------------------

const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'))
const print = (v) => console.log(JSON.stringify(v, null, 2))
const die = (error) => { print({ error }); process.exit(1) }
function opts(args) {
  const o = { _: [] }
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) { const k = args[i].slice(2); const v = args[i + 1]; if (v === undefined || v.startsWith('--')) o[k] = true; else { o[k] = v; i++ } }
    else o._.push(args[i])
  }
  return o
}

function main(argv) {
  const [verb, ...rest] = argv
  const o = opts(rest)
  const dir = o._[0]
  switch (verb) {
    case 'newest': {
      const r = newestValid(dir)
      if (!r.name) die(r.skipped.length ? `no valid snapshot in the folder: ${r.skipped.map(s => `${s.name}: ${s.problems.join('; ')}`).join(' | ')}` : 'the folder has no snapshot yet')
      return print({ name: r.name, sequence: r.snapshot.sequence, libraryHash: r.snapshot.libraryHash, savedAt: r.snapshot.savedAt, savedBy: r.snapshot.savedBy ?? null, skipped: r.skipped, library: r.snapshot.library })
    }
    case 'check': {
      const file = o._[0]
      let snap
      try { snap = readJson(file) } catch { die(`${file} does not read or parse`) }
      const problems = snapshotProblems(snap, o.name ?? file.split('/').pop())
      if (problems.length) die(problems.join('; '))
      return print({ ok: true, sequence: snap.sequence, libraryHash: snap.libraryHash })
    }
    case 'hash': return print({ libraryHash: libraryHash(libraryOf(readJson(o._[0]))) })
    case 'merge': {
      if (!o.base || !o.mine || !o.theirs) die('merge needs --base, --mine and --theirs')
      const r = merge(libraryOf(readJson(o.base)), libraryOf(readJson(o.mine)), libraryOf(readJson(o.theirs)))
      if (r.conflicts) { print({ conflicts: r.conflicts }); process.exit(2) }
      if (o.out) writeFileSync(o.out, `${JSON.stringify(r.library, null, 2)}\n`)
      return print({ merged: true, libraryHash: libraryHash(r.library), ...(o.out ? { out: o.out } : { library: r.library }) })
    }
    case 'snapshot': {
      const lib = libraryOf(readJson(o.library))
      const problems = libraryProblems(lib)
      if (problems.length) die(problems.join('; '))
      const { name, snapshot } = makeSnapshot(lib, o.newest === true ? null : o.newest ?? null, o.by === true ? undefined : o.by)
      if (o.out) writeFileSync(o.out, `${JSON.stringify(snapshot, null, 2)}\n`)
      return print({ name, ...(o.out ? { out: o.out } : { snapshot }) })
    }
    case 'write': {
      const lib = libraryOf(readJson(o.library))
      const problems = libraryProblems(lib)
      if (problems.length) die(problems.join('; '))
      const newest = newestName(readdirSync(dir))
      const { name, snapshot } = makeSnapshot(lib, newest, o.by === true ? undefined : o.by)
      const tmp = join(dir, `.${name}.tmp`)
      writeFileSync(tmp, `${JSON.stringify(snapshot, null, 2)}\n`)
      renameSync(tmp, join(dir, name))
      return print({ name, basedOn: newest, libraryHash: snapshot.libraryHash })
    }
    case 'prune': {
      const names = prunable(readdirSync(dir), Number(o.keep ?? 2))
      if (o.delete) for (const n of names) rmSync(join(dir, n))
      return print({ [o.delete ? 'deleted' : 'past the newest two']: names })
    }
    case 'base': {
      const snap = readJson(o.snapshot)
      const problems = snapshotProblems(snap, o.name)
      if (problems.length) die(problems.join('; '))
      writeFileSync(o.out, `${JSON.stringify({ name: o.name, sequence: snap.sequence, libraryHash: snap.libraryHash, syncedAt: new Date().toISOString(), snapshot: snap }, null, 2)}\n`)
      return print({ base: o.name, out: o.out })
    }
    case 'folder-id': {
      const id = folderId(o._[0])
      if (!id) die('that is not a Google Drive folder link or id')
      return print({ folderId: id })
    }
    default: {
      // No verb: check the sample folder, as `mise run ci` does; a folder path checks that folder.
      if (verb && !existsSync(verb)) die(`unknown command ${verb}: use newest, check, hash, merge, snapshot, write, prune, base or folder-id`)
      const samples = join(dirname(fileURLToPath(import.meta.url)), '..', 'schemas', 'samples', 'drive')
      const problems = checkFolder(verb ?? samples)
      for (const { file, problem } of problems) console.error(`${file}: ${problem}`)
      if (problems.length) process.exit(1)
      console.log(`drive snapshots: ${readdirSync(verb ?? samples).filter(n => parseName(n)).length} checked, newest ${newestName(readdirSync(verb ?? samples))}`)
    }
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2))

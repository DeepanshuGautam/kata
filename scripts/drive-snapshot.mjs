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

import { canonical, countChanges, folderId, libraryOf, libraryProblems, merge, NAME, newestName, nextName, parseName, prunable, sameItem, snapshotShapeProblems } from './drive-snapshot-core.mjs'

export { canonical, countChanges, folderId, libraryOf, libraryProblems, merge, NAME, newestName, nextName, parseName, prunable, sameItem, snapshotShapeProblems }

export const libraryHash = (library) => createHash('sha256').update(canonical(library)).digest('hex')

/** Problems with one snapshot (content, and its file name when given), its libraryHash included. */
export function snapshotProblems(snap, name) {
  const shape = snapshotShapeProblems(snap, name)
  if (shape.length) return shape
  return snap.libraryHash === libraryHash(snap.library) ? [] : ['libraryHash does not match the library: the file is damaged or was changed by hand']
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

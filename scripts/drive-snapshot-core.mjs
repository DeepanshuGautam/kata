// The pure rules of a Kata library kept in a Google Drive folder (docs/adr/0013-drive-library.md): snapshot
// names and their order, the canonical form, what counts as a change, library and snapshot checks, the
// three-way merge and retention. No Node and no I/O: the command-line tool (drive-snapshot.mjs) and the
// Kata mod (hooks/register.tsx) both import it, each bringing its own SHA-256 for libraryHash.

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


export const sameItem = (a, b, isMode) => JSON.stringify(sortKeys(canonicalItem(a, isMode))) === JSON.stringify(sortKeys(canonicalItem(b, isMode)))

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

/** The library inside a library file, a snapshot, or a drive-base file. */
/**
 * What copying `source` into `dest` does, item by item, before anything is written. A copy sets every source item in
 * the destination: `add` (new there), `replace` (there, different), `same` (there, already equal); `keep` lists what
 * only the destination holds, which a copy leaves alone. Nothing is deleted from either side.
 */
export function copyPlan(source, dest) {
  const plan = {}
  for (const [coll, isMode] of [['commands', false], ['modes', true]]) {
    const src = source?.[coll] ?? {}, dst = dest?.[coll] ?? {}
    const p = { add: [], replace: [], same: [], keep: [] }
    for (const [id, item] of Object.entries(src)) {
      if (!(id in dst)) p.add.push(id)
      else if (sameItem(item, dst[id], isMode)) p.same.push(id)
      else p.replace.push(id)
    }
    for (const id of Object.keys(dst)) if (!(id in src)) p.keep.push(id)
    for (const k of Object.keys(p)) p[k].sort()
    plan[coll] = p
  }
  return plan
}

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

/** Problems with a snapshot's shape and name, and with its library; the caller checks libraryHash itself. */
export function snapshotShapeProblems(snap, name) {
  const problems = []
  if (!snap || snap.kata !== 'library-snapshot' || snap.format !== 1) return ['not a Kata library snapshot (format 1)']
  if (name) {
    const p = parseName(name)
    if (!p) problems.push(`the name ${name} is not a snapshot name`)
    else if (snap.sequence !== p.sequence) problems.push(`sequence ${snap.sequence} but the name says ${p.sequence}`)
  }
  if (typeof snap.libraryHash !== 'string' || !/^[0-9a-f]{64}$/.test(snap.libraryHash)) problems.push('libraryHash is missing')
  return problems.concat(libraryProblems(snap.library))
}

/** How many commands and modes differ between two libraries, by the same rule the merge uses. */
export function countChanges(before, after) {
  const count = (coll, isMode) => {
    const ids = new Set([...Object.keys(before?.[coll] ?? {}), ...Object.keys(after?.[coll] ?? {})])
    return [...ids].filter(id => !sameItem(before?.[coll]?.[id], after?.[coll]?.[id], isMode)).length
  }
  return { commands: count('commands', false), modes: count('modes', true) }
}

/**
 * Compares two Kata versions (X.Y.Z): below 0 when `a` is older than `b`, 0 when equal, above 0 when newer;
 * null when either is not X.Y.Z. The mod uses it to tell a Kata Library page older than the plugin (ADR 16).
 */
export function compareVersions(a, b) {
  const parse = (v) => /^\d+\.\d+\.\d+$/.test(String(v)) ? String(v).split('.').map(Number) : null
  const x = parse(a), y = parse(b)
  if (!x || !y) return null
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]
  return 0
}

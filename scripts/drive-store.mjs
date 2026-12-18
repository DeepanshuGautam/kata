// A Kata library in a Google Drive folder, reached through a Google Drive connector's tools (ADR 13). No I/O of
// its own: the caller passes `callTool(tool, input)` (the page's `mcp.callTool("Google Drive", …)`, resolving to
// the call's payload) and `sha256(text)`. The Kata Library page embeds this module; node tests drive it with a
// fake folder. Rules: names order snapshots; a damaged snapshot is passed over, never read as an empty library;
// a save merges onto anyone who saved meanwhile (at most three times), writes nothing on a conflict or when
// nothing changed, treats a write that failed ambiguously as done when the re-list shows its name, and keeps the
// newest two snapshots.
import { canonical, libraryProblems, merge, nextName, parseName, prunable, snapshotShapeProblems } from './drive-snapshot-core.mjs'

/** Snapshots above this many bytes go through the connector's file route; inline input is capped at 1 MiB. */
export const INLINE_LIMIT = 700 * 1024

const AMBIGUOUS = new Set(['server_unavailable', 'upstream_error'])

/** A downloaded file's text from a download_file_content payload, whichever form it takes; undefined when none reads. */
export function payloadText(payload) {
  const fromBase64 = (b64) => new TextDecoder().decode(Uint8Array.from(atob(String(b64).replace(/\s+/g, '')), c => c.charCodeAt(0)))
  const tryText = (t) => {
    if (typeof t !== 'string' || !t.trim()) return undefined
    const s = t.trim()
    if (s.startsWith('{')) {
      try {
        const doc = JSON.parse(s)
        if (doc.kata === 'library-snapshot') return s
        if (typeof doc.content === 'string') return tryText(doc.content) ?? tryText(fromBase64(doc.content))
      } catch { /* not JSON */ }
      return undefined
    }
    try { return tryText(fromBase64(s)) } catch { return undefined }
  }
  if (payload && typeof payload === 'object') {
    if (payload.kata === 'library-snapshot') return JSON.stringify(payload)
    for (const key of ['content', 'base64Content', 'data', 'text']) {
      if (typeof payload[key] === 'string') { const t = tryText(payload[key]) ?? (key !== 'text' ? safe(() => tryText(fromBase64(payload[key]))) : undefined); if (t) return t }
    }
    for (const block of Array.isArray(payload.content) ? payload.content : []) {
      const r = block.resource ?? block
      const t = (typeof r.blob === 'string' ? safe(() => tryText(fromBase64(r.blob))) : undefined) ?? tryText(r.text) ?? tryText(block.text)
      if (t) return t
    }
    return undefined
  }
  return tryText(payload)
}
const safe = (f) => { try { return f() } catch { return undefined } }

/** Applies `{ op: 'set' | 'delete', coll: 'commands' | 'modes', id, doc? }` changes to a copy of a library. */
export function applyChanges(library, changes) {
  const out = { ...library, commands: { ...library.commands }, modes: { ...library.modes } }
  for (const c of changes) {
    if (c.op === 'delete') delete out[c.coll][c.id]
    else out[c.coll][c.id] = c.doc
  }
  return out
}

const EMPTY = { version: 1, commands: {}, modes: {} }

export function createDriveStore({ callTool, sha256, folderId, label, fileArgs = false, now = () => new Date(), random }) {
  let base = null // { name, library } the snapshot this page last read or wrote
  // The label may be a function, read at each save, so a label changed in the page's Settings reaches the next snapshot.
  const labelNow = () => (typeof label === 'function' ? label() : label)

  const hashOf = async (library) => sha256(canonical(library))

  async function list() {
    const names = new Map()
    let pageToken
    do {
      const payload = await callTool('search_files', {
        query: `parentId = '${folderId}' and trashed = false and title contains 'kata-library'`,
        orderBy: 'modifiedTime desc', excludeContentSnippets: true, pageSize: 100, ...(pageToken ? { pageToken } : {}),
      })
      for (const f of payload?.files ?? []) if (f?.title && f?.id && parseName(f.title)) names.set(f.title, f.id)
      pageToken = payload?.nextPageToken
    } while (pageToken)
    return names // name -> id
  }

  /** The newest snapshot that passes its checks: `{ name, snapshot, skipped }`; throws when none does. */
  async function newestValid(names) {
    const skipped = []
    for (const name of [...names.keys()].sort().reverse()) {
      const text = payloadText(await callTool('download_file_content', { fileId: names.get(name) }).catch(e => ({ error: e })))
      let snap
      let problems
      try {
        snap = JSON.parse(text ?? '')
        problems = snapshotShapeProblems(snap, name)
        if (!problems.length && (await hashOf(snap.library)) !== snap.libraryHash) problems = ['libraryHash does not match the library']
      } catch { problems = ['does not read or parse'] }
      if (!problems.length) return { name, snapshot: snap, skipped }
      skipped.push({ name, problems })
    }
    const err = new Error(skipped.length ? 'no snapshot in the folder passes its checks' : 'the folder has no snapshot yet')
    err.code = skipped.length ? 'no_valid_snapshot' : 'empty'
    err.skipped = skipped
    throw err
  }

  return {
    get base() { return base },

    /** Reads the newest snapshot: `{ library, name, savedBy, skipped }`. An empty folder is an empty library. */
    async load() {
      const names = await list()
      if (!names.size) { base = { name: null, library: EMPTY }; return { library: EMPTY, name: null, savedBy: null, skipped: [] } }
      const r = await newestValid(names)
      base = { name: r.name, library: r.snapshot.library }
      return { library: r.snapshot.library, name: r.name, savedBy: r.snapshot.savedBy ?? null, skipped: r.skipped }
    },

    /** Whether this viewer may add files to the folder. */
    async canWrite() {
      const meta = await callTool('get_file_metadata', { fileId: folderId, excludeContentSnippets: true }).catch(() => null)
      return meta?.capabilities?.canAddChildren !== false
    },

    /**
     * Saves `changes` on top of the base. Resolves `{ written, merged, library, pruned, keptForOthers }`, or
     * `{ conflicts }` (nothing written), or `{ written: null }` when the library would not change.
     */
    async save(changes) {
      if (!base) await this.load()
      let mine = applyChanges(base.library, changes)
      const problems = libraryProblems(mine)
      if (problems.length) return { conflicts: problems.map(why => ({ kind: 'library', id: null, why })) }
      let merged = false
      for (let attempt = 0; attempt < 3; attempt++) {
        const names = await list()
        const newest = [...names.keys()].sort().pop() ?? null
        let target = mine
        if (newest && newest !== base.name) {
          const theirs = await newestValid(names)
          const m = merge(base.library, mine, theirs.snapshot.library)
          if (m.conflicts) return { conflicts: m.conflicts }
          target = m.library
          merged = true
          base = { name: theirs.name, library: theirs.snapshot.library }
          mine = target
        }
        const hash = await hashOf(target)
        // Nothing to write when the library equals the snapshot it would build on.
        if (base.name && hash === (await hashOf(base.library))) return { written: null, merged, library: target }
        const name = nextName(newest, now(), random)
        const snapshot = { kata: 'library-snapshot', format: 1, sequence: parseName(name).sequence, savedAt: now().toISOString().replace(/\.\d+Z$/, 'Z'), basedOn: newest, libraryHash: hash, ...(labelNow() ? { savedBy: labelNow() } : {}), library: target }
        const text = `${JSON.stringify(snapshot, null, 2)}\n`
        const bytes = new TextEncoder().encode(text)
        const input = { title: name, parentId: folderId, contentMimeType: 'application/json', disableConversionToGoogleType: true }
        if (bytes.length > INLINE_LIMIT) {
          if (!fileArgs) { const e = new Error('this library is too large to save from the page; save it from the terminal'); e.code = 'too_large'; throw e }
          input.base64Content = { $file: { data: bytes, name: 'snapshot.json', type: 'application/json' } }
        } else input.textContent = text
        try {
          await callTool('create_file', input)
        } catch (e) {
          if (!AMBIGUOUS.has(e?.code)) throw e
          // The write may have landed anyway: the listing decides.
          if (!(await list()).has(name)) throw e
        }
        const after = await list()
        const rival = [...after.keys()].filter(n => n !== name && n > (newest ?? '') && (parseName(n)?.sequence ?? 0) >= snapshot.sequence)
        base = { name, library: target }
        if (rival.length && attempt < 2) { mine = target; continue }
        const pruned = [], keptForOthers = []
        for (const old of prunable([...after.keys()])) {
          const meta = await callTool('get_file_metadata', { fileId: after.get(old), excludeContentSnippets: true }).catch(() => null)
          if (meta?.capabilities?.canTrash) { await callTool('trash_file', { fileId: after.get(old) }).then(() => pruned.push(old), () => keptForOthers.push(old)) }
          else keptForOthers.push(old)
        }
        return { written: name, merged, library: target, pruned, keptForOthers, rivals: rival }
      }
      return { written: base.name, merged, library: base.library, pruned: [], keptForOthers: [] }
    },
  }
}

// The Kata Library page in ten languages. English is the source: every string the page shows goes through t('…')
// or tn(n, 'one', 'other') in artifact/kata-library.html, keyed by its English text. library/i18n/<lang>.json holds
// one language: `ui` (English text -> translation; a plural key maps to { one, other, … } by Intl.PluralRules), and
// `examples` (the Steps library's commands and modes: their titles, instructions, names, descriptions, argument
// hints and param descriptions; ids, gates and slash names never change).
// Usage: node scripts/i18n.mjs keys            the page's strings, as JSON (plural keys as { one, other })
//        node scripts/i18n.mjs source          what a translator needs: the strings and the Steps library text
//        node scripts/i18n.mjs check [--strict] every language complete and safe; --strict fails on missing strings
import { readdirSync, readFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
export const LANGS = ['hi', 'es', 'fr', 'de', 'pt', 'ja', 'ko', 'zh', 'ar']
const read = (p) => readFileSync(new URL(p, root), 'utf8')

const LIT = String.raw`'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"`
const unquote = (q) => q.slice(1, -1).replace(/\\(.)/g, '$1')

/** The page's strings: { key: 'single' } or { key: { one, other } } for plurals (key = the other form). */
export function pageKeys(html = read('artifact/kata-library.html')) {
  // Only the page's own script: the embedded Steps library and Drive code carry no page text.
  const code = html.replace(/\/\*EXAMPLES:BEGIN\*\/[\s\S]*?\/\*EXAMPLES:END\*\//, '').replace(/\/\*DRIVE:BEGIN\*\/[\s\S]*?\/\*DRIVE:END\*\//, '').replace(/\/\*I18N:BEGIN\*\/[\s\S]*?\/\*I18N:END\*\//, '')
  const keys = {}
  for (const m of code.matchAll(new RegExp(String.raw`\btn\((?:[^'"()]|\([^()]*\))*?,\s*(${LIT})\s*,\s*(${LIT})`, 'g'))) keys[unquote(m[2])] = { one: unquote(m[1]), other: unquote(m[2]) }
  for (const m of code.matchAll(new RegExp(String.raw`\bt\(\s*(${LIT})`, 'g'))) { const k = unquote(m[1]); if (!keys[k]) keys[k] = 'single' }
  return keys
}

export const examples = () => JSON.parse(read('library/examples.json'))
export function language(lang) {
  try { return JSON.parse(read(`library/i18n/${lang}.json`)) } catch (e) { if (e.code === 'ENOENT') return null; throw e }
}

const braces = (s) => [...String(s).matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',')
const tags = (s) => [...String(s).matchAll(/<\/?([a-z]+)\b[^>]*>/gi)].map(m => m[0].replace(/\s+(?:title|aria-label)="[^"]*"/g, '')).sort().join('')
const mustache = (s) => [...String(s).matchAll(/\{\{[^}]+\}\}/g)].map(m => m[0]).sort().join(' ')
const ticks = (s) => [...String(s).matchAll(/`[^`]+`/g)].map(m => m[0]).sort().join(' ')
const urls = (s) => [...String(s).matchAll(/https?:\/\/[^\s)<"]+/g)].map(m => m[0]).sort().join(' ')

/** Every problem in one language file; `missing` lists strings with no translation (shown in English). */
export function checkLanguage(lang, doc, keys = pageKeys(), ex = examples()) {
  const problems = [], missing = []
  if (!doc || typeof doc !== 'object') return { problems: [`library/i18n/${lang}.json is missing`], missing: Object.keys(keys) }
  const ui = doc.ui || {}
  for (const [key, kind] of Object.entries(keys)) {
    const v = ui[key]
    if (v === undefined || v === '') { missing.push(key); continue }
    const forms = kind === 'single' ? (typeof v === 'string' ? [v] : null) : (typeof v === 'string' ? [v] : v && typeof v === 'object' && v.other ? Object.values(v) : null)
    if (!forms) { problems.push(`ui "${key}": ${kind === 'single' ? 'not a string' : 'a plural needs at least "other"'}`); continue }
    for (const f of forms) {
      if (typeof f !== 'string') { problems.push(`ui "${key}": a form is not a string`); continue }
      // Placeholders: every {name} the English has; a plural's {n} may be left out of a form (as in "one item").
      const want = braces(kind === 'single' ? key : kind.other), got = braces(f)
      const ok = got === want || (kind !== 'single' && got === want.split(',').filter(x => x !== 'n').join(','))
      if (!ok) problems.push(`ui "${key}": placeholders {${got}} differ from {${want}}`)
      if (tags(f) !== tags(key)) problems.push(`ui "${key}": its HTML differs from the English`)
    }
  }
  for (const key of Object.keys(ui)) if (!keys[key]) problems.push(`ui "${key}": not a string the page shows (remove it)`)
  const exDoc = doc.examples || {}
  for (const [coll, fields] of [['commands', ['title', 'instruction']], ['modes', ['name', 'description', 'argsHint']]]) {
    for (const [id, item] of Object.entries(ex[coll] || {})) {
      const o = (exDoc[coll] || {})[id]
      if (!o) { missing.push(`examples.${coll}.${id}`); continue }
      for (const f of fields) {
        if (!item[f]) continue
        if (typeof o[f] !== 'string' || !o[f].trim()) { missing.push(`examples.${coll}.${id}.${f}`); continue }
        if (mustache(o[f]) !== mustache(item[f])) problems.push(`examples.${coll}.${id}.${f}: its {{…}} placeholders differ from the English`)
        if (ticks(o[f]) !== ticks(item[f])) problems.push(`examples.${coll}.${id}.${f}: its \`code\` spans differ from the English (commands and names are never translated)`)
        if (urls(o[f]) !== urls(item[f])) problems.push(`examples.${coll}.${id}.${f}: its links differ from the English`)
      }
      for (const [p, v] of Object.entries(item.params || {})) {
        const op = (o.params || {})[p]
        if (v.description && !(op && typeof op.description === 'string' && op.description.trim())) missing.push(`examples.${coll}.${id}.params.${p}.description`)
        if (op && op.default !== undefined && ticks(op.default) !== ticks(v.default || '')) problems.push(`examples.${coll}.${id}.params.${p}.default: its \`code\` spans differ`)
      }
      for (const k of Object.keys(o)) if (!['title', 'instruction', 'name', 'description', 'argsHint', 'params'].includes(k)) problems.push(`examples.${coll}.${id}: "${k}" cannot be translated (only text fields)`)
    }
    for (const id of Object.keys(exDoc[coll] || {})) if (!(ex[coll] || {})[id]) problems.push(`examples.${coll}.${id}: not in the Steps library (remove it)`)
  }
  return { problems, missing }
}

/** The embedded form: { lang: { ui, examples } } for every language file present. */
export function bundle() {
  const out = {}
  for (const f of readdirSync(new URL('library/i18n/', root)).filter(f => /^[a-z]{2}\.json$/.test(f)).sort()) out[f.slice(0, 2)] = JSON.parse(read(`library/i18n/${f}`))
  return out
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cmd = process.argv[2]
  if (cmd === 'keys') console.log(JSON.stringify(pageKeys(), null, 2))
  else if (cmd === 'source') {
    const ex = examples()
    const pick = (o, fields) => Object.fromEntries(fields.filter(f => o[f]).map(f => [f, o[f]]))
    console.log(JSON.stringify({
      ui: pageKeys(),
      examples: {
        commands: Object.fromEntries(Object.entries(ex.commands).map(([id, c]) => [id, { ...pick(c, ['title', 'instruction']), ...(c.params ? { params: Object.fromEntries(Object.entries(c.params).map(([p, v]) => [p, pick(v, ['description', 'default'])])) } : {}) }])),
        modes: Object.fromEntries(Object.entries(ex.modes).map(([id, m]) => [id, pick(m, ['name', 'description', 'argsHint'])])),
      },
    }, null, 2))
  } else if (cmd === 'check') {
    const strict = process.argv.includes('--strict')
    const keys = pageKeys(), ex = examples()
    let bad = 0
    for (const lang of LANGS) {
      const { problems, missing } = checkLanguage(lang, language(lang), keys, ex)
      for (const p of problems) console.error(`${lang}: ${p}`)
      if (missing.length) (strict ? console.error : console.log)(`${lang}: ${missing.length} untranslated (shown in English)${strict ? ': ' + missing.slice(0, 5).join(' | ') : ''}`)
      bad += problems.length + (strict ? missing.length : 0)
    }
    if (bad) process.exit(1)
    console.log(`languages: ${LANGS.length} checked against ${Object.keys(keys).length} page strings and the Steps library`)
  } else { console.error('usage: node scripts/i18n.mjs keys | source | check [--strict]'); process.exit(2) }
}

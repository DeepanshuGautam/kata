// Embeds library/examples.json (the steps library), the page's translations (library/i18n) and the Google Drive library code (scripts/drive-snapshot-core.mjs
// and scripts/drive-store.mjs, as one KataDrive object) into artifact/kata-library.html between their markers, so the
// published page carries them without reading the repository.
// Usage: node scripts/embed-examples.mjs          rewrite the page
//        node scripts/embed-examples.mjs --check  exit 1 when the page is out of date
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('..', import.meta.url)
const page = new URL('artifact/kata-library.html', root)
const examples = JSON.parse(readFileSync(new URL('library/examples.json', root), 'utf8'))
const html = readFileSync(page, 'utf8')
const begin = '/*EXAMPLES:BEGIN*/'
const end = '/*EXAMPLES:END*/'
const i = html.indexOf(begin)
const j = html.indexOf(end)
if (i < 0 || j < i) {
  console.error('kata-library.html has no EXAMPLES markers')
  process.exit(1)
}
// JSON is valid JavaScript; escape "<" so no "</script>" can close the block.
const body = JSON.stringify({ commands: examples.commands, modes: examples.modes }).replace(/</g, '\\u003c')
let next = `${html.slice(0, i + begin.length)}${body}${html.slice(j)}`

// The Drive code: both modules without their import and export lines, wrapped so they share one scope.
const strip = (src) => src.split('\n').filter(l => !/^import .* from /.test(l)).join('\n').replace(/^export (?=(const|function|async function) )/gm, '')
const core = readFileSync(new URL('scripts/drive-snapshot-core.mjs', root), 'utf8')
const store = readFileSync(new URL('scripts/drive-store.mjs', root), 'utf8')
const exported = [...`${core}\n${store}`.matchAll(/^export (?:const|function|async function) (\w+)/gm)].map(m => m[1])
const drive = `(() => {\n${strip(core)}\n${strip(store)}\nreturn { ${exported.join(', ')} };\n})()`.replace(/<\/script/gi, '<\\/script')
const db = '/*DRIVE:BEGIN*/', de = '/*DRIVE:END*/'
const k = next.indexOf(db), l = next.indexOf(de)
if (k < 0 || l < k) {
  console.error('kata-library.html has no DRIVE markers')
  process.exit(1)
}
next = `${next.slice(0, k + db.length)}${drive}${next.slice(l)}`

// The page's languages: library/i18n/<lang>.json, one object per language (scripts/i18n.mjs checks them).
const { bundle } = await import('./i18n.mjs')
const ib = '/*I18N:BEGIN*/', ie = '/*I18N:END*/'
const m = next.indexOf(ib), n = next.indexOf(ie)
if (m < 0 || n < m) {
  console.error('kata-library.html has no I18N markers')
  process.exit(1)
}
const langs = bundle()
next = `${next.slice(0, m + ib.length)}${JSON.stringify(langs).replace(/</g, '\\u003c')}${next.slice(n)}`
if (process.argv.includes('--check')) {
  if (next !== html) {
    console.error('artifact/kata-library.html is out of date: run node scripts/embed-examples.mjs')
    process.exit(1)
  }
  console.log('steps library, Drive code and languages embedded and current')
} else {
  writeFileSync(page, next)
  console.log(`embedded ${Object.keys(examples.commands).length} commands and ${Object.keys(examples.modes).length} modes, and the Drive code (${exported.length} names), and ${Object.keys(langs).length} languages`)
}

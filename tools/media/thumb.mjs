// The Kata Library page's picture: the gallery card and link-preview image claude.ai shows for the page
// (artifact/thumb.png, 1200x630). Rendered from the plugin icon, so the page and the plugin look the same.
// `mise run media` runs it; `/kata-setup` publishes the file with every new page.
import { readFileSync } from 'node:fs'
import { chromium } from 'playwright'

const root = new URL('../../', import.meta.url).pathname
const icon = readFileSync(`${root}.claude-plugin/icon.png`).toString('base64')
const html = `<!doctype html><html><head><meta charset="utf-8"><style>
  html,body{margin:0;width:1200px;height:630px;background:#0f1418;font-family:-apple-system,"Segoe UI",Inter,Helvetica,Arial,sans-serif}
  .wrap{display:flex;align-items:center;gap:64px;height:100%;padding:0 96px;box-sizing:border-box;
    background:radial-gradient(900px 500px at 15% 20%,rgba(224,138,90,.16),transparent 60%),radial-gradient(700px 420px at 90% 90%,rgba(95,182,209,.12),transparent 60%)}
  img{width:300px;height:300px;border-radius:66px;box-shadow:0 24px 60px rgba(0,0,0,.45)}
  .eyebrow{color:#e08a5a;font-size:26px;letter-spacing:.14em;text-transform:uppercase;font-weight:600}
  h1{color:#f2f4f5;font-size:92px;line-height:1;margin:14px 0 22px;font-weight:750;letter-spacing:-.02em}
  p{color:#a9b3ba;font-size:32px;line-height:1.35;margin:0;max-width:640px}
</style></head><body><div class="wrap"><img src="data:image/png;base64,${icon}" alt="">
  <div><div class="eyebrow">Kata · Claude Code plugin</div><h1>Kata Library</h1>
  <p>Commands and modes every Claude Code session runs, in one place.</p></div></div></body></html>`

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 })
await page.setContent(html, { waitUntil: 'load' })
await page.screenshot({ path: `${root}artifact/thumb.png`, type: 'png' })
await browser.close()
console.log('artifact/thumb.png')

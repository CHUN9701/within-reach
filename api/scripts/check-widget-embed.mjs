/**
 * 嵌入式 widget 的實際渲染驗證（CDP，無頭 Chrome）。
 *
 * 為什麼不能只看「build 成功」：
 *
 * 本專案的第一次事故就是免責聲明的文案常數存在、卻從未被任何元件 import，
 * 所以線上永遠看不到——而所有測試都是綠的。一個能建置的 bundle 不代表
 * 畫面上有東西，更不代表該有的東西沒被藏掉。憲章原則 IV：驗收看產物。
 *
 * 本腳本對一個**刻意帶敵意樣式**的假宿主頁面載入 widget，然後驗證：
 *   - widget 真的渲染出來了
 *   - 免責聲明在畫面上且可見（宿主的 display:none 攻擊無效）
 *   - 品牌標示可見
 *   - 宿主頁面自己的樣式沒有被我們弄壞
 *   - console 沒有錯誤
 *
 * 執行：
 *   npx vite build --config vite.widget.config.ts
 *   node api/scripts/check-widget-embed.mjs
 */
import { spawn } from 'node:child_process'
import { existsSync, copyFileSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const outDir = resolve(root, 'dist-widget')
const bundle = resolve(outDir, 'wr-widget.js')
const demoSrc = resolve(root, 'src/embed/demo.html')
const demoOut = resolve(outDir, 'demo.html')

if (!existsSync(bundle)) {
  console.error(`找不到 ${bundle}`)
  console.error('請先建置：npx vite build --config vite.widget.config.ts')
  process.exit(2)
}
copyFileSync(demoSrc, demoOut)

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  process.env.LOCALAPPDATA + '/Google/Chrome/Application/chrome.exe',
].find((p) => existsSync(p))

if (!CHROME) {
  console.error('找不到 Chrome')
  process.exit(2)
}

const PORT = 9333
const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--disable-gpu',
  '--no-first-run',
  '--user-data-dir=' + resolve(outDir, '.chrome-profile'),
  'about:blank',
])

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function targets() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`)
      const list = await res.json()
      const page = list.find((t) => t.type === 'page')
      if (page) return page
    } catch { /* Chrome 還沒起來 */ }
    await sleep(250)
  }
  throw new Error('連不上 Chrome 的除錯埠')
}

let pass = 0
let fail = 0
const log = []
const check = (label, cond, detail) => {
  if (cond) { pass++; log.push(`  ✓ ${label}`) }
  else { fail++; log.push(`  ❌ ${label}${detail ? `\n       ${detail}` : ''}`) }
}

try {
  const page = await targets()
  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))

  let id = 0
  const pending = new Map()
  const consoleErrors = []

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    }
    if (msg.method === 'Runtime.consoleAPICalled' && msg.params.type === 'error') {
      consoleErrors.push(
        msg.params.args.map((a) => a.value ?? a.description ?? '').join(' '),
      )
    }
    if (msg.method === 'Runtime.exceptionThrown') {
      consoleErrors.push(
        msg.params.exceptionDetails.exception?.description ?? '未知例外',
      )
    }
  }

  const send = (method, params = {}) =>
    new Promise((r) => {
      const myId = ++id
      pending.set(myId, r)
      ws.send(JSON.stringify({ id: myId, method, params }))
    })

  const evaluate = async (expression) => {
    const res = await send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    return res.result?.result?.value
  }

  await send('Runtime.enable')
  await send('Page.enable')
  await send('Page.navigate', { url: pathToFileURL(demoOut).href })
  await sleep(2500)

  log.push('\n── 1. widget 是否真的渲染 ──')

  const shadowInfo = await evaluate(`
    (() => {
      const host = document.querySelector('[data-within-reach]')
      if (!host) return { host: false }
      const sr = host.shadowRoot
      if (!sr) return { host: true, shadow: false }
      return {
        host: true,
        shadow: true,
        text: sr.textContent || '',
        imgCount: sr.querySelectorAll('img').length,
        buttonCount: sr.querySelectorAll('button').length,
      }
    })()
  `)

  check('宿主頁面上找得到容器', shadowInfo?.host === true)
  check('Shadow DOM 已建立', shadowInfo?.shadow === true)
  check('內容非空', (shadowInfo?.text?.length ?? 0) > 20,
    `實際長度 ${shadowInfo?.text?.length ?? 0}`)
  check('照片有渲染', (shadowInfo?.imgCount ?? 0) > 0)
  check('檢視模式按鈕有渲染', (shadowInfo?.buttonCount ?? 0) >= 3,
    `實際 ${shadowInfo?.buttonCount} 個`)

  log.push('\n── 2. 免責聲明必須抵擋宿主的隱藏攻擊（FR-006）──')

  const disclaimer = await evaluate(`
    (() => {
      const sr = (() => { const h = document.querySelector('[data-within-reach]'); return h && (h.shadowRoot || h) })()
      if (!sr) return null
      /*
       * ⚠️ 只認 aria-label === '免責聲明' 的那一個元素。
       *
       * 第一版寫成「aria-label 含『免責』**或** textContent 含『僅供參考』」，
       * 結果命中的是 widget 的**外層容器**——它的 textContent 當然包含免責
       * 聲明的文字。於是宿主就算成功把內層藏掉，外層仍可見，斷言照樣是綠的。
       *
       * 這條斷言驗的必須是「免責聲明這個元素本身可見」，不是「頁面上某處
       * 出現過那些字」。
       */
      const el = sr.querySelector('section[aria-label="免責聲明"]')
      if (!el) return { found: false }
      // 確認抓到的是葉節點而非包住整個 widget 的容器
      if (el.querySelector('img')) return { found: false, wrongElement: true }
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      return {
        found: true,
        display: cs.display,
        visibility: cs.visibility,
        opacity: cs.opacity,
        width: Math.round(r.width),
        height: Math.round(r.height),
        text: (el.textContent || '').slice(0, 60),
      }
    })()
  `)

  check('免責聲明存在於 Shadow DOM 中', disclaimer?.found === true)
  check('display 未被宿主覆寫為 none', disclaimer?.display !== 'none',
    `實際 ${disclaimer?.display}`)
  check('visibility 未被覆寫', disclaimer?.visibility !== 'hidden',
    `實際 ${disclaimer?.visibility}`)
  check('opacity 未被歸零', Number(disclaimer?.opacity) > 0.5,
    `實際 ${disclaimer?.opacity}`)
  check('實際佔有版面（非零尺寸）',
    (disclaimer?.width ?? 0) > 0 && (disclaimer?.height ?? 0) > 0,
    `實際 ${disclaimer?.width}×${disclaimer?.height}`)
  if (disclaimer?.text) log.push(`     內容：${disclaimer.text}…`)

  log.push('\n── 3. 品牌與示意資料標示必須可見（原則 I、V）──')

  const labels = await evaluate(`
    (() => {
      const sr = (() => { const h = document.querySelector('[data-within-reach]'); return h && (h.shadowRoot || h) })()
      if (!sr) return null
      const t = sr.textContent || ''
      const note = sr.querySelector('[role=note]')
      const noteVisible = note
        ? getComputedStyle(note).display !== 'none'
          && note.getBoundingClientRect().height > 0
        : false
      return { hasBrand: t.includes('WITHIN REACH'), hasDemo: t.includes('示範資料'), noteVisible }
    })()
  `)

  check('品牌標示可見（顧客要能看出資訊來自平台而非飯店）', labels?.hasBrand === true)
  check('示意資料標示存在', labels?.hasDemo === true)
  check('示意資料標示未被宿主藏掉', labels?.noteVisible === true)

  log.push('\n── 4. 不得弄壞宿主網站（往外的隔離）──')

  const host = await evaluate(`
    (() => {
      const p = document.querySelector('.host-marker')
      const cs = getComputedStyle(p)
      const body = getComputedStyle(document.body)
      return {
        borderStyle: cs.borderTopStyle,
        padding: cs.paddingTop,
        bodyMargin: body.marginTop,
        bodyFont: body.fontFamily,
      }
    })()
  `)

  check('宿主的虛線框仍在（preflight 未洩漏）', host?.borderStyle === 'dashed',
    `實際 ${host?.borderStyle}`)
  check('宿主的 padding 未被重設', host?.padding === '12px', `實際 ${host?.padding}`)
  check('宿主 body 的 margin 未被重設', host?.bodyMargin === '40px',
    `實際 ${host?.bodyMargin}`)
  check('宿主字體未被覆寫', /Georgia/i.test(host?.bodyFont ?? ''),
    `實際 ${host?.bodyFont}`)

  log.push('\n── 5. console ──')
  check('沒有 console 錯誤', consoleErrors.length === 0,
    consoleErrors.slice(0, 3).join(' / '))

  ws.close()
} finally {
  chrome.kill()
}

console.log(log.join('\n'))
console.log(`\n通過 ${pass}　失敗 ${fail}`)
if (fail > 0) {
  console.error('\n❌ 嵌入驗證未通過')
  process.exit(1)
}
console.log('\n✅ 嵌入驗證通過')

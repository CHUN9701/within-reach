/**
 * API 模式的端到端驗證（CDP，無頭 Chrome）。
 *
 * ## 這支腳本要解決的問題
 *
 * 專案至今**所有**的前端驗收都跑在 mock 模式下。而 mock 模式有兩個性質，
 * 讓它在結構上不可能抓到某一整類缺陷：
 *
 *   1. mock 資料永遠是完整的 —— `photos[0]` 一定存在、每個欄位都有值。
 *      真實 API 回的資料可以是空陣列。`HotelCard` 取 `photos[0]` 未防空造成
 *      整站白畫面，在 mock 下永遠不會發生。
 *   2. mock 模式的渲染路徑與 API 模式不同 —— API 模式有 loading／error 分支。
 *      免責聲明在 API 模式下完全不渲染（FR-006 違規），mock 下卻看得到。
 *
 * 兩個 P0，在既有驗收裡**全都是綠的**。一份跑在永遠不會出現該缺陷的環境上的
 * 測試，與一份無法失敗的測試是同一件事，只是換了個層次。
 *
 * ## 執行
 *
 *   node api/test/check-api-mode-e2e.mjs              # 正向
 *   node api/test/check-api-mode-e2e.mjs --reverse    # 反向驗證
 *
 * 前置：本機 PostgreSQL（見 api/.env.example）。腳本自己啟動 API 與前端，
 * 不需要另開終端機。
 *
 * ## 反向驗證
 *
 * 憲章把反向驗證列為 MUST，理由是它抓的不是「斷言寫錯」，而是**斷言因為錯的
 * 理由而通過**。`--reverse` 會逐條破壞被斷言的條件，確認對應的那一條（而且
 * 只有那一條）確實變紅。若某條破壞後仍是綠的，代表它驗的不是它宣稱的東西。
 *
 * ⚠️ 免責聲明那一條特別容易寫成假綠。W1 第一版寫成「textContent 含『僅供
 * 參考』」，命中的是**外層容器** —— 內層被藏掉時外層仍可見，斷言照樣綠。
 * 這裡只認 `section[aria-label="免責聲明"]` 這個元素本身，並額外確認抓到的
 * 是葉節點（它底下不該有熱點按鈕）。
 */

import { spawn } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync, rmSync } from 'node:fs'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const apiDir = resolve(root, 'api')

const API_PORT = 3001
const PREVIEW_PORT = 4173
const CDP_PORT = 9334
const REVERSE = process.argv.includes('--reverse')

/**
 * ⚠️ **主機名稱必須是 `localhost`，不能是 `127.0.0.1`。**
 *
 * 兩者指向同一台機器，但**是不同的 origin**，而 API 的 CORS 白名單
 * （`CORS_ORIGINS`）是逐字比對的。用 `127.0.0.1:4173` 開頁面，瀏覽器連得上
 * API（TCP 層完全正常），但回應被 CORS 擋掉，`fetch` 直接 reject。
 *
 * 而 `client.ts` 對 fetch reject 的錯誤訊息是「無法連線到 API…請確認 API 已
 * 啟動」——訊息指向一個沒發生的問題。第一次跑這支腳本就是這樣浪費掉的：
 * API 明明活著、netstat 看得到連線建立，畫面卻說連不上。
 *
 * 下方的前置檢查會在建置前就比對 origin 與 CORS_ORIGINS，讓這個耦合在
 * 失敗的第一秒就說得清楚，而不是留一個誤導的錯誤訊息。
 */
const PAGE_ORIGIN = `http://localhost:${PREVIEW_PORT}`
const API_BASE = `http://localhost:${API_PORT}`

/** 建置期注入 Vite 的變數。用檔案而不是 process.env —— 見 writeBuildEnv。 */
const ENV_FILE = resolve(root, '.env.production.local')

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const children = []

function spawnTracked(cmd, args, opts) {
  const p = spawn(cmd, args, { stdio: 'ignore', shell: false, ...opts })
  children.push(p)
  return p
}

function cleanup() {
  for (const c of children) {
    try {
      c.kill()
    } catch {
      /* 已結束 */
    }
  }
  try {
    rmSync(ENV_FILE, { force: true })
  } catch {
    /* 本來就不存在 */
  }
}

/**
 * 建置期變數寫成 `.env.production.local` 而不是靠 `process.env` 傳。
 *
 * 走 process.env 的那一版，`VITE_USE_API` 生效了、`VITE_API_BASE_URL` 卻沒有，
 * 兩個同樣前綴的變數行為不一致。與其推敲 Vite 的載入順序，不如用它一定會讀
 * 的來源：`.env.production.local`（`vite build` 的 mode 就是 production）。
 *
 * 該檔已被 `.gitignore` 的 `.env*` 涵蓋，且 cleanup 會刪掉，不會留在工作區。
 */
function writeBuildEnv() {
  writeFileSync(
    ENV_FILE,
    `VITE_USE_API=true\nVITE_API_BASE_URL=${API_BASE}\n`,
    'utf8',
  )
}

/**
 * 前置：`api/.env` 不得有 UTF-8 BOM。
 *
 * Node 的 `--env-file` **不會**剝掉 BOM，於是第一個鍵會變成
 * `﻿DATABASE_URL`，而 `db.ts` 讀 `process.env.DATABASE_URL` 得到 undefined，
 * 拋出「DATABASE_URL 未設定。複製 api/.env.example 為 api/.env…」——
 * 一個**指向錯誤原因**的訊息：檔案在、值也在，只是多了三個位元組。
 *
 * PowerShell 5.1 的 `Out-File -Encoding utf8` 與 `Set-Content` 都會寫 BOM，
 * 在這個專案的 Windows 環境裡踩到的機率不低。與 CORS 那條同一類：
 * 錯誤訊息把人帶往錯的方向，所以在這裡先擋。
 */
function assertNoBom() {
  const buf = readFileSync(resolve(apiDir, '.env'))
  const hasBom = buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf
  return { ok: !hasBom }
}

/** 前置：頁面 origin 必須在 API 的 CORS 白名單內，否則整支腳本毫無意義 */
function assertCorsAllows() {
  const env = readFileSync(resolve(apiDir, '.env'), 'utf8')
  const line = env.split(/\r?\n/).find((l) => l.startsWith('CORS_ORIGINS='))
  if (!line) return { ok: true, note: 'api/.env 未設 CORS_ORIGINS，略過檢查' }
  const allowed = line.slice('CORS_ORIGINS='.length).split(',').map((s) => s.trim())
  return {
    ok: allowed.includes(PAGE_ORIGIN),
    note: `頁面 origin ${PAGE_ORIGIN}；白名單 ${allowed.join(' / ')}`,
    allowed,
  }
}

async function waitFor(label, probe, timeoutMs = 60_000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (await probe()) return
    await sleep(300)
  }
  throw new Error(`等待逾時：${label}`)
}

const okStatus = async (url) => {
  try {
    return (await fetch(url)).ok
  } catch {
    return false
  }
}

/* ------------------------------------------------------------------ *
 * 斷言收集
 * ------------------------------------------------------------------ */

const results = []
const check = (key, label, cond, detail) =>
  results.push({ key, label, ok: Boolean(cond), detail })

/* ------------------------------------------------------------------ *
 * 啟動：API → 建置（VITE_USE_API=true）→ preview
 * ------------------------------------------------------------------ */

const CHROME = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  `${process.env.LOCALAPPDATA}/Google/Chrome/Application/chrome.exe`,
].find((p) => p && existsSync(p))

if (!CHROME) {
  console.error('找不到 Chrome')
  process.exit(2)
}
if (!existsSync(resolve(apiDir, '.env'))) {
  console.error('找不到 api/.env，請依 api/.env.example 建立')
  process.exit(2)
}

const npmCmd = process.platform === 'win32' ? 'npm.cmd' : 'npm'

if (!assertNoBom().ok) {
  console.error('❌ 前置檢查未過：api/.env 開頭有 UTF-8 BOM')
  console.error('   Node 的 --env-file 不會剝掉 BOM，第一個鍵會讀不到，')
  console.error('   而錯誤訊息會說「DATABASE_URL 未設定」——指向錯的原因。')
  console.error('   修法：以無 BOM 的 UTF-8 重寫該檔（PowerShell 的 Out-File -Encoding utf8 會加 BOM）。')
  process.exit(2)
}

const cors = assertCorsAllows()
if (!cors.ok) {
  console.error('❌ 前置檢查未過：頁面 origin 不在 API 的 CORS 白名單內')
  console.error(`   ${cors.note}`)
  console.error('   請把該 origin 加進 api/.env 的 CORS_ORIGINS，或改用白名單內的埠。')
  process.exit(2)
}

try {
  console.log('── 啟動 API ──')
  spawnTracked(process.execPath, ['--env-file=.env', 'src/index.ts'], {
    cwd: apiDir,
  })
  await waitFor('API 就緒', () => okStatus(`${API_BASE}/api/hotels`))
  console.log('   API 已就緒')

  console.log('── 以 VITE_USE_API=true 建置前端 ──')
  writeBuildEnv()
  await new Promise((res, rej) => {
    const b = spawn(npmCmd, ['run', 'build'], {
      cwd: root,
      stdio: 'ignore',
      shell: true,
    })
    b.on('exit', (code) => (code === 0 ? res() : rej(new Error(`建置失敗（${code}）`))))
  })
  console.log('   建置完成')

  console.log('── 啟動 preview ──')
  spawnTracked(npmCmd, ['run', 'preview', '--', '--port', String(PREVIEW_PORT)], {
    cwd: root,
    shell: true,
  })
  await waitFor('preview 就緒', () => okStatus(`${PAGE_ORIGIN}/`))
  console.log('   preview 已就緒')

  /* ---------------------------------------------------------------- *
   * Chrome + CDP
   * ---------------------------------------------------------------- */

  spawnTracked(CHROME, [
    '--headless=new',
    `--remote-debugging-port=${CDP_PORT}`,
    '--disable-gpu',
    '--no-first-run',
    `--user-data-dir=${resolve(root, 'dist', '.chrome-e2e')}`,
    'about:blank',
  ])

  let page
  await waitFor('Chrome 除錯埠', async () => {
    try {
      const list = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json()
      page = list.find((t) => t.type === 'page')
      return Boolean(page)
    } catch {
      return false
    }
  })

  const ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((r) => (ws.onopen = r))

  let id = 0
  const pending = new Map()
  const consoleErrors = []
  const requests = []

  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data)
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg)
      pending.delete(msg.id)
    }
    if (msg.method === 'Network.requestWillBeSent') requests.push(msg.params.request.url)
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
  await send('Network.enable')
  await send('Page.navigate', { url: `${PAGE_ORIGIN}/` })

  // 等資料真的到齊：熱點按鈕出現代表 hotel + photos + hotspots 都渲染了
  await waitFor(
    '熱點渲染',
    async () => (await evaluate(`document.querySelectorAll('button[aria-label]').length`)) > 0,
    30_000,
  )
  await sleep(800)

  /* ---------------------------------------------------------------- *
   * 開啟熱點卡 —— 免責聲明只在這張卡裡渲染
   * ---------------------------------------------------------------- */

  /*
   * ⚠️ 這一步不是「順便點開看看」，它是本腳本存在的理由之一。
   *
   * Disclaimer 只被 HotspotPopover 與 FloatingWidget 引用。沒點開熱點，
   * 畫面上根本不存在免責聲明元素 —— 而 API 模式下若熱點資料沒載到，
   * 使用者永遠點不開，FR-006 就永遠不成立。這正是今天那個 P0。
   */
  const opened = await evaluate(`
    (() => {
      const btns = [...document.querySelectorAll('button[aria-label]')]
        .filter((b) => b.getBoundingClientRect().width > 0)
      const target = btns.find((b) => !/關閉|收合|查看完整聲明/.test(b.getAttribute('aria-label') || ''))
      if (!target) return { clicked: false, candidates: btns.length }
      target.click()
      return { clicked: true, label: target.getAttribute('aria-label') }
    })()
  `)
  await sleep(600)

  /* ---------------------------------------------------------------- *
   * 反向驗證：逐條破壞被斷言的條件
   * ---------------------------------------------------------------- */

  const SABOTAGE = {
    disclaimer: `document.querySelector('section[aria-label="免責聲明"]')?.style.setProperty('display','none','important')`,
    sc002: `(() => { const dl = document.querySelector('[role=dialog] dl'); const badge = dl && dl.querySelector('span'); if (badge) badge.remove(); })()`,
    fakeDefault: `(() => { const d = document.createElement('div'); d.textContent = 'NT$ 0'; document.body.appendChild(d) })()`,
    console: `console.error('反向驗證：故意製造的 console 錯誤')`,
  }

  if (REVERSE) {
    console.log('\n── 反向驗證模式：逐條破壞 ──')
    for (const [key, js] of Object.entries(SABOTAGE)) {
      await evaluate(js)
      console.log(`   已破壞 ${key}`)
    }
    await sleep(300)
  }

  /* ---------------------------------------------------------------- *
   * 探測
   * ---------------------------------------------------------------- */

  const probe = await evaluate(`
    (() => {
      const SOURCE_LABELS = ['飯店已確認', '系統初步偵測，建議洽詢', '尚無資訊']

      // ---- 免責聲明：只認這個元素本身，不看頁面上有沒有出現那些字 ----
      const el = document.querySelector('section[aria-label="免責聲明"]')
      let disclaimer = { found: false }
      if (el) {
        const cs = getComputedStyle(el)
        const r = el.getBoundingClientRect()
        disclaimer = {
          found: true,
          // 抓到外層容器的話它底下會有熱點按鈕；免責聲明是葉節點
          isLeaf: !el.querySelector('button[aria-label]'),
          display: cs.display,
          visibility: cs.visibility,
          opacity: Number(cs.opacity),
          width: Math.round(r.width),
          height: Math.round(r.height),
        }
      }

      // ---- SC-002：每一筆顯示的數值都必須帶來源標示 ----
      const rows = [...document.querySelectorAll('[role=dialog] dl > div')]
      const metrics = rows.map((row) => {
        const dd = row.querySelector('dd')
        const text = (row.textContent || '')
        return {
          value: dd ? dd.textContent.trim() : null,
          hasSourceLabel: SOURCE_LABELS.some((l) => text.includes(l)),
        }
      })
      const withValue = metrics.filter(
        (m) => m.value && m.value !== '—' && /[0-9]/.test(m.value),
      )

      // ---- 假預設值 ----
      const body = document.body.innerText || ''

      return {
        dialogOpen: Boolean(document.querySelector('[role=dialog]')),
        disclaimer,
        metricRows: metrics.length,
        metricsWithValue: withValue.length,
        metricsMissingSource: withValue.filter((m) => !m.hasSourceLabel).length,
        allRowsHaveSource: metrics.length > 0 && metrics.every((m) => m.hasSourceLabel),
        fakePrice: /NT\\$\\s*0(?![0-9])/.test(body),
      }
    })()
  `)

  /* ---------------------------------------------------------------- *
   * 斷言
   * ---------------------------------------------------------------- */

  const hit = (re) => requests.some((u) => re.test(u))

  check('requests', '前端對 /api/hotels 發出請求', hit(/\/api\/hotels(\?|$)/))
  check('requests', '前端對 /api/hotels/:id 發出請求', hit(/\/api\/hotels\/[0-9a-f-]{8,}(\?|$)/i))
  check(
    'requests',
    '前端對 /api/hotels/:id/assessments 發出請求',
    hit(/\/api\/hotels\/[0-9a-f-]{8,}\/assessments/i),
  )

  check('console', '沒有 console 錯誤', consoleErrors.length === 0,
    consoleErrors.slice(0, 3).join(' / '))

  check('dialog', '熱點卡可開啟（資料真的載到了）', probe?.dialogOpen === true,
    `點擊結果 ${JSON.stringify(opened)}`)

  check('disclaimer', '免責聲明元素存在（FR-006）', probe?.disclaimer?.found === true)
  check('disclaimer', '抓到的是免責聲明本身而非外層容器',
    probe?.disclaimer?.isLeaf === true)
  check('disclaimer', 'display 不是 none', probe?.disclaimer?.display !== 'none',
    `實際 ${probe?.disclaimer?.display}`)
  check('disclaimer', 'visibility 不是 hidden', probe?.disclaimer?.visibility !== 'hidden')
  check('disclaimer', 'opacity 未歸零', (probe?.disclaimer?.opacity ?? 0) > 0.5)
  check('disclaimer', '實際佔有版面（非零尺寸）',
    (probe?.disclaimer?.width ?? 0) > 0 && (probe?.disclaimer?.height ?? 0) > 0,
    `實際 ${probe?.disclaimer?.width}×${probe?.disclaimer?.height}`)

  check('sc002', '熱點卡內有評估項目', (probe?.metricRows ?? 0) > 0,
    `實際 ${probe?.metricRows} 列`)
  check('sc002', '每一筆含數值的項目都帶來源標示（SC-002）',
    probe?.metricsMissingSource === 0,
    `缺來源 ${probe?.metricsMissingSource} 筆 / 含數值 ${probe?.metricsWithValue} 筆`)
  check('sc002', '無數值的項目同樣帶來源標示（原則 II）',
    probe?.allRowsHaveSource === true)

  check('fakeDefault', '畫面不出現 NT$ 0 這類假預設值', probe?.fakePrice === false)

  ws.close()
} catch (err) {
  console.error(`\n❌ 執行中止：${err.message}`)
  cleanup()
  process.exit(2)
} finally {
  cleanup()
}

/* ------------------------------------------------------------------ *
 * 輸出
 * ------------------------------------------------------------------ */

let pass = 0
let fail = 0
let lastKey = ''
const TITLES = {
  requests: '1. 前端確實在跟真實 API 說話',
  console: '2. console',
  dialog: '3. 資料載入',
  disclaimer: '4. 免責聲明（FR-006）',
  sc002: '5. 來源標示（SC-002、原則 II）',
  fakeDefault: '6. 不以假值填充',
}

for (const r of results) {
  if (r.key !== lastKey) {
    console.log(`\n── ${TITLES[r.key] ?? r.key} ──`)
    lastKey = r.key
  }
  if (r.ok) {
    pass++
    console.log(`  ✓ ${r.label}`)
  } else {
    fail++
    console.log(`  ❌ ${r.label}${r.detail ? `\n       ${r.detail}` : ''}`)
  }
}

console.log(`\n通過 ${pass}　失敗 ${fail}`)

if (REVERSE) {
  // 反向模式下，被破壞的四類**必須**變紅。沒變紅代表那條斷言驗的不是它
  // 宣稱的東西 —— 那才是真正的失敗。
  const SABOTAGED = ['disclaimer', 'sc002', 'fakeDefault', 'console']
  const stillGreen = SABOTAGED.filter((k) =>
    results.filter((r) => r.key === k).every((r) => r.ok),
  )
  console.log('\n── 反向驗證判定 ──')
  for (const k of SABOTAGED) {
    const red = results.some((r) => r.key === k && !r.ok)
    console.log(`  ${red ? '✓' : '❌'} ${TITLES[k]}：破壞後${red ? '確實變紅' : '仍是綠的'}`)
  }
  if (stillGreen.length > 0) {
    console.error(`\n❌ 反向驗證失敗：${stillGreen.join('、')} 在被破壞後仍然通過`)
    process.exit(1)
  }
  console.log('\n✅ 反向驗證通過：每一條在該紅的時候都紅了')
  process.exit(0)
}

if (fail > 0) {
  console.error('\n❌ API 模式端到端驗證未通過')
  process.exit(1)
}
console.log('\n✅ API 模式端到端驗證通過')

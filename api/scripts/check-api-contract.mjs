/**
 * 全端完整性檢測：對**執行中的 API** 逐項驗證回應，而非讀程式碼推論。
 *
 * 為什麼需要這一支：
 *
 * 欄位隔離有三層——view 的欄位清單、路由的 SELECT、前端的映射。
 * 前兩層都正確、第三層卻拿不到資料，是我們實際發生過的事：
 * public_assessments 帶得出 review_status，但路由的 SELECT 沒列出來，
 * 於是前端在任何情況下都拿不到，而**兩層各自的測試都是綠的**。
 *
 * db/local/rls_test.sql 驗的是資料庫那一層。這一支驗的是「真的送到客戶端
 * 的 JSON 長什麼樣」——那才是顧客實際拿到的東西。
 *
 * 執行：
 *   1. cd api && node --env-file=.env src/index.ts     （另開一個終端機）
 *   2. cd api && node scripts/check-api-contract.mjs
 *
 * 環境變數：
 *   API_BASE_URL   預設 http://localhost:3001
 *
 * 失敗即 exit 1，可直接放進 CI。
 */

const BASE = process.env.API_BASE_URL ?? 'http://localhost:3001'

/**
 * MUST NOT 出現在任何顧客端回應的欄位。
 *
 * 前四個是個資或 AI 內部值（憲章原則 II）。
 * regulation_threshold 是法規門檻值——憲章「未解決的治理風險」與 FR-007
 * 明訂未經法務核對前 MUST NOT 對顧客顯示，而 verified_by_legal 46 筆全
 * 為 FALSE。它仍留在 view 裡供後端判定使用，擋的是「送到瀏覽器」。
 */
const FORBIDDEN = [
  'ai_estimated_value',
  'ai_confidence',
  'confirmed_by',
  'reviewed_by',
  'contact_email',
  'pdpa_consent',
  'regulation_threshold',
]

/** 顧客端 MUST 具備的欄位。缺少 source 的數值等同於沒有信任標示（原則 II）。 */
const REQUIRED_ON_ASSESSMENT = [
  'source',
  'status',
  'review_status',
  'reviewed_at',
  'review_scope_version',
]

const VALID_STATUS = ['pass', 'attention', 'beyond_reference', 'pending_review']

let pass = 0
let fail = 0
const log = []
const ok = (label) => { pass++; log.push(`  ✓ ${label}`) }
const bad = (label, detail) => { fail++; log.push(`  ❌ ${label}${detail ? `\n       ${detail}` : ''}`) }
const check = (label, cond, detail) => (cond ? ok(label) : bad(label, detail))
const section = (t) => log.push(`\n── ${t} ──`)

const get = async (path) => {
  const res = await fetch(BASE + path)
  let body = null
  try { body = await res.json() } catch { /* 非 JSON 回應 */ }
  return { status: res.status, body }
}

/** 遞迴收集所有 key——巢狀結構裡的外洩同樣算外洩 */
const allKeys = (v, acc = new Set()) => {
  if (Array.isArray(v)) v.forEach((x) => allKeys(x, acc))
  else if (v && typeof v === 'object')
    for (const [k, x] of Object.entries(v)) { acc.add(k); allKeys(x, acc) }
  return acc
}

const noLeak = (label, body) => {
  const leaked = [...allKeys(body)].filter((k) => FORBIDDEN.includes(k))
  check(label, leaked.length === 0, `外洩欄位：${leaked.join('、')}`)
}

// ────────────────────────────────────────────────
section('0. 服務可用')
const health = await get('/health')
if (health.status !== 200) {
  console.error(`API 沒有回應（${BASE}/health → ${health.status}）。`)
  console.error('請先啟動：cd api && node --env-file=.env src/index.ts')
  process.exit(2)
}
ok(`API 可用（${health.body?.pg ?? '?'}）`)

section('1. GET /api/hotels')
const list = await get('/api/hotels')
check('回 200', list.status === 200, `實際 ${list.status}`)
const hotels = Array.isArray(list.body) ? list.body : (list.body?.hotels ?? [])
check('回傳至少一間飯店', hotels.length > 0, `實際 ${hotels.length} 筆`)
noLeak('未外洩內部欄位', list.body)

const hotelId = hotels[0]?.id
if (!hotelId) {
  console.error(log.join('\n'))
  console.error('\n沒有可用的飯店資料，後續檢查無法進行。請確認已跑過 db/local/seed_dev.sql')
  process.exit(2)
}

section('2. GET /api/hotels/:id')
const detail = await get(`/api/hotels/${hotelId}`)
check('回 200', detail.status === 200, `實際 ${detail.status}`)
noLeak('未外洩內部欄位', detail.body)

section('3. GET /api/hotels/:id/assessments')
const asmt = await get(`/api/hotels/${hotelId}/assessments`)
check('回 200', asmt.status === 200, `實際 ${asmt.status}`)
noLeak('未外洩內部欄位（原則 II、FR-007）', asmt.body)

const rows = Array.isArray(asmt.body) ? asmt.body : (asmt.body?.assessments ?? [])
check('回傳至少一筆評估', rows.length > 0, `實際 ${rows.length} 筆`)

for (const f of REQUIRED_ON_ASSESSMENT) {
  const missing = rows.filter((r) => !(f in r))
  check(`每一筆都帶 ${f}`, missing.length === 0,
    `${missing.length}/${rows.length} 筆缺少。路由的 SELECT 可能沒列出該欄位`)
}

const statuses = [...new Set(rows.map((r) => r.status))]
check('status 皆為四態合法值', statuses.every((s) => VALID_STATUS.includes(s)),
  `未知值：${statuses.filter((s) => !VALID_STATUS.includes(s)).join('、')}`)
check('回應中不含合格語意的識別名稱（原則 I）',
  !/not_met|not_pass|"fail"|不符合|不合格/.test(JSON.stringify(asmt.body)))

section('4. 未同意公開的飯店必須與「不存在」無法區分（FR-012／SC-007）')
const GHOST = '00000000-0000-4000-8000-000000000000'
for (const suffix of ['', '/assessments']) {
  const ghost = await get(`/api/hotels/${GHOST}${suffix}`)
  // 只驗「不可區分」，不強制某個特定狀態碼——重點是不能成為存在性的探測管道。
  // 未同意公開的飯店 id 由環境變數提供時才做完整比對。
  const hidden = process.env.NON_CONSENTED_HOTEL_ID
  if (hidden) {
    const h = await get(`/api/hotels/${hidden}${suffix}`)
    check(`/:id${suffix} 未同意與不存在不可區分`,
      h.status === ghost.status &&
        JSON.stringify(h.body) === JSON.stringify(ghost.body),
      `不存在 → ${ghost.status} ${JSON.stringify(ghost.body)}；` +
        `未同意 → ${h.status} ${JSON.stringify(h.body)}`)
  } else {
    log.push(`  … /:id${suffix} 未同意比對已略過（未設 NON_CONSENTED_HOTEL_ID）`)
  }
}

section('5. GET /api/review-scopes/:version（FR-019、FR-021）')
const scope = await get('/api/review-scopes/2026-08-A')
check('回 200', scope.status === 200, `實際 ${scope.status}`)
check('含 items', Array.isArray(scope.body?.items) && scope.body.items.length > 0)
check('含 excludes —— 只給 items 會讓顧客把範圍推論得更廣（FR-021）',
  Array.isArray(scope.body?.excludes) && scope.body.excludes.length > 0)
check('excludes 明文排除法規查證（FR-019，原則 I 的界線）',
  (scope.body?.excludes ?? []).some((e) => /不查證.*法規/.test(e)),
  `實際：${JSON.stringify(scope.body?.excludes)}`)

const missing = await get('/api/review-scopes/9999-99-Z')
check('版本不存在回 404', missing.status === 404, `實際 ${missing.status}`)

section('6. GET /api/assessments/:id')
const one = await get(`/api/assessments/${rows[0].id}`)
check('回 200', one.status === 200, `實際 ${one.status}`)
noLeak('未外洩內部欄位（此端點原本用 SELECT a.*）', one.body)

// ────────────────────────────────────────────────
console.log(log.join('\n'))
console.log(`\n通過 ${pass}　失敗 ${fail}`)
if (fail > 0) {
  console.error('\n❌ 全端完整性檢測未通過')
  process.exit(1)
}
console.log('\n✅ 全端完整性檢測通過')

import express from 'express'
import { pool } from './db.ts'
import { hotelsRouter } from './routes/hotels.ts'
import { assessmentsRouter } from './routes/assessments.ts'
import { reviewScopesRouter } from './routes/review-scopes.ts'
import { ApiError } from './lib/tiers.ts'

const app = express()
app.use(express.json())

/**
 * CORS。
 *
 * 前端與 API 是不同來源（5173 vs 3001），沒有這段瀏覽器會直接擋掉請求，
 * 而且 console 的錯誤訊息很容易被誤判成 API 壞了。
 *
 * 刻意用白名單而非 `*`：
 * 這個 API 之後會帶 Authorization header 與飯店後台的寫入端點，
 * `Access-Control-Allow-Origin: *` 無法搭配帶憑證的請求，且會讓任何網站
 * 都能從使用者瀏覽器發起請求。允許來源由環境變數指定，正式環境填 Vercel 網域。
 */
const allowedOrigins = (
  process.env.CORS_ORIGINS ?? 'http://localhost:5173,http://127.0.0.1:5173'
)
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean)

app.use((req, res, next) => {
  const origin = req.headers.origin
  if (origin && allowedOrigins.includes(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin)
    res.setHeader('Access-Control-Allow-Credentials', 'true')
    // 來源會依請求變化，不加這個標頭快取會把某個來源的回應餵給另一個來源
    res.setHeader('Vary', 'Origin')
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,OPTIONS')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization')
  res.setHeader('Access-Control-Max-Age', '600')

  // preflight 直接回應，不進入路由
  if (req.method === 'OPTIONS') {
    res.sendStatus(204)
    return
  }
  next()
})

/**
 * 唯讀模式 —— **預設開啟，必須明確關閉才會放行寫入**。
 *
 * 為什麼要有這個開關：
 *
 * `docs/DEPLOY_CHECKLIST.md` 第 0 節把 API 列為「不可部署」，理由是
 * `user_id` 由呼叫端傳入，等於任何人可冒充任何使用者（見 db.ts 結尾的 TODO）。
 * 部署等於把那個洞公開。
 *
 * 但**那個洞只存在於寫入端點**。顧客端的讀取端點查的是 `public_*` view、
 * 以 `anon` 角色執行、不接受任何身分輸入——它們沒有那個問題。
 *
 * 於是「API 不能部署」實際上是「API 的寫入部分不能部署」。把兩者分開，
 * 讀取端點就能先上線，讓嵌入元件與前端有真實資料可用，而不必等 T008 的
 * JWT 驗簽（那卡在 Supabase 的 JWKS 端點）。
 *
 * ⚠️ 刻意設計成 **fail-closed**：
 *
 * 判斷的是「有沒有明確設成 true」，不是「有沒有設成 false」。
 * 環境變數打錯字、部署平台漏設、`.env` 沒帶上去——這些情況全部落在
 * 「唯讀」這一側。反過來寫（預設放行、設了才擋）的話，任何一個設定失誤
 * 都會把寫入洞公開，而且**不會有任何錯誤訊息**，因為那看起來就像正常運作。
 *
 * 這條規則擋的是未來新增的端點，不只是現在這一個。新寫入端點加進來時
 * 不需要記得做任何事，預設就是關的。
 */
const writeEnabled = process.env.ENABLE_WRITE_ENDPOINTS === 'true'

app.use((req, res, next) => {
  if (writeEnabled) return next()
  if (req.method === 'GET' || req.method === 'HEAD' || req.method === 'OPTIONS') {
    return next()
  }
  /*
   * 回 403 而不是 404。
   *
   * 404 會讓客戶端以為端點不存在、去猜別的路徑；403 明講「存在但目前不開放」。
   * 這裡沒有隱藏的必要——端點的存在本身不是機密，寫入被關閉是刻意的營運狀態。
   */
  res.status(403).json({
    error: '本服務目前為唯讀模式，不接受寫入請求',
  })
})

app.get('/health', async (_req, res) => {
  try {
    const { rows } = await pool.query('SELECT now() AS ts, version() AS pg')
    res.json({
      ok: true,
      ts: rows[0].ts,
      pg: rows[0].pg.split(',')[0],
      // 部署後要能一眼確認寫入是關的，不必去翻環境變數設定頁
      mode: writeEnabled ? 'read-write' : 'read-only',
    })
  } catch (err) {
    res.status(503).json({ ok: false, error: (err as Error).message })
  }
})

app.use('/api/hotels', hotelsRouter)
app.use('/api', assessmentsRouter)
app.use('/api', reviewScopesRouter)

app.use((_req, res) => {
  res.status(404).json({ error: '端點不存在' })
})

/**
 * 錯誤處理。
 *
 * 刻意不把資料庫的原始錯誤訊息回給客戶端——那可能洩漏 schema、欄位名稱、
 * 甚至 policy 條件。ApiError 是我們自己拋的、可安全公開的訊息；其餘一律
 * 回 500 通用訊息，細節只寫 server log。
 */
app.use(
  (
    err: unknown,
    _req: express.Request,
    res: express.Response,
    _next: express.NextFunction,
  ) => {
    if (err instanceof ApiError) {
      res.status(err.status).json({ error: err.message })
      return
    }
    console.error('[api] 未預期的錯誤:', err)
    res.status(500).json({ error: '伺服器內部錯誤' })
  },
)

const port = Number(process.env.PORT ?? 3001)
const server = app.listen(port, () => {
  console.log(`[api] listening on http://localhost:${port}`)
  console.log(`[api] CORS 允許來源: ${allowedOrigins.join(', ')}`)
  console.log(
    writeEnabled
      ? '[api] ⚠️ 寫入端點已開啟 —— 目前 user_id 由呼叫端傳入，正式環境必須先完成 JWT 驗簽（T008）'
      : '[api] 唯讀模式（寫入端點關閉）。要開啟請設 ENABLE_WRITE_ENDPOINTS=true',
  )
})

/**
 * Graceful shutdown。
 *
 * Railway / Render 每次部署都會送 SIGTERM。不處理的話行程立刻死亡，
 * 進行中的交易被硬切斷，連線池也不會歸還連線。
 */
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    console.log(`[api] 收到 ${signal}，停止接受新連線…`)
    server.close(async () => {
      await pool.end()
      console.log('[api] 連線池已關閉，結束')
      process.exit(0)
    })
    // 逾時仍未關完就強制結束，避免部署卡住
    setTimeout(() => process.exit(1), 10_000).unref()
  })
}

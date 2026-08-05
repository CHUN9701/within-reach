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

app.get('/health', async (_req, res) => {
  try {
    const { rows } = await pool.query('SELECT now() AS ts, version() AS pg')
    res.json({ ok: true, ts: rows[0].ts, pg: rows[0].pg.split(',')[0] })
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

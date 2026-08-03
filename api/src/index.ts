import express from 'express'
import { pool } from './db.ts'
import { hotelsRouter } from './routes/hotels.ts'
import { assessmentsRouter } from './routes/assessments.ts'
import { ApiError } from './lib/tiers.ts'

const app = express()
app.use(express.json())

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
app.listen(port, () => {
  console.log(`[api] listening on http://localhost:${port}`)
})

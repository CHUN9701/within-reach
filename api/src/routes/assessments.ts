import { Router } from 'express'
import { withRole } from '../db.ts'
import { ApiError, assertUuid, findTierForScore } from '../lib/tiers.ts'

export const assessmentsRouter = Router()

const OVERALL_ITEM_CODE = 'overall_accessibility_score'

/**
 * GET /api/regulation-standards/:itemCode/tiers
 * 取得某評分項目的所有級距定義，供前端畫級距說明。
 */
assessmentsRouter.get(
  '/regulation-standards/:itemCode/tiers',
  async (req, res, next) => {
    try {
      const tiers = await withRole('anon', async (query) => {
        const { rows } = await query(
          `SELECT id, tier_order, min_percent, max_percent,
                  tier_label, tier_description
             FROM regulation_standard_tiers
            WHERE regulation_item_code = $1
            ORDER BY tier_order`,
          [req.params.itemCode],
        )
        return rows
      })

      if (tiers.length === 0) {
        res.status(404).json({ error: `找不到 ${req.params.itemCode} 的級距定義` })
        return
      }
      res.json({ item_code: req.params.itemCode, tiers })
    } catch (err) {
      next(err)
    }
  },
)

/**
 * GET /api/assessments/:id — 單筆評估結果，含級距判定。
 *
 * 查 public_assessments 而非 assessments，所以不會回傳 confirmed_by（個資）。
 */
assessmentsRouter.get('/assessments/:id', async (req, res, next) => {
  try {
    assertUuid(req.params.id, 'id')

    const row = await withRole('anon', async (query) => {
      const { rows } = await query(
        /*
         * ⚠️ 逐欄列出，不用 `a.*`。
         *
         * 原本這裡是 `SELECT a.*`。view 擋掉了 confirmed_by 與 reviewed_by，
         * 所以當時看起來是安全的——但 `*` 的意思是「以後 view 加什麼欄位，
         * 這個顧客端端點就自動回什麼」。安全性變成依賴「未來沒有人往 view
         * 加錯東西」，那不是防線，是運氣。
         *
         * 這與 view 本身不得使用 `SELECT *` 是同一條理由，只是往上一層。
         */
        `SELECT a.id,
                a.hotspot_id,
                a.source,
                a.confirmed_value,
                a.status,
                a.notes,
                a.updated_at,
                a.score_percent,
                a.regulation_tier_id,
                a.review_status,
                a.reviewed_at,
                a.review_scope_version,
                -- regulation_threshold 刻意不帶出，理由見 routes/hotels.ts
                t.tier_label,
                t.tier_description,
                t.min_percent AS tier_min_percent,
                t.max_percent AS tier_max_percent,
                rs.item_code  AS regulation_item_code,
                rs.item_name  AS regulation_item_name
           FROM public_assessments a
           LEFT JOIN regulation_standard_tiers t ON t.id = a.regulation_tier_id
           LEFT JOIN regulation_standards rs ON rs.item_code = t.regulation_item_code
          WHERE a.id = $1`,
        [req.params.id],
      )
      return rows[0] ?? null
    })

    if (!row) {
      res.status(404).json({ error: '找不到該評估項目' })
      return
    }
    res.json(row)
  } catch (err) {
    next(err)
  }
})

/**
 * POST /api/assessments/:id/score — 寫入整體評分並計算級距。
 *
 * 流程（參照文件第 3.1 節）：
 *   1. 驗證 score_percent 落在 0–100
 *   2. 查出對應的 regulation_tier_id
 *   3. score_percent 與 regulation_tier_id 一併寫入
 *
 * regulation_tier_id 是**快照式記錄**——存的是判定當下對應的那一筆 tier。
 * 級距表日後被修改（例如 60-100 改成 65-100），舊紀錄仍指向當時的 tier，
 * 不會改變歷史判定的意義。這對企劃書 3.2.3 節的稽核追溯很重要。
 *
 * ⚠️ 這個端點會寫入資料，正式環境必須先驗證 JWT 確認呼叫者是該飯店的
 * 管理員。目前 userId 由呼叫端傳入，僅供本機開發，見 db.ts 的 TODO。
 */
assessmentsRouter.post('/assessments/:id/score', async (req, res, next) => {
  try {
    assertUuid(req.params.id, 'id')
    const { score_percent, user_id } = req.body ?? {}

    if (typeof score_percent !== 'number') {
      throw new ApiError(400, 'score_percent 必須是數值')
    }
    if (typeof user_id !== 'string') {
      throw new ApiError(400, 'user_id 必填（本機開發用，正式環境改由 JWT 提供）')
    }

    const updated = await withRole(
      'authenticated',
      async (query) => {
        // 先算級距。查不到會丟 500 並中止交易，不會留下 tier_id 為 NULL 的列。
        const tier = await findTierForScore(query, OVERALL_ITEM_CODE, score_percent)

        const { rows } = await query(
          `UPDATE assessments
              SET score_percent      = $1,
                  regulation_tier_id = $2,
                  source             = 'hotel_confirmed',
                  confirmed_by       = $3,
                  updated_at         = now()
            WHERE id = $4
            RETURNING id, score_percent, regulation_tier_id, source, status`,
          [score_percent, tier.id, user_id, req.params.id],
        )

        // 0 列有兩種可能：id 不存在，或 RLS policy 判定這位使用者無權修改
        // （跨飯店寫入）。兩者都回 404，不透露該筆資料是否存在。
        if (rows.length === 0) return null

        return { ...rows[0], tier_label: tier.tier_label }
      },
      user_id,
    )

    if (!updated) {
      res.status(404).json({ error: '找不到該評估項目，或無權修改' })
      return
    }
    res.json(updated)
  } catch (err) {
    next(err)
  }
})

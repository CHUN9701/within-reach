import { Router } from 'express'
import { withRole } from '../db.ts'
import { assertUuid } from '../lib/tiers.ts'

export const hotelsRouter = Router()

/**
 * 顧客端端點。企劃書第 5 節。
 *
 * ⚠️ 三條不可違反的規則：
 *
 * 1. **一律查 public_* view，絕不查底層表。** 那些 view 排除了
 *    ai_estimated_value 與 ai_confidence（企劃書 3.2.2 節：AI 估算值絕不
 *    直接顯示為事實給顧客；7 節：viewer 看不到內部原始數字）。
 *
 * 2. **一律以 anon 角色執行。** API 以資料庫擁有者連線會繞過 RLS，
 *    withRole('anon') 讓查詢受到與瀏覽器直連相同的限制。
 *
 * 3. **source 必須回傳。** 企劃書 3.2.1 節：前端要依此決定視覺樣式，
 *    不可省略。少了它，顧客會看到沒有信任標示的數值。
 */

/** GET /api/hotels — 顧客端列表 */
hotelsRouter.get('/', async (_req, res, next) => {
  try {
    const hotels = await withRole('anon', async (query) => {
      const { rows } = await query(
        `SELECT id, name, address, lat, lng
           FROM public_hotels
          ORDER BY name`,
      )
      return rows
    })
    res.json({ hotels })
  } catch (err) {
    next(err)
  }
})

/** GET /api/hotels/:id — 飯店詳情，含照片與熱點 */
hotelsRouter.get('/:id', async (req, res, next) => {
  try {
    assertUuid(req.params.id, 'id')

    const result = await withRole('anon', async (query) => {
      const hotel = await query(
        `SELECT id, name, address, lat, lng
           FROM public_hotels
          WHERE id = $1`,
        [req.params.id],
      )
      // 找不到可能是不存在，也可能是該飯店未同意公開（pdpa_consent = FALSE）。
      // 刻意不區分這兩者——回傳「未同意公開的飯店存在」本身就是洩漏。
      if (hotel.rows.length === 0) return null

      const photos = await query(
        `SELECT id, space_type, storage_path, captured_at
           FROM public_space_photos
          WHERE hotel_id = $1
          ORDER BY created_at`,
        [req.params.id],
      )

      const hotspots = await query(
        `SELECT hs.id, hs.photo_id, hs.feature_type, hs.x_coord, hs.y_coord,
                hs.ai_detected
           FROM public_hotspots hs
           JOIN public_space_photos sp ON sp.id = hs.photo_id
          WHERE sp.hotel_id = $1`,
        [req.params.id],
      )

      return {
        ...hotel.rows[0],
        photos: photos.rows.map((p) => ({
          ...p,
          hotspots: hotspots.rows.filter((h) => h.photo_id === p.id),
        })),
      }
    })

    if (!result) {
      res.status(404).json({ error: '找不到該飯店' })
      return
    }
    res.json(result)
  } catch (err) {
    next(err)
  }
})

/** GET /api/hotels/:id/assessments — 該飯店所有無障礙評估項目 */
hotelsRouter.get('/:id/assessments', async (req, res, next) => {
  try {
    assertUuid(req.params.id, 'id')

    const assessments = await withRole('anon', async (query) => {
      const { rows } = await query(
        `SELECT a.id,
                a.hotspot_id,
                a.source,            -- 企劃書 3.2.1 節：不可省略
                a.status,
                a.confirmed_value,
                -- ⚠️ regulation_threshold 刻意不帶出。
                --
                -- 憲章「未解決的治理風險」與 FR-007：參考門檻值未經法務核對
                -- 前，MUST NOT 對顧客顯示具體數值。
                -- regulation_standards.verified_by_legal 目前 46 筆全為 FALSE。
                --
                -- 欄位仍留在 public_assessments view 裡，因為後端判定
                -- （api/src/lib/judge.ts）需要它——擋的是「顯示給顧客」，
                -- 不是「存在於資料庫」。前端不顯示只是最後一道防線，
                -- 資料一旦送進瀏覽器就已經是對外了。
                --
                -- 顧客需要的是**判定結果**（a.status）與**級距標籤**
                -- （t.tier_label），那兩者不含未經核對的數字。
                --
                -- 法務核對完成後要放行，改這裡即可，並同步更新
                -- contracts/customer-api.md。裁決人：專案負責人，2026-08-05。
                a.score_percent,
                a.regulation_tier_id,
                a.notes,
                a.updated_at,
                -- 審核維度（T011）。與 source 正交：source 說「誰提供的」，
                -- 這三個說「平台查過沒有、查的當下適用哪一版範圍」。
                -- 顧客要能分辨已審核／未審核（FR-013），並得知審核涵蓋的
                -- 範圍（FR-021）——只告知「已審核」而不說明範圍視為違反 FR-017。
                --
                -- ⚠️ reviewed_by 刻意不在此列，它也不在 public_assessments
                -- 裡（屬個資）。這裡多寫一個欄位名不會外洩，只會 500——
                -- 那是刻意的：view 是第一道防線，這裡是第二道。
                a.review_status,
                a.reviewed_at,
                a.review_scope_version,
                hs.feature_type,
                hs.x_coord,
                hs.y_coord,
                sp.id         AS photo_id,
                sp.space_type,
                t.tier_label,
                t.tier_description,
                t.min_percent AS tier_min_percent,
                t.max_percent AS tier_max_percent
           FROM public_assessments a
           JOIN public_hotspots hs      ON hs.id = a.hotspot_id
           JOIN public_space_photos sp  ON sp.id = hs.photo_id
           -- 級距是公開資料，anon 有 SELECT 權限
           LEFT JOIN regulation_standard_tiers t ON t.id = a.regulation_tier_id
          WHERE sp.hotel_id = $1
          ORDER BY sp.space_type, hs.feature_type`,
        [req.params.id],
      )
      return rows
    })

    res.json({ assessments })
  } catch (err) {
    next(err)
  }
})

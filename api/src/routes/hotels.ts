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

/**
 * GET /api/hotels — 顧客端列表
 *
 * 除了基本欄位，一併回傳卡片實際要顯示的三項：封面照、空間數、已由飯店確認
 * 的空間數。原本只回 id/name/address/lat/lng，前端為了填滿卡片就自己捏值
 * （`priceLevel: '$$'`、`rating: 0`、把第一間的資料複製給其他每一間），顧客
 * 因此看到的是不存在的數字 —— 對一個以「誠實標示資料來源」為核心的產品，
 * 那比缺漏更糟。
 *
 * 三個聚合都走 public_* view，所以 anon 看得到的範圍與 RLS 一致。
 * `confirmed_spaces` 數的是「至少有一筆 hotel_confirmed 評估」的空間，
 * 不是照片數 —— 卡片上那行字寫的就是「已確認」。
 */
hotelsRouter.get('/', async (_req, res, next) => {
  try {
    const hotels = await withRole('anon', async (query) => {
      const { rows } = await query(
        `SELECT h.id,
                h.name,
                h.address,
                h.lat,
                h.lng,
                h.created_at,
                (SELECT p.storage_path
                   FROM public_space_photos p
                  WHERE p.hotel_id = h.id
                  ORDER BY p.captured_at NULLS LAST, p.id
                  LIMIT 1)                                    AS cover_path,
                (SELECT count(*)
                   FROM public_space_photos p
                  WHERE p.hotel_id = h.id)                    AS space_count,
                (SELECT count(DISTINCT p.id)
                   FROM public_space_photos p
                   JOIN public_hotspots hs ON hs.photo_id = p.id
                   JOIN public_assessments a ON a.hotspot_id = hs.id
                  WHERE p.hotel_id = h.id
                    AND a.source = 'hotel_confirmed')         AS confirmed_spaces
           FROM public_hotels h
          ORDER BY h.name`,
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
        // created_at 即前端的「資訊提供起始」，列表與詳情都需要
        `SELECT id, name, address, lat, lng, created_at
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
                a.regulation_threshold,
                a.score_percent,
                a.regulation_tier_id,
                a.notes,
                a.updated_at,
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

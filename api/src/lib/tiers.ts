import type { QueryFn } from '../db.ts'

/**
 * 可安全回給客戶端的錯誤。
 *
 * 刻意不用 constructor parameter property（`constructor(readonly status: number)`）
 * —— Node 的 strip-only TypeScript 模式不支援那個語法，會拋
 * ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX。同樣的限制也適用於 enum 與 namespace。
 */
export class ApiError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * 驗證 UUID 格式。
 *
 * 不驗證的話，非 UUID 的 id 會讓 Postgres 拋
 * `invalid input syntax for type uuid`，經錯誤處理層變成 500。
 * 那不只是狀態碼難看——500 會讓監控誤判為系統故障，而這其實是客戶端的
 * 輸入錯誤，應該是 400。
 */
export function assertUuid(value: string, field: string): void {
  if (!UUID_RE.test(value)) {
    throw new ApiError(400, `${field} 必須是 UUID 格式`)
  }
}

export interface Tier {
  id: number
  tier_order: number
  min_percent: number
  max_percent: number
  tier_label: string
  tier_description: string | null
}

/**
 * 依分數找出對應的級距。
 *
 * ⚠️ 查詢刻意只比對 min_percent 並取 tier_order **最高**的一組，
 * 不使用 `BETWEEN min_percent AND max_percent`。
 *
 * 原因：級距是連續的（0-30 / 30-60 / 60-100），BETWEEN 兩端都含，交界值會
 * 同時命中兩組；再配上 ORDER BY tier_order 遞增取第一筆，交界值就會被歸到
 * **較低**的那一組——分數 60 會判成「部分符合」，與「60-100% = 符合」的
 * 設計意圖相反。已在 PostgreSQL 17.10 實測確認（見
 * db/migrations/migration_add_accessibility_friendliness_score.sql 第 5 節）。
 *
 * 現行寫法等同左閉右開語意，交界值歸較高組，且 100 分自然落在最高組。
 * 代價是級距必須連續且從 0 起算。
 */
export async function findTierForScore(
  query: QueryFn,
  itemCode: string,
  scorePercent: number,
): Promise<Tier> {
  if (!Number.isFinite(scorePercent) || scorePercent < 0 || scorePercent > 100) {
    throw new ApiError(
      400,
      `score_percent 必須是 0 到 100 之間的數值，收到 ${scorePercent}`,
    )
  }

  const { rows } = await query(
    `SELECT id, tier_order, min_percent, max_percent, tier_label, tier_description
       FROM regulation_standard_tiers
      WHERE regulation_item_code = $1
        AND min_percent <= $2
      ORDER BY tier_order DESC
      LIMIT 1`,
    [itemCode, scorePercent],
  )

  /**
   * 查不到就明確報錯，**不要讓 regulation_tier_id 靜默寫成 NULL**。
   *
   * 前端把 NULL 解讀為「尚未評分」（企劃書 1.3 節的第三層信任狀態），
   * 若把「級距設定有誤」也寫成 NULL，兩種完全不同的情況就分不出來了：
   * 一個是誠實表態，一個是系統錯誤。
   *
   * 最常見的原因是最低組的 min_percent 不是 0。
   */
  if (rows.length === 0) {
    throw new ApiError(
      500,
      `分數 ${scorePercent} 找不到對應級距。請檢查 ${itemCode} 的級距是否從 0 起算且連續。`,
    )
  }

  return rows[0] as Tier
}

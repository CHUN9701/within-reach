/**
 * 平台審核範圍的顯式定義（FR-019）。
 *
 * 為什麼範圍要獨立成一份**可版本化的資料**，而不是散在審核程式碼裡：
 *
 * Q2 定案為「平台就其審核範圍負責」——範圍即責任邊界。日後範圍若變動，
 * 既有審核紀錄的責任範圍必須維持為**審核當時的範圍**，否則範圍一改，
 * 所有歷史審核的責任被追溯性地改變，這在爭議發生時站不住腳。
 * 因此每筆審核紀錄存 review_scope_version，指向這裡的某一版。
 *
 * 另一個理由來自憲章：原則 I（不宣稱提供無障礙認證）的維持**取決於審核範圍
 * 不擴大**。範圍寫成顯式常數，擴大就是一次看得見的程式碼變更，會經過 PR 審查；
 * 藏在流程裡則會悄悄長大。
 *
 * ⚠️ excludes 與 items 同等重要，MUST 一併對顧客顯示。只講「我們查了什麼」
 * 而不講「我們不查什麼」，顧客會自行把範圍推論得更廣——FR-021 明訂僅告知
 * 「已審核」而不說明範圍即視為違反 FR-017。
 */

export interface ReviewScope {
  version: string
  /** 該版本生效日，ISO 日期字串 */
  effective_from: string
  /** 審核**涵蓋**的事項 */
  items: readonly string[]
  /** 審核**明文排除**的事項。MUST 與 items 一併呈現 */
  excludes: readonly string[]
}

/**
 * 所有審核範圍版本。
 *
 * 刻意用 `as const` 物件而非 `enum`——憲章技術約束：API 以 Node 原生
 * TypeScript 執行（strip-only），`enum` 會拋 ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX。
 * `namespace` 與 constructor parameter property 同樣不可用。
 * 這類問題 `tsc --noEmit` 抓不到，只有實際啟動才會現形。
 *
 * ⚠️ 已發布的版本 MUST NOT 被修改，只能新增版本——理由同 migration：
 * 既有審核紀錄指向舊版本，改動舊版等於竄改歷史責任範圍。
 */
const REVIEW_SCOPES = {
  '2026-08-A': {
    version: '2026-08-A',
    effective_from: '2026-08-04',
    items: [
      '必填欄位完整',
      '數值落在物理上合理的範圍內',
      '照片可辨識為所宣稱的空間類型',
      '填報數值與所附照片不相矛盾',
    ],
    excludes: [
      '不查證是否符合建築或無障礙法規',
    ],
  },
} as const satisfies Record<string, ReviewScope>

/**
 * 目前生效的版本。新審核 MUST 寫入這個值。
 */
export const CURRENT_REVIEW_SCOPE_VERSION = '2026-08-A'

/**
 * 依版本取得審核範圍。
 *
 * 查無版本時回 `null`，由呼叫端決定如何處置：
 * - `GET /api/review-scopes/:version` 回 404（契約明訂）
 * - 審核寫入時（T034）MUST 拒絕整筆並回 500，**不得靜默寫成 NULL**
 *
 * 兩者的差別是刻意的。前者是客戶端查了不存在的東西；後者代表系統即將寫下
 * 一筆「說不出自己的責任範圍」的審核紀錄，那是憲章原則 V 明列的失敗模式
 * ——讓「誠實表態」與「系統錯誤」變得無法區分。
 */
export function getReviewScope(version: string): ReviewScope | null {
  if (!Object.prototype.hasOwnProperty.call(REVIEW_SCOPES, version)) {
    return null
  }
  return REVIEW_SCOPES[version as keyof typeof REVIEW_SCOPES]
}

/**
 * 取得目前生效的審核範圍。
 *
 * 若 CURRENT_REVIEW_SCOPE_VERSION 指向不存在的版本，這是部署設定錯誤而非
 * 執行期狀況，直接拋出——讓它在啟動或第一次審核時就爆，好過寫入一批
 * 責任範圍不明的紀錄。
 */
export function getCurrentReviewScope(): ReviewScope {
  const scope = getReviewScope(CURRENT_REVIEW_SCOPE_VERSION)
  if (scope === null) {
    throw new Error(
      `CURRENT_REVIEW_SCOPE_VERSION 為 ${CURRENT_REVIEW_SCOPE_VERSION}，但該版本未定義於 REVIEW_SCOPES`,
    )
  }
  return scope
}

/**
 * 列出所有已定義的版本，供營運端檢視歷史範圍。
 */
export function listReviewScopeVersions(): readonly string[] {
  return Object.keys(REVIEW_SCOPES)
}

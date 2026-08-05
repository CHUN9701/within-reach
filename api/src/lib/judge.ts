import { ApiError } from './tiers.ts'

/**
 * 四態判定（FR-018、FR-020）。
 *
 * ⚠️ 內部識別名稱為 `beyond_reference`，**不得使用 `not_met`** 或任何帶
 * 「不符合」語意的字。內部命名會塑造思考方式，也遲早會洩漏到介面上——
 * 憲章原則 I 禁止平台做出合格與否的判定，`not_met` 正是那種判定的名字。
 *
 * 顯示措辭由前端的 STATUS_DISPLAY 決定（M 的領域），後端只給識別名稱。
 */
export type AssessmentStatus =
  | 'pass'
  | 'attention'
  | 'beyond_reference'
  | 'pending_review'

export interface JudgeInput {
  /** 飯店確認的數值。`null` 代表尚無資料 */
  confirmed_value: number | null
  /** 參考門檻下界 */
  min_value: number | null
  /** 參考門檻上界 */
  max_value: number | null
  /** 留意區間下界。`null` 代表該項目不啟用第四態 */
  attention_min: number | null
  /** 留意區間上界。`null` 代表該項目不啟用第四態 */
  attention_max: number | null
  /** regulation_standards.measurement_type */
  measurement_type: string
}

/**
 * 留意區間的界線值歸屬。
 *
 * 🔴 **待裁決 D3——目前的值是暫定，尚未經專案負責人確認。**
 *
 * 問題：值恰等於 attention_min / attention_max 時，算「建議留意」還是
 * 「超出參考範圍」？
 *
 * 這件事**不能不定義**。憲章技術約束已因 `BETWEEN` 兩端都含、交界值同時
 * 命中兩組而明令禁用該寫法（見 lib/tiers.ts 的 findTierForScore）；四態判定
 * 是同一類缺陷，只是換了個地方發生。
 *
 * `false`（暫定值）＝ 界線值歸 `beyond_reference`，留意區間為開區間。
 * 偏保守：多標示，不漏標。取這個暫定值的理由是使用者為輪椅使用者，
 * 漏標的代價是「到現場才發現過不去」，比多標一次嚴重得多。
 *
 * `true` ＝ 界線值歸 `attention`，留意區間為閉區間。
 *
 * 裁決後：改這一個常數，並把結論寫進 spec.md 的 D3；T010 的交界值測項
 * 會斷言實際行為與此處一致。
 */
export const ATTENTION_BOUNDARY_INCLUSIVE = false

/**
 * 參考門檻本身為**閉區間**：值恰等於 min_value 或 max_value 時算 `pass`。
 *
 * 這一項不在 D3 的範圍內，因為它沒有爭議：門淨寬參考值 80cm、實測正好 80cm，
 * 就是達到了參考值。把它判成未達會與所有人的直覺相反。
 */
const THRESHOLD_BOUNDARY_INCLUSIVE = true

function isRealNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

/**
 * 依 measurement_type 決定哪一側的門檻適用。
 *
 * - `min`：越大越好（門淨寬、迴轉半徑）——只有下界
 * - `max`：越小越好（門檻高度、坡道坡度）——只有上界
 * - `range` / `fixed`：兩側都有
 * - `compound` / `tiered`：**不由本函式判定**
 *
 * compound 需要多個數值合併判斷，tiered 走 findTierForScore 的級距邏輯。
 * 兩者回 `null`，由 judge() 轉為 `pending_review`——誠實表態為「尚未判定」，
 * 而不是硬套一個單值比較給出看似確定的答案。
 */
function applicableBounds(
  input: JudgeInput,
): { lower: number | null; upper: number | null } | null {
  switch (input.measurement_type) {
    case 'min':
      return { lower: input.min_value, upper: null }
    case 'max':
      return { lower: null, upper: input.max_value }
    case 'range':
    case 'fixed':
      return { lower: input.min_value, upper: input.max_value }
    case 'compound':
    case 'tiered':
      return null
    default:
      // 未知的 measurement_type 是資料設定問題，但不該讓顧客端整個掛掉。
      // 回 null → pending_review，畫面顯示「尚未判定」，是誠實的表態。
      return null
  }
}

/**
 * 判定一筆數值的狀態。
 *
 * 判定順序（依 data-model.md 第 5 節）：
 *
 * 1. confirmed_value 為 NULL          → pending_review
 * 2. 在門檻內                          → pass
 * 3. 留意界線為 NULL                   → attention（退回三態）
 * 4. 超出門檻但在留意界線內             → attention
 * 5. 超出留意界線                      → beyond_reference
 *
 * ⚠️ 第 3 步是最容易做錯的一項。attention_min / attention_max 在專業依據
 * 取得前全為 NULL（首階段只有通行相關的四個項目會填值）。界線未填時若拋錯
 * 或誤判為 beyond_reference，會在資料尚未備妥時對顧客顯示錯誤的嚴重程度
 * ——那正好是憲章原則 V 要防的「以推測填充」。
 *
 * **本邏輯 MUST 只存在後端這一處**，前端使用 API 回傳的 status。
 */
export function judge(input: JudgeInput): AssessmentStatus {
  if (!isRealNumber(input.confirmed_value)) {
    return 'pending_review'
  }
  const value = input.confirmed_value

  const bounds = applicableBounds(input)
  if (bounds === null) {
    return 'pending_review'
  }

  const lower = isRealNumber(bounds.lower) ? bounds.lower : null
  const upper = isRealNumber(bounds.upper) ? bounds.upper : null

  // 兩側門檻都沒有就無從判定。回 pending_review 而非 pass——
  // 沒有門檻可比對時說「符合參考門檻」是憑空的宣稱。
  if (lower === null && upper === null) {
    return 'pending_review'
  }

  assertConsistentBounds(input, lower, upper)

  const belowLower =
    lower !== null &&
    (THRESHOLD_BOUNDARY_INCLUSIVE ? value < lower : value <= lower)
  const aboveUpper =
    upper !== null &&
    (THRESHOLD_BOUNDARY_INCLUSIVE ? value > upper : value >= upper)

  if (!belowLower && !aboveUpper) {
    return 'pass'
  }

  // 只有被違反的那一側的留意界線才適用。
  const attentionBound = belowLower ? input.attention_min : input.attention_max

  // 界線未定義 → 退回三態。這是首階段 46 個項目的常態，不是例外。
  if (!isRealNumber(attentionBound)) {
    return 'attention'
  }

  const withinAttention = belowLower
    ? ATTENTION_BOUNDARY_INCLUSIVE
      ? value >= attentionBound
      : value > attentionBound
    : ATTENTION_BOUNDARY_INCLUSIVE
      ? value <= attentionBound
      : value < attentionBound

  return withinAttention ? 'attention' : 'beyond_reference'
}

/**
 * 界線值與門檻的相對位置必須合理，否則拋 500。
 *
 * 留意區間應該落在門檻**之外**：門淨寬門檻 80cm，留意下界必須小於 80，
 * 才會形成 [attention_min, 80) 這段「超出門檻但仍在留意區間」。
 * 若 attention_min >= min_value，該區間是空的或反向的，結果是**每一筆
 * 未達門檻的值都被判成 beyond_reference**——嚴重程度被靜默地灌水。
 *
 * 這是資料設定錯誤，不是執行期狀況，所以明確報錯而不是默默算出一個結果。
 * 同樣的處理見 findTierForScore：級距查不到時拋 500，不讓它靜默寫成 NULL。
 */
function assertConsistentBounds(
  input: JudgeInput,
  lower: number | null,
  upper: number | null,
): void {
  if (
    lower !== null &&
    isRealNumber(input.attention_min) &&
    input.attention_min >= lower
  ) {
    throw new ApiError(
      500,
      `attention_min (${input.attention_min}) 必須小於 min_value (${lower})，否則留意區間為空，所有未達門檻的值都會被判為 beyond_reference`,
    )
  }
  if (
    upper !== null &&
    isRealNumber(input.attention_max) &&
    input.attention_max <= upper
  ) {
    throw new ApiError(
      500,
      `attention_max (${input.attention_max}) 必須大於 max_value (${upper})，否則留意區間為空，所有超出門檻的值都會被判為 beyond_reference`,
    )
  }
}

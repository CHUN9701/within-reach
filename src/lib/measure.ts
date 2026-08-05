/**
 * 量測項目的單一取值來源。
 *
 * ## 為什麼需要這一層
 *
 * `SpacePhoto` 上有三個純量欄位（`thresholdCm` / `clearanceCm` /
 * `turningRadiusCm`），同時 `hotspots[].metrics[]` 也描述同一批量測。
 * 兩份真相造成三個問題：
 *
 * 1. **純量沒有 `source`。** 憲章原則 II 要求「任何顯示給顧客的數值 MUST 帶有
 *    `source`」。側掛數據卡走純量路徑，等於繞過整個信任標示機制——顧客看到
 *    `156 cm ✓`，卻無法得知那是飯店確認的還是系統推測的。
 *
 * 2. **元件各自寫死門檻。** 原本 `MainStage` 與 `AnnotationLayer` 各自寫
 *    `(photo.turningRadiusCm ?? 0) >= 150`、`(photo.thresholdCm ?? 0) <= 2`。
 *    憲章原則 III 明訂「元件內 MUST NOT 各自寫死判斷邏輯」。而且 150 與 2
 *    正是尚未經法務核對的參考值（`regulation_standards.verified_by_legal`
 *    46 條全為 false），散在三處，改一處會漏兩處。
 *
 * 3. **`?? 0` 會造出假的「符合」。** API 模式下純量欄位不存在（資料庫沒有這
 *    三個欄位，`client.ts` 也不產生它們），`undefined ?? 0` 得到 0，
 *    而 `0 <= 2` 成立 —— 畫面會對「我們根本沒有的資料」顯示「符合參考門檻」。
 *    這直接違反憲章原則 V（誠實表態優於推測填充）。
 *
 * ## 這一層的規則
 *
 * **判定一律來自 `metric.status`，本檔不含任何門檻數字。** 判定發生在資料庫
 * （`judge_against_standard()` 對照 `regulation_standards`），前端只負責顯示
 * 已經判好的結果。純量欄位降級為「繪圖用的幾何輸入」，不參與判定、也不單獨
 * 顯示數值。
 */

import type {
  AssessmentSource,
  AssessmentStatus,
} from '../constants/assessment'
import type { SpacePhoto } from '../data/hotels'

/** 目前畫面上會單獨呈現的三種量測 */
export type MeasureKind = 'threshold' | 'clearance' | 'turning'

/**
 * 名稱比對規則。
 *
 * metric 名稱在 mock（`data/hotels.ts`）與 API（`client.ts` 的 `FEATURE_META`
 * 標籤）兩邊都是中文字串，且用字不完全一致——例如高低差在 mock 裡有
 * 「門檻高度」與「軌道高低差」兩種寫法。因此以**有序**的樣式陣列比對，
 * 越前面越精確，取第一個命中者。
 *
 * TODO 正解是讓資料層帶上 `featureType`（資料庫的 `hotspots.feature_type`
 * 是英文 enum，已經是穩定鍵），而不是靠中文名稱比對。那需要 `client.ts`
 * （W2）與 mock 一起改，屬階段 2。此處先以名稱比對讓判定收斂到單一來源。
 */
const NAME_PATTERNS: Record<MeasureKind, RegExp[]> = {
  threshold: [/^門檻高度$/, /高低差/, /門檻/],
  clearance: [/^淨寬$/, /^門淨寬$/, /動線.*淨寬/, /淨寬/],
  turning: [/^迴轉半徑$/, /迴轉/],
}

export interface MeasureView {
  /** 顯示名稱，取自 metric 本身，不在元件裡寫死 */
  label: string
  /** 已格式化的數值字串（含單位）。`source` 為 unverified 時為 undefined */
  valueText?: string
  /** 判定結果。由資料層給定，前端不重算 */
  status: AssessmentStatus
  /** 資料來源，決定視覺樣式（憲章原則 II：不可省略） */
  source: AssessmentSource
  /**
   * 微型示意圖的幾何輸入，單位公分。
   *
   * **由 `valueText` 解析而來，不取 `SpacePhoto` 上的純量欄位。**
   *
   * 第一版曾用純量（`photo.thresholdCm` 等）當繪圖輸入，結果在畫面上量到
   * 同一張卡顯示兩個不同的數字：數值列印 `148cm`（來自 metric），示意圖卻標
   * `Ø 156 cm`（來自純量）。兩份真相不只是架構問題，它會直接產生互相矛盾的
   * 畫面。改為單一來源之後，卡上的每個數字都出自同一筆 metric。
   *
   * 非公分的數值（坡度 `1/16`、等級 `A 級`）為 undefined —— 那些不畫示意圖。
   */
  diagramCm?: number
}

/**
 * 由顯示字串取回公分數。
 *
 * 只接受「純數字 + cm」的形式。刻意不寬鬆：`1/16`（坡度比值）用 parseFloat
 * 會得到 1，`A 級` 會得到 NaN，兩者都不該被畫成一個公分尺寸。
 */
function parseCm(valueText: string | undefined): number | undefined {
  if (valueText === undefined) return undefined
  const match = /^(\d+(?:\.\d+)?)\s*cm$/.exec(valueText.trim())
  if (!match) return undefined
  return Number(match[1])
}

/**
 * 取出某張照片的某種量測。
 *
 * 找不到對應的 metric 時回傳 `null` —— 呼叫端應**整塊不渲染**，而不是顯示
 * 一個空卡片或 0（憲章原則 V）。
 */
export function measureFor(
  photo: SpacePhoto,
  kind: MeasureKind,
): MeasureView | null {
  const all = photo.hotspots.flatMap((hotspot) => hotspot.metrics)

  for (const pattern of NAME_PATTERNS[kind]) {
    const hit = all.find((metric) => pattern.test(metric.name))
    if (!hit) continue

    return {
      label: hit.name,
      valueText: hit.value,
      status: hit.status,
      source: hit.source,
      // 沒有可顯示數值時連示意圖都不畫：圖形本身就是一種數值宣稱
      diagramCm: parseCm(hit.value),
    }
  }

  return null
}

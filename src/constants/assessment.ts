/**
 * 三層信任架構的型別與顯示樣式。
 *
 * 對應企劃書：
 * - 1.3 節：三層信任架構（AI 初判 → 飯店確認 → 顧客端信任分級呈現）
 * - 3.2.1 節：`assessments.source` 是整個系統誠信度的關鍵欄位。任何顯示給
 *   顧客的數值，前端都必須依此欄位選擇對應的視覺樣式，**不可省略**。
 * - 4.2 節：本檔的 SOURCE_DISPLAY_STYLE 是全站共用的單一來源，
 *   元件內不得各自寫死 source 判斷邏輯。
 *
 * 這個檔案刻意不 import 任何東西 —— `copy.ts` 與 `data/hotels.ts` 都會用到，
 * 放在 copy.ts 會造成 data/hotels.ts ↔ constants/copy.ts 的循環相依。
 */

/* ------------------------------------------------------------------ *
 * 資料來源（三層信任）
 * ------------------------------------------------------------------ */

/** 對應資料庫 assessments.source 的 CHECK 約束 */
export const ASSESSMENT_SOURCES = [
  'hotel_confirmed',
  'ai_detected',
  'unverified',
] as const
export type AssessmentSource = (typeof ASSESSMENT_SOURCES)[number]

/** 對應資料庫 assessments.status 的 CHECK 約束 */
export const ASSESSMENT_STATUSES = [
  'pass',
  'attention',
  'pending_review',
] as const
export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number]

/**
 * 線型編碼：實心／虛線／淡化。
 * 這是「三重編碼」的其中一重，另外兩重是明度與圖示 —— 三者都不依賴色相，
 * 因此灰階列印或色盲使用者仍可分辨（見 README「視覺語言」）。
 */
export type SourceIcon = 'solid' | 'dashed' | 'faded'

interface SourceStyle {
  /** 線型編碼 */
  icon: SourceIcon
  /** 顧客端顯示文字 */
  label: string
  /** 補充說明，供 title / aria-label 使用 */
  hint: string
  /** 容器樣式（邊框線型 + 底色明度） */
  container: string
  /** 數值文字樣式（明度編碼） */
  value: string
  /** 標籤徽章樣式 */
  badge: string
}

/**
 * 企劃書 1.3 節的顧客端三種標示狀態。
 *
 * 刻意不使用色相區分（不用紅／黃／綠）。README 明確要求「判定結果不靠顏色
 * 區分」，改用明度／圖示／線型三重編碼 —— 對色盲使用者而言這本來就更可用，
 * 在無障礙產品上尤其該保留。
 */
export const SOURCE_DISPLAY_STYLE: Record<AssessmentSource, SourceStyle> = {
  hotel_confirmed: {
    icon: 'solid',
    label: '飯店已確認',
    hint: '此數值由飯店確認或現場實測，可信度最高',
    container: 'border border-ink-900/20 bg-white/70',
    value: 'text-ink-900', // 白底 12.65
    badge: 'border border-ink-900/25 bg-ink-900/8 text-ink-900',
  },
  ai_detected: {
    icon: 'dashed',
    label: '系統初步偵測，建議洽詢',
    hint: '系統自照片初步偵測，數值僅供趨勢參考，入住前建議向飯店確認',
    container: 'border border-dashed border-ink-900/30 bg-white/55',
    value: 'text-ink-700', // 白底 10.21
    badge: 'border border-dashed border-ink-900/30 bg-white/60 text-ink-700',
  },
  unverified: {
    icon: 'faded',
    label: '尚無資訊',
    hint: '尚未取得此項資訊。此處不作推測，請直接洽詢飯店',
    /*
     * 原本用 Tailwind 的 neutral-400（#9ca3af）—— 白底只有 2.54，AA 不通過。
     * 「淡化」不等於「看不清」：這一層的弱化由線型與圖示承擔，文字本身
     * 仍必須可讀。改用 ink-500（白底 6.03），既通過 AA 又明顯淺於上兩層。
     */
    container: 'border border-ink-900/12 bg-white/40',
    value: 'text-ink-500', // 白底 6.03
    badge: 'border border-ink-900/15 bg-white/45 text-ink-500',
  },
}

/* ------------------------------------------------------------------ *
 * 判定狀態
 * ------------------------------------------------------------------ */

interface StatusStyle {
  label: string
  hint: string
  /**
   * 判定的圖示編碼（三重編碼的「圖示」那一重）。
   *
   * 原本 `✓` 與 `△` 直接寫在 `MainStage` 的兩張側掛數據卡裡，兩處各寫一次。
   * 集中到這裡的理由與 label／hint 相同：判定的呈現只能有一個來源，
   * 否則新增狀態時會漏改（企劃書 4.2 節、憲章原則 III）。
   *
   * `pending_review` 用破折號而非空字串——留白會讓人以為「還沒載完」，
   * 破折號明確表達「這一項沒有判定」。
   */
  glyph: string
}

/**
 * 三態判定。`pending_review` 對應「尚未有可判定的資料」，
 * 不可顯示為「不符合」—— 誠實表態，不硬猜（企劃書 1.3 節）。
 */
export const STATUS_DISPLAY: Record<AssessmentStatus, StatusStyle> = {
  pass: {
    label: '符合參考門檻',
    hint: '此數值符合目前採用的參考門檻值',
    glyph: '✓',
  },
  attention: {
    label: '建議留意',
    hint: '此數值未達目前採用的參考門檻值，建議入住前確認',
    glyph: '△',
  },
  pending_review: {
    label: '尚未判定',
    hint: '資料不足，尚無法對照參考門檻值',
    glyph: '—',
  },
}

/**
 * `unverified` 的數值不應存在 —— 沒有來源就沒有數值可顯示。
 * 供元件判斷是否要顯示數值本身，而不是只顯示標示。
 */
export function hasDisplayableValue(source: AssessmentSource): boolean {
  return source !== 'unverified'
}

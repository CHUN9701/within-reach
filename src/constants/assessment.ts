/**
 * 三層信任架構的型別與顯示樣式。
 *
 * ⚠️ 第二層已由「飯店確認」改為「平台審核」：
 *
 *   飯店提交(hotel_admin) ──→ 平台審核(reviewer) ──→ 顧客端呈現
 *     誰提供這個數字            平台是否背書           顯示可信度層級
 *
 * 理由：資料由飯店提供、也由飯店確認的話，可信度等於飯店官網，顧客沒有理由
 * 繞過平台；而轉換流程是把顧客導回官網直訂，平台唯一的附加價值就是獨立第三方
 * 查核過。詳見 db/migrations/migration_platform_review.sql 的檔頭。
 *
 * `source`（誰提供）與 `reviewStatus`（平台是否背書）是**兩個正交的事實**，
 * 所以用兩個視覺通道表達：線型／明度給來源，加疊徽章給審核。硬壓成單一
 * 四值 enum 會遺失出處 —— 平台審核通過的 92cm，原始來源仍然是飯店。
 *
 * 對應企劃書：
 * - 1.3 節：三層信任架構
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
  'hotel_submitted',
  'ai_detected',
  'unverified',
] as const
export type AssessmentSource = (typeof ASSESSMENT_SOURCES)[number]

/** 對應資料庫 assessments.status 的 CHECK 約束 */
export const ASSESSMENT_STATUSES = ['pass', 'attention', 'pending_review'] as const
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
  hotel_submitted: {
    icon: 'solid',
    label: '飯店提供',
    hint: '此數值由飯店提交。是否經平台查核請見審核標示',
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
}

/**
 * 三態判定。`pending_review` 對應「尚未有可判定的資料」，
 * 不可顯示為「不符合」—— 誠實表態，不硬猜（企劃書 1.3 節）。
 */
export const STATUS_DISPLAY: Record<AssessmentStatus, StatusStyle> = {
  pass: { label: '符合參考門檻', hint: '此數值符合目前採用的參考門檻值' },
  attention: { label: '建議留意', hint: '此數值未達目前採用的參考門檻值，建議入住前確認' },
  pending_review: { label: '尚未判定', hint: '資料不足，尚無法對照參考門檻值' },
}

/**
 * `unverified` 的數值不應存在 —— 沒有來源就沒有數值可顯示。
 * 供元件判斷是否要顯示數值本身，而不是只顯示標示。
 */
export function hasDisplayableValue(source: AssessmentSource): boolean {
  return source !== 'unverified'
}

/* ------------------------------------------------------------------ *
 * 平台審核狀態（第二層）
 * ------------------------------------------------------------------ */

/** 對應資料庫 assessments.review_status 的 CHECK 約束 */
export const REVIEW_STATUSES = ['pending', 'approved', 'rejected'] as const
export type ReviewStatus = (typeof REVIEW_STATUSES)[number]

interface ReviewStyle {
  label: string
  hint: string
  badge: string
  /**
   * 是否顯示數值本身。
   *
   * `rejected` 為 false —— 平台不該公開它自己退回的數字。顯示「審核未通過」
   * 但不顯示數值，比顯示一個被退回的值更誠實，也不會讓有疑義的資料透過我們的
   * 介面繼續流傳。
   */
  showValue: boolean
}

export const REVIEW_DISPLAY: Record<ReviewStatus, ReviewStyle> = {
  approved: {
    label: '平台已審核',
    hint: '平台已依證據查核此數值。所需證據等級因項目而異（坡度與公分級落差須儀器實測）',
    badge: 'border border-brand-700/35 bg-brand-700/10 text-brand-700',
    showValue: true,
  },
  pending: {
    /*
     * 刻意顯示而不是留白。「飯店已提交、平台尚未查核」是這個平台最常見的狀態；
     * 不標示的話顧客會把它讀成已經查過 —— 那正是平台獨立性要換取的信任。
     */
    label: '尚待平台審核',
    hint: '此數值由飯店提交，平台尚未查核。入住前建議直接洽詢飯店',
    badge: 'border border-dashed border-ink-900/25 bg-white/50 text-ink-600',
    showValue: true,
  },
  rejected: {
    label: '審核未通過',
    hint: '平台查核後認為證據不足或數值有疑義，已退回飯店補件。此處不顯示數值',
    badge: 'border border-ink-900/20 bg-ink-900/5 text-ink-700',
    showValue: false,
  },
}

/* ------------------------------------------------------------------ *
 * 標準的性質（法規強制 / 設計建議 / 平台參考）
 * ------------------------------------------------------------------ */

/** 對應資料庫 regulation_standards.standard_kind */
export const STANDARD_KINDS = [
  'legal_mandatory',
  'design_guideline',
  'platform_reference',
] as const
export type StandardKind = (typeof STANDARD_KINDS)[number]

/**
 * 三種性質的文案。
 *
 * ⚠️ 全部都用「參考值」語氣，**不寫「符合法規」**。
 *
 * 無障礙設施規範的符合性由主管建築機關在建照／使照階段認定；平台若對外宣告
 * 符合或不符合法規，是在扮演主管機關的角色，也與企劃書 1.1 節「不對外宣稱
 * 提供認證」矛盾。而且法規符合 ≠ 使用者用得到：符合規範的 80cm 門，對較寬的
 * 電動輪椅仍然過不去。
 *
 * 資料庫目前 46 項全部 `verified_by_legal = false`（來源是團隊自行彙整的百科，
 * 不是法規原文），核對完成之前更不該出現法規口吻。
 */
export const STANDARD_KIND_DISPLAY: Record<
  StandardKind,
  { label: string; hint: string }
> = {
  legal_mandatory: {
    label: '法規參考項',
    hint: '此項目在無障礙設施規範中有明文。平台提供實測數值與規範參考值的對照，不代表主管機關的合格認定',
  },
  design_guideline: {
    label: '通用設計建議',
    hint: '此項目非法規強制。未達參考值不代表違法，只表示使用上較不友善',
  },
  platform_reference: {
    label: '平台參考值',
    hint: '法規與通用設計均無明文，此參考值由平台整理，僅供比較',
  },
}

/**
 * API 呼叫層。
 *
 * 這一層存在的唯一理由是「資料庫的形狀」與「前端元件想要的形狀」不一樣。
 * 所有格式轉換都集中在這裡，元件不該知道資料庫長什麼樣。
 *
 * 四個必須處理的落差（見 docs/PHASE1_開發順序.md Stage 4）：
 *
 *   1. 座標   資料庫 x_coord/y_coord 註解寫 0~1，前端用 0–100 百分比
 *   2. 空間類型 資料庫是英文 enum，前端顯示中文
 *   3. 數值   資料庫存 NUMERIC + unit 兩欄，前端要 "82cm" 這種字串
 *   4. 熱點結構 資料庫 1 hotspot = 1 feature_type，前端 1 hotspot 含多筆 metrics
 *
 * 第 4 項是結構性的：一個前端熱點會對到**多筆**資料庫列，需要 group by。
 */

import type { SpaceType } from '../constants/copy'
import {
  ASSESSMENT_SOURCES,
  ASSESSMENT_STATUSES,
  hasDisplayableValue,
  type AssessmentSource,
  type AssessmentStatus,
} from '../constants/assessment'
import type { Hotel, Hotspot, Metric, SpacePhoto } from '../data/hotels'

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001'

/* ------------------------------------------------------------------ *
 * API 回傳的原始形狀（資料庫視角）
 * ------------------------------------------------------------------ */

interface ApiHotel {
  id: string
  name: string
  address: string
  lat: number | null
  lng: number | null
}

interface ApiHotspot {
  id: string
  photo_id: string
  feature_type: string
  x_coord: number | null
  y_coord: number | null
  ai_detected: boolean
}

interface ApiPhoto {
  id: string
  space_type: string
  storage_path: string
  captured_at: string | null
  hotspots: ApiHotspot[]
}

interface ApiHotelDetail extends ApiHotel {
  photos: ApiPhoto[]
}

/**
 * 欄位順序刻意對齊 api/src/routes/hotels.ts 的 SELECT，方便逐項比對。
 * tier_* 四個來自 `LEFT JOIN regulation_standard_tiers`——沒有對應級距時
 * 整組都是 null，這個「全有或全無」是判讀的依據，見 MetricRegulation.tierId。
 */
interface ApiAssessment {
  id: string
  hotspot_id: string
  /**
   * ⚠️ 刻意宣告為 `string` 而不是 `AssessmentSource` / `AssessmentStatus`。
   *
   * 這兩個欄位的合法值由**資料庫的 CHECK 約束**決定，不是由前端決定。
   * 宣告成聯集型別等於向 TypeScript 保證「後端只會送這幾個值」——那是一句
   * 前端無法兌現的保證，而它換來的不是安全，是把執行期的未知值偽裝成
   * 已知值、一路帶進查表，直到 `SOURCE_DISPLAY_STYLE[source]` 取出 undefined
   * 才炸開（`source` 改名造成顧客端白畫面就是這樣來的）。
   *
   * 邊界處收窄一次，之後才敢當成聯集用。見 toStatus / toSource。
   */
  source: string
  status: string
  confirmed_value: string | number | null
  /**
   * ⚠️ **本機實測（2026-08-05）：這個欄位不在回應裡。**
   *
   * 契約與 SELECT 都曾列出它，但實際打 `/api/hotels/:id/assessments` 回來的
   * JSON 沒有這個 key。宣告為選擇性以如實反映——宣告成必填等於對 TypeScript
   * 謊稱它必然存在，而 TS 攔不到執行期缺欄位。
   *
   * 這對憲章反而是好事：法規門檻值根本沒有進到瀏覽器，
   * `verified_by_legal` 全 FALSE 期間不可能被顯示出去（FR-007）。
   * 若日後補回這個欄位，顯示層仍 MUST NOT 把數字印給顧客。
   */
  regulation_threshold?: string | number | null
  score_percent: string | number | null
  /**
   * ⚠️ 實測回傳的是**字串** `"3"`，不是數字。pg 的 NUMERIC／BIGINT 都以字串
   * 回傳以避免精度損失，這個欄位也走同一條路。原本宣告成 `number | null`
   * 並直接原樣傳給 `tierId`，型別是騙人的，顯示層做 `=== 3` 之類的比較會
   * 全部落空。改為與其他數值欄位一致，統一經 toNumber 收斂。
   */
  regulation_tier_id: string | number | null
  notes: string | null
  updated_at: string | null
  feature_type: string
  x_coord: number | null
  y_coord: number | null
  photo_id: string
  space_type: string
  tier_label: string | null
  tier_description: string | null
  tier_min_percent: string | number | null
  tier_max_percent: string | number | null
  /**
   * 平台審核三欄（contracts/customer-api.md，後端由 T011 補上）。
   *
   * ⚠️ 契約寫「`review_status` 一定存在」，這裡仍宣告為選擇性。兩者不衝突：
   * 契約描述的是 T011 上線**之後**的形狀，而前端會先上線。在那段期間欄位
   * 根本不會出現在回應裡，宣告成必填等於對 TypeScript 謊稱它必然存在。
   *
   * 型別同樣刻意用 `string` 而非聯集，理由見上方 source / status 的註解——
   * 合法值由資料庫的 CHECK 決定，收窄只在 toReview 一處做。
   */
  review_status?: string | null
  reviewed_at?: string | null
  review_scope_version?: string | null
}

/**
 * 一筆評估的法規判定脈絡。
 *
 * API 一直都有回這些欄位，但轉換層原本只取 name/value/status/source 四個，
 * 其餘在這一層被丟掉——資料庫有、API 有、瀏覽器也收到了，只是沒送到元件。
 * 這是級距 UI 與「法規門檻＋備註」兩項顯示所需的全部資料。
 *
 * 數值一律保留原始數字、不在這裡組字串：帶單位的顯示字串由顯示層決定
 * （同 Metric.value 的註記）。缺值一律是 null，不用 0 頂替——
 * 0 在這裡是合法的量測值，拿它當「沒有」會讓兩種狀態無法分辨。
 */
export interface MetricRegulation {
  /** 法規門檻原始值。單位同 FEATURE_META[featureType].unit */
  threshold: number | null
  /** 實測值相對門檻的百分比 */
  scorePercent: number | null
  /**
   * 級距 ID。**null 代表尚未評分**，此時 tierLabel 等四個欄位同樣是 null。
   *
   * 顯示層必須把 null 呈現為「尚未評分」，不可退回「不符合」——
   * 「還沒評」與「評過但沒過」是兩件事，混為一談會變成對飯店的不實指控。
   */
  tierId: number | null
  tierLabel: string | null
  tierDescription: string | null
  tierMinPercent: number | null
  tierMaxPercent: number | null
  /** 評估備註，人工填寫 */
  notes: string | null
  /** 最後更新時間（ISO 字串），供顯示「資料何時更新」 */
  updatedAt: string | null
}

/**
 * 平台審核狀態。**只有兩種值，沒有 `rejected`**（contracts/customer-api.md）。
 *
 * 退回是飯店端才看得到的事（T023／T028），顧客端沒有這個狀態——退回中的資料
 * 對顧客而言就只是「平台尚未查核」，不該讓顧客看見一筆資料曾被打回。
 *
 * ⚠️ 給 T014 的 `REVIEW_DISPLAY`（`src/constants/assessment.ts`，M 的領域）：
 * 請 import 這個型別與 `constants/copy.ts` 的 `REVIEW` 字串，不要另寫一份。
 * 定義複製出去就會各自漂移，FR-022 的把關等於失效。
 */
export type ReviewStatus = 'unreviewed' | 'reviewed'

const REVIEW_STATUSES = ['unreviewed', 'reviewed'] as const

/**
 * 一筆評估的平台審核脈絡。
 *
 * ⚠️ **這是與 `source` 完全獨立的第二個維度**（contracts/customer-api.md
 * 硬規則 1）。「飯店已確認＋尚未查核」與「飯店已確認＋已查核」都是正常狀態，
 * 兩者都要能呈現。所以刻意做成獨立欄位，而不是塞進 `source` 或 `status`——
 * 一旦在資料層合併，顯示層就再也拆不開，顧客會把兩個維度讀成一個四級評等。
 *
 * 未審核 **MUST NOT** 被呈現為資料有問題（FR-022）。它只表示平台還沒查核，
 * 該筆資料的來源分級與可信度完全不因此改變。措辭見 `constants/copy.ts`
 * 的 `REVIEW`。
 */
export interface MetricReview {
  status: ReviewStatus
  /** 審核完成時間（ISO 字串）。`status` 為 `unreviewed` 時必為 null */
  reviewedAt: string | null
  /**
   * 審核當下所依據的範圍版本，供 `fetchReviewScope` 取回 items／excludes。
   * `status` 為 `unreviewed` 時必為 null；為 `reviewed` 時必不為 null。
   */
  scopeVersion: string | null
}

/**
 * Metric 加上法規判定脈絡。
 *
 * 為什麼不直接把這些欄位加進 `Metric`：`Metric` 定義在 src/data/hotels.ts，
 * 屬於 M 的領域，跨領域改動需要先協調（已回報 W1 待裁決）。
 *
 * `EnrichedMetric` 可直接指派給 `Metric`（結構型別），所以現在就能讓資料
 * 完整流到元件、不再於轉換層被丟棄。M 要消費時只需在 `Metric` 加一行
 * `regulation?: MetricRegulation`（自本檔匯入），這裡的邏輯不必動。
 */
export interface EnrichedMetric extends Metric {
  regulation: MetricRegulation
  review: MetricReview
}

/* ------------------------------------------------------------------ *
 * 落差 2：空間類型 mapping
 * ------------------------------------------------------------------ */

/**
 * 資料庫的 space_type CHECK 有六個值，但前端的 SpaceType 只有四種中文。
 * `ramp` 與 `other` 沒有對應的中文分類，暫時歸到「走道」——
 * TODO 這是權宜作法。正確解是擴充前端的 SPACE_TYPES 加入「坡道」與「其他」，
 * 但那會影響 PHOTO_POOL 的圖片分池，屬於獨立的一項改動。
 */
export const SPACE_TYPE_ZH: Record<string, SpaceType> = {
  entrance: '玄關',
  corridor: '走道',
  bedroom: '臥室',
  bathroom: '浴室',
  ramp: '走道',
  other: '走道',
}

/** 反向 mapping，供飯店後台上傳照片時把中文轉回英文 */
export const SPACE_TYPE_EN: Record<SpaceType, string> = {
  玄關: 'entrance',
  走道: 'corridor',
  臥室: 'bedroom',
  浴室: 'bathroom',
}

/* ------------------------------------------------------------------ *
 * 落差 3：數值格式化
 * ------------------------------------------------------------------ */

/** 特徵類型 → 中文顯示名稱與單位 */
const FEATURE_META: Record<string, { label: string; unit: string }> = {
  door_width: { label: '門淨寬', unit: 'cm' },
  threshold_height: { label: '門檻高度', unit: 'cm' },
  turning_radius: { label: '迴轉半徑', unit: 'cm' },
  handrail_height: { label: '扶手高度', unit: 'cm' },
  ramp_slope: { label: '坡道坡度', unit: '' },
  accessibility_friendliness_score: { label: '整體可及性評分', unit: '%' },
}

/**
 * pg 的 NUMERIC 會以字串回傳（避免 JS 浮點數精度損失），所以這裡要處理
 * string 與 number 兩種輸入。
 */
function toNumber(value: string | number | null): number | null {
  if (value === null) return null
  const n = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(n) ? n : null
}

/**
 * 組成顯示字串。單位在資料層與數值分開存，格式化只在這裡做——
 * 資料層不持有帶單位的字串（見 data/hotels.ts 的 Metric.value 註解）。
 */
function formatValue(
  featureType: string,
  value: string | number | null,
): string | undefined {
  const n = toNumber(value)
  if (n === null) return undefined

  const meta = FEATURE_META[featureType]
  // 坡度是比值，顯示成 1/N 比小數好懂
  if (featureType === 'ramp_slope' && n > 0) {
    return `1/${Math.round(1 / n)}`
  }
  const rounded = Math.round(n * 10) / 10
  return `${rounded}${meta?.unit ?? ''}`
}

/* ------------------------------------------------------------------ *
 * 落差 5：後端的合法值集合會比前端認得的更大
 * ------------------------------------------------------------------ */

/**
 * 判定狀態收窄。**未認得的值一律當成 `pending_review`（尚未判定），
 * 並照常呈現該項目——不得整筆隱藏。**
 * （contracts/customer-api.md「status 的第四種值」，T013）
 *
 * 這條規則的用途是「舊前端遇到新後端」。第四態 `beyond_reference`
 * （超出參考範圍）上線時，尚未更新的前端就是靠這裡不炸掉：該項目仍然
 * 出現在畫面上，只是暫時標成「尚未判定」，而不是整筆消失。
 *
 * 為什麼降級成「尚未判定」而不是猜一個較接近的狀態：猜錯的方向只有兩種，
 * 一種讓不合規的項目看起來沒事，一種讓合規的項目被指為有問題，兩種都比
 * 誠實說「還沒判定」更糟（憲章原則 V）。
 *
 * ⚠️ 資料整筆消失是最壞的失敗模式：畫面看起來完好，沒有任何錯誤提示，
 * 顧客不會知道有一項無障礙資訊沒被顯示出來。寧可標示不精確，不可靜默丟失。
 */
function toStatus(raw: string): AssessmentStatus {
  return (ASSESSMENT_STATUSES as readonly string[]).includes(raw)
    ? (raw as AssessmentStatus)
    : 'pending_review'
}

/**
 * 資料來源收窄。未認得的值降級為 `unverified`（尚無資訊）。
 *
 * 契約只明文規定了 `status` 的降級規則，但 `source` 的風險更高：它是
 * SOURCE_DISPLAY_STYLE 的查表鍵，未認得的值會取出 undefined，接著在存取
 * `.label` 時整頁白畫面——這是已經發生過的事故，不是假設。
 *
 * 降級到 `unverified` 同時也是安全的方向：該層級本來就 MUST NOT 顯示數值
 * （憲章原則 V），所以來源不明時不會有任何數值被當成可信資料呈現。
 * 反過來若降級到 `hotel_confirmed`，等於替一筆來路不明的資料背書。
 */
function toSource(raw: string): AssessmentSource {
  return (ASSESSMENT_SOURCES as readonly string[]).includes(raw)
    ? (raw as AssessmentSource)
    : 'unverified'
}

/**
 * 審核狀態收窄。**未認得的值、欄位缺席、null，一律當成 `unreviewed`。**
 *
 * 降級方向不是任選的，這個方向只錯得起一次：
 * `reviewed` 是平台**自己**做出的主動宣稱（「我們查核過這筆了」）。把一個
 * 我們無法確認的值當成 `reviewed`，等於平台替一筆未必查過的資料背書；反過來
 * 把已查核的誤標成未查核，代價是 FR-022 保證的那個「零代價」——未審核不暗示
 * 資料有問題、不改變來源可信度。**只有一邊會造成不實宣稱，所以只能往那邊倒。**
 *
 * 欄位缺席同樣走這條路：T011 上線前回應裡根本沒有這三欄，此時全站顯示
 * 「平台尚未查核」是**如實**的——那時確實一筆都還沒查核過。
 *
 * ## 兩個一致性修正
 *
 * 契約規定 `unreviewed` 時 `reviewed_at` 與 `review_scope_version` 必為 null、
 * `reviewed` 時 scope version 必不為 null。後端若違反，這裡不原樣傳下去：
 *
 * 1. `unreviewed` 卻帶著 `reviewed_at` → 丟棄時間。否則畫面會同時出現
 *    「平台尚未查核」與「已於 8/4 查核」，兩句話互相打臉。
 * 2. `reviewed` 卻沒有 scope version → **整筆降級為 `unreviewed`**。
 *    這一條看起來嚴厲，但正是 FR-021 的要求：只告知「已審核」而說不出查核
 *    範圍，本身即違反 FR-017。沒有版本號就取不到 items／excludes，審核標示
 *    就展不開（硬規則 3），那個標示只剩下一句無法追問的權威宣稱——
 *    寧可不宣稱。
 *
 * 兩者都是靜默修正，不丟錯：顧客端不該因為後端的欄位不一致而少看到一筆
 * 無障礙資訊（同 toStatus 的理由）。
 */
function toReview(a: ApiAssessment): MetricReview {
  const raw = a.review_status ?? ''
  const known = (REVIEW_STATUSES as readonly string[]).includes(raw)
  const scopeVersion = a.review_scope_version ?? null

  if (!known || raw === 'unreviewed' || scopeVersion === null) {
    return { status: 'unreviewed', reviewedAt: null, scopeVersion: null }
  }
  return { status: 'reviewed', reviewedAt: a.reviewed_at ?? null, scopeVersion }
}

/**
 * 沒有任何評估項目的熱點所用的空判定——每一格都是 null，即「尚未評分」。
 * 不寫成 0，理由見 MetricRegulation 的註解。
 */
const EMPTY_REGULATION: MetricRegulation = {
  threshold: null,
  scorePercent: null,
  tierId: null,
  tierLabel: null,
  tierDescription: null,
  tierMinPercent: null,
  tierMaxPercent: null,
  notes: null,
  updatedAt: null,
}

/**
 * 沒有評估項目的熱點所用的空審核脈絡。
 *
 * 「平台尚未查核」在這裡是精確的：連要查核的資料都還不存在。
 * 不寫成 `reviewed`、也不留白讓顯示層自行猜測。
 */
const EMPTY_REVIEW: MetricReview = {
  status: 'unreviewed',
  reviewedAt: null,
  scopeVersion: null,
}

/**
 * 抽出法規判定脈絡。
 *
 * 刻意不做「tier_id 有值就一定有 label」之類的推補：LEFT JOIN 沒中時整組
 * 都是 null，原樣傳下去讓顯示層依 tierId 判斷「尚未評分」。在這裡補預設值
 * 會把「沒評過」偽裝成評過。
 */
function toRegulation(a: ApiAssessment): MetricRegulation {
  return {
    // 目前 API 不回這個欄位（見 ApiAssessment 的註解），恆為 null
    threshold: toNumber(a.regulation_threshold ?? null),
    scorePercent: toNumber(a.score_percent),
    tierId: toNumber(a.regulation_tier_id),
    tierLabel: a.tier_label,
    tierDescription: a.tier_description,
    tierMinPercent: toNumber(a.tier_min_percent),
    tierMaxPercent: toNumber(a.tier_max_percent),
    notes: a.notes,
    updatedAt: a.updated_at,
  }
}

/* ------------------------------------------------------------------ *
 * 落差 1 + 4：座標與熱點聚合
 * ------------------------------------------------------------------ */

/**
 * 座標正規化。
 *
 * 資料庫欄位註解寫 0~1，但 db/local/seed_dev.sql 實際存的是 0–100
 * （Stage 0 決策 #3：以前端既有的百分比為準）。為了同時容忍兩種資料，
 * 這裡以「數值是否 ≤ 1」判斷並統一轉成 0–100。
 *
 * TODO 這個雙重容忍是過渡措施。應該把資料庫欄位註解改成 0–100 並加上
 * CHECK (x_coord BETWEEN 0 AND 100)，讓格式在資料層就唯一。
 */
function normalizeCoord(value: number | null): number {
  if (value === null) return 50
  return value <= 1 ? value * 100 : value
}

/* ------------------------------------------------------------------ *
 * 錯誤處理
 * ------------------------------------------------------------------ */

export class ApiClientError extends Error {
  status: number

  /** status 為 0 代表連線層失敗（API 沒啟動、CORS 被擋），而非 HTTP 錯誤 */
  constructor(status: number, message: string, options?: ErrorOptions) {
    super(message, options)
    this.name = 'ApiClientError'
    this.status = status
  }
}

async function get<T>(path: string): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`)
  } catch (cause) {
    // fetch 只在網路層失敗時 reject。API 沒啟動、CORS 被擋都會走到這裡，
    // 訊息要說得夠具體，否則很難分辨是哪一種
    throw new ApiClientError(
      0,
      `無法連線到 API（${BASE_URL}）。請確認 API 已啟動，且 CORS 允許此來源。`,
      { cause },
    )
  }

  if (!res.ok) {
    let detail = ''
    try {
      detail = ((await res.json()) as { error?: string }).error ?? ''
    } catch {
      // 回應不是 JSON，忽略
    }
    throw new ApiClientError(res.status, detail || `API 回應 ${res.status}`)
  }
  return (await res.json()) as T
}

/* ------------------------------------------------------------------ *
 * 對外的取用函式
 * ------------------------------------------------------------------ */

/**
 * 平台查核範圍。對應 `GET /api/review-scopes/:version`（T012）。
 *
 * `items` 與 `excludes` **MUST 一併顯示**——只列出查核了什麼，顧客會自行把
 * 範圍推論得比實際更廣。FR-021 明訂僅告知「已審核」而不說明範圍即視為違反
 * FR-017，所以 `excludes` 不是補充說明，是這個端點存在的一半理由。
 */
export interface ReviewScope {
  version: string
  effectiveFrom: string | null
  items: string[]
  excludes: string[]
}

interface ApiReviewScope {
  version: string
  effective_from: string | null
  items: string[] | null
  excludes: string[] | null
}

/**
 * 取得某個版本的查核範圍。版本號來自 `MetricReview.scopeVersion`。
 *
 * ⚠️ **`excludes` 為空時整筆視為不可用並丟錯，不回傳只有 `items` 的物件。**
 * 顯示層拿到一個缺了排除項的範圍說明，畫面看起來是完整的，但傳達的訊息
 * 比事實寬——那正是 FR-021 要擋的。缺了就不要展示，寧可讓標示展不開。
 * 這與 toStatus／toSource「寧可標示不精確也不靜默丟失」不衝突：那裡丟失的是
 * 顧客該看到的資訊，這裡丟失的是**平台的自我宣稱**，兩者該倒向的方向相反。
 *
 * 丟出的 `ApiClientError.status` 為 502：回應本身是 200，但內容不符契約，
 * 屬於上游問題而非本次請求的問題（0 保留給連線層，見 ApiClientError）。
 *
 * ⚠️ 這個函式在 tasks.md 裡沒有對應任務——T012 是後端、T016 是呈現，
 * 中間這段取用沒人認領。已回報 W1 補進 T013 的敘述。
 */
export async function fetchReviewScope(version: string): Promise<ReviewScope> {
  const raw = await get<ApiReviewScope>(
    `/api/review-scopes/${encodeURIComponent(version)}`,
  )
  const items = raw.items ?? []
  const excludes = raw.excludes ?? []

  if (excludes.length === 0) {
    throw new ApiClientError(
      502,
      `查核範圍 ${version} 缺少 excludes，不足以完整說明查核範圍，已略過不顯示。`,
    )
  }
  return {
    version: raw.version,
    effectiveFrom: raw.effective_from ?? null,
    items,
    excludes,
  }
}

/**
 * 台灣本島的經緯度範圍，用於投影到 `CityMap` 的畫布座標。
 *
 * 這是示意圖用的線性投影，不是製圖等級的座標轉換——`CityMap` 畫的是輪廓
 * 示意，不是可量測的地圖。精確投影（如 TWD97）在這個用途上是過度工程。
 */
const TAIWAN_BOUNDS = {
  latMax: 25.3,
  latMin: 21.9,
  lngMin: 120.0,
  lngMax: 122.0,
} as const

/**
 * 把經緯度投影成 `CityMap` 的畫布座標（`viewBox="0 0 100 100"`）。
 *
 * ⚠️ 這與被移除的 `mapPoint: { x: 50, y: 50 }` **性質完全不同**。
 *
 * 那一個是憑空的假值——所有飯店疊在畫面正中央，看起來像地圖壞了。
 * 這一個是**真實經緯度的投影**：`hotels` 表確實有 lat / lng，API 也確實
 * 回傳，只是形狀不是前端要的。轉換真資料的形狀是轉換層的職責；
 * 憑空生一個值不是。
 *
 * 缺座標時回 `undefined`，`HotelSidebar` 會直接不畫那個點——
 * 那是刻意的，退回中心點會讓「資料缺席」看起來像「地圖故障」。
 *
 * y 軸反轉：緯度越大越北，而畫布 y 越大越下。
 */
export function projectToMapPoint(
  lat: number | null,
  lng: number | null,
): { x: number; y: number } | undefined {
  if (lat === null || lng === null) return undefined
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined

  const { latMax, latMin, lngMin, lngMax } = TAIWAN_BOUNDS
  const x = ((lng - lngMin) / (lngMax - lngMin)) * 100
  const y = ((latMax - lat) / (latMax - latMin)) * 100

  // 超出範圍就不畫，而不是夾到邊界——夾到邊界會讓離島或錯誤座標
  // 貼在畫面邊緣，看起來像一個真的地點
  if (x < 0 || x > 100 || y < 0 || y > 100) return undefined

  return { x, y }
}

export async function fetchHotelList(): Promise<ApiHotel[]> {
  const { hotels } = await get<{ hotels: ApiHotel[] }>('/api/hotels')
  return hotels
}

/**
 * 取得單間飯店並轉換為前端的 Hotel 形狀。
 *
 * 需要兩個請求：詳情（照片與熱點）與評估項目。刻意不合併成一個端點——
 * 評估項目的更新頻率遠高於照片，分開後之後可以獨立快取。
 */
export async function fetchHotel(id: string): Promise<Hotel> {
  const [detail, assessmentsRes] = await Promise.all([
    get<ApiHotelDetail>(`/api/hotels/${id}`),
    get<{ assessments: ApiAssessment[] }>(`/api/hotels/${id}/assessments`),
  ])

  // 落差 4：以 hotspot_id 聚合，一個熱點的多筆評估變成 metrics 陣列
  const byHotspot = new Map<string, ApiAssessment[]>()
  for (const a of assessmentsRes.assessments) {
    const list = byHotspot.get(a.hotspot_id)
    if (list) list.push(a)
    else byHotspot.set(a.hotspot_id, [a])
  }

  const photos: SpacePhoto[] = detail.photos.map((p) => {
    const hotspots: Hotspot[] = p.hotspots.map((hs) => {
      const assessments = byHotspot.get(hs.id) ?? []
      const metrics: EnrichedMetric[] = assessments.map((a) => {
        const source = toSource(a.source)
        return {
          name: FEATURE_META[a.feature_type]?.label ?? a.feature_type,
          /*
           * 憲章原則 V：source 為 unverified 時 MUST NOT 顯示數值，
           * Metric.value 的註解也載明此時必為 undefined。
           *
           * 這一步在降級之後才顯得必要：未認得的來源會落到 unverified，
           * 若仍照樣帶上數值，一筆來路不明的數字就會頂著「尚無資訊」的
           * 樣式照常顯示——那正好是原則 II 要擋的「估算值當事實」。
           */
          value: hasDisplayableValue(source)
            ? formatValue(a.feature_type, a.confirmed_value)
            : undefined,
          status: toStatus(a.status),
          source,
          regulation: toRegulation(a),
          review: toReview(a),
        }
      })

      // 沒有評估項目的熱點仍要顯示，標為尚無資訊而不是直接消失——
      // 誠實表態，不硬猜（企劃書 1.3 節）
      const placeholder: EnrichedMetric[] = [
        {
          name: FEATURE_META[hs.feature_type]?.label ?? hs.feature_type,
          status: 'pending_review',
          source: 'unverified',
          regulation: EMPTY_REGULATION,
          review: EMPTY_REVIEW,
        },
      ]

      return {
        id: hs.id,
        x: normalizeCoord(hs.x_coord),
        y: normalizeCoord(hs.y_coord),
        label: FEATURE_META[hs.feature_type]?.label ?? hs.feature_type,
        // 先存進具名變數再指派：EnrichedMetric[] 可指派給 Metric[]，
        // 但若直接寫成物件字面值，regulation 會觸發 TS 的多餘屬性檢查
        metrics: metrics.length > 0 ? metrics : placeholder,
      }
    })

    return {
      id: p.id,
      // TODO storage_path 需要轉成可存取的 URL。等 Supabase Storage 設定好
      // 之後改為簽章網址；目前本機沒有實際檔案，先用佔位圖避免破圖
      url: `https://images.unsplash.com/photo-1621293954908-907159247fc8?auto=format&fit=crop&w=1600&q=80`,
      spaceType: SPACE_TYPE_ZH[p.space_type] ?? '走道',
      caption: SPACE_TYPE_ZH[p.space_type] ?? p.space_type,
      hotspots,
    }
  })

  return {
    id: detail.id,
    name: detail.name,
    address: detail.address,
    photos,
    /*
     * ⚠️ `HotelCommerce` 的欄位一個都不提供 —— 這是刻意的，不是漏寫。
     *
     * 這裡原本給了 11 個「合理預設值」：price: 0、rating: 0、
     * priceLevel: '$$'、roomName: '無障礙友善房'、mapPoint: { x: 50, y: 50 }
     * 等等。`hotels` 表只有 8 個欄位，這些商業資料資料庫根本沒有。
     *
     * 代價是實測出來的：API 模式的畫面上「NT$ 0」出現三次、飯店名稱旁邊
     * 掛著「0.0」。顧客會讀成這間飯店免費、評分零分——**看起來像事實的
     * 假值**，正是憲章原則 V 要擋的東西。
     *
     * M 的型別拆分（PR #44）已把商業欄位改為選填，元件也都改成
     * `hotel.price === undefined` 就不渲染那一塊。但守衛判斷的是 undefined，
     * 而這一層送的是 0 與空字串，**守衛永遠不會觸發**——型別放寬了，謊卻
     * 還在資料裡。缺值必須真的缺，元件的誠實處理才有機會執行。
     *
     * 唯一保留的是 region：它由 address 前三字推導，不是憑空捏造的商業資料。
     *
     * 這些欄位要真的有值，得先擴充 schema（API_CONTRACT 待決事項第 5 項）。
     * 在那之前不提供，就是最誠實的狀態。
     */
    region: detail.address.slice(0, 3),
    mapPoint: projectToMapPoint(detail.lat, detail.lng),
  }
}

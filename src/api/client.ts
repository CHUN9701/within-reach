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
import type {
  AssessmentSource,
  AssessmentStatus,
} from '../constants/assessment'
import type { Hotel, Hotspot, Metric, SpacePhoto } from '../data/hotels'

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001'

/**
 * 照片佔位圖。storage_path 目前沒有可存取的 URL（等 Supabase Storage 設定好
 * 之後改為簽章網址），列表封面與詳情照片共用同一張，避免破圖。
 */
const PLACEHOLDER_PHOTO_URL =
  'https://images.unsplash.com/photo-1621293954908-907159247fc8?auto=format&fit=crop&w=1600&q=80'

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

/**
 * `/api/hotels` 的列表列。除基本欄位外帶回卡片實際要顯示的三項。
 * 兩個 count 是 PostgreSQL 的 bigint，pg 驅動一律回字串（避免超過
 * Number.MAX_SAFE_INTEGER 時靜默失真），所以這裡型別寫 string。
 */
interface ApiHotelListRow extends ApiHotel {
  created_at: string | null
  cover_path: string | null
  space_count: string
  confirmed_spaces: string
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
  created_at: string | null
  photos: ApiPhoto[]
}

interface ApiAssessment {
  id: string
  hotspot_id: string
  source: AssessmentSource
  status: AssessmentStatus
  confirmed_value: string | number | null
  regulation_threshold: string | number | null
  score_percent: string | number | null
  regulation_tier_id: number | null
  notes: string | null
  feature_type: string
  x_coord: number | null
  y_coord: number | null
  photo_id: string
  space_type: string
  tier_label: string | null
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
const SPACE_TYPE_ZH: Record<string, SpaceType> = {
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

/**
 * 經緯度 → 右欄地圖的百分比座標。
 *
 * CityMap 畫的是程序生成的抽象路網，不是真實地圖，所以這裡只需要一個
 * 「相對位置合理」的投影：以台灣本島的外接框換算，讓北部的飯店落在上方、
 * 南部在下方。原本的做法是所有飯店一律 (50, 50)，十間會疊成一個點。
 *
 * 邊界留 8% 邊距，免得最北／最南的點貼在畫布邊緣被裁掉。
 */
const TAIWAN_BOUNDS = { minLat: 21.9, maxLat: 25.35, minLng: 120.0, maxLng: 122.05 }

function projectToMap(
  lat: number | null,
  lng: number | null,
): { x: number; y: number } | undefined {
  if (lat === null || lng === null) return undefined
  const { minLat, maxLat, minLng, maxLng } = TAIWAN_BOUNDS
  const clamp = (v: number) => Math.min(92, Math.max(8, v))
  return {
    x: clamp(((lng - minLng) / (maxLng - minLng)) * 100),
    // 緯度往北變大，畫布 y 往下變大，所以要反轉
    y: clamp((1 - (lat - minLat) / (maxLat - minLat)) * 100),
  }
}

/** 2026-08 → "2026.08"。資料庫的 created_at 即「資訊提供起始」 */
function toYearMonth(iso: string | null): string | undefined {
  if (!iso) return undefined
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return undefined
  return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}`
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
 * 顧客端列表。回傳的是**只填了真實存在的欄位**的 Hotel —— 房價、評分、
 * 標籤、房型資料庫都沒有，一律留 undefined 讓元件不渲染那些區塊。
 *
 * 以前這裡回傳原始列，由 useCurrentHotel 用 `{ ...detail }` 補齊型別，
 * 結果每一間都繼承了第一間的房價與評分。轉換放在這一層，缺值就是缺值。
 */
export async function fetchHotelList(): Promise<Hotel[]> {
  const { hotels } = await get<{ hotels: ApiHotelListRow[] }>('/api/hotels')
  return hotels.map((h) => ({
    id: h.id,
    name: h.name,
    address: h.address,
    tags: [],
    facilities: [],
    perks: [],
    // 列表只給封面照，詳情頁才抓完整照片組
    photos: h.cover_path ? [coverPhoto(h.id, h.cover_path)] : [],
    spaceCount: Number(h.space_count),
    confirmedSpaces: Number(h.confirmed_spaces),
    certifiedSince: toYearMonth(h.created_at),
    mapPoint: projectToMap(h.lat, h.lng),
  }))
}

/**
 * 封面照。與詳情頁同樣的限制：storage_path 還沒有可存取的 URL
 * （等 Supabase Storage 設定好後改為簽章網址），先用佔位圖避免破圖。
 */
function coverPhoto(hotelId: string, storagePath: string): SpacePhoto {
  return {
    id: `${hotelId}-cover`,
    url: PLACEHOLDER_PHOTO_URL,
    spaceType: '走道',
    caption: storagePath,
    hotspots: [],
  }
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
      const metrics: Metric[] = assessments.map((a) => ({
        name: FEATURE_META[a.feature_type]?.label ?? a.feature_type,
        value: formatValue(a.feature_type, a.confirmed_value),
        status: a.status,
        source: a.source,
      }))

      return {
        id: hs.id,
        x: normalizeCoord(hs.x_coord),
        y: normalizeCoord(hs.y_coord),
        label: FEATURE_META[hs.feature_type]?.label ?? hs.feature_type,
        // 沒有評估項目的熱點仍要顯示，標為尚無資訊而不是直接消失——
        // 誠實表態，不硬猜（企劃書 1.3 節）
        metrics:
          metrics.length > 0
            ? metrics
            : [
                {
                  name: FEATURE_META[hs.feature_type]?.label ?? hs.feature_type,
                  status: 'pending_review',
                  source: 'unverified',
                },
              ],
      }
    })

    return {
      id: p.id,
      // TODO storage_path 需要轉成可存取的 URL。等 Supabase Storage 設定好
      // 之後改為簽章網址；目前本機沒有實際檔案，先用佔位圖避免破圖
      url: PLACEHOLDER_PHOTO_URL,
      spaceType: SPACE_TYPE_ZH[p.space_type] ?? '走道',
      caption: SPACE_TYPE_ZH[p.space_type] ?? p.space_type,
      hotspots,
    }
  })

  return {
    id: detail.id,
    name: detail.name,
    address: detail.address,
    /*
     * 以下欄位資料庫沒有，**一律留 undefined 或空陣列，不給假值**：
     * region / roomName / price / priceLevel / rating / description /
     * facilities / perks / bookingBaseUrl。
     *
     * 原本填的是 `priceLevel: '$$'`、`rating: 0`、`region` 取地址前三字，
     * 那些會被顧客當成事實。屬於商業資料（房價、房型、福利）的部分 schema
     * 尚未涵蓋，列在 db/migrations/README.md 的待決事項。
     */
    tags: [],
    facilities: [],
    perks: [],
    photos,
    certifiedSince: toYearMonth(detail.created_at),
    mapPoint: projectToMap(detail.lat, detail.lng),
  }
}

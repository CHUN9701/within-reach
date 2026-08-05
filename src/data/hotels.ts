import type { A11yTag, FacilityId, SpaceType } from '../constants/copy'
import type { AssessmentSource, AssessmentStatus } from '../constants/assessment'

/* ------------------------------------------------------------------ *
 * 型別定義（之後可直接替換為 API 回傳）
 * ------------------------------------------------------------------ */

export interface Metric {
  name: string
  /**
   * 顯示用的格式化數值（含單位）。
   *
   * `source` 為 'unverified' 時為 undefined —— 沒有可信來源就沒有數值可顯示，
   * 不以推測值填充（企劃書 1.3 節「誠實表態，不硬猜」）。
   *
   * 接真實 API 後這裡要改：資料庫存 NUMERIC + unit 兩個欄位，
   * 帶單位的字串應由顯示層組合，資料層不再持有。
   */
  value?: string
  /** 三態判定，對應資料庫 assessments.status */
  status: AssessmentStatus
  /**
   * 資料來源（三層信任架構）。
   * 企劃書 3.2.1 節：顯示給顧客的數值必須依此欄位決定視覺樣式，不可省略。
   */
  source: AssessmentSource
}

export interface Hotspot {
  id: string
  x: number // 百分比座標 (0-100)
  y: number // 百分比座標 (0-100)
  label: string // 例：浴室門
  metrics: Metric[]
}

export interface SpacePhoto {
  id: string
  url: string // 先用 unsplash 佔位
  spaceType: SpaceType
  caption: string // 照片說明（例：入口玄關動線）
  pathLine?: string // SVG path d 字串（動線，座標空間 0-100）
  hotspots: Hotspot[]
  thresholdCm?: number // 高低差公分數
  clearanceCm?: number // 主動線淨寬（量測十字線標註）
  turningRadiusCm?: number // 迴轉半徑
}

/**
 * 可及性核心 —— 資料庫**確定有**的欄位。
 *
 * 這一組是平台的本業：飯店是誰、在哪裡、有哪些空間照片與量測。
 * 對應 `public_hotels` 與 `public_space_photos`，API 模式下必定取得。
 *
 * 只有 `region` 是選填：資料庫只存完整地址，行政區是 mock 自行切出來的。
 */
export interface HotelCore {
  id: string
  name: string
  address: string
  photos: SpacePhoto[]
  /** 行政區。資料庫只有完整地址，API 模式下為 undefined */
  region?: string
}

/**
 * 商業資料 —— 資料庫**目前完全沒有**的欄位，全部選填。
 *
 * ## 為什麼要和核心分開宣告
 *
 * `hotels` 表只有 id / name / address / lat / lng / contact_email /
 * pdpa_consent / created_at。房價、房型、評分、標籤、福利、設施、訂房連結
 * 屬於商業資料，schema 尚未涵蓋（API_CONTRACT 待決事項第 5 項）。
 *
 * 這些欄位若宣告為必填，轉換層就只能捏值來滿足型別 —— 實際發生過：
 * `src/api/client.ts:283-297` 為了通過型別檢查而寫下 `price: 0`、`rating: 0`、
 * `mapPoint: { x: 50, y: 50 }`，顧客端於是顯示 `NT$ 0` 與 `★ 0.0`，
 * 而那與憲章原則 V（誠實表態優於推測填充）直接衝突。
 *
 * **拆成兩個 interface 而不只是把欄位改成選填，是為了讓「資料庫有沒有這個
 * 欄位」在型別層面看得見。** 轉換層可以只回傳 `HotelCore` 的內容而完全不提
 * 商業欄位，型別檢查會通過，不需要任何假值。日後 schema 補上某個欄位時，
 * 把它從這裡移到 `HotelCore` 就是一次明確的宣告。
 *
 * 三個陣列欄位（`tags` / `facilities` / `perks`）也一併改為選填。`[]` 不等於
 * `undefined`：空陣列是在說「這間飯店沒有任何設施」，那同樣是一個我們無法
 * 佐證的斷言。
 */
export interface HotelCommerce {
  tags?: A11yTag[]
  roomName?: string
  price?: number
  /** 價位級距，右欄卡片用 */
  priceLevel?: '$' | '$$' | '$$$'
  rating?: number
  description?: string
  facilities?: FacilityId[]
  /**
   * 資訊收錄起始年月，例：2025.03。
   *
   * ⚠️ **欄位名待改名**：`certifiedSince`（認證起始）暗示本平台提供認證，
   * 違反憲章原則 I。建議改為 `listedSince`（收錄起始）——不刪除，因為 API
   * 模式可由 `hotels.created_at` 對應得上「資訊從何時開始被收錄」。
   *
   * 沒有在這裡一起改的原因：`src/api/client.ts:293` 會寫入這個欄位，
   * 而那是 W2 的領域。單方面改名會讓 main 的 `tsc` 失敗，所以改名需要跨領域
   * 協調。W1 已裁示併入 W2 的 T013，同一個合併視窗處理。
   */
  certifiedSince?: string
  /** 官網直訂福利 */
  perks?: string[]
  bookingBaseUrl?: string
  /**
   * 右欄地圖上的座標（百分比，0-100）。
   *
   * ⚠️ 這是 mock 的假座標。資料庫有真實的 `lat` / `lng`，但 CityMap 畫的是
   * 程序生成的示意路網、不是真實地圖，兩者無法直接對應 —— 要接真座標得先
   * 決定投影方式。缺值時不畫該點，不要退回畫面中心（十間飯店會疊成一點）。
   */
  mapPoint?: { x: number; y: number }
}

/**
 * 一間飯店 = 可及性核心 + 商業資料。
 *
 * 刻意用 `extends` 組合而非嵌套（`hotel.commerce.price`）：嵌套會讓每一個
 * 元件的取用點全部改寫，而型別層面的收益相同。欄位存取仍是 `hotel.price`，
 * 但「它屬於哪一組、資料庫有沒有」由上面兩個 interface 說清楚。
 */
export interface Hotel extends HotelCore, HotelCommerce {}

/* ------------------------------------------------------------------ *
 * 佔位圖片池（依空間類型分組）
 * ------------------------------------------------------------------ */

const IMG = (id: string) =>
  `https://images.unsplash.com/${id}?auto=format&fit=crop&w=1600&q=80`

const PHOTO_POOL: Record<SpaceType, string[]> = {
  玄關: [
    'photo-1621293954908-907159247fc8',
    'photo-1583847268964-b28dc8f51f92',
    'photo-1600121848594-d8644e57abab',
    'photo-1615529182904-14819c35db37',
    'photo-1618221195710-dd6b41faaea6',
  ],
  走道: [
    'photo-1541971875076-8f970d573be6',
    'photo-1600566753086-00f18fb6b3ea',
    'photo-1519449556851-5720b33024e7',
    'photo-1600607687939-ce8a6c25118c',
    'photo-1616486338812-3dadae4b4ace',
  ],
  臥室: [
    'photo-1618773928121-c32242e63f39',
    'photo-1631049307264-da0ec9d70304',
    'photo-1611892440504-42a792e24d32',
    'photo-1540518614846-7eded433c457',
    'photo-1616594039964-ae9021a400a0',
    'photo-1595576508898-0ad5c879a061',
    'photo-1590490360182-c33d57733427',
    'photo-1578683010236-d716f9a3f461',
    'photo-1631049035182-249067d7618e',
    'photo-1587985064135-0366536eab42',
    'photo-1505693416388-ac5ce068fe85',
  ],
  浴室: [
    'photo-1620626011761-996317b8d101',
    'photo-1600566752355-35792bedcfea',
    'photo-1604709177225-055f99402ea3',
    'photo-1595515106969-1ce29566ff1c',
    'photo-1564540583246-934409427776',
    'photo-1631889993959-41b4e9c6e3c5',
    'photo-1584622650111-993a426fbf0a',
    'photo-1552321554-5fefe8c9ef14',
    'photo-1609766857041-ed402ea8069a',
  ],
}

/* ------------------------------------------------------------------ *
 * 判定規則：由數值自動推導 pass / attention，讓假資料保持內部一致
 * ------------------------------------------------------------------ */

type Rule =
  | { kind: 'min'; limit: number }
  | { kind: 'max'; limit: number }
  | { kind: 'range'; min: number; max: number }

/**
 * 只回傳 pass / attention 兩態 —— 第三態 pending_review 代表「資料不足，
 * 無法對照門檻」，那是資料缺席的狀態，不是由數值推導出來的。
 * 因此 pending_review 只出現在 source 為 'unverified' 的項目上。
 */
function judge(value: number, rule: Rule): Exclude<AssessmentStatus, 'pending_review'> {
  if (rule.kind === 'min') return value >= rule.limit ? 'pass' : 'attention'
  if (rule.kind === 'max') return value <= rule.limit ? 'pass' : 'attention'
  return value >= rule.min && value <= rule.max ? 'pass' : 'attention'
}

interface MetricSpec {
  name: string
  base: number
  unit: string
  rule: Rule
  /** 每間飯店的變化幅度（乘上 hotelIndex 的擾動） */
  spread?: number
}

/** 以飯店索引產生穩定但有差異的擾動值（-1、0、1、2 …） */
function jitter(hotelIndex: number, salt: number, spread: number): number {
  const seq = [0, 1, -1, 2, -2, 1, 0, -1, 2, 0]
  return seq[(hotelIndex + salt) % seq.length] * spread
}

/**
 * 以穩定的分佈指派資料來源，讓三種信任層級在畫面上都看得到。
 *
 * 比例刻意偏向「已確認」，但保留一定比例的「初步偵測」與「尚無資訊」——
 * 真實情況下 Phase 1 剛上線時 unverified 會佔多數，這裡為了展示三種樣式
 * 而調整過比例。接真實 API 後這個函式會整個移除。
 */
const SOURCE_CYCLE: AssessmentSource[] = [
  'hotel_confirmed',
  'hotel_confirmed',
  'ai_detected',
  'hotel_confirmed',
  'unverified',
  'hotel_confirmed',
  'ai_detected',
]

function pickSource(hotelIndex: number, salt: number): AssessmentSource {
  return SOURCE_CYCLE[(hotelIndex + salt) % SOURCE_CYCLE.length]
}

function buildMetric(
  spec: MetricSpec,
  hotelIndex: number,
  salt: number,
): Metric {
  const source = pickSource(hotelIndex, salt)

  // 尚無資訊時不產生數值，也不作判定 —— 企劃書 1.3 節「誠實表態，不硬猜」
  if (source === 'unverified') {
    return { name: spec.name, status: 'pending_review', source }
  }

  const raw = spec.base + jitter(hotelIndex, salt, spec.spread ?? 0)
  const value = Math.round(raw * 10) / 10
  return {
    name: spec.name,
    value: `${value}${spec.unit}`,
    status: judge(value, spec.rule),
    source,
  }
}

/** 分級型指標（防滑係數等） */
function gradeMetric(
  name: string,
  hotelIndex: number,
  salt: number,
): Metric {
  const source = pickSource(hotelIndex, salt + 3)

  if (source === 'unverified') {
    return { name, status: 'pending_review', source }
  }

  const grades: Array<{
    value: string
    status: Exclude<AssessmentStatus, 'pending_review'>
  }> = [
    { value: 'A 級', status: 'pass' },
    { value: 'A 級', status: 'pass' },
    { value: 'A 級', status: 'pass' },
    { value: 'B 級', status: 'attention' },
  ]
  return { name, ...grades[(hotelIndex + salt) % grades.length], source }
}

/* ------------------------------------------------------------------ *
 * 空間藍圖：每間飯店都依這 6 個空間產生實測照片
 * ------------------------------------------------------------------ */

interface HotspotBlueprint {
  key: string
  x: number
  y: number
  label: string
  metrics: MetricSpec[]
  grades?: string[]
}

interface SpaceBlueprint {
  key: string
  spaceType: SpaceType
  caption: string
  pathLine: string
  thresholdBase: number
  clearanceBase: number
  turningBase: number
  hotspots: HotspotBlueprint[]
}

const W = { kind: 'min', limit: 80 } as const // 門淨寬
const CLEAR = { kind: 'min', limit: 120 } as const // 通行淨寬
const TURN = { kind: 'min', limit: 150 } as const // 迴轉半徑
const STEP = { kind: 'max', limit: 2 } as const // 高低差
const GRAB = { kind: 'range', min: 65, max: 75 } as const // 扶手高度
const BED = { kind: 'range', min: 40, max: 50 } as const // 床面高度

const SPACE_BLUEPRINTS: SpaceBlueprint[] = [
  {
    key: 'entry',
    spaceType: '玄關',
    caption: '入口玄關．進房動線',
    pathLine: 'M 12,93 C 25,76 33,64 45,55 S 66,42 84,33',
    thresholdBase: 1.8,
    clearanceBase: 124,
    turningBase: 152,
    hotspots: [
      {
        key: 'door',
        x: 24,
        y: 58,
        label: '房門入口',
        metrics: [
          { name: '門淨寬', base: 92, unit: 'cm', rule: W, spread: 3 },
          { name: '門把高度', base: 96, unit: 'cm', rule: { kind: 'range', min: 85, max: 105 }, spread: 2 },
        ],
      },
      {
        key: 'sill',
        x: 33,
        y: 87,
        label: '門檻高低差',
        metrics: [
          { name: '門檻高度', base: 1.8, unit: 'cm', rule: STEP, spread: 0.4 },
          { name: '斜角導角', base: 30, unit: '°', rule: { kind: 'max', limit: 45 }, spread: 3 },
        ],
      },
      {
        key: 'entry-turn',
        x: 62,
        y: 71,
        label: '玄關迴轉區',
        metrics: [
          { name: '迴轉半徑', base: 152, unit: 'cm', rule: TURN, spread: 4 },
          { name: '落地照明照度', base: 210, unit: 'lx', rule: { kind: 'min', limit: 150 }, spread: 15 },
        ],
      },
    ],
  },
  {
    key: 'corridor',
    spaceType: '走道',
    caption: '房內主走道．通行淨寬',
    pathLine: 'M 50,96 C 50,80 49,66 51,53 S 55,36 57,22',
    thresholdBase: 0,
    clearanceBase: 128,
    turningBase: 156,
    hotspots: [
      {
        key: 'narrow',
        x: 49,
        y: 62,
        label: '走道最窄處',
        metrics: [
          { name: '淨寬', base: 122, unit: 'cm', rule: CLEAR, spread: 4 },
          { name: '通行淨高', base: 210, unit: 'cm', rule: { kind: 'min', limit: 200 }, spread: 3 },
        ],
      },
      {
        key: 'handrail',
        x: 73,
        y: 47,
        label: '連續扶手',
        metrics: [
          { name: '扶手高度', base: 71, unit: 'cm', rule: GRAB, spread: 2 },
          { name: '握把直徑', base: 3.8, unit: 'cm', rule: { kind: 'range', min: 3, max: 4.5 }, spread: 0.2 },
        ],
      },
      {
        key: 'floor',
        x: 44,
        y: 89,
        label: '地坪材質',
        metrics: [],
        grades: ['防滑係數'],
      },
    ],
  },
  {
    key: 'bedside',
    spaceType: '臥室',
    caption: '臥室．床側迴轉空間',
    pathLine: 'M 10,89 C 28,81 40,71 54,64 S 74,57 89,50',
    thresholdBase: 0,
    clearanceBase: 132,
    turningBase: 158,
    hotspots: [
      {
        key: 'bedside-clear',
        x: 35,
        y: 68,
        label: '床側淨空',
        metrics: [
          { name: '床側淨寬', base: 136, unit: 'cm', rule: CLEAR, spread: 5 },
          { name: '迴轉半徑', base: 158, unit: 'cm', rule: TURN, spread: 5 },
        ],
      },
      {
        key: 'bed-height',
        x: 57,
        y: 61,
        label: '床面高度',
        metrics: [
          { name: '床面高度', base: 45, unit: 'cm', rule: BED, spread: 2 },
          { name: '床下淨高', base: 16, unit: 'cm', rule: { kind: 'min', limit: 12 }, spread: 1 },
        ],
      },
      {
        key: 'call-bell',
        x: 75,
        y: 44,
        label: '床邊緊急呼叫',
        metrics: [
          { name: '呼叫鈴高度', base: 62, unit: 'cm', rule: { kind: 'range', min: 40, max: 90 }, spread: 4 },
          { name: '伸手可及距離', base: 38, unit: 'cm', rule: { kind: 'max', limit: 50 }, spread: 3 },
        ],
      },
      {
        key: 'to-bath',
        x: 16,
        y: 81,
        label: '通往浴室動線',
        metrics: [
          { name: '夜間感應照明', base: 32, unit: 'lx', rule: { kind: 'min', limit: 20 }, spread: 4 },
          { name: '動線長度', base: 3.2, unit: 'm', rule: { kind: 'max', limit: 6 }, spread: 0.3 },
        ],
      },
    ],
  },
  {
    key: 'wardrobe',
    spaceType: '臥室',
    caption: '臥室．衣櫃與窗邊動線',
    pathLine: 'M 16,90 C 34,80 46,72 60,66 S 78,60 92,56',
    thresholdBase: 2.4,
    clearanceBase: 120,
    turningBase: 150,
    hotspots: [
      {
        key: 'hanger',
        x: 67,
        y: 40,
        label: '衣櫃吊桿',
        metrics: [
          { name: '吊桿高度', base: 138, unit: 'cm', rule: { kind: 'max', limit: 140 }, spread: 4 },
          { name: '櫃前淨深', base: 118, unit: 'cm', rule: { kind: 'min', limit: 110 }, spread: 4 },
        ],
      },
      {
        key: 'balcony-rail',
        x: 41,
        y: 85,
        label: '落地窗軌道',
        metrics: [
          { name: '軌道高低差', base: 2.4, unit: 'cm', rule: STEP, spread: 0.5 },
          { name: '開門所需力量', base: 22, unit: 'N', rule: { kind: 'max', limit: 30 }, spread: 2 },
        ],
      },
    ],
  },
  {
    key: 'bath-main',
    spaceType: '浴室',
    caption: '浴室．淋浴間與馬桶區',
    pathLine: 'M 18,94 C 30,79 38,67 50,58 S 68,49 82,44',
    thresholdBase: 1.2,
    clearanceBase: 118,
    turningBase: 151,
    hotspots: [
      {
        key: 'bath-door',
        x: 20,
        y: 53,
        label: '浴室門',
        metrics: [
          { name: '門淨寬', base: 85, unit: 'cm', rule: W, spread: 3 },
          { name: '門型', base: 0, unit: '', rule: { kind: 'max', limit: 0 } },
        ],
      },
      {
        key: 'toilet-grab',
        x: 44,
        y: 63,
        label: '馬桶側扶手',
        metrics: [
          { name: '扶手高度', base: 70, unit: 'cm', rule: GRAB, spread: 2 },
          { name: '馬桶座高', base: 45, unit: 'cm', rule: { kind: 'range', min: 40, max: 48 }, spread: 1 },
          { name: '側向移位淨寬', base: 82, unit: 'cm', rule: { kind: 'min', limit: 70 }, spread: 4 },
        ],
      },
      {
        key: 'shower-sill',
        x: 66,
        y: 85,
        label: '淋浴間門檻',
        metrics: [
          { name: '門檻高度', base: 1.2, unit: 'cm', rule: STEP, spread: 0.4 },
        ],
        grades: ['防滑係數'],
      },
      {
        key: 'shower-seat',
        x: 79,
        y: 57,
        label: '淋浴摺疊椅',
        metrics: [
          { name: '座椅高度', base: 46, unit: 'cm', rule: { kind: 'range', min: 40, max: 50 }, spread: 2 },
          { name: '承重上限', base: 130, unit: 'kg', rule: { kind: 'min', limit: 100 }, spread: 10 },
        ],
      },
    ],
  },
  {
    key: 'bath-vanity',
    spaceType: '浴室',
    caption: '浴室．洗手台與鏡面',
    pathLine: 'M 22,92 C 34,78 42,68 54,62 S 72,54 86,50',
    thresholdBase: 0.8,
    clearanceBase: 116,
    turningBase: 150,
    hotspots: [
      {
        key: 'vanity',
        x: 44,
        y: 64,
        label: '洗手台下方淨高',
        metrics: [
          { name: '檯面下淨高', base: 68, unit: 'cm', rule: { kind: 'min', limit: 65 }, spread: 2 },
          { name: '檯面高度', base: 78, unit: 'cm', rule: { kind: 'max', limit: 85 }, spread: 2 },
        ],
      },
      {
        key: 'mirror',
        x: 53,
        y: 33,
        label: '鏡面傾角',
        metrics: [
          { name: '鏡面下緣高度', base: 92, unit: 'cm', rule: { kind: 'max', limit: 100 }, spread: 3 },
          { name: '傾斜角度', base: 10, unit: '°', rule: { kind: 'range', min: 5, max: 15 }, spread: 2 },
        ],
      },
      {
        key: 'wet-floor',
        x: 61,
        y: 89,
        label: '濕區地坪',
        metrics: [
          { name: '排水坡度', base: 1.5, unit: '%', rule: { kind: 'range', min: 1, max: 2 }, spread: 0.2 },
        ],
        grades: ['防滑係數'],
      },
    ],
  },
]

/* ------------------------------------------------------------------ *
 * 依藍圖產生每間飯店的 6 張實測照片
 * ------------------------------------------------------------------ */

function buildPhotos(hotelId: string, hotelIndex: number): SpacePhoto[] {
  const usedPerType: Partial<Record<SpaceType, number>> = {}

  return SPACE_BLUEPRINTS.map((bp, spaceIndex) => {
    const pool = PHOTO_POOL[bp.spaceType]
    const nth = usedPerType[bp.spaceType] ?? 0
    usedPerType[bp.spaceType] = nth + 1
    const url = IMG(pool[(hotelIndex * 3 + nth * 5) % pool.length])

    const hotspots: Hotspot[] = bp.hotspots.map((hs, hsIndex) => {
      const metrics: Metric[] = hs.metrics
        .filter((m) => m.unit !== '')
        .map((m, mIndex) =>
          buildMetric(m, hotelIndex, spaceIndex + hsIndex + mIndex),
        )

      // 特例：浴室門型為文字型指標。門型屬於飯店自己一定知道的事實，
      // 不需要 AI 偵測，故一律標為飯店已確認。
      if (hs.key === 'bath-door') {
        const isOutward = hotelIndex % 4 === 3
        metrics.push({
          name: '門型',
          value: isOutward ? '外開門' : '橫拉門',
          status: isOutward ? 'attention' : 'pass',
          source: 'hotel_confirmed',
        })
      }

      for (const g of hs.grades ?? []) {
        metrics.push(gradeMetric(g, hotelIndex, spaceIndex + hsIndex))
      }

      return {
        id: `${hotelId}-${bp.key}-${hs.key}`,
        x: hs.x,
        y: hs.y,
        label: hs.label,
        metrics,
      }
    })

    return {
      id: `${hotelId}-${bp.key}`,
      url,
      spaceType: bp.spaceType,
      caption: bp.caption,
      pathLine: bp.pathLine,
      hotspots,
      thresholdCm:
        Math.round(
          (bp.thresholdBase + jitter(hotelIndex, spaceIndex, 0.3)) * 10,
        ) / 10,
      clearanceCm: bp.clearanceBase + jitter(hotelIndex, spaceIndex, 4),
      turningRadiusCm: bp.turningBase + jitter(hotelIndex, spaceIndex + 1, 4),
    }
  })
}

/* ------------------------------------------------------------------ *
 * 飯店主檔
 * ------------------------------------------------------------------ */

type HotelSeed = Omit<Hotel, 'bookingBaseUrl' | 'photos'>

const HOTEL_SEEDS: HotelSeed[] = [
  {
    id: 'qinghai-taipei',
    name: '晴海行旅 台北中山',
    region: '台北市 中山區',
    address: '台北市中山區南京東路一段 88 號',
    tags: ['孝親友善', '推車友善', '樂齡防滑'],
    roomName: '無障礙豪華雙人房',
    price: 4200,
    priceLevel: '$$',
    rating: 4.8,
    description:
      '位於捷運松江南京站步行 3 分鐘，全房型採無門檻設計。房內主動線淨寬 124cm，浴室採橫拉門並配置 L 型扶手，適合長輩與輪椅使用者長住。',
    facilities: ['bed', 'bath', 'wifi', 'elevator', 'breakfast'],
    certifiedSince: '2025.03',
    perks: ['延遲退房', '長輩接送'],
    mapPoint: { x: 34, y: 28 },
  },
  {
    id: 'lanyang-jiaoxi',
    name: '蘭陽礁溪溫泉會館',
    region: '宜蘭縣 礁溪鄉',
    address: '宜蘭縣礁溪鄉德陽路 236 號',
    tags: ['孝親友善', '樂齡防滑'],
    roomName: '通用設計和洋湯屋房',
    price: 5800,
    priceLevel: '$$$',
    rating: 4.7,
    description:
      '和洋房型採架高榻榻米搭配可調式床墊，湯池入口設置一體成型止滑坡道與雙側扶手，浴室地坪防滑係數達 A 級。',
    facilities: ['bed', 'bath', 'wifi', 'parking', 'breakfast'],
    certifiedSince: '2025.05',
    perks: ['延遲退房', '免費雙人早餐'],
    mapPoint: { x: 62, y: 20 },
  },
  {
    id: 'sunmoon-hanguang',
    name: '日月潭涵光行館',
    region: '南投縣 魚池鄉',
    address: '南投縣魚池鄉水社村中山路 105 號',
    tags: ['孝親友善', '推車友善'],
    roomName: '無障礙湖景四人房',
    price: 6400,
    priceLevel: '$$$',
    rating: 4.9,
    description:
      '四人房配置兩張標準雙人床，床間淨寬 136cm，可容納輪椅與嬰兒推車併行。陽台落地窗採無軌道設計，直接通往湖景平台。',
    facilities: ['bed', 'bath', 'wifi', 'parking', 'elevator', 'breakfast'],
    certifiedSince: '2024.11',
    perks: ['免費升等', '嬰兒床備品'],
    mapPoint: { x: 46, y: 52 },
  },
  {
    id: 'anping-tainan',
    name: '安平樹屋文旅',
    region: '台南市 安平區',
    address: '台南市安平區古堡街 108 巷 12 號',
    tags: ['推車友善', '樂齡防滑'],
    roomName: '親子無障礙家庭房',
    price: 3600,
    priceLevel: '$',
    rating: 4.6,
    description:
      '家庭房入口採外推式大門，門淨寬 95cm，推車可直接推入。浴室配置摺疊式沐浴椅與兒童防滑踏墊，適合三代同行。',
    facilities: ['bed', 'bath', 'wifi', 'elevator'],
    certifiedSince: '2025.01',
    perks: ['延遲退房', '推車寄放'],
    mapPoint: { x: 26, y: 72 },
  },
  {
    id: 'kaohsiung-harbor',
    name: '高雄港灣星辰酒店',
    region: '高雄市 鹽埕區',
    address: '高雄市鹽埕區大勇路 27 號',
    tags: ['孝親友善', '推車友善', '樂齡防滑'],
    roomName: '無障礙港景雙人房',
    price: 4800,
    priceLevel: '$$',
    rating: 4.8,
    description:
      '客房位於低樓層並鄰近電梯，動線總長 3.2 公尺。浴室採乾濕分離，淋浴間門檻高度 1.2cm 並設置夜間感應照明。',
    facilities: ['bed', 'bath', 'wifi', 'parking', 'elevator', 'breakfast'],
    certifiedSince: '2024.09',
    perks: ['延遲退房', '免費停車'],
    mapPoint: { x: 38, y: 84 },
  },
  {
    id: 'hualien-taroko',
    name: '花蓮太魯閣山旅',
    region: '花蓮縣 秀林鄉',
    address: '花蓮縣秀林鄉富世村 258 號',
    tags: ['樂齡防滑'],
    roomName: '無障礙山景雙人房',
    price: 3980,
    priceLevel: '$',
    rating: 4.5,
    description:
      '全館地坪採用防滑係數 A 級石英磚，走道設置連續扶手。房內床面高度 45cm，起身時可自然踏地。',
    facilities: ['bed', 'wifi', 'parking'],
    certifiedSince: '2025.06',
    perks: ['免費升等', '車站接駁'],
    mapPoint: { x: 74, y: 44 },
  },
  {
    id: 'taichung-lvchuan',
    name: '台中綠川文華行館',
    region: '台中市 中區',
    address: '台中市中區綠川西街 135 號',
    tags: ['孝親友善', '推車友善'],
    roomName: '無障礙市景家庭房',
    price: 4500,
    priceLevel: '$$',
    rating: 4.7,
    description:
      '鄰近台中車站，房內採開放式格局，迴轉半徑 158cm。衣櫃吊桿高度 138cm，坐姿即可取用。',
    facilities: ['bed', 'bath', 'wifi', 'elevator', 'breakfast'],
    certifiedSince: '2025.02',
    perks: ['延遲退房', '嬰兒澡盆'],
    mapPoint: { x: 30, y: 48 },
  },
  {
    id: 'penghu-baisha',
    name: '澎湖海灣白沙灣渡假村',
    region: '澎湖縣 白沙鄉',
    address: '澎湖縣白沙鄉岐頭村 42 之 1 號',
    tags: ['推車友善', '樂齡防滑'],
    roomName: '無障礙海景雙人房',
    price: 5200,
    priceLevel: '$$$',
    rating: 4.6,
    description:
      '園區採單層平面配置，房間至餐廳全程無階梯。沙灘步道鋪設木棧道，輪椅與推車皆可通行至觀海平台。',
    facilities: ['bed', 'bath', 'wifi', 'parking', 'breakfast'],
    certifiedSince: '2024.12',
    perks: ['免費升等', '機場接送'],
    mapPoint: { x: 14, y: 40 },
  },
  {
    id: 'beitou-lihe',
    name: '北投麗禾溫泉旅苑',
    region: '台北市 北投區',
    address: '台北市北投區光明路 246 號',
    tags: ['孝親友善', '樂齡防滑'],
    roomName: '無障礙私湯雙人房',
    price: 6800,
    priceLevel: '$$$',
    rating: 4.9,
    description:
      '私人湯屋入口設置三段式扶手與緊急呼叫鈴，池畔階梯高度 15cm 並鋪設止滑條，泡湯全程可由陪同者協助。',
    facilities: ['bed', 'bath', 'wifi', 'parking', 'elevator'],
    certifiedSince: '2024.08',
    perks: ['延遲退房', '私湯免費升等'],
    mapPoint: { x: 42, y: 16 },
  },
  {
    id: 'kenting-nanwan',
    name: '墾丁南灣海景飯店',
    region: '屏東縣 恆春鎮',
    address: '屏東縣恆春鎮南灣路 60 號',
    tags: ['推車友善'],
    roomName: '無障礙沙灘家庭房',
    price: 4300,
    priceLevel: '$$',
    rating: 4.4,
    description:
      '一樓房型可直接由停車場推入，門檻採斜角導角處理。房內配置嬰兒床與加寬走道，適合帶幼童的家庭。',
    facilities: ['bed', 'wifi', 'parking', 'breakfast'],
    certifiedSince: '2025.04',
    perks: ['免費停車', '推車寄放'],
    mapPoint: { x: 56, y: 92 },
  },
]

export const hotels: Hotel[] = HOTEL_SEEDS.map((seed, index) => ({
  ...seed,
  bookingBaseUrl: 'https://booking.example.com/checkout',
  photos: buildPhotos(seed.id, index),
}))

export default hotels

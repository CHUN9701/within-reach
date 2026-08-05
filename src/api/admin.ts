/**
 * 飯店管理後台的 API 呼叫層。
 *
 * 依 `docs/API_CONTRACT.md` 第 3 節（🚧 提案中）實作。後台端點尚未上線，
 * 因此預設走 mock；端點實作後只換本檔，元件不必改。
 *
 * ⚠️ 不要改 `src/api/client.ts` —— 那是顧客端專用（W1 可能會動）。
 * 後台的呼叫一律放這裡（AGENT_DIVISION 的關鍵約束）。
 */

const BASE_URL = import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:3001'

/**
 * 後台端點尚未實作，預設 mock。
 * 端點上線後把 `VITE_USE_ADMIN_API=true` 打開即可，不需要改元件。
 */
const USE_API = import.meta.env.VITE_USE_ADMIN_API === 'true'

/* ------------------------------------------------------------------ *
 * 契約 0.2：NUMERIC 會以字串回傳
 * ------------------------------------------------------------------ */

/**
 * Postgres 的 NUMERIC 經 `pg` 回來是 string，不是 number —— 這是為了避免
 * JS 浮點數精度損失，不是 bug。受影響欄位：confirmed_value、
 * score_percent、min_percent、max_percent。
 */
export function toNumber(v: string | number | null | undefined): number | null {
  if (v === null || v === undefined) return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}

/* ------------------------------------------------------------------ *
 * 契約 0.1：錯誤形狀
 * ------------------------------------------------------------------ */

export class AdminApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
    this.name = 'AdminApiError'
  }

  /**
   * 契約 0.1：404 不代表資料不存在。
   *
   * 後端刻意不區分「不存在」與「存在但你無權看」—— 回傳「這間未同意公開的
   * 飯店存在」本身就是洩漏。所以 UI 只能說「無法取得」，不可說「查無此資料」。
   */
  get isUnavailable(): boolean {
    return this.status === 404
  }

  /** 401 / 403：認證與授權問題，UI 的處置與一般錯誤不同 */
  get isAuthProblem(): boolean {
    return this.status === 401 || this.status === 403
  }
}

/* ------------------------------------------------------------------ *
 * 契約 1：「我是誰」的唯一決定處
 * ------------------------------------------------------------------ */

/**
 * ⚠️ 全站唯一決定「我是誰」的地方。元件與其他函式都不得自行夾帶身分。
 *
 * 現況：`user_id` 由呼叫端在 body 傳入，後端沒有任何驗證 —— 等於任何人都能
 * 宣稱自己是任何使用者，僅適用本機開發（契約第 1 節）。
 *
 * 即將改成 `Authorization: Bearer <JWT>`。Supabase 專案使用**非對稱金鑰
 * （JWKS，ES256）**，不是舊的 HS256 shared secret，後端會以 JWKS 公鑰驗簽
 * 並由 claims 的 `sub` 取值。屆時只改這一個函式：
 *
 *   headers 改為 { Authorization: `Bearer ${token}` }，body 不再夾 user_id。
 */
let currentUserId: string | null = null

export function setCurrentUser(userId: string | null): void {
  currentUserId = userId
}

export function getCurrentUser(): string | null {
  return currentUserId
}

/** 寫入端點要夾帶的身分欄位。TODO 換 JWT 時整個改掉。 */
function authFields(): Record<string, unknown> {
  return currentUserId ? { user_id: currentUserId } : {}
}

/* ------------------------------------------------------------------ *
 * 契約形狀
 * ------------------------------------------------------------------ */

/** 資料庫的英文 enum，與顧客端的中文四類不同（見 client.ts 的轉換層） */
export type AdminSpaceType =
  | 'entrance'
  | 'corridor'
  | 'bedroom'
  | 'bathroom'
  | 'ramp'
  | 'other'

export type AdminSource = 'hotel_confirmed' | 'ai_detected' | 'unverified'
export type AdminStatus = 'pass' | 'attention' | 'pending_review'

/** `GET /api/admin/hotels/:id/pending` 的單筆 */
export interface PendingItem {
  assessment_id: string
  hotspot_id: string
  photo_id: string
  space_type: AdminSpaceType
  feature_type: string
  feature_label: string
  unit: string
  /*
   * ⚠️ `regulation_threshold` 已移除（owner 2026-08-05 裁決）。
   *
   * `regulation_standards.verified_by_legal` 46 筆全為 FALSE，未經法務核對的
   * 法規門檻值不得對外顯示。**飯店端也是對外**（T022），不因為使用者是飯店
   * 員工就放寬——那個數字一旦出現在後台，就會被當成平台認可的標準轉述出去。
   *
   * 顧客端 API 已於同日移除此欄位，這裡同步。要表達判定就用 `status`；
   * 要表達級距就用 tier_label，都不必揭露門檻數字本身。
   */
  measurement_type: string
  confirmed_value: string | null
  source: AdminSource
  status: AdminStatus
  x_coord: number
  y_coord: number
}

export interface PendingResponse {
  hotel_id: string
  pending: PendingItem[]
}

export interface AdminSummary {
  total: number
  confirmed: number
  pending: number
  /**
   * ⚠️ 目前不可靠，可能是 null。
   *
   * `assessments` 沒有 `created_at`，`updated_at` 也不會在 UPDATE 時自動更新。
   * W1 會補欄位與 trigger。在那之前**不可** `new Date(last_updated_at)`，
   * 會得到 Invalid Date。UI 一律先判 null。
   */
  last_updated_at: string | null
}

export interface PatchAssessmentInput {
  /** 送 null 代表撤回已填的值，`source` 會退回 unverified */
  confirmed_value: number | null
  notes?: string
}

export interface PatchAssessmentResult {
  id: string
  confirmed_value: string | null
  status: AdminStatus
  source: AdminSource
  updated_at: string | null
}

export interface UploadPhotoInput {
  file: File
  hotel_id: string
  space_type: AdminSpaceType
  /**
   * ⚠️ 不可省略、不可預設（企劃書 3.2.4 節）。
   *
   * Phase 1 用不到，但不趁上傳時問就永遠補不回來 —— 事後沒人記得那張照片裡
   * 有沒有可供比例校正的參考物。UI 必須是明確的選擇，不是預設值。
   */
  has_reference_object: boolean
  captured_at?: string
}

/* ------------------------------------------------------------------ *
 * 傳輸
 * ------------------------------------------------------------------ */

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(init?.body instanceof FormData
          ? {}
          : { 'Content-Type': 'application/json' }),
        ...init?.headers,
      },
    })
  } catch {
    // fetch 本身失敗＝連不上，與 HTTP 錯誤不同，訊息要能分辨
    throw new AdminApiError(0, '無法連線到 API')
  }

  if (!res.ok) {
    // 契約 0.1：錯誤一律是 { error: 字串 }，沒有例外
    let message = `伺服器錯誤（${res.status}）`
    try {
      const body = (await res.json()) as { error?: string }
      if (typeof body.error === 'string') message = body.error
    } catch {
      /* 回應不是 JSON，沿用預設訊息 */
    }
    throw new AdminApiError(res.status, message)
  }

  return (await res.json()) as T
}

/* ------------------------------------------------------------------ *
 * Mock —— 端點上線前用，形狀與契約完全一致
 * ------------------------------------------------------------------ */

const MOCK_LATENCY_MS = 320

function delay<T>(value: T): Promise<T> {
  return new Promise((resolve) => setTimeout(() => resolve(value), MOCK_LATENCY_MS))
}

/**
 * 刻意讓 `confirmed_value` 全為 null、`source` 全為 unverified —— 待填值清單的
 * 定義就是「還沒有人填」。填值成功後由 `patchAssessment` 從這份清單移除，
 * 讓骨架階段就能走完整個閉環。
 */
/**
 * mock 專用的擴充欄位。
 *
 * `mock_status_after_confirm` 是「後端在收到這個值之後會回什麼 status」的
 * 預先寫定答案。**真實 API 不含這個欄位**，所以它掛在 mock 專用型別上，
 * 不污染 `PendingItem` 契約。
 *
 * 為什麼要寫死而不是算：原本 mock 拿 `regulation_threshold` 自己算 pass /
 * attention，那違反了本檔開頭自己訂的規則——前端不自算 status，判定只有
 * 後端一處。門檻欄位移除後也算不出來了，正好一併修掉。寫死的好處是連 mock
 * 都維持「判定只有一個來源」，元件不可能不小心依賴前端推導的結果。
 */
type MockPendingItem = PendingItem & {
  readonly mock_status_after_confirm: AdminStatus
}

const MOCK_PENDING: MockPendingItem[] = [
  {
    assessment_id: 'aa000001-0000-4000-8000-000000000001',
    hotspot_id: 'bb000001-0000-4000-8000-000000000001',
    photo_id: 'cc000001-0000-4000-8000-000000000001',
    space_type: 'entrance',
    feature_type: 'door_width',
    feature_label: '門淨寬',
    unit: 'cm',
    measurement_type: 'min',
    mock_status_after_confirm: 'pass',
    confirmed_value: null,
    source: 'unverified',
    status: 'pending_review',
    x_coord: 42.5,
    y_coord: 60,
  },
  {
    assessment_id: 'aa000002-0000-4000-8000-000000000002',
    hotspot_id: 'bb000002-0000-4000-8000-000000000002',
    photo_id: 'cc000001-0000-4000-8000-000000000001',
    space_type: 'entrance',
    feature_type: 'threshold_height',
    feature_label: '門檻高度',
    unit: 'cm',
    measurement_type: 'max',
    mock_status_after_confirm: 'attention',
    confirmed_value: null,
    source: 'unverified',
    status: 'pending_review',
    x_coord: 50,
    y_coord: 82,
  },
  {
    assessment_id: 'aa000003-0000-4000-8000-000000000003',
    hotspot_id: 'bb000003-0000-4000-8000-000000000003',
    photo_id: 'cc000002-0000-4000-8000-000000000002',
    space_type: 'bathroom',
    feature_type: 'handrail_height',
    feature_label: '扶手高度',
    unit: 'cm',
    measurement_type: 'range',
    mock_status_after_confirm: 'pass',
    confirmed_value: null,
    source: 'unverified',
    status: 'pending_review',
    x_coord: 66,
    y_coord: 48,
  },
  {
    assessment_id: 'aa000004-0000-4000-8000-000000000004',
    hotspot_id: 'bb000004-0000-4000-8000-000000000004',
    photo_id: 'cc000003-0000-4000-8000-000000000003',
    space_type: 'bedroom',
    feature_type: 'turning_radius',
    feature_label: '迴轉半徑',
    unit: 'cm',
    measurement_type: 'min',
    mock_status_after_confirm: 'attention',
    confirmed_value: null,
    source: 'unverified',
    status: 'pending_review',
    x_coord: 38,
    y_coord: 55,
  },
]

const mockPending = new Map<string, MockPendingItem[]>()

function pendingFor(hotelId: string): PendingItem[] {
  if (!mockPending.has(hotelId)) {
    mockPending.set(
      hotelId,
      MOCK_PENDING.map((item) => ({ ...item })),
    )
  }
  return mockPending.get(hotelId)!
}

/** mock 的整館統計基準，讓儀表板的數字與待填清單連動 */
const MOCK_TOTAL = 42
const mockConsent = new Map<string, boolean>()

/* ------------------------------------------------------------------ *
 * 端點
 * ------------------------------------------------------------------ */

/** 🚧 `GET /api/admin/hotels/:id/pending` —— 待填值清單 */
export async function getPending(hotelId: string): Promise<PendingResponse> {
  if (USE_API) {
    return request<PendingResponse>(
      `/api/admin/hotels/${encodeURIComponent(hotelId)}/pending`,
    )
  }
  return delay({ hotel_id: hotelId, pending: pendingFor(hotelId) })
}

/**
 * 🚧 `GET /api/admin/hotels/:id/summary` —— 儀表板
 *
 * mock 刻意回傳 `last_updated_at: null`，因為真實端點在 W1 補上 `created_at`
 * 與 trigger 之前就是 null。讓 UI 在開發階段就必須處理 null，而不是上線後
 * 才發現 Invalid Date。
 */
export async function getSummary(hotelId: string): Promise<AdminSummary> {
  if (USE_API) {
    return request<AdminSummary>(
      `/api/admin/hotels/${encodeURIComponent(hotelId)}/summary`,
    )
  }
  const pending = pendingFor(hotelId).length
  return delay({
    total: MOCK_TOTAL,
    confirmed: MOCK_TOTAL - pending,
    pending,
    last_updated_at: null,
  })
}

/**
 * 🚧 `PATCH /api/admin/assessments/:id` —— 逐項填值，Phase 1 的核心動作
 *
 * ⚠️ 前端**不送** `source`，也**不自算** `status`。兩者都是後端保證的副作用：
 * `source` 自動轉 `hotel_confirmed`、`status` 由後端依其持有的參考門檻判定，
 * 並寫入 `audit_log`。門檻值本身不會出現在任何回應裡（見 PendingItem）。
 */
export async function patchAssessment(
  assessmentId: string,
  input: PatchAssessmentInput,
): Promise<PatchAssessmentResult> {
  if (USE_API) {
    return request<PatchAssessmentResult>(
      `/api/admin/assessments/${encodeURIComponent(assessmentId)}`,
      {
        method: 'PATCH',
        body: JSON.stringify({ ...input, ...authFields() }),
      },
    )
  }

  // mock 端也照後端規則推導，避免元件不小心依賴自算的結果
  let status: AdminStatus = 'pending_review'
  let source: AdminSource = 'unverified'

  for (const list of mockPending.values()) {
    const idx = list.findIndex((i) => i.assessment_id === assessmentId)
    if (idx === -1) continue
    const item = list[idx]

    if (input.confirmed_value === null) {
      // 撤回已填的值：退回 unverified，重新回到待填清單
      item.confirmed_value = null
      item.source = 'unverified'
      item.status = 'pending_review'
    } else {
      // 不在前端推導：直接取用 mock 預先寫定的「後端會回的 status」。
      // 判定只有一處，mock 也不例外（見 MockPendingItem 的註解）。
      status = item.mock_status_after_confirm
      source = 'hotel_confirmed'
      list.splice(idx, 1) // 已填的項目離開待填清單
    }
    break
  }

  return delay({
    id: assessmentId,
    confirmed_value:
      input.confirmed_value === null ? null : String(input.confirmed_value),
    status,
    source,
    updated_at: null,
  })
}

/** 🚧 `POST /api/admin/photos` —— 照片上傳（multipart/form-data） */
export async function uploadPhoto(
  input: UploadPhotoInput,
): Promise<{ photo_id: string }> {
  if (USE_API) {
    const form = new FormData()
    form.append('file', input.file)
    form.append('hotel_id', input.hotel_id)
    form.append('space_type', input.space_type)
    // 明確轉字串：FormData 不接受 boolean，且後端要求此欄不可省略
    form.append('has_reference_object', String(input.has_reference_object))
    if (input.captured_at) form.append('captured_at', input.captured_at)
    for (const [k, v] of Object.entries(authFields())) form.append(k, String(v))

    return request<{ photo_id: string }>('/api/admin/photos', {
      method: 'POST',
      body: form,
    })
  }
  return delay({ photo_id: `mock-${input.hotel_id}-${Date.now()}` })
}

/**
 * 🚧 `PATCH /api/admin/hotels/:id/consent` —— PDPA 同意
 *
 * ⚠️ 呼叫端不可預設帶 true。`pdpa_consent = FALSE` 的飯店不會出現在任何
 * 顧客端端點，這個開關直接決定資料會不會對外公開。
 */
export async function patchConsent(
  hotelId: string,
  pdpaConsent: boolean,
): Promise<{ pdpa_consent: boolean }> {
  if (USE_API) {
    return request<{ pdpa_consent: boolean }>(
      `/api/admin/hotels/${encodeURIComponent(hotelId)}/consent`,
      {
        method: 'PATCH',
        body: JSON.stringify({ pdpa_consent: pdpaConsent, ...authFields() }),
      },
    )
  }
  mockConsent.set(hotelId, pdpaConsent)
  return delay({ pdpa_consent: pdpaConsent })
}

/** mock 專用：讀回同意狀態。真實端點由 `GET /api/hotels/:id` 提供。 */
export async function getConsent(hotelId: string): Promise<boolean> {
  if (USE_API) {
    const hotel = await request<{ pdpa_consent?: boolean }>(
      `/api/hotels/${encodeURIComponent(hotelId)}`,
    )
    return hotel.pdpa_consent === true
  }
  return delay(mockConsent.get(hotelId) ?? false)
}

/** 目前是否走真實 API —— UI 需要據此標示資料是 mock 還是真的 */
export const IS_MOCK = !USE_API

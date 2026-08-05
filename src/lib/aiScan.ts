/**
 * 照片初判的前端呼叫層。
 *
 * 職責只有兩件：把圖片送到 `/api/analyze`，把回傳映射成**既有的** `SpacePhoto`
 * 形狀。第二件是重點 —— 顧客端已經有一整套 `ai_detected` 的呈現樣式（中灰明度、
 * 虛線外框、「系統初步偵測，建議洽詢」），映射成同一個形狀之後畫面完全不用改。
 *
 * ## 初判的輸出永遠不是數值
 *
 * 每一筆 metric 都是 `source: 'ai_detected'` ＋ `status: 'pending_review'`，
 * 且**不帶 `value`**。模型只回答「哪裡有什麼」，不回答「幾公分」——
 * 沒有已知尺寸的參考物入鏡時，任何公分數都是猜的。
 *
 * 這與資料層的規則一致：`Metric.value` 的註解明訂沒有可信來源時為 undefined，
 * 而顧客端對 `pending_review` 顯示「尚未判定」而不是任何判定結果。
 */

import type { Hotspot, Metric, SpacePhoto } from '../data/hotels'
import type { SpaceType } from '../constants/copy'
import { MAIN_STAGE } from '../constants/copy'
import { SPACE_TYPE_ZH } from '../api/client'

/** 送去初判前先縮到這個長邊。手機直出照片動輒 4–8MB，函式端上限是 4MB */
const MAX_EDGE_PX = 1600

/** JPEG 品質。0.82 在這個用途下看不出差別，體積約為 0.95 的四成 */
const JPEG_QUALITY = 0.82

/** 特徵類型 → 中文名稱。與 api/analyze.ts 的 FEATURE_TYPES 一一對應 */
const FEATURE_LABEL: Record<string, string> = {
  door_width: '門淨寬',
  threshold_height: '門檻高度',
  turning_radius: '迴轉半徑',
  handrail_height: '扶手高度',
  ramp_slope: '坡道坡度',
  corridor_width: '走道淨寬',
  grab_bar: '扶手',
  step: '階梯',
}

interface AnalyzeResponse {
  model: string
  space_type: string
  space_type_note?: string
  features: {
    feature_type: string
    label: string
    x: number
    y: number
  }[]
}

export interface ScanResult {
  /** 可直接餵給既有元件的照片物件 */
  photo: SpacePhoto
  /** 模型對空間類型的一句話說明，供介面選擇性顯示 */
  spaceTypeNote?: string
  model: string
}

export class ScanError extends Error {
  /** 0 代表連線層失敗（函式未部署、離線），而非 HTTP 錯誤 */
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'ScanError'
    this.status = status
  }
}

/**
 * 把使用者選的檔案縮圖並轉成 data URL。
 *
 * 在瀏覽器縮圖而不是讓函式端處理：省上傳頻寬、避免觸發函式端的大小上限，
 * 而且縮圖對初判的準確度沒有影響 —— 模型看的是構圖不是像素。
 */
export async function toScaledDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file)
  const scale = Math.min(1, MAX_EDGE_PX / Math.max(bitmap.width, bitmap.height))
  const w = Math.round(bitmap.width * scale)
  const h = Math.round(bitmap.height * scale)

  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new ScanError(0, '此瀏覽器無法處理圖片縮放')
  ctx.drawImage(bitmap, 0, 0, w, h)
  bitmap.close()

  return canvas.toDataURL('image/jpeg', JPEG_QUALITY)
}

/**
 * 送出初判請求。
 *
 * `objectUrl` 是瀏覽器本機的圖片網址，直接放進回傳的 `SpacePhoto.url` ——
 * 圖片不上傳、不儲存，只有縮圖後的 base64 送去模型做一次推論。
 */
export async function scanPhoto(
  dataUrl: string,
  objectUrl: string,
): Promise<ScanResult> {
  let res: Response
  try {
    res = await fetch('/api/analyze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ image: dataUrl }),
    })
  } catch {
    throw new ScanError(
      0,
      '無法連線到初判服務。本機開發時 /api/analyze 不存在（Vite 不執行 Vercel 函式），請在部署環境測試。',
    )
  }

  if (!res.ok) {
    let detail = ''
    try {
      detail = ((await res.json()) as { error?: string }).error ?? ''
    } catch {
      // 回應不是 JSON，忽略
    }
    throw new ScanError(res.status, detail || `初判服務回應 ${res.status}`)
  }

  const data = (await res.json()) as AnalyzeResponse
  return {
    photo: toSpacePhoto(data, objectUrl),
    spaceTypeNote: data.space_type_note,
    model: data.model,
  }
}

/**
 * 映射成既有的 `SpacePhoto`。
 *
 * 刻意**不填** `thresholdCm` / `clearanceCm` / `turningRadiusCm` 這些純量：
 * 那些欄位只供微型示意圖繪圖，而初判沒有數值可畫。`measureFor` 會因此回傳
 * 沒有 `valueText` 的結果，側掛卡與剖面圖都會正確地不顯示。
 */
function toSpacePhoto(data: AnalyzeResponse, objectUrl: string): SpacePhoto {
  const spaceType: SpaceType = SPACE_TYPE_ZH[data.space_type] ?? '走道'

  const hotspots: Hotspot[] = data.features.map((f, index) => {
    const metric: Metric = {
      name: FEATURE_LABEL[f.feature_type] ?? f.feature_type,
      // value 刻意省略：初判不產生數值
      status: 'pending_review',
      source: 'ai_detected',
    }
    return {
      id: `ai-${index}-${f.feature_type}`,
      // 座標已是 0–100 百分比，與既有 Hotspot 的座標空間一致
      x: clampPercent(f.x),
      y: clampPercent(f.y),
      label: f.label,
      metrics: [metric],
    }
  })

  return {
    id: `ai-scan-${objectUrl.slice(-12)}`,
    url: objectUrl,
    spaceType,
    // 不用 spaceType —— 膠囊已經顯示它，重複會變成「浴室｜浴室」
    caption: MAIN_STAGE.scannedCaption,
    hotspots,
  }
}

/** 模型偶爾會回超出範圍的座標；夾住而不是丟棄整筆 —— 位置略偏仍有參考價值 */
function clampPercent(value: number): number {
  if (!Number.isFinite(value)) return 50
  return Math.min(100, Math.max(0, value))
}

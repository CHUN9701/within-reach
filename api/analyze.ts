/**
 * 照片初判的代理函式 —— `POST /api/analyze`
 *
 * ## 為什麼需要一個代理，而不是從瀏覽器直接呼叫模型
 *
 * 任何放進前端 bundle 的金鑰都是公開的：bundle 是純文字，開瀏覽器就能讀。
 * 這個函式的唯一職責是**持有金鑰**，瀏覽器只送圖片、收結構化結果。
 *
 * 金鑰來自 Vercel 的環境變數 `ANTHROPIC_API_KEY`，不進 repo、不寫進日誌。
 *
 * ## 這個函式刻意不做的事
 *
 * **不估算尺寸。** 沒有已知尺寸的參考物入鏡時，任何公分數都是猜的，而模型會
 * 給出一個看起來很自信的數字 —— 那正是資料庫把 `ai_estimated_value` 與
 * `confirmed_value` 分開存、並在對外視圖排除前者的原因。
 *
 * 所以這裡只回答「哪裡有什麼」，不回答「幾公分」。前者模型很擅長，後者要等
 * 有參考物，而且即使有也只能當初判。
 *
 * **不儲存圖片。** 圖片進來、送去模型、結果回去，不落地。目前沒有儲存服務，
 * 而假裝有會讓人以為資料被保存了。
 */

/** 模型。分類與物件定位這個任務不需要更強的推理，Haiku 足夠且延遲最低 */
const MODEL = 'claude-haiku-4-5-20251001'

/**
 * 圖片大小上限。
 *
 * 手機直出的照片動輒 4–8MB，base64 之後再膨脹 33%。超過就直接拒絕而不是讓
 * 請求在上游逾時 —— 明確的 413 比 30 秒後的 504 好處理。前端應先縮圖。
 */
const MAX_IMAGE_BYTES = 4 * 1024 * 1024

/** 空間類型。與資料庫 space_photos.space_type 的 CHECK 一致 */
const SPACE_TYPES = [
  'entrance',
  'corridor',
  'bedroom',
  'bathroom',
  'ramp',
  'other',
] as const

/**
 * 特徵類型。與 feature_catalog 的鍵一致 —— 模型只能從這份清單裡選，
 * 不能自己造字串。自由文字會在轉換層變成查不到對應的鍵，然後靜默消失。
 */
const FEATURE_TYPES = [
  'door_width',
  'threshold_height',
  'turning_radius',
  'handrail_height',
  'ramp_slope',
  'corridor_width',
  'grab_bar',
  'step',
] as const

const SYSTEM_PROMPT = `你在協助一個飯店可及性空間資訊平台做照片初判。

任務：看一張飯店空間的照片，回答兩件事。

1. 這是哪一種空間
2. 照片裡有哪些與行動可及性相關的特徵，以及它們的位置

⚠️ 絕對不要估算任何尺寸或公分數。你看不出實際尺寸，而一個錯的數字比沒有數字
更糟——使用者會據此決定要不要訂房。只回答「哪裡有什麼」。

座標用照片左上角為原點的百分比，x 向右、y 向下，範圍 0–100。

只有你確實在照片裡看見的特徵才列出。看不清楚、被遮住、或只是推測應該存在的，
一律不要列。漏列比誤列好——這一層的輸出會標示為「系統初步偵測」，由飯店逐項
確認，而確認一個不存在的東西會浪費他們的時間並降低對整套流程的信任。

空間類型只能選：${SPACE_TYPES.join(' / ')}
特徵類型只能選：${FEATURE_TYPES.join(' / ')}`

const TOOL = {
  name: 'report_findings',
  description: '回報照片的空間類型與可及性特徵位置',
  input_schema: {
    type: 'object',
    properties: {
      space_type: { type: 'string', enum: [...SPACE_TYPES] },
      space_type_note: {
        type: 'string',
        description: '一句話說明為什麼判斷為這個空間類型',
      },
      features: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            feature_type: { type: 'string', enum: [...FEATURE_TYPES] },
            label: { type: 'string', description: '中文短標籤，例如「房門入口」' },
            x: { type: 'number', minimum: 0, maximum: 100 },
            y: { type: 'number', minimum: 0, maximum: 100 },
          },
          required: ['feature_type', 'label', 'x', 'y'],
        },
      },
    },
    required: ['space_type', 'features'],
  },
} as const

interface AnalyzeRequestBody {
  /** data URL 或純 base64 */
  image?: string
  /** 圖片的 media type，例如 image/jpeg */
  media_type?: string
}

/** 從 data URL 取出 base64 與 media type；已是純 base64 時沿用呼叫端給的型別 */
function parseImage(
  image: string,
  fallbackMediaType: string,
): { data: string; mediaType: string } | null {
  const match = /^data:(image\/(?:jpeg|png|webp|gif));base64,(.+)$/s.exec(image)
  if (match) return { mediaType: match[1], data: match[2] }
  // 純 base64：粗略驗證字元集，避免把任意字串送去上游
  if (/^[A-Za-z0-9+/=\s]+$/.test(image)) {
    return { mediaType: fallbackMediaType, data: image.replace(/\s/g, '') }
  }
  return null
}

export default async function handler(
  req: { method?: string; body?: unknown },
  res: {
    status: (code: number) => {
      json: (body: unknown) => void
    }
  },
) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: '只接受 POST' })
    return
  }

  const key = process.env.ANTHROPIC_API_KEY
  if (!key) {
    // 訊息要說得夠具體，否則部署後只會看到一個沒有線索的 500
    res.status(500).json({
      error:
        '伺服器未設定 ANTHROPIC_API_KEY。請在 Vercel 專案的環境變數加入後重新部署。',
    })
    return
  }

  const body = (req.body ?? {}) as AnalyzeRequestBody
  if (typeof body.image !== 'string' || body.image.length === 0) {
    res.status(400).json({ error: '缺少 image 欄位' })
    return
  }

  const parsed = parseImage(body.image, body.media_type ?? 'image/jpeg')
  if (!parsed) {
    res.status(400).json({ error: 'image 不是可辨識的 data URL 或 base64' })
    return
  }

  // base64 每 4 字元代表 3 bytes
  const approxBytes = Math.floor((parsed.data.length * 3) / 4)
  if (approxBytes > MAX_IMAGE_BYTES) {
    res.status(413).json({
      error: `圖片約 ${Math.round(approxBytes / 1024 / 1024)}MB，超過 ${MAX_IMAGE_BYTES / 1024 / 1024}MB 上限。請先縮圖再上傳。`,
    })
    return
  }

  try {
    const upstream = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 1024,
        system: SYSTEM_PROMPT,
        tools: [TOOL],
        // 強制走工具，回應才保證是結構化的而不是一段散文
        tool_choice: { type: 'tool', name: TOOL.name },
        messages: [
          {
            role: 'user',
            content: [
              {
                type: 'image',
                source: {
                  type: 'base64',
                  media_type: parsed.mediaType,
                  data: parsed.data,
                },
              },
              { type: 'text', text: '請初判這張照片。' },
            ],
          },
        ],
      }),
    })

    if (!upstream.ok) {
      const detail = await upstream.text()
      // ⚠️ 不回傳上游原文給瀏覽器：可能含金鑰前綴或帳務資訊
      console.error('[analyze] 上游錯誤', upstream.status, detail.slice(0, 300))
      res.status(502).json({
        error: `模型服務回應 ${upstream.status}`,
      })
      return
    }

    const payload = (await upstream.json()) as {
      content?: { type: string; name?: string; input?: unknown }[]
    }
    const toolUse = payload.content?.find(
      (block) => block.type === 'tool_use' && block.name === TOOL.name,
    )
    if (!toolUse?.input) {
      res.status(502).json({ error: '模型未回傳結構化結果' })
      return
    }

    res.status(200).json({ model: MODEL, ...(toolUse.input as object) })
  } catch (cause) {
    console.error('[analyze] 未預期的錯誤', cause)
    res.status(500).json({ error: '初判失敗' })
  }
}

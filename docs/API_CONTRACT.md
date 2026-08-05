# API 契約

**維護者：W1（後端／資料庫）。W2（後台前端）依此開發，不要自行推測形狀。**

分兩區：**顧客端**（已實作，形狀已固定）與**飯店後台**（提案中，實作前可討論）。
後台端點標示 🚧 者尚未實作 —— W2 可以先照這份契約寫 mock adapter，端點上線後
只換 `src/api/admin.ts` 的實作，元件不必改。

Base URL：`http://localhost:3001`（本機）／部署後由 `VITE_API_BASE_URL` 指定。

---

## 0. 全域約定

### 0.1 錯誤形狀

所有錯誤一律是這個形狀，沒有例外：

```json
{ "error": "訊息字串" }
```

| 狀態碼 | 意義 | 前端該做的事 |
| --- | --- | --- |
| `400` | 輸入格式錯誤（UUID 不合法、`score_percent` 非數值…） | 顯示訊息，這是可修正的操作錯誤 |
| `401` | 未認證 🚧 | 導向登入 |
| `403` | 已認證但無權 🚧 | 顯示無權限 |
| `404` | 找不到**或無權存取** | 見下 |
| `500` | 伺服器內部錯誤 | 顯示通用訊息，不要顯示 `error` 內容以外的東西 |

⚠️ **`404` 不代表資料不存在。** 後端刻意不區分「不存在」與「存在但你無權看」——
回傳「這間未同意公開的飯店存在」本身就是洩漏。所以前端**不可**根據 404 推論
「這筆資料不存在」，只能說「無法取得」。

`500` 的訊息一律是通用字串，資料庫原始錯誤只寫進 server log（那可能洩漏
schema、欄位名稱甚至 policy 條件）。

### 0.2 `NUMERIC` 會以**字串**回傳

Postgres 的 `NUMERIC` 經 `pg` 回來是 `string`，不是 `number` —— 這是為了避免
JS 浮點數精度損失，不是 bug。

受影響欄位：`confirmed_value`、`score_percent`、
`min_percent`、`max_percent`、`ai_estimated_value`。

---

### 0.3 ⚠️ `regulation_threshold` 已自所有顧客端回應移除（2026-08-05）

本文件下方的範例仍含 `regulation_threshold`，**那是過時的**。
該欄位已從 `GET /api/hotels/:id/assessments` 與 `GET /api/assessments/:id`
兩個端點的回應中移除。

依據：憲章「未解決的治理風險」與 FR-007 —— 參考門檻值未經法務核對前
MUST NOT 對顧客顯示具體數值，而 `regulation_standards.verified_by_legal`
目前 **46 筆全為 `FALSE`**。

欄位仍保留在 `public_assessments` view 中，因為後端判定
（`api/src/lib/judge.ts`）需要它。**擋的是「送到瀏覽器」，不是「存在於資料庫」**
—— 前端不顯示只是最後一道防線，資料一旦送進瀏覽器就已經是對外了。

顧客端要用的替代品：
- `status`（四態判定結果）—— 不含任何數字
- `tier_label` / `tier_description`（級距標籤）—— 不含未經核對的門檻值

法務核對完成後若要放行，改 `api/src/routes/hotels.ts` 與
`api/src/routes/assessments.ts` 的 `SELECT`，並同步更新本節與
`specs/001-trust-model-accountability/contracts/customer-api.md`。

裁決人：專案負責人，2026-08-05（選項 B：保留在 view、從 API 回應移除）。

`api/scripts/check-api-contract.mjs` 已將此欄位列入禁止清單，
回歸時會失敗。

```ts
// ✅ 兩種都要接
function toNumber(v: string | number | null): number | null {
  if (v === null) return null
  const n = typeof v === 'number' ? v : Number(v)
  return Number.isFinite(n) ? n : null
}
```

### 0.3 `source` 一定會回傳，不可忽略

企劃書 3.2.1 節。前端依此決定視覺樣式（明度／線型），少了它顧客會看到
**沒有信任標示的數值**。

| 值 | 意義 |
| --- | --- |
| `hotel_confirmed` | 飯店已確認 |
| `ai_detected` | 系統初步偵測 |
| `unverified` | 尚無資訊 |

### 0.4 `tier_label` 一律用回傳值，前端不可自算

**不可**用 `score_percent` 自行判斷級距。級距判定只比對 `min_percent` 並取
`tier_order` 最高組，用 `BETWEEN` 會讓交界值（30、60）歸到較低那組 ——
60 分變「部分符合」而非「符合」。這個邏輯只存在後端一處。

`regulation_tier_id` 為 `null` 時顯示「尚未評分」或隱藏級距區塊，
**絕不可顯示「不符合」**。

### 0.5 顧客端一律讀 `public_*` view

後端保證顧客端端點**不會**回傳 `ai_estimated_value`、`ai_confidence`、
`confirmed_by`。RLS 是 row-level 無法隱藏欄位，欄位隔離完全靠 view。

---

## 1. 認證（過渡狀態，W2 請照這節設計）

### 現況 ⚠️

寫入端點的 `user_id` **由呼叫端在 body 傳入**，沒有任何驗證 ——
等於任何人都能宣稱自己是任何使用者。**僅適用本機開發。**

### 即將改成

從 `Authorization: Bearer <JWT>` 取得，驗簽後由 claims 的 `sub` 取值。

### 對 W2 的要求

把 `user_id` 的取得與夾帶**集中在 `src/api/admin.ts` 一個地方**，不要散在各元件。
換成 JWT 時只改那一處：

```ts
// src/api/admin.ts —— 唯一決定「我是誰」的地方
function authFields() {
  // TODO 改為 { headers: { Authorization: `Bearer ${token}` } }
  return { user_id: currentUserId }
}
```

---

## 2. 顧客端端點（已實作）

### `GET /api/hotels`

```json
{
  "hotels": [
    { "id": "uuid", "name": "…", "address": "…", "lat": 25.03, "lng": 121.56 }
  ]
}
```

只回傳 `pdpa_consent = TRUE` 的飯店。`lat` / `lng` 可為 `null`。

### `GET /api/hotels/:id`

```json
{
  "id": "uuid", "name": "…", "address": "…", "lat": null, "lng": null,
  "photos": [
    {
      "id": "uuid",
      "space_type": "entrance",
      "storage_path": "…",
      "captured_at": "2026-01-01T00:00:00.000Z",
      "hotspots": [
        {
          "id": "uuid", "photo_id": "uuid", "feature_type": "door_width",
          "x_coord": 42.5, "y_coord": 60.0, "ai_detected": false
        }
      ]
    }
  ]
}
```

- `space_type` 是**英文 enum**：`entrance` / `corridor` / `bedroom` / `bathroom` / `ramp` / `other`。中文對照在 `src/api/client.ts`
- `x_coord` / `y_coord`：資料庫欄位註解寫 0~1，但 seed 實際存 0–100。轉換層兩者都容忍（`<= 1` 視為 0~1）
- `storage_path` **不是可直接用的 URL**，需要轉成簽章網址（Supabase Storage 尚未設定）
- 找不到 → `404 { "error": "找不到該飯店" }`

### `GET /api/hotels/:id/assessments`

```json
{
  "assessments": [
    {
      "id": "uuid", "hotspot_id": "uuid",
      "source": "hotel_confirmed", "status": "pass",
      "confirmed_value": "82.0", "regulation_threshold": "80.0",
      "score_percent": null, "regulation_tier_id": null,
      "notes": null, "updated_at": "2026-01-01T00:00:00.000Z",
      "feature_type": "door_width", "x_coord": 42.5, "y_coord": 60.0,
      "photo_id": "uuid", "space_type": "entrance",
      "tier_label": null, "tier_description": null,
      "tier_min_percent": null, "tier_max_percent": null
    }
  ]
}
```

`status`：`pass` / `attention` / `pending_review`。

⚠️ **一個前端熱點對到多筆**這裡的列（資料庫是 1 hotspot = 1 feature_type，
前端是 1 hotspot 含多筆 metrics），需要以 `hotspot_id` 做 group by。

### `GET /api/assessments/:id`

單筆，額外含 `regulation_item_code` / `regulation_item_name`。

### `GET /api/regulation-standards/:itemCode/tiers`

```json
{
  "item_code": "overall_accessibility_score",
  "tiers": [
    { "id": 1, "tier_order": 1, "min_percent": "0", "max_percent": "30",
      "tier_label": "…", "tier_description": null }
  ]
}
```

⚠️ **級距數值目前尚未填**，這個端點現在會回 `404`。W2 不要把它當成必定成功。

### `POST /api/assessments/:id/score`

```jsonc
// Request
{ "score_percent": 72, "user_id": "uuid" }   // user_id 見第 1 節

// Response 200
{ "id": "uuid", "score_percent": "72", "regulation_tier_id": 3,
  "source": "hotel_confirmed", "status": "pass", "tier_label": "…" }
```

副作用：`source` 會被設為 `hotel_confirmed`、`confirmed_by` 記為該使用者、
`updated_at` 更新。

`500` 且訊息含「找不到對應級距」= 級距表沒設好（最低組 `min_percent` 不是 0），
**不是**使用者輸入問題。

---

## 3. 🚧 飯店後台端點（提案，尚未實作）

W2 依此開發。**形狀有意見現在提**，實作後再改成本高。

### 🚧 `GET /api/admin/hotels/:id/pending`

待填值清單。企劃書寫「AI 初判清單」，但 Phase 1 沒有 AI（5.1 節），
實際是**待填值清單**。

```json
{
  "hotel_id": "uuid",
  "pending": [
    {
      "assessment_id": "uuid", "hotspot_id": "uuid", "photo_id": "uuid",
      "space_type": "bathroom", "feature_type": "door_width",
      "feature_label": "門淨寬", "unit": "cm",
      "regulation_threshold": "80.0",
      "measurement_type": "min",
      "confirmed_value": null,
      "source": "unverified", "status": "pending_review",
      "x_coord": 42.5, "y_coord": 60.0
    }
  ]
}
```

**不回傳 `ai_estimated_value` / `ai_confidence`。** Phase 1 沒有 AI，那兩欄全是
`null`；Phase 2 要不要對飯店端開放，屬於未決事項（企劃書 3.2.2 節只約束顧客端，
但「先看到 AI 猜的數字」會不會影響飯店填值的獨立性，需要另外討論）。

### 🚧 `PATCH /api/admin/assessments/:id`

逐項填值。這是 Phase 1 的核心動作。

```jsonc
// Request —— 只送要改的欄位
{ "confirmed_value": 82.5, "notes": "現場量測", "user_id": "uuid" }

// Response 200
{ "id": "uuid", "confirmed_value": "82.5", "status": "pass",
  "source": "hotel_confirmed", "updated_at": "…" }
```

後端保證的副作用：

1. `source` 自動轉為 `hotel_confirmed` —— **前端不要自己送 `source`**
2. `status` 由 `confirmed_value` 對照 `regulation_threshold` 與
   `measurement_type` 自動判定 —— **前端不要自己算 `pass`/`attention`**
3. 寫入 `audit_log`（企劃書 3.2.3 節，爭議追溯）

送 `confirmed_value: null` 代表「撤回已填的值」，`source` 會退回 `unverified`。

### 🚧 `POST /api/admin/photos`

照片上傳。`multipart/form-data`。

| 欄位 | 必填 | 說明 |
| --- | --- | --- |
| `file` | ✅ | 影像檔 |
| `hotel_id` | ✅ | |
| `space_type` | ✅ | 英文 enum |
| `has_reference_object` | ✅ | **不可省略**，見下 |
| `captured_at` | | ISO 8601 |

⚠️ **`has_reference_object` 必須在上傳時收集**（企劃書 3.2.4 節）。Phase 1 用不到，
但**不趁上傳時問就永遠補不回來** —— 事後沒人記得那張照片裡有沒有可供比例
校正的參考物。UI 上要是明確的選項，不可預設值。

### 🚧 `PATCH /api/admin/hotels/:id/consent`

```jsonc
{ "pdpa_consent": true, "user_id": "uuid" }
```

⚠️ **不可預設勾選。** `pdpa_consent = FALSE` 的飯店不會出現在任何顧客端端點。

### 🚧 `GET /api/admin/hotels/:id/summary`

儀表板。

```json
{
  "total": 42, "confirmed": 18, "pending": 24,
  "last_updated_at": "2026-01-01T00:00:00.000Z"
}
```

⚠️ **`last_updated_at` 目前不可靠。** `assessments` 沒有 `created_at`，
`updated_at` 也不會在 `UPDATE` 時自動更新。W1 會補欄位與 trigger
（DDL 已寫在 `base_schema.sql` 第 5 節註解）。在那之前這個欄位可能是 `null`，
**W2 要能處理 `null`**，不要直接 `new Date(null)`。

---

## 4. 尚未定案（會影響契約）

| # | 項目 | 影響 |
| --- | --- | --- |
| 1 | `users.id` 是否參照 `auth.users(id)` | 不改則 `auth.uid()` 對不上，所有依身分的 RLS 靜默失效（回 0 筆且不報錯） |
| 2 | 級距實際數值 | `/regulation-standards/:itemCode/tiers` 現在回 404 |
| 3 | `score_percent` 由 AI 推估或人工評分 | 決定顧客端能否顯示 `tier_label`。若來自 AI，直接顯示「符合」會牴觸企劃書 1.1 節非認證定位 |
| 4 | 整館級分數的歸屬 | `accessibility_friendliness_score` 現在得靠假 hotspot 才能存，可能該獨立成 `hotel_scores` 表 |
| 5 | 商業欄位（房價、房型、標籤、評分、福利） | schema 尚未涵蓋，顧客端目前由轉換層填預設值 |

契約有變更時，W1 更新本檔並在 PR 標題註明 `[API_CONTRACT]`，讓 W2 看得到。

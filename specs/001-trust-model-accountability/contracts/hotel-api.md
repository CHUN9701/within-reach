# 契約：飯店端

角色 `hotel_admin`。所有端點 MUST 經 JWT 驗簽（ES256／JWKS），
MUST NOT 接受呼叫端傳入的 `user_id`。

維護者 W1。實作者 W2（`src/admin/**`、`src/api/admin.ts`）。

---

## `PATCH /api/admin/assessments/:id`

填值或修改。**送出即對顧客呈現**（標示為未審核），同時進入審核佇列。

```jsonc
// Request
{ "confirmed_value": 82.5, "notes": "現場量測" }

// 200
{
  "id": "uuid",
  "confirmed_value": "82.5",
  "source": "hotel_confirmed",
  "status": "pass",
  "review_status": "unreviewed",
  "updated_at": "2026-08-04T09:00:00.000Z"
}
```

後端保證的副作用：

1. `source` 自動轉為 `hotel_confirmed` —— **前端不要送 `source`**
2. `status` 由後端依門檻與留意區間判定 —— **前端不要自己算**
3. `review_status` 重設為 `unreviewed` —— 即使該筆先前已審核通過。
   **修改過的資料必須重新審核**，否則平台的審核責任會延伸到它沒看過的值
4. 寫入 `audit_log`

送 `confirmed_value: null` 代表撤回，`source` 退回 `unverified`。

---

## `GET /api/admin/me`（新增）

回傳目前登入者的身分與所屬飯店。**前端組任何 `/api/admin/hotels/:id/…` 的
URL 之前都需要它。**

```jsonc
{
  "user_id": "uuid",
  "role": "hotel_admin",
  "hotel": { "id": "uuid", "name": "…" }   // internal_ops 時為 null
}
```

⚠️ `internal_ops` 角色的 `hotel_id` 為 `NULL`（資料庫實測確認）。
該類使用者**需要飯店選擇器**，前端不可假設 `hotel` 一定存在。

RLS 擋得住越權，但 client 仍需要 ID 才組得出 URL——這不是安全問題，是可用性
問題。在此端點就緒前，前端硬編碼 `hotel_id` 並加 TODO 是可接受的過渡作法。

---

## `GET /api/admin/hotels/:id/pending`

待填值清單。

```jsonc
{
  "hotel_id": "uuid",
  "pending": [
    {
      "assessment_id": "uuid",
      "hotspot_id": "uuid",
      "photo_id": "uuid",
      "photo_url": "https://…",        // 簽章網址，見下
      "space_type": "bathroom",
      "feature_type": "door_width",
      "feature_label": "門淨寬",
      "measurement_type": "min",        // 六種之一，語意見下
      "unit": "cm",
      "input_shape": "single",          // single | compound | boolean
      "confirmed_value": null,
      "source": "unverified",
      "status": "pending_review",
      "review_status": "unreviewed"
    }
  ]
}
```

### ⚠️ 仍然不回傳門檻數值

`min_value` / `max_value` **不出現在此回應**。法規門檻值尚未經法務核對
（`verified_by_legal` 46 筆全為 `FALSE`），核對完成前不對外顯示具體數值——
飯店端也是對外。

飯店應填寫**實際量測值**。給他們看門檻會產生錨定效應：照著門檻填比實際量測容易，
而那正是這個平台要避免的。

回傳 `measurement_type` 與 `unit` 是為了讓填值者知道**要量什麼、用什麼單位**，
不是為了讓他們知道及格線在哪。

### `measurement_type` 的六種語意

以下由資料庫實測歸納（46 筆），非推測：

| 值 | 筆數 | `min_value` | `max_value` | 語意 |
| --- | --- | --- | --- | --- |
| `range` | 17 | 有 | 有 | 值須落在區間內。例：扶手高度 |
| `min` | 12 | 有 | 無 | 值須大於等於下界。例：門淨寬、迴轉半徑 |
| `max` | 7 | 無 | 有 | 值須小於等於上界。例：門檻高差 |
| `compound` | 7 | **無** | **無** | **無單一數值可判定**。例：淋浴間尺寸、車位尺寸 |
| `fixed` | 2 | 有或無 | 有或無 | `min == max` 時為定值（例：浴室門檻須為 0）；兩者皆無時為有無題（例：下車區劃設標線） |
| `tiered` | 1 | 0 | 100 | 以級距表判定，非單點比較。僅用於整體評分 |

### `input_shape`：填值介面需要三種輸入形式

`measurement_type` 描述的是**判定方式**，填值介面需要的是**輸入形式**，
兩者不同。後端據前者導出後者：

| `input_shape` | 對應 | 介面 |
| --- | --- | --- |
| `single` | `range` / `min` / `max` / `fixed`（有數值） | 單一數值 + 單位 |
| `compound` | `compound` | **多個維度**，例如淋浴間需長 × 寬 |
| `boolean` | `fixed`（無數值） | 有／無 |

⚠️ **`compound` 有 7 筆，不是邊緣情況。** 只做單一數值輸入的表單會讓那 7 項
永遠無法填寫。首階段可先只處理 `single`，但**清單必須把 `compound` 與 `boolean`
的項目標示為「暫不支援」而非隱藏**——隱藏會讓飯店以為那些項目不存在。

### `photo_url`

填值的前提是看得到那張照片，否則員工不知道「門淨寬」指哪道門。

⚠️ **此欄目前會是 `null`。** Supabase Storage 尚未設定，`storage_path` 還沒有
對應的簽章網址機制。前端須容忍 `null` 並顯示明確的「照片尚無法顯示」而非破圖。

這是 W1 的待辦，不阻擋填值介面的骨架，但會阻擋實際填值作業。

---

## `GET /api/admin/hotels/:id/review-status`（新增）

飯店查看自家資料的審核狀況，含被退回的項目與理由。

```jsonc
{
  "summary": { "total": 42, "reviewed": 18, "unreviewed": 24 },
  "rejected": [
    {
      "assessment_id": "uuid",
      "feature_label": "門淨寬",
      "space_type": "bathroom",
      "rejected_at": "2026-08-04T10:00:00.000Z",
      "reason": "所附照片為走道，與所填的浴室門寬不符",
      "rejected_value": "82.5"
    }
  ]
}
```

`rejected` 中的項目在 `assessments` 上**已被還原**（見 data-model D2），
此處資料來自 `audit_log`。飯店重新填值即視為修正，該項目自 `rejected` 移除。

---

## `PATCH /api/admin/hotels/:id/consent`

PDPA 同意。

```jsonc
{ "pdpa_consent": true }
```

⚠️ **不可預設勾選。** `pdpa_consent` 為 `false` 的飯店，其資料不出現在任何
顧客端回應，且系統不透露該飯店是否存在。

---

## 錯誤

| 狀態碼 | 情境 |
| --- | --- |
| `400` | 輸入格式錯誤 |
| `401` | JWT 缺失或驗簽失敗 |
| `403` | 已認證但非該飯店的管理員 |
| `404` | 找不到**或**無權存取（不區分） |

⚠️ 飯店管理員 MUST NOT 能執行審核動作。嘗試呼叫營運端端點時回 `403`。

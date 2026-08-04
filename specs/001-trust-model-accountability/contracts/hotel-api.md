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
      "space_type": "bathroom",
      "feature_type": "door_width",
      "feature_label": "門淨寬",
      "unit": "cm",
      "confirmed_value": null,
      "source": "unverified",
      "status": "pending_review",
      "review_status": "unreviewed"
    }
  ]
}
```

⚠️ **不回傳 `regulation_threshold`。** 法規門檻值尚未經法務核對
（`verified_by_legal` 46 筆全為 `FALSE`），在核對完成前不對外顯示具體數值——
飯店端也是對外。飯店應填寫**實際量測值**，不是照著門檻填。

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

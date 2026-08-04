# 契約：顧客端

**變更性質**：既有端點的回應**新增欄位**，不移除、不改名。前端可漸進採用。

維護者 W1。變更本檔須通知 W2（`src/api/client.ts`）與 M（呈現）。

---

## `GET /api/hotels/:id/assessments`

### 新增欄位

```jsonc
{
  "assessments": [
    {
      // …既有欄位不變…
      "review_status": "reviewed",              // 新增
      "reviewed_at": "2026-08-04T09:12:00.000Z", // 新增，未審核時為 null
      "review_scope_version": "2026-08-A",       // 新增，未審核時為 null
      "status": "beyond_reference"               // 新增第四種可能值
    }
  ]
}
```

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `review_status` | `"unreviewed"` \| `"reviewed"` | 一定存在。**沒有 `rejected`** |
| `reviewed_at` | ISO 8601 \| `null` | `review_status` 為 `unreviewed` 時必為 `null` |
| `review_scope_version` | string \| `null` | 同上。已審核時**必不為 `null`** |

### `status` 的第四種值

```
"pass" | "attention" | "beyond_reference" | "pending_review"
```

⚠️ **前端 MUST NOT 把未知的 `status` 值當成錯誤或直接不顯示。**
遇到未認得的值時，以「尚未判定」處理並照常呈現該項目——
未來若再新增狀態，舊版前端不會讓資料整筆消失。

⚠️ `beyond_reference` 的顯示措辭 MUST 為「**超出參考範圍**」。
MUST NOT 顯示「不符合」「不合格」或任何合格與否的判定用語。

---

## `GET /api/review-scopes/:version`（新增）

供前端顯示「平台查核了什麼」。無需認證。

```jsonc
// 200
{
  "version": "2026-08-A",
  "effective_from": "2026-08-04",
  "items": [
    "必填欄位完整",
    "數值落在物理上合理的範圍內",
    "照片可辨識為所宣稱的空間類型",
    "填報數值與所附照片不相矛盾"
  ],
  "excludes": [
    "不查證是否符合建築或無障礙法規"
  ]
}
```

⚠️ `excludes` **MUST 一併顯示**。只顯示 `items` 會讓顧客自行推論範圍更廣——
FR-021 明訂僅告知「已審核」而不說明範圍視為違反 FR-017。

版本不存在時回 `404`。

---

## 前端的三條硬規則

1. **`review_status` 與 `source` 是兩個獨立維度**，MUST NOT 合併為單一標示。
   「飯店已確認 + 未審核」與「飯店已確認 + 已審核」都是正常狀態，都要能呈現
2. **「未審核」的呈現 MUST NOT 暗示有問題**（FR-022）。它只表示平台尚未查核，
   資料的來源可信度不因此改變
3. **審核標示 MUST 可展開為範圍說明**，且 MUST NOT 只靠顏色或圖示區分
   （憲章原則 III）

---

## 不變的部分

- `ai_estimated_value` / `ai_confidence` / `confirmed_by` 仍**不會**出現在任何
  顧客端回應
- 404 仍不區分「不存在」與「無權存取」
- `NUMERIC` 仍以字串回傳
- `tier_label` 仍一律使用 API 回傳值

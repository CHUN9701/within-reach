# 契約：營運端（審核）

角色 `internal_ops`。所有端點 MUST 經 JWT 驗簽。
飯店管理員呼叫一律回 `403`。

維護者與實作者皆為 W1。

---

## `GET /api/ops/review-queue`

待審佇列。

```jsonc
{
  "scope_version": "2026-08-A",
  "queue": [
    {
      "assessment_id": "uuid",
      "hotel_name": "…",
      "space_type": "bathroom",
      "feature_label": "門淨寬",
      "confirmed_value": "82.5",
      "unit": "cm",
      "photo_url": "…",           // 簽章網址，用於一致性查核
      "submitted_at": "2026-08-04T09:00:00.000Z",
      "previously_reviewed": true  // 曾審核通過後又被修改
    }
  ]
}
```

`scope_version` 是**目前生效的**範圍版本，審核通過時會寫進該筆紀錄。

`previously_reviewed` 供審核者判斷優先序——曾通過又被改的項目，
其舊值仍在顧客端顯示為「已審核」，風險較高。

---

## `POST /api/ops/assessments/:id/review`

審核結論。

```jsonc
// 通過
{ "decision": "approve" }

// 退回（reason 必填）
{ "decision": "reject", "reason": "所附照片為走道，與所填的浴室門寬不符" }
```

### 通過的效果

```jsonc
// 200
{
  "id": "uuid",
  "review_status": "reviewed",
  "reviewed_at": "2026-08-04T10:00:00.000Z",
  "review_scope_version": "2026-08-A"
}
```

⚠️ `review_scope_version` MUST 於此時寫入，取自**當下生效的版本**。
缺少版本的審核紀錄無法界定責任範圍，等同無效。後端 MUST 在版本無法解析時
拒絕整筆審核並回 `500`，MUST NOT 讓該欄靜默寫成 `NULL`。

### 退回的效果

1. `assessments` 還原至上一個 `reviewed` 值；無前值則清空
   （`confirmed_value` → `NULL`、`source` → `unverified`、
   `status` → `pending_review`）
2. `audit_log` 寫入退回紀錄，含 `reason` 與 `rejected_value`
3. 顧客端該項目立即回到還原後的狀態

⚠️ `reason` 為必填且 MUST 具體到飯店能據以修正。
`400` 若 `reason` 缺失或長度不足。

---

## `GET /api/ops/assessments/:id/history`

爭議追溯用。

```jsonc
{
  "assessment_id": "uuid",
  "current": { "confirmed_value": "82.5", "review_status": "reviewed", "review_scope_version": "2026-08-A" },
  "history": [
    {
      "changed_at": "2026-08-04T09:00:00.000Z",
      "changed_by": { "id": "uuid", "role": "hotel_admin" },
      "old_value": { "confirmed_value": null },
      "new_value": { "confirmed_value": "82.5" }
    }
  ]
}
```

⚠️ 此端點 MUST 能回答「平台對這筆做過何種程度的查核」，
且**「未查核」MUST 是一個明確的答案**（FR-011）—— 不得以欄位為空含糊帶過。

---

## 審核範圍的版本管理

範圍定義於 `api/src/lib/review-scope.ts`，為程式碼常數而非資料。

```
版本命名：YYYY-MM-<序號>    例：2026-08-A
```

⚠️ **範圍變更 MUST 產生新版本，MUST NOT 修改既有版本的內容。**
既有審核紀錄指向的是它們當時的版本；修改舊版本內容等同追溯性地改變平台對
歷史資料承諾過的範圍。

⚠️ 範圍若向「查證是否符合法規」方向擴大，**憲章原則 I 的合規判定即失效**，
須先修訂憲章並取得法律意見。此為 plan.md Constitution Check 明列的持續注意事項。

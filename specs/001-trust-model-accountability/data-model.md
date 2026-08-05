# Phase 1: 資料模型

**Feature**: 信任模型與責任歸屬
**Date**: 2026-08-04

沿用既有九張表，本功能新增欄位而非新增表。設計依據見 [research.md](./research.md)。

---

## 1. 兩個正交維度

```
                     審核狀態（新增）
                unreviewed        reviewed
              ┌──────────────┬──────────────┐
hotel_confirmed│ 飯店已確認    │ 飯店已確認    │
              │ 未經平台查核  │ 平台已查核    │
來    ────────┼──────────────┼──────────────┤
源  ai_detected│ 系統初步偵測  │ 系統初步偵測  │
              │ 未經平台查核  │ 平台已查核    │
分    ────────┼──────────────┼──────────────┤
級   unverified│ 尚無資訊     │ （不適用）    │
              └──────────────┴──────────────┘
```

`unverified` 沒有值可審，因此該格不存在。其餘四格皆為合法狀態，
顧客端**四格都會顯示**（Q1 定案）。

---

## 2. `assessments` 的變更

### 新增欄位

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `review_status` | `TEXT NOT NULL DEFAULT 'unreviewed'` | `unreviewed` / `reviewed`。**沒有 `rejected`**，見下 |
| `reviewed_at` | `TIMESTAMPTZ` | 審核通過的時間 |
| `reviewed_by` | `UUID REFERENCES users(id)` | 審核者。**個資，不進 view** |
| `review_scope_version` | `TEXT` | 審核當時適用的範圍版本。責任邊界的依據 |

### 為什麼沒有 `rejected` 狀態

退回不是一種**留存的狀態**，而是一次**還原動作**（D2）：被退回的值移出
`assessments`、還原至上一個已審核值或清空。若把 `rejected` 存在 `assessments`
上，等於在顧客可見的表上保留一筆已知有瑕疵的資料，只靠查詢條件避免它被讀到——
那是遲早會出事的設計。

退回的紀錄存在 `audit_log`，退回理由另存（見第 4 節）。

### `status` 擴充為四態

```sql
status IN ('pass', 'attention', 'beyond_reference', 'pending_review')
```

| 值 | 顯示措辭 | 意義 |
| --- | --- | --- |
| `pass` | 符合參考門檻 | 在門檻內 |
| `attention` | 建議留意 | 超出門檻但在留意區間內 |
| `beyond_reference` | **超出參考範圍** | 超出留意區間 |
| `pending_review` | 尚未判定 | 尚無足夠資料判定 |

⚠️ 內部識別名稱為 `beyond_reference`，**不得使用 `not_met`**（D3）。

---

## 3. `regulation_standards` 的變更

| 欄位 | 型別 | 說明 |
| --- | --- | --- |
| `attention_min` | `NUMERIC` | 留意區間下界 |
| `attention_max` | `NUMERIC` | 留意區間上界 |

`NULL` 表示**該項目不啟用第四態**，判定退回三態行為。

首階段僅對通行相關項目填值：門淨寬、門檻高度、迴轉半徑、坡道坡度。
其餘 46 項維持 `NULL`。

⚠️ 界線值與 `min_value` / `max_value` 同樣需要專業依據，
**MUST NOT 自行編造**。在填入前，第四態不會實際觸發。

---

## 4. 退回紀錄

退回理由需保留給飯店端顯示，但不得進入顧客可見的路徑。

**Decision**: 存於 `audit_log`，以 `new_value` 的 JSONB 記錄
`{ "action": "review_rejected", "reason": "...", "rejected_value": ... }`。

⚠️ **本節初稿寫「`audit_log` 已 `REVOKE` `anon` / `authenticated`」，那不是事實。**
2026-08-05 以斷言實測後更正：

| 角色 | `audit_log` 的 SELECT 權限 | 隔離依據 |
| --- | --- | --- |
| `anon` | ❌ 無 | 表權限已收回 |
| `authenticated` | ✅ **有** | 完全依賴 RLS 逐列篩選 |

`authenticated` 有權限是**刻意的**：`audit_log_select_own` policy 讓飯店管理員
讀自己飯店的稽核紀錄，`audit_log_select_ops` 讓營運端讀全部。後端以
`withRole('authenticated')` 查詢並由 RLS 篩選，而不是用 `service_role` 繞過
RLS——後者一旦端點的過濾條件寫錯就是全量外洩，沒有第二道防線。

**代價是 `authenticated` 的隔離完全依賴 `audit_log` 的 RLS 同時 ENABLE 與
FORCE。** 少了任何一個，該角色就讀得到全部稽核紀錄，且失敗方式是靜默的。
`db/local/rls_test.sql` 已加斷言守住這兩件事，並附反向驗證。

`audit_log` 不在任何 `public_*` view 中，這一點初稿無誤。

---

## 5. 判定邏輯

```
輸入：confirmed_value、min_value / max_value、attention_min / attention_max、
      measurement_type

若 confirmed_value 為 NULL          → pending_review
若在 min/max 門檻內                 → pass
若 attention 界線為 NULL            → attention        （三態行為）
若超出門檻但在 attention 界線內      → attention
若超出 attention 界線               → beyond_reference
```

**此邏輯 MUST 只存在後端一處**（沿用既有規則：前端不得自行判定）。
`attention` 界線為 `NULL` 時 MUST 退回三態，MUST NOT 報錯或猜測。

---

## 6. 狀態轉換

```
                    ┌────────────────────────────────┐
                    │                                │
  尚無資訊 ──填值──→ unreviewed ──審核通過──→ reviewed │
      ↑                  │                      │    │
      │                  └──────退回───────┐    │    │
      │                                    ↓    │    │
      └──────（無前值時清空）────────────  還原 ←┘────┘
                                             │
                          （有前值時還原至上一個 reviewed 值）
```

| 動作 | 前置條件 | 效果 |
| --- | --- | --- |
| 飯店填值 | 飯店為該筆資料所屬飯店 | 寫入 `confirmed_value`，`source` → `hotel_confirmed`，`review_status` → `unreviewed`，`status` 由後端判定 |
| 審核通過 | 執行者為營運角色 | `review_status` → `reviewed`，記錄 `reviewed_at` / `reviewed_by` / `review_scope_version` |
| 審核退回 | 執行者為營運角色，且須附理由 | 還原至上一個 `reviewed` 值（無則清空至 `unverified` / `pending_review`），寫入退回紀錄 |
| 飯店撤回 | 飯店為該筆資料所屬飯店 | 清空 `confirmed_value`，`source` → `unverified`，`status` → `pending_review` |

⚠️ **任何使 `review_status` 變為 `reviewed` 的路徑 MUST 同時寫入
`review_scope_version`。** 缺少版本的審核紀錄無法界定責任範圍，等同無效。

---

## 7. 顧客端 view 的更新

四個 `public_*` view 必須重建（Postgres 建立時凍結欄位清單）。

`public_assessments` 新增帶出：

| 欄位 | 帶出 | 理由 |
| --- | --- | --- |
| `review_status` | ✅ | 顧客需分辨已審核／未審核 |
| `reviewed_at` | ✅ | 顯示查核時間 |
| `review_scope_version` | ✅ | 顧客需得知範圍（FR-021） |
| `reviewed_by` | ❌ | 個資 |
| `rejection_reason` | ❌ | 不存在於此表（見第 4 節） |

⚠️ 重建 view 時 **MUST NOT 使用 `SELECT *`** —— 那會把
`confirmed_by`、`ai_estimated_value` 等一併外洩，違反原則 II。
必須逐欄列出。

---

## 8. 既有資料的相容性

| 項目 | 處理 |
| --- | --- |
| 既有 `assessments` 列 | `review_status` 預設 `unreviewed`，語意正確——它們確實未經審核 |
| 既有 `status` 值 | 三態全部維持有效，`beyond_reference` 為新增值，不影響既有列 |
| 既有 `regulation_standards` 列 | `attention_min` / `attention_max` 預設 `NULL`，等同不啟用第四態，行為與現況相同 |

**遷移不需要資料回填**，這是刻意的：所有新欄位的預設值都對應「現況」的正確語意。

---

## 9. RLS 需新增的斷言

於 `db/local/rls_test.sql` 補上：

- `anon` 讀 `public_assessments` 時**看得到** `review_status` 與
  `review_scope_version`
- `anon` 讀 `public_assessments` 時**看不到** `reviewed_by`
- `anon` 完全讀不到 `audit_log`（既有斷言已涵蓋底層表，需確認 `audit_log` 在內）
- 飯店管理員只能對自家飯店的資料執行送審
- 飯店管理員**不能**執行審核動作（角色隔離）

每條斷言 MUST 附反向驗證（憲章原則 IV）。

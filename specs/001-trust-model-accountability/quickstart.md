# Phase 1: 驗證指引

**Feature**: 信任模型與責任歸屬

本文件是**驗證腳本的說明**，不是實作指引。實作細節屬 `tasks.md` 與實作階段。

依憲章原則 IV：驗收看產物，不看宣稱。以下每一項都要有可執行的檢查，
不接受「已完成」的口頭回報。

---

## 前置

```bash
cd api
npm install
# api/.env 需有 DATABASE_URL（Session pooler，埠 5432）
node --env-file=.env scripts/check-db.mjs   # 確認連得上且 schema 現況
```

---

## V1. 資料層：欄位與相容性

```bash
cd api
node --env-file=.env scripts/schema-gap.mjs
```

**預期**：

- `assessments` 出現 `review_status` / `reviewed_at` / `reviewed_by` /
  `review_scope_version`
- `regulation_standards` 出現 `attention_min` / `attention_max`
- `public_assessments` 帶出 `review_status`、`reviewed_at`、
  `review_scope_version`（標 ✓）
- `public_assessments` **未**帶出 `reviewed_by`（標 ✗）

最後一項最重要 —— 帶出來就是個資外洩，違反憲章原則 II。

---

## V2. 資料層：RLS 斷言

```bash
cd api
node --env-file=.env scripts/run-sql.mjs ../db/local/rls_test.sql
```

**預期**：全部斷言通過、腳本以 ROLLBACK 結束、exit code 0。

**同時必須做反向驗證**（憲章原則 IV）：

```bash
# 複製一份，故意把某個新增斷言的預期改錯，確認它會中止並回 exit 1
```

未做反向驗證的斷言不算數 —— 這個專案已經有過一份無論如何都會通過的測試。

---

## V3. 判定邏輯：四態與界線缺失

界線值 `attention_min` / `attention_max` 在專業依據取得前為 `NULL`。
**`NULL` 時 MUST 退回三態，不得報錯、不得猜測。**

驗證情境：

| 情境 | 預期 `status` |
| --- | --- |
| 值在門檻內 | `pass` |
| 值超出門檻，界線為 `NULL` | `attention`（三態行為） |
| 值超出門檻但在界線內 | `attention` |
| 值超出界線 | `beyond_reference` |
| 值為 `NULL` | `pending_review` |

⚠️ 第 2 列是最容易做錯的一項 —— 界線未填時若拋錯或誤判為 `beyond_reference`，
會在資料尚未備妥時對顧客顯示錯誤的嚴重程度。

---

## V4. 審核流程：狀態轉換

以 curl 或測試腳本走完整條路徑：

```
填值 → unreviewed → 審核通過 → reviewed
                  → 審核退回 → 還原至前值（或清空）
reviewed 的資料被修改 → 必須回到 unreviewed
```

**預期**：

- 審核通過後 `review_scope_version` **不為 `NULL`**
- 退回後顧客端該項目**不再顯示被退回的值**
- 曾審核通過的資料被修改後，`review_status` 回到 `unreviewed`

最後一項若沒做，平台的審核責任會延伸到它沒看過的值。

---

## V5. 角色隔離

| 動作 | `hotel_admin` | `internal_ops` | `anon` |
| --- | --- | --- | --- |
| 填自家飯店的值 | ✅ | — | ❌ |
| 填別家飯店的值 | ❌ 403/404 | — | ❌ |
| 執行審核 | ❌ **403** | ✅ | ❌ |
| 讀 `audit_log` | 經端點 | 經端點 | ❌ 直接查表被拒 |

⚠️ 「飯店管理員能執行審核」是本功能最嚴重的可能缺陷 —— 那等於讓飯店自己給自己
蓋章，整個審核維度失去意義。這一項 MUST 有斷言。

---

## V6. 顧客端呈現

部署後對 **bundle 實測**，不看畫面目視、不看 commit 訊息。

```powershell
$u = 'https://within-reach-phi.vercel.app'
$js = [regex]::Match((curl.exe -s $u), 'src="(/assets/[^"]+\.js)"').Groups[1].Value
$b  = curl.exe -s "$u$js"

$b | Select-String "超出參考範圍"        # 要搜得到
$b | Select-String "不符合|不合格"        # 要搜不到
$b | Select-String "not_met"             # 要搜不到（內部名稱也不該進 bundle）
```

**人工檢查**（無法自動化的部分）：

- 「未審核」的呈現不讓人覺得該筆資料有問題
- 審核標示可展開，且展開後同時看得到**查核了什麼**與**不查核什麼**
- 灰階下四種判定狀態仍可分辨
- 螢幕閱讀器能朗讀出審核狀態與判定狀態，不只靠視覺

---

## V7. 憲章遵循性複查

| 原則 | 檢查 |
| --- | --- |
| I | 顧客端無「認證」「合格」「不符合」等措辭；審核範圍說明含 `excludes` |
| II | `reviewed_by` 不在任何顧客端回應；`public_*` view 未用 `SELECT *` |
| III | 四態與審核標示皆不依賴色相，且可被朗讀 |
| IV | 所有新斷言皆附反向驗證；前端變更以 bundle 實測 |
| V | 未審核資料照常呈現；退回後不顯示已知有瑕疵的值 |

---

## 已知不會通過的項目（預期如此）

| 項目 | 原因 |
| --- | --- |
| 第四態實際觸發 | `attention_min` / `attention_max` 尚無專業依據，全為 `NULL` |
| 顧客端顯示具體法規門檻數值 | `verified_by_legal` 46 筆全為 `FALSE` |

這兩項**不是缺陷**，是刻意的等待狀態。驗證時應確認系統在此狀態下行為正確
（退回三態、不顯示數值），而非確認功能已啟用。

# Phase 0: 研究與設計決策

**Feature**: 信任模型與責任歸屬
**Date**: 2026-08-04

規格已無 NEEDS CLARIFICATION，本階段處理的是**設計層級的未知**：
既有結構如何容納新的維度、狀態機如何收斂、以及哪些既有資產可以沿用。

---

## D1. 審核狀態的存放方式

**Decision**: 在 `assessments` 上新增獨立欄位群（`review_status`、`reviewed_at`、
`reviewed_by`、`review_scope_version`、`rejection_reason`），不動 `source`。

**Rationale**:
規格明訂審核狀態與資料來源是兩個正交維度。一筆「飯店已確認」的資料可能尚未審核，
一筆「系統初步偵測」的資料理論上也可經審核。兩者若合併為單一列舉，狀態組合會
隨維度增加而爆炸，且無法回答「所有未審核的資料有哪些」這類查詢。

**Alternatives considered**:
- *合併進 `source`*（如新增 `platform_reviewed` 值）：破壞 `source` 的語意——
  它回答「誰提供的」，不是「誰查過」。也會讓既有的 `SOURCE_DISPLAY_STYLE`
  被迫承載兩種概念
- *另建 `assessment_reviews` 表*：審核與評估是一對一（每筆評估只有最新一次審核
  結論有效），拆表徒增 join 而無收益。歷史審核紀錄由 `audit_log` 承載

---

## D2. 審核退回時顧客端顯示什麼

**Decision**: 退回時還原至該筆資料**上一個已審核通過的值**；若無，則回到「尚無
資訊」。被退回的值移入 `audit_log`，並保留 `rejection_reason` 供飯店端顯示。

**Rationale**:
FR-023 要求退回的資料不得以未通過狀態呈現給顧客。而 Q4 的審核範圍是形式與一致性
查核——被退回代表平台已判定該筆有瑕疵（欄位不全、數值物理上不合理、照片對不上）。
把已知有瑕疵的值繼續展示給顧客，違反原則 V。

還原至上一個已審核值而非直接清空，是為了避免飯店送出一次錯誤更新就摧毀既有的
良好資料。

**Alternatives considered**:
- *保留被退回的值並標示「審核未通過」*：直接違反 FR-023，且「未通過」的標示對
  顧客而言等同負面判定，牴觸原則 I
- *一律清空*：實作最簡單，但會讓一次錯誤送出抹掉先前正確且已審核的資料
- *pending / published 雙表分離*：模型最乾淨，但 Q1 定案為「未審核者照常呈現」，
  代表送出即發布，雙表的分離價值大幅降低，只剩退回時的還原用途——
  而那個需求 `audit_log` 已能滿足

---

## D3. 第四態的內部識別名稱

**Decision**: 使用 `beyond_reference`。**不使用 `not_met`。**

**Rationale**:
規格明訂顯示措辭為「超出參考範圍」，且不得使用合格與否的判定用語。內部識別名稱
雖不直接對外，但它會塑造後續所有人的思考方式，也遲早會出現在錯誤訊息、log、
API 回應或除錯畫面上。`not_met`（不符合）正是規格要避免的語意。

`beyond_reference` 直譯為「超出參考」，與顯示措辭一致，且不含合格判定。

**Alternatives considered**:
- *`not_met`*：`m/salvage-db-work` 的 `migration_status_not_met.sql` 已採用。
  該 migration 的其餘邏輯可沿用，但名稱必須更改
- *`fail` / `non_compliant`*：語意更強，問題更大
- *`out_of_range`*：可接受，但「range」易與級距（tier）的區間混淆

---

## D4. 第四態界線值的存放

**Decision**: 於 `regulation_standards` 新增 `attention_min` / `attention_max`
兩欄，每個項目各自定義。值為 `NULL` 時，該項目維持三態、不觸發第四態。

**Rationale**:
規格定案為每項目獨立定義界線，且首階段僅涵蓋通行相關項目。以 `NULL` 表示
「本項目不啟用第四態」，讓首階段（只填通行項目）到全面啟用之間的差異是**填資料**
而非改結構或改程式碼。

判定函式遇到 `NULL` 界線時 MUST 退回三態行為，不得報錯、不得猜測。

**Alternatives considered**:
- *另建 `attention_bands` 表*：一對一關係，拆表無收益
- *以偏離百分比統一計算*：規格已否決，理由是百分比與實際影響不成比例
- *寫死在程式碼*：界線值需要專業依據且會隨核對結果變動，屬資料非邏輯

---

## D5. 審核範圍的顯式定義與版本

**Decision**: 審核範圍以程式碼中的顯式常數定義（`api/src/lib/review-scope.ts`），
帶版本號；每筆審核紀錄存下當時的 `review_scope_version`。顧客端可查詢版本對應的
範圍說明。

**Rationale**:
Q2 定案為「平台就其審核範圍負責」，**範圍即責任邊界**。若範圍只是隱含在審核人員
的作業習慣或散落的程式碼中，爭議發生時無從界定平台承諾過什麼。

更關鍵的是：範圍會演進。若不記錄版本，範圍一旦擴大，所有歷史審核紀錄的責任範圍
會被追溯性地改變——平台等於對自己從未做過的查核負責。

**Alternatives considered**:
- *範圍存於資料庫表*：範圍是規則不是資料，放程式碼可隨版本控制一起 review，
  且不會出現「資料庫改了但程式沒改」的落差
- *不記版本，只有單一當前範圍*：如上，責任邊界會被追溯性改變

---

## D6. 顧客端如何得知審核範圍

**Decision**: 審核標示須可展開為範圍說明，說明文字取自 `copy.ts` 並對應
`review_scope_version`。不以純圖示或單一詞彙表示。

**Rationale**:
FR-021 明訂「僅告知已審核而不說明範圍」視為違反 FR-017。「已審核」三個字在顧客
眼中的預設解讀是「平台查過這是對的」，而實際範圍只到形式與一致性查核。
不說明範圍，等於讓顧客自行填入一個比實際更強的保證。

**Alternatives considered**:
- *僅顯示徽章*：最省版面，但正是上述問題
- *全文常駐顯示*：資訊密度過高，會擠壓真正的空間資訊

---

## D7. 既有 RLS 與 view 的影響

**Decision**: 新增欄位須同步更新四個 `public_*` view。`reviewed_by` **不**進 view
（個資），其餘進。`rejection_reason` **不**進 view（僅飯店端與營運端可見）。

**Rationale**:
Postgres 建立 view 時即凍結欄位清單，底層表加欄位不會自動帶出——這在
`db/migrations/README.md` 已記錄為維護陷阱。新增欄位若忘記更新 view，症狀是
「前端拿不到但沒有任何錯誤」。

反向的風險更嚴重：若重建 view 時圖方便用 `SELECT *`，`reviewed_by` 與
`ai_estimated_value` 會一併外洩，違反原則 II。

**Alternatives considered**: 無。這是既有架構的既定作法。

---

## D8. 可沿用的既有資產

| 資產 | 可沿用程度 |
| --- | --- |
| `m/salvage-db-work` 的 `migration_status_not_met.sql` | 判定邏輯可參考，**名稱必須改**（見 D3）。已在本機 PG 17.10 測過 |
| 同分支的 `migration_evidence_and_attention_band.sql` | 留意區間的結構設計與 D4 方向一致，可評估直接採用 |
| 同分支的 `migration_platform_review.sql` | 審核層的實作草案。但其設計基於「全部審核才呈現」，與 Q1 定案（未審核者照常呈現）不同，**須重新評估而非直接採用** |
| 同分支的 `migration_assessments_timestamps_and_audit.sql` | `audit_log` 自動寫入的 trigger 是 D2 還原機制的前提，**建議優先採用** |
| `db/local/rls_test.sql` 的斷言框架 | 直接沿用，新增審核維度的斷言 |
| `api/scripts/run-sql.mjs` | 直接沿用，執行 migration 與斷言 |

⚠️ 採用搶救分支的檔案時 MUST 以 cherry-pick 方式取單一檔案，
MUST NOT 合併整條分支——該分支基於舊 `main`，差 27 個檔案。

---

## 未解決但不阻擋設計的項目

| 項目 | 影響 | 處置 |
| --- | --- | --- |
| 法規門檻值未經核對 | 顧客端不得顯示具體數值 | 結構與判定邏輯照做，顯示以開關控制 |
| 第四態界線值未定義 | 第四態不會實際觸發 | `NULL` 界線退回三態（D4），行為明確 |
| 審核人力與量能 | 佇列可能積壓 | Q1 定案已消除阻塞——未審核資料照常呈現，積壓不影響顧客端 |

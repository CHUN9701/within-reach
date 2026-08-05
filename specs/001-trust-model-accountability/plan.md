# Implementation Plan: 信任模型與責任歸屬

**Branch**: `w1/sdd-init` | **Date**: 2026-08-04 | **Spec**: [spec.md](./spec.md)

> 分支名以 `w1/` 前綴為準（憲章：分支名 MUST 帶 agent 前綴）。
> `001-trust-model-accountability` 是**功能目錄名**，不是分支名。

**Input**: Feature specification from `/specs/001-trust-model-accountability/spec.md`

## Summary

在既有的三層來源分級之上，新增**正交的審核維度**：平台對飯店送出的資料做形式與
一致性查核，查核結果與資料來源分開記錄、分開呈現。同時把判定狀態由三態擴充為
四態，新增「超出參考範圍」以區分「不便」與「無法通行」。

技術上分三塊：資料層新增審核欄位與第四態、後端新增送審與審核端點、
前端呈現審核標示與第四態。三塊分屬三條開發線，但共用同一份資料契約。

**這份計畫刻意不含法規門檻值與第四態界線值** —— 那兩組數字需要外部專業依據，
規格明訂不得自行編造。結構先做好，數值後填。

## Technical Context

**Language/Version**: TypeScript（前端 strict）、Node.js 24（後端，原生 TS
type stripping，不可用 constructor parameter property／`enum`／`namespace`）

**Primary Dependencies**: Vite 8 + React 18 + Tailwind CSS v4（前端）、
Express 5 + `pg`（後端）

**Storage**: Supabase PostgreSQL 17.6，RLS + 欄位受限 view

**Testing**: 資料層以 `db/local/rls_test.sql` 的斷言腳本驗證（已 12 個斷言，
可經 `api/scripts/run-sql.mjs` 執行）。前端測試框架尚未建立（M 進行中）

**Target Platform**: 網頁，Vercel（前端）+ 尚未部署（API）

**Project Type**: Web application（前端 + API + 資料庫三層）

**Performance Goals**: 無特殊要求。審核佇列預期為人工作業，非即時

**Constraints**:
- 顧客端不得取得 `ai_estimated_value` / `ai_confidence` / `confirmed_by`
- 判定樣式不得依賴色相，且須可被輔助技術朗讀
- 法規門檻值未經核對前不得對顧客顯示具體數值

**Scale/Scope**: Phase 1 為示範規模（10 間飯店量級）。審核為人工，量能有限，
設計須容忍佇列積壓

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

| 原則 | 本計畫的處理 | 判定 |
| --- | --- | --- |
| **I. 不宣稱提供無障礙認證** | 審核範圍明文限縮為形式與一致性查核（FR-019），明文排除「查證是否符合法規」。第四態措辭為「超出參考範圍」，非「不符合」。內部識別名稱亦不得帶「不符合」語意 | ✅ 通過 |
| **II. AI 估算值絕不當作事實顯示** | 新增欄位全部經顧客端 view 篩選；`reviewed_by` 屬個資，不進 `public_*` view | ✅ 通過 |
| **III. 判定不依賴顏色** | 第四態須沿用既有三重編碼（明度／圖示／線型）並新增可朗讀的文字替代；審核標示同樣不得只靠顏色 | ✅ 通過 |
| **IV. 驗收看產物，不看宣稱** | 資料層變更以斷言腳本驗證並附反向驗證；前端變更以部署後 bundle 實測 | ✅ 通過 |
| **V. 誠實表態優於推測填充** | 未審核資料照常呈現並標示（Q1 決策的直接理由）；審核退回時不以「未通過」狀態呈現給顧客，且不保留已判定為有瑕疵的值 | ✅ 通過 |

**Gate 結論**：無違反，可進入 Phase 0。

⚠️ 一項需持續注意：原則 I 的維持**取決於審核範圍不擴大**。若日後審核範圍向
「查證是否符合法規」移動，本計畫的合規判定即失效，須重新評估並修訂憲章。
因此審核範圍必須是**可版本化的顯式定義**，而非散落在程式碼中的隱含行為。

## Project Structure

### Documentation (this feature)

```text
specs/001-trust-model-accountability/
├── plan.md              # 本檔
├── research.md          # Phase 0：設計決策與替代方案
├── data-model.md        # Phase 1：實體、狀態機、遷移策略
├── quickstart.md        # Phase 1：可執行的驗證情境
├── contracts/
│   ├── customer-api.md  # 顧客端回應形狀的變更
│   ├── hotel-api.md     # 飯店端送審流程
│   └── ops-api.md       # 營運端審核流程
└── checklists/
    └── requirements.md  # 規格品質檢核（已完成）
```

### Source Code (repository root)

```text
db/
├── migrations/
│   ├── migration_review_dimension.sql      # 新增：審核維度欄位與 view 更新
│   ├── migration_status_fourth_state.sql   # 新增：第四態與界線欄位
│   └── ...（既有六份，不得修改）
└── local/
    └── rls_test.sql                        # 擴充：審核維度的 RLS 斷言

api/src/
├── routes/
│   ├── hotels.ts        # 修改：顧客端回應帶出審核狀態
│   ├── assessments.ts   # 修改：判定邏輯支援第四態
│   ├── hotel-admin.ts   # 新增：飯店端送審
│   └── ops.ts           # 新增：營運端審核佇列與審核動作
└── lib/
    ├── tiers.ts         # 既有
    ├── judge.ts         # 新增：四態判定（含界線值缺失時的行為）
    └── review-scope.ts  # 新增：審核範圍的顯式定義與版本

src/
├── api/client.ts        # 修改：轉換審核狀態與第四態
├── constants/
│   ├── assessment.ts    # 修改：STATUS_DISPLAY 加第四態、新增 REVIEW_DISPLAY
│   └── copy.ts          # 修改：審核相關文案與審核範圍說明
├── components/          # 修改：熱點卡與相關元件呈現審核標示
└── admin/               # 新增：飯店端送審介面（W2）
```

**Structure Decision**：維持既有的扁平三層結構（`src/` 前端、`api/` 後端、
`db/` 資料庫），不引入 monorepo。理由與 `docs/PHASE1_開發順序.md` 相同：
共用元件直接 import 即可，monorepo 的建置與維護成本在此規模下是純負擔。

飯店端後台置於 `src/admin/`，與顧客端共用元件但路由分離。

### 三條開發線的分工

| 線 | 本功能的範圍 |
| --- | --- |
| **W1** | `db/migrations/**`、`db/local/rls_test.sql`、`api/**` |
| **W2** | `src/admin/**`、`src/api/client.ts`、`src/api/admin.ts`、`src/constants/copy.ts` |
| **M** | `src/constants/assessment.ts`、`src/components/**`、`src/index.css`、`src/data/hotels.ts`、`.github/workflows/**` |

⚠️ 兩處跨線接觸點，依憲章「每個路徑 MUST 有且只有一個負責 agent」處理：

- **T040**（把 `rls_test.sql` 納入 CI）由 M 執行，但 `rls_test.sql` 屬 W1。
  M 只在 `.github/workflows/` 內**引用**該檔，不得修改其內容
- **Metric 型別擴充**（`src/data/hotels.ts`）由 M 落型別，W2 只做 `client.ts`
  的映射。型別由消費端定義較穩，且該路徑本就屬 M。
  裁示於 2026-08-05，起因為 W2 回報 API 已給 9 個欄位而前端型別僅收 5 個

三線共用 `contracts/` 下的資料契約。**契約變更須由 W1 更新並通知另外兩線**，
不得各自推測。

## Complexity Tracking

> Constitution Check 無違反，本節不適用。

唯一值得記錄的複雜度取捨：

| 取捨 | 為何需要 | 較簡單的方案為何不採用 |
| --- | --- | --- |
| 審核狀態獨立於 `source` 而非合併為單一欄位 | 兩者正交：飯店已確認的資料可能未審核，系統偵測的資料也可能經審核。合併會產生語意不明的組合值 | 合併為單一列舉（如 `hotel_confirmed_reviewed`）在狀態增加時呈組合爆炸，且無法分別查詢「所有未審核的」 |
| 審核範圍以顯式版本記錄，而非隱含於程式碼 | Q2 定案為「平台就其審核範圍負責」。範圍即責任邊界，日後範圍變動時，既有審核紀錄的責任範圍必須維持為當時的範圍 | 不記錄版本則範圍一改，所有歷史審核的責任範圍被追溯性地改變——這在爭議發生時站不住腳 |

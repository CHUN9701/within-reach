# Tasks: 信任模型與責任歸屬

**Input**: Design documents from `/specs/001-trust-model-accountability/`

**Prerequisites**: [plan.md](./plan.md)、[spec.md](./spec.md)、[research.md](./research.md)、
[data-model.md](./data-model.md)、[contracts/](./contracts/)、[quickstart.md](./quickstart.md)

**Tests**: 包含。憲章原則 IV 明訂測試的預期必須寫成會失敗的斷言，且新增測試
必須附反向驗證——這不是選配。

**Organization**: 依使用者故事分組，每組可獨立實作與驗證。

## Format: `[ID] [P?] [Story] Description`

- **[P]**: 可平行（不同檔案、無未完成的相依）
- **[US1/2/3]**: 對應 spec.md 的使用者故事
- 每項標註負責線（W1／W2／M），依 plan.md 的分工

## Path Conventions

```
db/migrations/   db/local/   api/src/     ← W1
src/admin/  src/api/  src/constants/copy.ts  ← W2
src/constants/assessment.ts  src/components/  src/index.css  ← M
```

---

## Phase 1: Setup

**Purpose**: 建立本功能所需的共用定義，不涉及資料庫變更

- [ ] T001 [W1] 建立審核範圍的顯式定義與版本常數於 `api/src/lib/review-scope.ts`，
      內容為 FR-019 的四項查核範圍與一項明文排除（不查證是否符合法規），
      版本命名 `2026-08-A`，並提供依版本查詢的函式
- [ ] T002 [P] [W1] 建立四態判定函式骨架於 `api/src/lib/judge.ts`，
      介面接受 `confirmed_value`、門檻上下界、留意區間上下界與 `measurement_type`

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: 本階段完成前，任何使用者故事都不能開始

- [ ] T003 [W1] 新增 migration `db/migrations/migration_review_dimension.sql`：
      `assessments` 新增 `review_status`（預設 `unreviewed`）、`reviewed_at`、
      `reviewed_by`、`review_scope_version`。既有列不需回填
- [ ] T004 [P] [W1] 新增 migration `db/migrations/migration_status_fourth_state.sql`：
      `assessments.status` 的 CHECK 擴充 `beyond_reference`，
      `regulation_standards` 新增 `attention_min` / `attention_max`（預設 `NULL`）。
      **識別名稱不得使用 `not_met`**
- [ ] T005 [W1] 於 T003 的 migration 內以逐欄列出的方式重建 `public_assessments`
      view，帶出 `review_status` / `reviewed_at` / `review_scope_version`，
      **不帶出 `reviewed_by`**。**不得使用 `SELECT *`**
- [ ] T006 [W1] 以 `api/scripts/run-sql.mjs` 對 Supabase 執行 T003–T005，
      並以 `api/scripts/schema-gap.mjs` 確認 `reviewed_by` 標記為未帶出
- [ ] T007 [W1] 擴充 `db/local/rls_test.sql`：新增斷言驗證 `anon` 讀得到
      `review_status` 與 `review_scope_version`、讀不到 `reviewed_by`、
      讀不到 `audit_log`。**每條斷言須附一次反向驗證**
- [ ] T008 [W1] 實作 JWT 驗簽於 `api/src/lib/auth.ts`，使用 ES256／JWKS
      （端點已就緒，`kid=13b202fb-f46c-4749-b1ba-a19b761b172e`），
      驗證 `exp` 與 `iss`，由 claims 的 `sub` 取得使用者。
      移除 `api/src/routes/assessments.ts` 中由 body 傳入 `user_id` 的作法
- [ ] T009 [W1] 於 `api/src/db.ts` 確認 `set_config('request.jwt.claim.sub', $1, true)`
      的第三個參數為 `true`（交易作用域），並補上斷言防止回歸

**Checkpoint**: 資料層與認證就緒，三條線可平行開始

---

## Phase 3: User Story 1 - 顧客判斷一筆數值能不能信 (Priority: P1) 🎯 MVP

**Goal**: 顧客能分辨每一筆數值的來源分級與平台查核狀態，並得知查核涵蓋的範圍

**Independent Test**: 未曾使用過本平台的受測者，檢視任一飯店頁面後能正確說出
至少一筆「可直接採信」與一筆「需再向飯店確認」的項目，並能說出平台查核了什麼、
不查什麼

### Tests for User Story 1

- [ ] T010 [P] [US1] [W1] 為 `api/src/lib/judge.ts` 撰寫判定測試，
      涵蓋 quickstart V3 的五種情境。**最關鍵的是留意區間為 `NULL` 時退回三態**，
      不得報錯也不得誤判為 `beyond_reference`

### Implementation for User Story 1

- [ ] T011 [US1] [W1] 修改 `api/src/routes/hotels.ts`，
      `GET /api/hotels/:id/assessments` 的回應新增 `review_status`、
      `reviewed_at`、`review_scope_version`，形狀依 `contracts/customer-api.md`
- [ ] T012 [P] [US1] [W1] 新增 `api/src/routes/review-scopes.ts`，
      實作 `GET /api/review-scopes/:version`。回應 MUST 同時含 `items` 與
      `excludes`，版本不存在回 404
- [ ] T013 [US1] [W2] 修改 `src/api/client.ts`，轉換新增的審核欄位與第四態。
      **遇到未認得的 `status` 值時以「尚未判定」處理並照常呈現該項目**，
      不得整筆隱藏
- [ ] T014 [P] [US1] [M] 修改 `src/constants/assessment.ts`：
      `STATUS_DISPLAY` 新增 `beyond_reference`（顯示「超出參考範圍」），
      新增 `REVIEW_DISPLAY` 供審核狀態使用。兩組皆須提供可朗讀的文字替代
- [ ] T015 [P] [US1] [W2] 於 `src/constants/copy.ts` 新增審核相關文案：
      已審核／未審核的標示文字、範圍展開的按鈕文字。
      **「未審核」的措辭不得暗示該資料有問題**
- [ ] T016 [US1] [M] 修改 `src/components/HotspotPopover.tsx`，
      呈現審核標示並可展開為範圍說明（含 `excludes`）。
      展開需 `aria-expanded`、可鍵盤操作
- [ ] T017 [P] [US1] [M] 於 `src/index.css` 為第四態定義樣式，
      沿用三重編碼（明度／圖示／線型），**不得依賴色相**
- [ ] T018 [US1] [M] 人工驗證：灰階下四種判定狀態可分辨、
      螢幕閱讀器可朗讀審核狀態與判定狀態
- [ ] T019 [US1] [M] 部署後對 bundle 實測（quickstart V6）：
      `超出參考範圍` 搜得到，`不符合` / `不合格` / `not_met` 搜不到

**Checkpoint**: 顧客端完整可用。此時飯店端尚未有送審介面，資料仍由既有途徑寫入

---

## Phase 4: User Story 2 - 飯店知道自己送出的資料會如何呈現 (Priority: P2)

**Goal**: 飯店能填值、能預見呈現結果、能看到自家資料的審核狀況與退回理由

**Independent Test**: 飯店人員在送出前能正確說出「這筆送出後顧客會看到什麼」，
送出後能在同一畫面看到該筆的審核狀態

### Tests for User Story 2

- [ ] T020 [P] [US2] [W1] 於 `db/local/rls_test.sql` 新增斷言：
      飯店管理員只能對自家飯店的資料填值，跨飯店寫入被拒。附反向驗證

### Implementation for User Story 2

- [ ] T021 [US2] [W1] 新增 `api/src/routes/hotel-admin.ts`，
      實作 `PATCH /api/admin/assessments/:id`。後端自動設定 `source`、
      由 `judge.ts` 判定 `status`、**將 `review_status` 重設為 `unreviewed`**
      （即使先前已審核通過），並寫入 `audit_log`
- [ ] T022 [P] [US2] [W1] 於同檔實作 `GET /api/admin/hotels/:id/pending`。
      **回應不得含 `regulation_threshold`** —— 法規門檻未經核對，飯店端也是對外
- [ ] T023 [P] [US2] [W1] 於同檔實作 `GET /api/admin/hotels/:id/review-status`，
      退回項目取自 `audit_log`
- [ ] T024 [P] [US2] [W1] 於同檔實作 `PATCH /api/admin/hotels/:id/consent`
- [ ] T025 [US2] [W2] 建立 `src/api/admin.ts`，集中所有後台 API 呼叫與
      Authorization header 的夾帶。**身分只在此一處決定**
- [ ] T026 [US2] [W2] 建立 `src/admin/` 路由與版面骨架
- [ ] T027 [US2] [W2] 實作逐項填值表單於 `src/admin/`，
      **送出前顯示該筆資料將如何呈現給顧客**（FR-009）
- [ ] T028 [P] [US2] [W2] 實作審核狀況檢視於 `src/admin/`，含退回理由與可修正的
      具體說明
- [ ] T029 [P] [US2] [W2] 實作 PDPA 同意流程於 `src/admin/`，**不可預設勾選**

**Checkpoint**: 飯店可自助填值並看見審核狀況。此時審核仍需以資料庫直接操作

---

## Phase 5: User Story 3 - 爭議發生時可追溯責任 (Priority: P3)

**Goal**: 營運端能審核、退回並附理由，且任一筆數值的變更歷程可完整追溯

**Independent Test**: 給定任一筆顧客端可見的數值，營運人員能在 1 分鐘內取得
其完整變更歷程與各次變更的責任人，並能回答平台對它做過何種程度的查核

### Tests for User Story 3

- [ ] T030 [P] [US3] [W1] 於 `db/local/rls_test.sql` 新增斷言：
      **飯店管理員執行審核動作時被拒**。附反向驗證。
      這是本功能最嚴重的可能缺陷——飯店自己給自己蓋章
- [ ] T031 [P] [US3] [W1] 撰寫退回還原的測試：有前值時還原至上一個 `reviewed` 值、
      無前值時清空至 `unverified` / `pending_review`

### Implementation for User Story 3

- [ ] T032 [US3] [W1] 自 `m/salvage-db-work` cherry-pick
      `migration_assessments_timestamps_and_audit.sql`（`audit_log` 自動寫入的
      trigger 是退回還原的前提），於 Supabase 執行並驗證。
      **僅取單一檔案，不得合併整條分支**
- [ ] T033 [US3] [W1] 新增 `api/src/routes/ops.ts`，
      實作 `GET /api/ops/review-queue`，含 `previously_reviewed` 標記
- [ ] T034 [US3] [W1] 於同檔實作 `POST /api/ops/assessments/:id/review`。
      通過時**必須寫入 `review_scope_version`**，版本無法解析時拒絕整筆並回 500，
      **不得靜默寫成 `NULL`**
- [ ] T035 [US3] [W1] 實作退回的還原邏輯：自 `audit_log` 取上一個 `reviewed` 值
      還原，無則清空；退回紀錄含 `reason` 與 `rejected_value`。
      `reason` 缺失或過短回 400
- [ ] T036 [P] [US3] [W1] 於同檔實作 `GET /api/ops/assessments/:id/history`。
      **「未查核」須為明確的回答**，不得以欄位為空含糊帶過

**Checkpoint**: 完整閉環——飯店填值、平台審核、顧客分層檢視、爭議可追溯

---

## Phase 6: Polish & Cross-Cutting

- [ ] T037 [P] [W1] 更新 `docs/API_CONTRACT.md`，將本功能的三份契約併入
- [ ] T038 [P] [W1] 更新 `README.md` 的 Stage 表與「尚未處理的問題」
- [ ] T039 [P] [W1] 更新 `docs/AGENT_DIVISION.md` 的檔案領域表，
      納入 `src/admin/**`、`api/src/routes/ops.ts` 等新路徑
- [ ] T040 [P] [M] 將 `rls_test.sql` 納入 CI（`.github/workflows/`），
      每次 PR 自動執行斷言
- [ ] T041 [W1] 更新 `docs/SALVAGE_TRIAGE.md`，記錄 `migration_platform_review.sql`
      因 Q1 定案（未審核者照常呈現）而**不採用**，其設計基於「全部審核才呈現」

---

## Dependencies

```
Phase 1 (T001-T002)
   ↓
Phase 2 (T003-T009)  ← 阻塞全部
   ↓
   ├─→ Phase 3 US1 (T010-T019)  🎯 MVP，可獨立交付
   ├─→ Phase 4 US2 (T020-T029)  需要 T008 JWT
   └─→ Phase 5 US3 (T030-T036)  需要 T032 audit trigger
                    ↓
              Phase 6 (T037-T041)
```

**故事間的相依**：三個故事在 Phase 2 完成後**可平行進行**。
US2 與 US3 不依賴 US1 的前端工作；US3 的審核動作在 US2 的送審介面完成前，
可用 curl 驗證。

**唯一的跨故事硬相依**：T032（`audit_log` trigger）是 T035（退回還原）的前提。

---

## Parallel Execution Examples

**Phase 2 內**：T003 與 T004 是不同 migration 檔案，可平行撰寫，
但 T006 執行時須依序（T003 → T004 → T005）。

**Phase 3 內**（三條線同時）：

```
W1: T011（顧客端端點）、T012（範圍端點）
W2: T013（轉換層）、T015（文案）
M:  T014（顯示常數）、T017（樣式）
```

T016 需等 T013／T014／T015 完成。T019 需等部署。

**Phase 4 內**：T022／T023／T024 為不同端點可平行；
T028／T029 為不同畫面可平行。

---

## Implementation Strategy

### MVP 範圍：Phase 1 + Phase 2 + Phase 3（US1）

交付「顧客能分辨資料可信度與查核狀態」。此時審核由資料庫直接操作、
飯店仍以既有途徑填值，但**顧客端的信任模型已完整且誠實**。

這是最小的有價值切片：它獨立解決了「平台的資料憑什麼比飯店官網可信」這個問題。

### 增量順序

```
1. MVP（US1）        → 顧客端可用，可對外展示
2. US2               → 飯店自助，解除人工代填
3. US3               → 審核流程與追溯，閉環完成
4. Polish            → 文件與 CI
```

### 兩項不由本計畫解除的阻塞

| 項目 | 影響 |
| --- | --- |
| 法規門檻值未經核對（`verified_by_legal` 46 筆全 `FALSE`） | 顧客端不顯示具體法規數值 |
| 第四態界線值未定義（`attention_min` / `attention_max` 全 `NULL`） | 第四態不會實際觸發 |

兩者皆需外部專業依據，**不得自行編造**。所有任務在此狀態下仍應完成並可驗證——
系統的正確行為是「退回三態」與「不顯示數值」，而非報錯或停擺。

**建議與法規核對合併為一次委外**，且現在就啟動，不必等開發進度。

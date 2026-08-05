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

⚠️ 本階段兩個檔案皆為**全新檔案**。憲章技術約束：API 以 Node 原生 TypeScript
執行，**MUST NOT 使用 `enum`／`namespace`／constructor parameter property**。
`tsc --noEmit` 抓不到這類問題，兩檔完成後 MUST 實際啟動一次 API 確認。

- [x] T001 [W1] 建立審核範圍的顯式定義與版本常數於 `api/src/lib/review-scope.ts`，
      內容為 FR-019 的四項查核範圍與一項明文排除（不查證是否符合法規），
      版本命名 `2026-08-A`，並提供依版本查詢的函式。
      列舉值以 `as const` 物件表達，不得用 `enum`
- [x] T002 [P] [W1] 建立四態判定函式骨架於 `api/src/lib/judge.ts`，
      介面接受 `confirmed_value`、門檻上下界、留意區間上下界與 `measurement_type`。
      **MUST 明確定義開閉區間語意，交界值只能命中一個狀態**——憲章技術約束已因
      `BETWEEN` 的交界值同時命中兩組而明令禁用該寫法，四態判定屬同一類缺陷。
      區間語意須寫在函式的 doc comment 內，由 T010 的交界值測項驗證

**Phase 1 驗收紀錄（2026-08-05）** —— 依憲章原則 IV，勾選的依據是產物而非宣稱：

- `npm run typecheck`（tsc --noEmit）exit 0
- 以 Node 24.19.0 **原生 TS type stripping 實際載入兩個模組**成功
  —— 這一步才驗得到 `enum`／`namespace`／constructor parameter property，
  `tsc` 抓不到
- quickstart V3 五種情境 + 交界值 + `max` 型項目 + `compound`／`tiered`／未知
  型別退回 `pending_review` + 界線設定錯誤拋 500，共 **18 條斷言全數通過**
- **反向驗證**：將「界線為 NULL → attention」的預期故意寫成 `beyond_reference`，
  確認斷言確實中止（非靜默通過）

⚠️ 上述斷言目前跑在暫時腳本中，**尚未落入版控**。T010 會把它們寫成
`api/` 內的正式測試檔並納入可重複執行的路徑。在那之前，這份驗收只證明
「當時可通過」，不構成回歸保護。

---

## Phase 2: Foundational (Blocking Prerequisites)

**⚠️ CRITICAL**: 本階段完成前，任何使用者故事都不能開始

- [x] T003 [W1] 新增 migration `db/migrations/migration_review_dimension.sql`：
      `assessments` 新增 `review_status`（預設 `unreviewed`）、`reviewed_at`、
      `reviewed_by`、`review_scope_version`。既有列不需回填
- [x] T004 [P] [W1] 新增 migration `db/migrations/migration_status_fourth_state.sql`：
      `assessments.status` 的 CHECK 擴充 `beyond_reference`，
      `regulation_standards` 新增 `attention_min` / `attention_max`（預設 `NULL`）。
      **識別名稱不得使用 `not_met`**
- [x] T005 [W1] 於 T003 的 migration 內以逐欄列出的方式重建 `public_assessments`
      view，帶出 `review_status` / `reviewed_at` / `review_scope_version`，
      **不帶出 `reviewed_by`**。**不得使用 `SELECT *`**
- [x] T006 [W1] 以 `api/scripts/run-sql.mjs` 執行 T003–T005，
      並以 `api/scripts/schema-gap.mjs` 確認 `reviewed_by` 標記為未帶出。
      ⚠️ **目前只在本機 PostgreSQL 17.10 執行過，尚未對 Supabase 執行**
- [x] T007 [W1] 擴充 `db/local/rls_test.sql`：新增斷言驗證 `anon` 讀得到
      `review_status` 與 `review_scope_version`、讀不到 `reviewed_by`、
      讀不到 `audit_log`。**每條斷言須附一次反向驗證**。斷言數 12 → 23
- [ ] T008 [W1] 實作 JWT 驗簽於 `api/src/lib/auth.ts`，使用 ES256／JWKS
      （端點已就緒，`kid=13b202fb-f46c-4749-b1ba-a19b761b172e`），
      驗證 `exp` 與 `iss`，由 claims 的 `sub` 取得使用者。
      移除 `api/src/routes/assessments.ts` 中由 body 傳入 `user_id` 的作法
- [x] T009 [W1] 於 `api/src/db.ts` 確認 `set_config('request.jwt.claim.sub', $1, true)`
      的第三個參數為 `true`（交易作用域），並補上斷言防止回歸。
      斷言寫在 `api/scripts/check-txn-scope.mjs`——**行為斷言而非讀原始碼**：
      連續兩次 `withRole`，第二次不帶 `userId`，若身分仍讀得到就是殘留。
      反向驗證已跑過：改為 `false` 時第二次讀到上一個使用者的身分

**Checkpoint**: 資料層就緒，**但 T008 未完成**——三條線中依賴身分的部分仍不能開始。

⚠️ Phase 2 目前 **6 / 7 完成**，唯一未完成的 T008 是 API 不能部署的原因，
且它需要真實的 Supabase JWKS 端點，本機的 `auth_stub` 是 session 變數替身，
測不到真實驗簽。**不依賴身分的 US1（Phase 3）可以開始。**

---

## Phase 3: User Story 1 - 顧客判斷一筆數值能不能信 (Priority: P1) 🎯 MVP

**Goal**: 顧客能分辨每一筆數值的來源分級與平台查核狀態，並得知查核涵蓋的範圍

**Independent Test**: 未曾使用過本平台的受測者，檢視任一飯店頁面後能正確說出
至少一筆「可直接採信」與一筆「需再向飯店確認」的項目，並能說出平台查核了什麼、
不查什麼

### Tests for User Story 1

- [ ] T010 [P] [US1] [W1] 為 `api/src/lib/judge.ts` 撰寫判定測試，
      涵蓋 quickstart V3 的五種情境。**最關鍵的是留意區間為 `NULL` 時退回三態**，
      不得報錯也不得誤判為 `beyond_reference`。
      另 MUST 涵蓋**交界值測項**：值恰等於門檻上下界與留意區間上下界時，
      斷言其只命中一個狀態（依 T002 定義的開閉區間語意）。
      **每條斷言須附一次反向驗證**（憲章原則 IV）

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
      螢幕閱讀器可朗讀審核狀態與判定狀態（SC-004）。
      同時驗收 SC-001：請一位未曾使用過本平台的受測者檢視任一飯店頁面，
      能正確說出至少一筆「可直接採信」與一筆「需再向飯店確認」的項目
- [ ] T019 [US1] [M] 部署後對 bundle 實測（quickstart V6）。
      **前置：MUST 先確認 bundle 雜湊已改變**（憲章部署規則），雜湊未變則整項驗收
      無效，不得繼續。
      搜尋斷言：`超出參考範圍` 搜得到；`不符合` / `不合格` / `not_met` 搜不到；
      並依 FR-002 一併確認 `認證` / `合格` / `安全` / `檢測` / `實測` 搜不到
- [ ] T044 [P] [US1] [W3] 為 SC-002 建立可自動執行的驗收：顧客端所有含數值的項目
      **100% 帶來源標示**。以走訪渲染後 DOM 的斷言實作，缺 `source` 即失敗。
      **附一次反向驗證**（暫時移除一筆的 source，確認斷言確實中止）

**Checkpoint**: 顧客端完整可用。此時飯店端尚未有送審介面，資料仍由既有途徑寫入

---

## Phase 4: User Story 2 - 飯店知道自己送出的資料會如何呈現 (Priority: P2)

**Goal**: 飯店能填值、能預見呈現結果、能看到自家資料的審核狀況與退回理由

**Independent Test**: 飯店人員在送出前能正確說出「這筆送出後顧客會看到什麼」，
送出後能在同一畫面看到該筆的審核狀態

### Tests for User Story 2

- [ ] T020 [P] [US2] [W1] 於 `db/local/rls_test.sql` 新增斷言：
      飯店管理員只能對自家飯店的資料填值，跨飯店寫入被拒。附反向驗證
- [ ] T043 [P] [US2] [W1] 實作並斷言 FR-012／SC-007：未同意公開的飯店，
      顧客端查詢 MUST 回傳與「該飯店不存在」**完全相同的 404**——狀態碼、
      回應主體、耗時特徵皆不得可區分（憲章原則 V：找不到與無權存取回相同 404）。
      於 `api/src/routes/hotels.ts` 實作，並在 `db/local/rls_test.sql` 補斷言
      驗證 `anon` 讀不到未同意公開的列。**附一次反向驗證**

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
- [ ] T031 [US3] [W1] 撰寫退回還原的測試：有前值時還原至上一個 `reviewed` 值、
      無前值時清空至 `unverified` / `pending_review`。**每條斷言須附一次反向驗證**
      （憲章原則 IV）。⚠️ 本項需 T032 的 `audit_log` trigger 先就緒，**不可與 T032
      平行**，故不標 [P]
- [ ] T042 [US3] [W1] 實作並斷言 FR-010 與 US3 驗收情境 3：**變更歷程不可刪除**。
      ⚠️ 需 T032 先建立 `audit_log`，**不可與 T032 平行**，故不標 [P]。
      對 `audit_log` `REVOKE DELETE`／`REVOKE TRUNCATE`（`anon`、`authenticated`
      與飯店管理員角色皆是），並於 `db/local/rls_test.sql` 補斷言：
      任何非擁有者角色執行 `DELETE FROM audit_log` MUST 被拒且不影響列數。
      **附一次反向驗證**。
      這是目前**唯一零覆蓋的不可協商需求**——沒有它，FR-010 只是文件上的宣稱

### Implementation for User Story 3

- [ ] T032 [US3] [W1] 自 `m/salvage-db-work` cherry-pick
      `migration_assessments_timestamps_and_audit.sql`（`audit_log` 自動寫入的
      trigger 是退回還原的前提），於 Supabase 執行並驗證。
      **僅取單一檔案，不得合併整條分支**。
      ⚠️ **執行前 MUST 先確認該檔不含 `security_invoker`**——M 已實測該分支的
      `security_invoker` 會讓顧客端端點回 500。若該檔含有，MUST 剝除後再執行，
      並於 `docs/SALVAGE_TRIAGE.md` 記錄剝除的理由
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
- [ ] T040 [P] [W3] 將 `rls_test.sql` 納入 CI（`.github/workflows/`），
      每次 PR 自動執行斷言。
      **阻塞已解除（2026-08-05）**：該腳本原本以絕對筆數斷言，資料庫只要有
      `seed_dev.sql` 的資料就必然失敗，納入 CI 會得到一個永遠失敗的測試。
      已改為將每條計數限定在測試自建的固定 UUID 上，並在含 seed 資料的庫上
      實測通過。CI 的資料庫不再需要是乾淨的。
      ⚠️ `.github/workflows/**` 由 M 移交給 W3，`.github/` 其餘部分仍屬 M
- [ ] T041 [W1] 更新 `docs/SALVAGE_TRIAGE.md`，記錄 `migration_platform_review.sql`
      因 Q1 定案（未審核者照常呈現）而**不採用**，其設計基於「全部審核才呈現」

---

## Dependencies

```
Phase 1 (T001-T002)
   ↓
Phase 2 (T003-T009)  ← 阻塞全部
   ↓
   ├─→ Phase 3 US1 (T010-T019, T044)  🎯 MVP，可獨立交付
   ├─→ Phase 4 US2 (T020-T029, T043)  需要 T008 JWT
   └─→ Phase 5 US3 (T030-T036, T042)  需要 T032 audit trigger
                    ↓
              Phase 6 (T037-T041)
```

**故事間的相依**：三個故事在 Phase 2 完成後**可平行進行**。
US2 與 US3 不依賴 US1 的前端工作；US3 的審核動作在 US2 的送審介面完成前，
可用 curl 驗證。

**跨故事硬相依**：T032（`audit_log` trigger）是下列三項的前提：

- T035（退回還原）
- **T031（退回還原的測試）**——無 trigger 則 `audit_log` 無資料可還原，測試跑不起來
- **T042（`audit_log` 不可刪除的斷言）**——表尚未建立前無從斷言

因此 **T032 MUST 早於 T031、T035、T042**，三者皆不可與 T032 平行。

**Phase 1 內部相依**：T010 的交界值測項依賴 T002 定義的開閉區間語意，
T002 未定義前 T010 無法寫出確定的斷言。

---

## Parallel Execution Examples

**Phase 2 內**：T003 與 T004 是不同 migration 檔案，可平行撰寫，
但 T006 執行時須依序（T003 → T004 → T005）。

**Phase 3 內**（三條線同時）：

```
W1: T011（顧客端端點）、T012（範圍端點）
W2: T013（轉換層）、T015（文案）
M:  T014（顯示常數）、T017（樣式）
W3: T044（SC-002 來源標示斷言）
```

⚠️ T044 由 W3 負責，但**它是測試，不是元件變更**：W3 渲染 M 的元件並斷言，
**不修改任何 `src/components/**`**。斷言失敗代表某個元件輸出了沒有 `source`
的數值——那時 W3 回報給 M，由 M 修。測試線讀得到全部程式碼，但只寫測試檔。
（本項歸屬 2026-08-05 由 [M] 更正為 [W3]，先前 tasks.md 與工作指派不一致。）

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

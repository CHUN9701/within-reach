<!--
Sync Impact Report
==================
Version change: (未初始化範本) → 1.0.0
Bump rationale: MAJOR — 首次批准，由範本轉為具體治理文件。

Principles defined (5):
  [PRINCIPLE_1] → I. 不宣稱提供無障礙認證（不可協商）
  [PRINCIPLE_2] → II. AI 估算值絕不當作事實顯示（不可協商）
  [PRINCIPLE_3] → III. 判定不依賴顏色（不可協商）
  [PRINCIPLE_4] → IV. 驗收看產物，不看宣稱
  [PRINCIPLE_5] → V. 誠實表態優於推測填充

Sections defined:
  [SECTION_2_NAME] → 技術約束
  [SECTION_3_NAME] → 開發流程

Sources: README.md §1.2（三條紅線）、§10（工程慣例）、
         docs/AGENT_DIVISION.md、docs/DEPLOY_CHECKLIST.md、
         開發企劃書 1.1／1.2／1.3／3.2.1／3.2.2／7／11.2／11.4 節

Deferred / TODO: 無。所有 placeholder 皆已填入具體值。

Follow-up: 後續 spec 需明示其如何滿足原則 I–III；牴觸者不得進入 plan 階段。
-->

# WITHIN REACH Constitution

## Core Principles

### I. 不宣稱提供無障礙認證（不可協商）

本平台 MUST NOT 對外宣稱提供無障礙認證、合格判定或安全保證。
顧客端呈現的 MUST 是「資料來源的可信度」，不是絕對的合格／不合格。

面向顧客的文字 MUST NOT 使用「認證」「認證通過」「合格」「檢測」「實測」
「安全」「最⋯」等具宣稱意涵的措辭。適用範圍**不限於**文案常數，還包含
`<title>`、`<meta description>`、`aria-label`、`alt`、按鈕文字、錯誤訊息、
促銷代碼與部署網址。

否定式用法（例：「非官方無障礙認證」「不構成任何合格與否的判定」）MUST 被視為
合規且必要 —— 免責聲明的作用正是明講平台不提供什麼，改成模糊說法會使其失效。

*理由：* 開發企劃書 1.1、1.3 節。平台的價值在於誠實標示資料來源，一旦宣稱認證，
責任歸屬與法律風險的性質完全改變，而平台不具備做出該判定的資格。

### II. AI 估算值絕不當作事實顯示（不可協商）

`ai_estimated_value` 與 `ai_confidence` MUST NOT 出現在任何顧客端回應。

RLS 是 row-level，**無法隱藏欄位**。欄位隔離 MUST 完全依靠欄位受限的 view
（`public_*`），並 MUST 對底層表 `REVOKE` `anon` 與 `authenticated` 的權限。
顧客端端點 MUST NOT 直接查詢底層表。

任何顯示給顧客的數值 MUST 帶有 `source` 欄位。缺少 `source` 的數值等同於
沒有信任標示，MUST 視為違反本原則。

*理由：* 開發企劃書 3.2.1、3.2.2、7 節。AI 初判是成本控制手段，不是資料來源；
把推估值呈現為事實會讓整個信任分層失去意義。

### III. 判定不依賴顏色（不可協商）

判定結果 MUST 以三重編碼呈現：明度、圖示、線型。三者 MUST NOT 依賴色相。
灰階列印與色盲使用者 MUST 能分辨所有判定狀態。

`SOURCE_DISPLAY_STYLE` 與 `STATUS_DISPLAY` MUST 是全站唯一的樣式來源，
元件內 MUST NOT 各自寫死判斷邏輯。

*理由：* 開發企劃書 4.2 節。這是無障礙產品；若平台自身不可及，其主張不成立。

### IV. 驗收看產物，不看宣稱

功能是否完成 MUST 以可驗證的產物為準，MUST NOT 以 commit 訊息、PR 標題或
Dashboard 顯示為準。

具體規則：

- 前端功能 MUST 對部署後的 bundle 實測。未被任何元件 import 的常數會被
  tree-shake，畫面與程式碼都看不出差別
- 部署 MUST 先確認 bundle 雜湊已改變，再進行其餘驗收
- 測試的預期 MUST 寫成會失敗的斷言，MUST NOT 寫在註解裡由人眼比對
- 新增或修改測試 MUST 附一次反向驗證（故意使其失敗並確認確實中止）

*理由：* 專案已發生三次同類事故：免責聲明文案存在卻從未顯示、
`main` 合併後線上毫無變化、一份預期寫錯三個月而測試始終通過。
**一份無法失敗的測試通過了，不構成驗證。**

### V. 誠實表態優於推測填充

沒有可信來源時 MUST 明確表態，MUST NOT 以推測值填充。

- `source` 為 `unverified` 的項目 MUST NOT 顯示數值
- `regulation_tier_id` 為 `NULL` 時 MUST 顯示「尚未評分」或隱藏級距區塊，
  MUST NOT 顯示「不符合」
- 找不到與無權存取 MUST 回傳相同的 404，MUST NOT 讓客戶端據此推論資料是否存在
- 級距查不到時 MUST 明確報錯，MUST NOT 讓 `regulation_tier_id` 靜默寫成 `NULL`
  —— 那會讓「誠實表態」與「系統錯誤」無法區分

*理由：* 開發企劃書 1.3 節。三層信任架構的價值在於使用者知道哪些資料可信；
以推測值填空會使整個分層淪為裝飾。

## 技術約束

**資料存取**

- 顧客端一律查 `public_*` view；API MUST 以 `withRole()` 切換角色。API 以資料庫
  擁有者連線，不切換會繞過所有 RLS 且**不會報錯**
- `set_config('request.jwt.claim.sub', $1, true)` 第三個參數 MUST 為 `true`
  （交易作用域）。`false` 會讓身分殘留在連線上，連線池環境下造成隨機越權
- 級距判定 MUST 只比對 `min_percent` 並取 `tier_order` 最高組，MUST NOT 使用
  `BETWEEN` —— 交界值會同時命中兩組並取到較低那組
- 級距判定邏輯 MUST 只存在後端一處；前端 MUST 使用 API 回傳的 `tier_label`

**資料庫演進**

- 已執行過的 migration MUST NOT 被修改，只能新增檔案
- 查詢跨 schema 物件 MUST 使用 `pg_catalog`，MUST NOT 使用 `information_schema`
  —— 後者依角色權限過濾，會產生 false negative（回報「沒有外鍵」而外鍵其實存在）

**程式碼**

- 面向使用者的字串 MUST 取自集中的文案常數，MUST NOT 在元件內硬編碼 ——
  措辭受原則 I 約束，集中才審查得動
- API 使用 Node 原生 TypeScript 執行，MUST NOT 使用 constructor parameter
  property、`enum`、`namespace`。`tsc --noEmit` 抓不到這類問題，改動後 MUST
  實際啟動一次

**環境**

- Supabase 連線 MUST 使用 Session pooler（埠 5432），MUST NOT 使用
  Transaction pooler（6543）
- `VITE_` 前綴的變數會被打包進公開 bundle。`service_role` key MUST NOT 出現在
  前端任何位置

## 開發流程

**多 agent 協作**

- 每個 agent MUST 有獨立工作目錄（`git worktree`）。共用目錄會導致 commit 落在
  他人分支並掃入他人未完成的變更
- 分支名 MUST 帶 agent 前綴（`w1/`、`w2/`、`m/`）
- 每個路徑 MUST 有且只有一個負責 agent；未列於分工表的新路徑歸建立者所有，
  並 MUST 於同一個 PR 補入分工表

**變更與合併**

- 變更 MUST 走 branch + PR，保留變更理由以供回溯
- **只有人類執行合併。** Agent MUST NOT 自行合併，MUST NOT 直接推送 `main`
- 涉及面向顧客文案的 PR MUST 於標題標注 `[COPY]`

**部署**

- MUST 僅透過 Git Integration 部署。MUST NOT 使用 CLI 手動部署 —— 那會將當下
  工作目錄的內容送上線，使線上狀態無法從 git 追溯
- 部署後 MUST 依 `docs/DEPLOY_CHECKLIST.md` 驗收，且 MUST 先確認 bundle 雜湊
  已改變

**遇到需要人類決策的事項**

- Agent MUST NOT 自行決定產品定位、法規數值或責任歸屬
- MUST 將待決事項寫入相關文件，並改做同一條線上不需該決策的項目

## Governance

本憲章**優先於所有其他實務慣例**。與憲章衝突的既有做法 MUST 被修正，
而非用來作為例外的先例。

**修訂程序**

1. 修訂 MUST 以 PR 提出，並說明變更理由與影響範圍
2. 標記為「不可協商」的原則（I、II、III）之移除或實質弱化 MUST 由專案負責人
   明示批准，且 MUST 於 PR 內文載明法律與產品風險評估
3. 修訂通過後 MUST 更新版本號與 `Last Amended` 日期

**版本規則**（語意化版本）

- MAJOR：移除或重新定義原則、不向後相容的治理變更
- MINOR：新增原則或章節、實質擴充既有指引
- PATCH：釐清用語、修正錯字、非語意調整

**遵循性審查**

- 每一份 spec MUST 說明其如何滿足原則 I–III；無法說明者 MUST NOT 進入 plan 階段
- PR 審查 MUST 確認未引入違反本憲章的內容
- 例外 MUST 於程式碼或文件中明確記錄，並附上為何無法遵循的理由；
  MUST NOT 以「暫時」為由略過記錄

**未解決的治理風險**

`regulation_standards.verified_by_legal` 目前 46 筆全為 `FALSE`。
在法務或無障礙專業顧問核對完成前，顧客端 MUST NOT 顯示具體法規數值。
免責聲明措辭亦 MUST 經法律顧問確認（開發企劃書 11.2、11.4 節）。
此二項為外部工作，不因任何開發進度而解除。

執行期的開發指引見 `README.md` 與 `docs/` 下的文件。

**Version**: 1.0.0 | **Ratified**: 2026-08-04 | **Last Amended**: 2026-08-04

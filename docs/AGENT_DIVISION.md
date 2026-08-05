# 多機／多 agent 分工

三個 Claude agent 同時開發：**W1 / W2（Windows）、M（Mac）**。

分工以「**檔案領域**」切，不以功能切 —— 衝突不是來自同時工作，而是同時碰同一個
檔案。**每個路徑都必須有且只有一個主人**，沒有「共同負責」這種欄位。

---

## ⛔ 規則 1：一個 agent 一個工作目錄

**同一台機器上的兩個 agent 絕對不可共用同一個資料夾。**

這不是理論，已經發生兩次事故（見文末事故紀錄）。Git 的分支與暫存區是
**工作目錄的狀態**，不是 process 的狀態，沒有任何機制能隔離同一目錄下的
兩個使用者。

```bash
# 從主 clone 執行，為第二個 agent 開獨立工作目錄
git worktree add ../thsc-agent2 -b <分支名> main
git worktree list                    # 查看目前所有工作目錄
git worktree remove ../thsc-agent2   # 該分支收工後移除
```

同一條分支不能同時被兩個 worktree 簽出 —— 這正是我們要的保護。

## ⛔ 規則 2：分支名一律加 agent 前綴

已經發生過兩個 agent 各自建了同名的 `chore/vercel-config`。

| Agent | 前綴 | 例 |
| --- | --- | --- |
| W1 | `w1/` | `w1/admin-endpoints` |
| W2 | `w2/` | `w2/photo-upload` |
| M | `m/` | `m/eslint-prettier` |

型別（`feat` / `fix` / `chore` / `docs`）接在前綴後：`w2/feat-photo-upload`。

## ⛔ 規則 3：`git commit` 會提交整個暫存區

即使 `git add` 只指定了自己的檔案，`git commit` 提交的是**整個 index**。
別人先 `add` 進去、還沒 commit 的東西會被你一起提交並蓋上你的訊息。

遵守規則 1 就不會遇到。萬一發生：`git reset --soft HEAD~1` 退回重來，
內容不會遺失。

---

## 檔案領域表（完整，無未指派路徑）

**表上沒列到的新路徑 = 建立者所有**，並在同一個 PR 補進本表。

> **2026-08-05 異動**：新增 W3（測試與驗收）；`src/admin/**` 與
> `.github/workflows/**` 移交 W3；**M 暫停工作**，其路徑由 W2 代管，
> 條件見下方「M 休息期間的代管」。

| 路徑 | 主人 | 說明 |
| --- | --- | --- |
| `api/**`（除 `api/test/**`） | **W1** | 含 `api/README.md`、`api/scripts/**` |
| `db/**` | **W1** | 含 `db/migrations/README.md`。**已跑過的 migration 不可修改**，只能新增檔案 |
| `docs/API_CONTRACT.md` | **W1** | 契約由實作者維護 |
| `.specify/**`、`specs/**` | **W1** | 憲章與規格 |
| `src/api/client.ts` | **W2** | 顧客端轉換層。W1 改動 API 形狀時開 issue 請 W2 改，不要直接動 |
| `src/api/admin.ts` | **W2** | 後台的 API 呼叫，新檔 |
| `src/constants/copy.ts` | **W2** | 見下方「共用檔的例外」 |
| `src/admin/**` | **W3** | 後台前端。2026-08-05 由 W2 移交——W2 手上兩個 P0 都在關鍵路徑上 |
| `api/test/**`、測試框架設定 | **W3** | 測試與驗收基建 |
| `.github/workflows/**` | **W3** | CI。2026-08-05 由 M 移交 |
| `src/components/**` | **M**（W2 代管） | 顧客端元件 |
| `src/index.css` | **M**（W2 代管） | 色彩 token 與視覺 |
| `src/App.tsx`、`src/main.tsx`、`src/hooks/**` | **M**（W2 代管） | 顧客端組裝與狀態 |
| `src/data/hotels.ts` | **M**（W2 代管） | 型別與 mock 資料 |
| `src/constants/assessment.ts` | **M**（W2 代管） | `SOURCE_DISPLAY_STYLE` / `STATUS_DISPLAY`，全站唯一來源 |
| `src/lib/**` | **M**（W2 代管） | 含 `measure.ts` |
| `index.html`、`public/**` | **M**（W2 代管） | 含 `robots.txt`。⚠️ `<title>` 與 `<meta description>` 屬**面向顧客文案**，改動受措辭規則約束 |
| `.github/**`（`workflows` 之外）、根目錄工具設定（eslint / prettier / vitest / `.gitattributes`） | **M**（W2 代管） | 品質基建 |
| `vercel.json`、`docs/DEPLOY_CHECKLIST.md` | **M**（W2 代管） | 部署設定與驗收步驟 |
| `docs/AGENT_DIVISION.md`、`docs/PHASE1_開發順序.md` | **W1** | 由主導分配者維護 |
| `README.md` | **W1** | 對外門面，變更頻繁且所有人都會讀，集中一人維護 |
| `package.json`、`package-lock.json` | **共用** | 見下 |

### M 休息期間的代管（2026-08-05 起）

M 暫停工作，其路徑由 **W2 代管**。三個條件：

1. ⚠️ **M 的 PR #38 與 #44 合併之前，不得動它們涉及的檔案**——
   `src/lib/measure.ts`、`src/components/MainStage.tsx`、
   `src/components/AnnotationLayer.tsx`、`src/constants/assessment.ts`、
   `src/data/hotels.ts`。現在動就是製造衝突，而 M 不在，沒有人能解。
2. **代管不是接收。** M 回來時路徑歸還，代管期間的變更要能讓他一眼看懂
   ——PR 描述寫清楚為什麼動、動了什麼。
3. 代管期間仍**不得自行決定產品定位、法規數值或責任歸屬**，規則不因人少而放寬。

### 共用檔的例外處理

**`package.json` / `package-lock.json`** —— 三方都可能加相依套件。規則：
改動前先 `git pull --rebase origin main`、**單獨一個 commit**、當天內推上去。
lock 檔衝突不要手動解，刪掉重跑 `npm install`。

**`src/constants/copy.ts`** —— 這個檔同時裝顧客端與後台文案，是實際上最容易撞的
檔案。主人是 W2，但**顧客端文案的措辭審查權在 W1**（見措辭規則）。M 要改顧客端
文字時開 issue 給 W2，不要直接動。

長期解法：拆成 `copy.customer.ts` 與 `copy.admin.ts`，由 W2 在做後台時順手拆。

---

## 措辭規則（跨領域，所有人適用）

面向顧客的文字**不得使用**「認證」「認證通過」「合格」「檢測」「實測」
「安全」「最…」等具宣稱意涵的措辭（企劃書 1.1、1.2、1.3 節）。

適用範圍不只 `copy.ts`：`index.html` 的 `<title>`、`aria-label`、
`alt`、按鈕文字、錯誤訊息、meta description、**部署網址與專案名稱**都算。

例外：免責聲明中「非官方無障礙認證」這類**否定式**用法是正確的。

改動任何面向顧客的字串，PR 標題加 `[COPY]`，W1 會看。

---

## 平台限制

**本機 PostgreSQL 只在其中一台。** 需要資料庫的工作綁在有 DB 的機器，或等
Supabase 建好後兩台共用雲端資料庫。

M 這條線刻意設計成**完全不需要資料庫**：不設 `VITE_USE_API` 就是 mock 模式。

---

## Step 0 — 開工前必做（序列執行，不可並行）

| # | 事項 | 主人 | 狀態 |
| --- | --- | --- | --- |
| 1 | 合併 README 更新 | W1 | ✅ PR #18 |
| 2 | 合併 `<title>` 措辭修正 | W1 | ✅ PR #19 |
| 3 | **`.gitattributes`** | M | ❌ 未做 |
| 4 | 清掉重複／過時分支 | W1 | ❌ 見「待清理」 |

### ⚠️ `.gitattributes` 為什麼是第一優先

Windows 的 Git 預設 `core.autocrlf=true`（提交時轉 CRLF），Mac 是 LF。兩邊同時
提交會產生「整個檔案都變更」的假 diff，然後**每一個 PR 都跟其他人衝突**。

```gitattributes
* text=auto eol=lf
*.png binary
*.jpg binary
*.svg text eol=lf
```

這個 PR 會 touch 大量檔案，**必須單獨一個 PR 並先合併**，其他分支再 rebase。

---

## 工作線（2026-08-05 現況）

| 線 | 狀態 | 目前在做 |
| --- | --- | --- |
| **W1** | 進行中 | Phase 2 完成（6/7，T008 卡 Supabase）；API 端到端完整性 25 項全過 |
| **W2** | 進行中 | P0：`copy.ts` 三處真違規；T013 把 `client.ts` 接上真實 API |
| **W3** | 進行中 | T010 已交付（35 斷言 / 6 突變）；主線轉 `src/admin/**` |
| **M** | ⏸ **休息中** | 開著 PR #38、#44；路徑由 W2 代管 |

### 待處置的 PR（只有 owner 能動）

| PR | 內容 | 建議 |
| --- | --- | --- |
| #38 | 判定收斂單一來源（M） | **合併**。無依賴、無衝突 |
| #44 | 型別拆分（M），內含 #33 的完整內容 | **合併**。W2 的 T013 依賴它 |
| #33 | 基於 34 個 commit 前的樹，缺 `.gitattributes` 與 prettier 設定 | **關閉**。內容已在 #44 |
| `w3/judge-tests` | `judge.ts` 的 35 條斷言（W3） | **合併**。純新增，零衝突 |

### 已完全併入 main、可安全刪除的遠端分支（16 條）

`chore/vercel-and-agent-docs`、`docs/update-readme`、`docs/w1-api-contract`、
`fix/customer-facing-copy`、`fix/page-title-positioning`、
`m/a11y-disclaimer-wiring`、`m/a11y-reduced-motion`、`m/chore-eslint-prettier`、
`m/chore-gitattributes`、`w1/db-tooling`、`w1/docs-post-deploy`、
`w1/fix-rls-test-assertions`、`w1/sdd-init`、`w2/client-assessment-fields`、
`w2/disclaimer-copy`、`w2/review-copy`

⚠️ **`w1/sdd-init` 已併入 main。** 憲章與 `specs/001` 現在都在 main 上
（29 個檔案），三條線讀得到。先前「規格只存在於未合併分支」的流程風險已解除。

---

## 三條工作線（原始定義，人數異動見上）

### 🪟 W1 — 後端與資料庫（兼主導分配）

| 優先 | 任務 | 狀態 |
| --- | --- | --- |
| 1 | `docs/API_CONTRACT.md` | ✅ 已交付，解除 W2 阻塞 |
| 2 | 修 `db/migrations/README.md` 缺漏第 5 份 | ✅ |
| 3 | Stage 5 後台端點 | ⛔ 卡資料庫 |
| 4 | `audit_log` 寫入 | ⛔ 卡資料庫 |
| 5 | **JWT 驗證取代 `user_id` 由呼叫端傳入** | ⛔ 卡 Supabase。上線前硬阻塞 |
| 6 | migration：`assessments` 補 `created_at` + trigger | ⛔ 卡資料庫 |

### 🪟 W2 — 飯店管理後台前端

| 優先 | 任務 | 依賴 |
| --- | --- | --- |
| 1 | 後台路由與版面骨架 | 無，可立刻開工 |
| 2 | 照片上傳（拖曳 + 空間類型分類） | **必帶 `has_reference_object`** —— 不趁上傳時收就永遠補不回來（企劃書 3.2.4 節） |
| 3 | 待填值清單 + 逐項填值表單 | 照 `API_CONTRACT.md` 第 3 節寫 mock adapter |
| 4 | 儀表板 | W1 的 `created_at` migration。⚠️ `last_updated_at` 目前可能是 `null` |
| 5 | PDPA 同意流程 | **不可預設勾選** |

這條線是 **Phase 1 的核心價值** —— 完整的「上傳照片 → 填值 → 顧客端看到已確認
資料」閉環。三條線裡最重要。

### 🍎 M — 品質基建、顧客端與部署

**完全不需要資料庫**，這是刻意的安排。

| 優先 | 任務 | 為什麼可獨立進行 |
| --- | --- | --- |
| 1 | **`.gitattributes`** | 全域設定，先做先合併 | ✅ `m/chore-gitattributes` |
| 2 | ESLint + Prettier | repo 目前完全沒有 | |
| 3 | Vitest 框架 + **前端**純函式測試 | 見下方更正 | |
| 4 | GitHub Actions CI：typecheck + build + lint + test | repo 目前沒有 `.github/` | |
| 5 | axe / a11y 自動檢測 | 這是無障礙產品卻沒有 a11y 工具 | |
| 6 | 顧客端 loading / error 狀態打磨 | mock 模式即可重現 | |
| 7 | 依 `DEPLOY_CHECKLIST.md` 執行部署與驗收 | 前端 mock 模式自足 | |

#### ⚠️ 更正：tier 交界值測試改由 W1 負責

原本把「tier 交界值測試」列給 M 並註明「純函式，不碰 DB」，**那是錯的**，
兩個理由：

1. **交界值的判定邏輯在 SQL 裡，不在 JS 裡。**
   `findTierForScore()` 送出的是
   `WHERE min_percent <= $2 ORDER BY tier_order DESC LIMIT 1`，
   會不會把 60 分判成「部分符合」取決於這段 SQL 與級距資料，
   用 stub 假 `query` 測只會測到「有沒有把參數傳對」，測不到真正會出錯的地方。
   **真正的交界值測試需要資料庫。**
2. `api/**` 是 W1 的領域，M 不該碰。

M 仍然負責**建立測試框架**與**前端**純函式測試，可測且有價值的有：

- `src/lib/booking.ts` 的 deep link 組裝 —— 純函式，輸入日期與飯店、輸出 URL
- `src/constants/assessment.ts` —— 測「每個 `source` / `status` 列舉值都有對應的
  顯示設定」。這能擋住日後新增狀態卻忘了補 mapping，正是企劃書 4.2 節
  「元件內不得各自寫死判斷邏輯」要防的情況

tier 交界值對照表見
`db/migrations/migration_add_accessibility_friendliness_score.sql` 第 5 節，
由 W1 在資料庫可用後補整合測試。

#### M 開工指令

```bash
git clone https://github.com/CHUN9701/within-reach.git
cd within-reach && npm install
npm run dev          # http://localhost:5173，mock 模式
npx tsc --noEmit     # 目前零錯誤，請保持
```

**不要建立 `.env.local`** —— 設了 `VITE_USE_API=true` 畫面會變成「無法載入資料」，
因為 API 還沒部署。

---

## 流程

### 日常

- 一人一分支，帶 agent 前綴
- 開工前 `git pull --rebase origin main`
- PR 小而頻繁，一天至少推一次，不要養長命分支
- 保留 branch + PR 當變更紀錄（`docs/PHASE1_開發順序.md` 已訂）

### 卡住時（重要）

Agent 不能自己決定產品與法規問題。卡住時：

1. **不要猜著做下去** —— 尤其涉及法規數值、措辭、資料模型
2. 把待決事項寫進相關文件的「尚未定案」區
3. 改做同一條線上不需要該決策的項目
4. 三條線都卡住才回報等待

### merge 權責

**只有人類按 merge。** Agent 只負責推分支並提供 PR 連結，不自行合併，也不
push 到 `main`。

合併順序有依賴時，在 PR 內文寫明「需先合併 #N」。

---

## 待清理（W1 負責，需人類執行刪除）

| 分支 | 問題 | 處置 |
| --- | --- | --- |
| `chore/vercel-config` (`7a8ce0c`) | 與 `chore/vercel-and-agent-docs` 的四個檔案**位元組完全相同**，是規則 1 事故的產物 | 刪除 |
| `feat/colour-photos-and-rename` (`6a54c46`) | 遠古分支，樹裡沒有 `api/`、`db/`、`docs/`、`src/api/`。三個 commit 的成果 `main` 已具備 | 存 tag 後刪除 |

```bash
# 先保存再刪，隨時可還原
git tag archive/colour-photos-and-rename 6a54c46
git tag archive/duplicate-vercel-config 7a8ce0c
git push origin archive/colour-photos-and-rename archive/duplicate-vercel-config
git push origin --delete feat/colour-photos-and-rename chore/vercel-config
```

---

## 待人類拍板（擋住 W1 全部剩餘工作）

1. **`users.id` 是否 `REFERENCES auth.users(id)`** —— 建議「是」。否則 RLS policy
   裡的 `auth.uid()` 永遠對不上 `public.users.id`，所有依使用者身分的 RLS 會
   **靜默失效**（查詢一律回 0 筆且不報錯）。資料庫還空著，現在改成本最低
2. **級距數值怎麼切** —— 硬條件：最低組 `min_percent` 必須是 0、各組連續不留空隙
3. **`score_percent` 由 AI 推估還是人工評分** —— 決定顧客端能否顯示 `tier_label`。
   若來自 AI，直接顯示「符合」會牴觸企劃書 1.1 節的非認證定位
4. **`api/.env` 的 Supabase 連線字串** —— 選 Session pooler，不要 Transaction pooler

---

## 事故紀錄

留著是因為這兩個坑都不直觀，忘了會再踩。

### 事故 1 — 共用工作目錄導致 commit 落在別人分支

W1 與 W2 共用 `taiwan-hotel-safety-check/`。W2 改好 `copy.ts` 並 `git add`；
W1 在此期間建分支、切換；W2 切回自己的分支；W1 的 `git commit` 落在 W2 的
分支上，並把 W2 尚未寫 commit message 的 `copy.ts` 一起提交、蓋上 W1 的訊息。

**根因**：Git 的分支與暫存區屬於工作目錄，不屬於 process。
**對策**：規則 1、規則 3。

### 事故 2 — 重複分支

同一批 Vercel 設定檔在 `chore/vercel-config` 與 `chore/vercel-and-agent-docs`
各存在一份，內容位元組相同。起因同樣是共用目錄：W1 的未追蹤檔案留在共用工作區，
被 W2 一併提交。

**對策**：規則 1、規則 2。

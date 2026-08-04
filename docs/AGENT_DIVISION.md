# 多機／多 agent 分工

三個 Claude agent 同時開發：**Windows ×2、Mac ×1**。

分工以「**檔案領域**」切，不以功能切 —— 衝突不是來自同時工作，而是同時碰同一個
檔案。每個 agent 有專屬目錄，互不重疊。

---

## ⛔ 第一條規則：一個 agent 一個工作目錄

**同一台機器上的兩個 agent 絕對不可共用同一個資料夾。**

這不是理論問題，已經發生過一次：兩個 agent 共用 `taiwan-hotel-safety-check/`，
A 建了分支切過去、B 切回自己的分支、A 的 `git commit` 就落在 B 的分支上，
而且因為 `git commit` 提交的是**整個暫存區**，把 B 還沒寫 commit message 的
`copy.ts` 一起掃進來蓋上 A 的訊息。

Git 的分支與暫存區是**工作目錄的狀態**，不是 process 的狀態，沒有任何機制
能隔離同一目錄下的兩個使用者。

### 用 git worktree 隔離

比第二份 clone 好：共用同一份 `.git`（省空間、分支與物件全部共通），但各自
有獨立的工作目錄、獨立的 HEAD。

```bash
# 從主 clone 執行，為第二個 agent 開一個工作目錄
git worktree add ../thsc-agent2 -b <分支名> main

# 查看目前所有工作目錄
git worktree list

# 該分支收工後移除
git worktree remove ../thsc-agent2
```

同一條分支不能同時被兩個 worktree 簽出 —— 這正是我們要的保護。

---

## 平台限制

**本機 PostgreSQL 只在其中一台上。** 需要資料庫的工作必須留在有 DB 的機器，
或等 Supabase 建好之後兩台共用雲端資料庫。

Mac 這條線刻意設計成**完全不需要資料庫**：不設 `VITE_USE_API` 就是 mock 模式，
`npm install && npm run dev` 就能開工。

---

## Step 0 — 開工前必做（序列執行，不可並行）

這幾件事會動到全域，必須先完成、其他 agent 再從新的 `main` 開分支：

| # | 事項 | 原因 |
| --- | --- | --- |
| 1 | 合併 README 更新 PR | 三個 agent 都讀 README 當共同認知，先統一 |
| 2 | 合併 `<title>` 措辭修正 | 部署前必修 |
| 3 | **新增 `.gitattributes`** | 見下 |

### ⚠️ `.gitattributes` 為什麼是第一優先

Windows 的 Git 預設 `core.autocrlf=true`（提交時轉 CRLF），Mac 是 LF。兩邊同時
提交會產生「整個檔案都變更」的假 diff，然後**每一個 PR 都跟其他人衝突**。

```gitattributes
* text=auto eol=lf
*.png binary
*.jpg binary
*.svg text eol=lf
```

這個 PR 會 touch 大量檔案，**必須單獨一個 PR 並先合併**，其他分支再 rebase 上去。
順序錯了會很痛。

---

## 三條工作線

### 🪟 Agent W1 — 後端與資料庫

**專屬領域：`api/**`、`db/**`**

| 優先 | 任務 | 備註 |
| --- | --- | --- |
| 1 | `docs/API_CONTRACT.md`（端點、request/response 形狀、錯誤碼） | **阻塞 W2**，最先做 |
| 2 | Stage 5 後台端點：`GET /api/admin/hotels/:id/pending`、`PATCH /api/admin/assessments/:id` | 企劃書 5.1 節 |
| 3 | `audit_log` 寫入 | 企劃書 3.2.3 節，爭議追溯 |
| 4 | **JWT 驗證取代 `user_id` 由呼叫端傳入** | 上線前硬阻塞，安全性最高優先 |
| 5 | migration：`assessments` 補 `created_at` + `updated_at` trigger | DDL 已寫在 `base_schema.sql` 第 5 節註解 |
| 6 | 修 `db/migrations/README.md`「四份 vs 五份」不一致 | 順手 |

需要能立刻對資料庫跑 `psql -v ON_ERROR_STOP=1` 驗證，因此綁在有 DB 的機器。

### 🪟 Agent W2 — 飯店管理後台前端

**專屬領域：`src/admin/**`（新目錄）、`src/api/admin.ts`（新檔）、`src/constants/copy.ts`**

| 優先 | 任務 | 備註 |
| --- | --- | --- |
| 1 | 後台路由與版面骨架 | 不依賴 API，可立刻開工 |
| 2 | 照片上傳（拖曳 + 空間類型分類） | **記得帶 `has_reference_object`** —— Phase 1 用不到，但不趁上傳時收就永遠補不回來（企劃書 3.2.4 節） |
| 3 | 待填值清單 + 逐項填值表單 | 寫入後 `source` 轉 `hotel_confirmed` |
| 4 | 儀表板（未確認數量、上次更新時間） | 依賴 W1 的 `created_at` migration |
| 5 | PDPA 同意流程 | **不可預設勾選** |

**關鍵約束**：不要改 `src/api/client.ts`（顧客端專用，W1 可能會動），後台的 API
呼叫一律放新檔 `src/api/admin.ts`。

這條線是 **Phase 1 的核心價值** —— 完整的「上傳照片 → 填值 → 顧客端看到已確認
資料」閉環。三條線裡最重要。

### 🍎 Agent M（Mac）— 品質基建與顧客端打磨

**專屬領域：`.github/**`、根目錄設定檔、`tests/**`、`src/components/**`、`src/index.css`、`docs/**`**

**完全不需要資料庫**，這是刻意的安排。

| 優先 | 任務 | 為什麼可以獨立進行 |
| --- | --- | --- |
| 1 | **`.gitattributes`**（Step 0 #3） | 全域設定，先做先合併 |
| 2 | ESLint + Prettier | repo 目前完全沒有，成本低，越晚做越痛 |
| 3 | Vitest + **tier 交界值測試** | 純函式測試，不碰 DB、不碰網路 |
| 4 | GitHub Actions CI：typecheck + build + lint + test | repo 目前沒有 `.github/` |
| 5 | axe / a11y 自動檢測 | 這是無障礙產品卻沒有任何 a11y 工具 |
| 6 | 顧客端 loading / error 狀態打磨 | mock 模式即可重現 |

#### 為什麼 tier 交界值測試值得優先

級距查詢只比對 `min_percent` 並取 `tier_order` 最高組，不能用 `BETWEEN` ——
級距連續時交界值會同時命中兩組並取到較低那組，**60 分會被判成「部分符合」
而非「符合」**。

| 分數 | 現行查詢 | 原本的 `BETWEEN` 寫法 |
| --- | --- | --- |
| 30 | 部分符合 | 不符合 ❌ |
| 60 | 符合 | 部分符合 ❌ |

這正是「有測試就會被抓到」的典型。對照表見
`db/migrations/migration_add_accessibility_friendliness_score.sql` 第 5 節。

#### Mac 開工指令

```bash
git clone <repo> && cd taiwan-hotel-safety-check
npm install
npm run dev          # http://localhost:5173，mock 模式
npx tsc --noEmit     # 目前零錯誤，請保持
```

**不要建立 `.env.local`** —— 一旦設了 `VITE_USE_API=true`，畫面會變成
「無法載入資料」，因為 API 還沒部署。

---

## 衝突熱點與規則

| 檔案 | 規則 |
| --- | --- |
| `src/constants/copy.ts` | **只有 W2 可改**。要加文案的人開 issue 請 W2 代加 |
| `src/api/client.ts` | 顧客端專用，W2 不碰 |
| `package.json` | M 會加 devDeps、W2 可能加 router → 改動前先 `git pull --rebase`，且單獨 commit |
| `README.md` | 有 PR 待合併時誰都不要改 |
| `db/migrations/*.sql` | **已跑過的 migration 不可修改**，只能新增檔案 |
| `vercel.json` / `docs/DEPLOY_CHECKLIST.md` | 部署設定，改動前先在群組講一聲 |

## 共通流程

- 一人一分支，命名 `feat/` `fix/` `chore/` `docs/`
- 開工前 `git pull --rebase origin main`
- PR 小而頻繁，一天至少推一次，不要養長命分支
- 保留 branch + PR 當變更紀錄（`docs/PHASE1_開發順序.md` 已訂）

---

## 待你拍板（會擋住 W1）

1. **`users.id` 是否 `REFERENCES auth.users(id)`** —— 建議「是」。否則 RLS policy
   裡的 `auth.uid()` 永遠對不上 `public.users.id`，所有依使用者身分的 RLS 會
   **靜默失效**（查詢一律回 0 筆且不報錯）。資料庫還空著，現在改成本最低
2. **級距數值怎麼切** —— 硬條件：最低組 `min_percent` 必須是 0、各組連續不留空隙
3. **`score_percent` 由 AI 推估還是人工評分** —— 這決定顧客端能不能顯示
   `tier_label`。若來自 AI，直接顯示「符合」會牴觸企劃書 1.1 節的非認證定位

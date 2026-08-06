# 開發文件

> 這份文件原本是 `README.md`。README 已改寫為面向讀者的平台說明，
> 開發細節（架構決策、工具鏈、環境、待決事項、風險、路線圖）移到這裡保留。

---

# WITHIN REACH — 開發企畫書

飯店可及性空間**資訊參考平台**。

> 本文件描述的是**實測後的現況**，不是規劃意圖。每一項數字都來自對線上環境或
> Supabase 的實際查詢，狀態標記以可驗證的結果為準。
>
> 原始構想見 [`taiwan-hotel-safety-check_開發企劃書.md`](taiwan-hotel-safety-check_開發企劃書.md)。
> 兩者衝突時**以本文件為準**——那份寫於實作之前。

| | |
| --- | --- |
| 展示站 | https://within-reach-phi.vercel.app（mock 資料、已封鎖索引） |
| 資料庫 | Supabase PostgreSQL 17.6，ap-northeast-2 |
| 程式碼 | 72 個檔案；前端 17 個元件、6 份 migration、6 支資料庫工具 |
| 開發方式 | 三個 agent 並行，分工見 [`docs/AGENT_DIVISION.md`](docs/AGENT_DIVISION.md) |

---

## 1. 產品定位

### 1.1 這個平台做什麼

彙整飯店的可及性空間資訊，**分層標示每一筆資料的來源與可信度**。

```
AI 照片初判 ──→ 飯店確認 / 補值 ──→ 顧客端信任分級呈現
(自動、低成本)    (飯店對自己空間的資料負最終責任)   (誠實標示資料來源)
```

顧客端呈現的是**資料來源的可信度**，不是絕對的合格／不合格。

### 1.2 三條紅線

這三項不是偏好，是產品得以成立的前提。牴觸它們的功能不做。

| # | 紅線 | 具體約束 |
| --- | --- | --- |
| 1 | **不宣稱提供無障礙認證** | 面向顧客的文字不得使用「認證」「合格」「檢測」「實測」「安全」「最…」。範圍含 `<title>`、`aria-label`、`alt`、按鈕、錯誤訊息、部署網址。否定式（「非官方無障礙認證」）是允許且必要的 |
| 2 | **AI 估算值絕不當作事實顯示** | `ai_estimated_value`／`ai_confidence` 不得出現在顧客端。RLS 是 row-level 無法隱藏欄位，**欄位隔離完全靠 view** |
| 3 | **判定不依賴顏色** | 三重編碼：明度／圖示／線型。灰階列印與色盲使用者皆須可分辨 |

### 1.3 尚未解決的定位風險

- **repo 名 `within-reach`，但產品曾叫「AI 空間安全實測」**。舊名的殘留已從
  顧客端清除（實測確認），但 `taiwan-hotel-safety-check` 這個舊 repo 名的
  英文語意（safety check）比中文更強，若未來啟用自訂網域需一併考慮
- **法規門檻值全部未經核對**，見第 7 節

---

## 2. 系統架構

```
前端 (Vite 8 + React 18 + TS)     Vercel，Git Integration → push main 自動部署
   │  mock 模式為預設，API 模式 opt-in
   ▼
API  (Express 5 + pg，Node 24)     未部署
   │  withRole() 切換 anon / authenticated
   ▼
Supabase PostgreSQL 17.6           9 張表、5 個 view、RLS 已驗證
```

### 2.1 前端

- Vite 8 + React 18 + TypeScript（strict）、Tailwind CSS v4、lucide-react
- **無 UI 框架**，17 個元件全部手刻
- ESLint 9 + Prettier 已建置（`npm run lint` / `npm run format`）

**mock 與 API 雙軌**：預設讀 `src/data/hotels.ts`，API 模式需在 `.env.local`
設 `VITE_USE_API=true`。設成 opt-in 的理由是展示不該依賴 API 與資料庫都在跑——
demo 永遠打得開。切換邏輯集中在 `src/hooks/useCurrentHotel.ts`。

⚠️ **目前不可設 `VITE_USE_API=true`**，API 尚未部署，設了畫面會變成
「無法載入資料」。

### 2.2 API

**不需要 build 步驟**——Node 24 原生執行 TypeScript（type stripping）。
但該模式不支援 constructor parameter property、`enum`、`namespace`，用了會拋
`ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`，而 `tsc --noEmit` **抓不到**，改完仍須
實際啟動一次。

| 方法 | 路徑 | 角色 | 狀態 |
| --- | --- | --- | --- |
| `GET` | `/health` | — | ✅ |
| `GET` | `/api/hotels` | anon | ✅ |
| `GET` | `/api/hotels/:id` | anon | ✅ |
| `GET` | `/api/hotels/:id/assessments` | anon | ✅ |
| `GET` | `/api/assessments/:id` | anon | ✅ |
| `GET` | `/api/regulation-standards/:itemCode/tiers` | anon | ⚠️ 級距未填，現回 404 |
| `POST` | `/api/assessments/:id/score` | authenticated | ⚠️ 同上，現回 500 |
| `GET` | `/api/admin/hotels/:id/pending` | hotel_admin | ❌ 未實作 |
| `PATCH` | `/api/admin/assessments/:id` | hotel_admin | ❌ 未實作 |

完整契約（request／response 形狀、錯誤碼、五個容易踩到的陷阱）見
[`docs/API_CONTRACT.md`](docs/API_CONTRACT.md)。

**三條不可違反的實作規則**：顧客端只查 `public_*` view、一律用 `withRole()`
切角色（API 以資料庫擁有者連線，不切會繞過 RLS 且不報錯）、`source` 必須回傳。

### 2.3 資料庫

9 張表、5 個 view。執行順序與理由見
[`db/migrations/README.md`](db/migrations/README.md)。

```
hotels ─┬─ users ──────── auth.users (Supabase Auth)
        └─ space_photos ── hotspots ── assessments ── audit_log
                              │            │
                    feature_catalog   regulation_standard_tiers
                                             │
                                      regulation_standards (46 筆)
```

顧客端專用的欄位受限 view：`public_hotels`／`public_space_photos`／
`public_hotspots`／`public_assessments`。

**RLS 已驗證**：`db/local/rls_test.sql` 有 12 個 `expect_count()` 斷言，
已對 Supabase 實際執行並全數通過，且做過反向驗證（故意寫錯預期 → 腳本
中止並回 exit 1）。

```bash
cd api && node --env-file=.env scripts/run-sql.mjs ../db/local/rls_test.sql
```

### 2.4 資料庫工具鏈（`api/scripts/`）

開發機沒有 psql、Docker 或 pgAdmin，改用 repo 既有的 `pg` 相依。

| 腳本 | 用途 |
| --- | --- |
| `run-sql.mjs` | 取代 `psql -v ON_ERROR_STOP=1`。單一交易、錯誤即 ROLLBACK、接起 `RAISE NOTICE` |
| `check-db.mjs` | schema 總覽與關鍵狀態 |
| `check-constraints.mjs` | 用 `pg_constraint` 列外鍵 |
| `check-users-alignment.mjs` | `public.users` 與 `auth.users` 的實際對齊 |
| `probe-conn.mjs`／`diagnose-conn.mjs` | 連線失敗鑑別 |

---

## 3. 資料模型的關鍵設計

### 3.1 信任分層

`source` 決定視覺樣式（`SOURCE_DISPLAY_STYLE`，`src/constants/assessment.ts`）：

| `source` | 明度 | 線型 | 顯示文字 |
| --- | --- | --- | --- |
| `hotel_confirmed` | 深黑 | 實線 | 飯店已確認 |
| `ai_detected` | 中灰 | 虛線外框 | 系統初步偵測，建議洽詢 |
| `unverified` | 淡化 | 極淡實線 | 尚無資訊 |

`status` 決定圖示（`STATUS_DISPLAY`，同檔案）：`pass` ✓ 符合參考門檻／
`attention` △ 建議留意／`pending_review` ◌ 尚未判定。

**這兩組 mapping 是全站唯一來源，元件內不得各自寫死判斷邏輯。**
`unverified` 的項目不顯示數值——沒有可信來源就不以推測值填充。

### 3.2 級距判定

```sql
WHERE regulation_item_code = $1 AND min_percent <= $2
ORDER BY tier_order DESC LIMIT 1
```

**不可用 `BETWEEN`**——級距連續時交界值會同時命中兩組並取到較低那組，
60 分會判成「部分符合」而非「符合」。這個邏輯只存在後端一處，
**前端一律用 API 回傳的 `tier_label`**；`regulation_tier_id` 為 `null` 時
顯示「尚未評分」，絕不可顯示「不符合」。

### 3.3 轉換層的四個格式落差

集中在 `src/api/client.ts`，元件不該知道資料庫長什麼樣。

| 項目 | 前端 | 資料庫 |
| --- | --- | --- |
| 座標 | 0–100 | 註解寫 0~1（seed 存 0–100，轉換層兩者都容忍） |
| 空間類型 | 中文四類 | 英文 enum 六值 |
| 數值 | `"82cm"` | `NUMERIC` + `unit` 分開（**經 `pg` 回來是字串**） |
| 熱點結構 | 1 hotspot 含多筆 `metrics[]` | 1 hotspot = 1 `feature_type` |

最後一項是結構性的，需要以 `hotspot_id` 做 group by。

---

## 4. 開發現況

| Stage | 內容 | 狀態 |
| --- | --- | --- |
| 0 | 技術決策 | ✅ 完成。`users.id → auth.users(id)` 外鍵已生效 |
| 1 | 前端三層信任架構 | ✅ 完成 |
| 2 | 資料庫 schema + RLS + view | ✅ 完成並經斷言驗證 |
| 3 | Express API | ⚠️ 顧客端端點完成；後台端點、`audit_log` 寫入、JWT 驗簽未做 |
| 4 | 前端接 API | ✅ 轉換層完成，預設仍走 mock |
| 5 | **飯店管理後台** | ❌ 未開始。**Phase 1 的核心價值** |
| 6 | 部署 + 法規核對 + 免責文案 | ⚠️ 前端已部署；法規核對未做；免責聲明見第 5 節 |

### 4.1 已部署並實測確認

| 項目 | 驗證方式 |
| --- | --- |
| 索引封鎖 | `robots.txt` 回 `Disallow: /`、標頭有 `X-Robots-Tag: noindex, nofollow` |
| 過度宣稱措辭已清除 | bundle 內五個字串全部搜不到 |
| Git Integration | push `main` 觸發部署，bundle 雜湊確實改變 |

---

## 5. 尚未處理的問題

**「修正已寫好」不等於「已解決」。** 修正躺在未合併的分支上時，線上的問題
仍然存在。本節刻意把兩者分開。

### 🔴 線上仍存在

| # | 問題 | 狀態 |
| --- | --- | --- |
| 1 | **完全沒有免責聲明** | 文案與三個 key 都在 `copy.ts`，但**沒有元件 import**，整塊被 tree-shake。修正在 `m/a11y-disclaimer-wiring`，未合併 |
| 2 | 顯示未經核對的法規門檻值 | 無修正，屬外部工作（第 7 節） |

第 1 項的成因值得永久記住：**已寫好但未接線的安全網，比沒有安全網更危險**，
因為沒人會再去檢查。曾有一個 commit 叫「完整實作免責聲明」而內容只有文案常數。
**驗收看 bundle，不要看 commit 訊息。**

### 🔴 判定門檻與法規標準不一致

| 項目 | 前端（`src/data/hotels.ts`） | 資料庫標準 |
| --- | --- | --- |
| 門檻高度 | `max 2cm` | 客房門 ≤ 0.5cm、浴室門必須為 0 |
| 扶手高度 | `65–75cm` | `65–70cm` |

線上顯示「門檻 1.8cm ✓ 符合參考門檻」，依資料庫標準那是**不符合**。
判定用的門檻與宣稱依據的標準不是同一組數字，切到 API 模式時會表現成
「同一筆資料判定結果改變」。

### 🟠 安全

- **API 的 `user_id` 由呼叫端 body 傳入**，無任何驗證＝任何人可冒充任何使用者。
  Supabase 的 JWKS 端點已就緒（ES256／EC），**驗簽尚未實作**。這是上線前的硬阻塞
- 塞入資料庫 session 時 `set_config('request.jwt.claim.sub', $1, true)` 的
  第三個參數**必須是 `true`**（交易作用域）。`false` 會讓身分殘留在連線上，
  連線池環境下造成隨機的越權

### 🟡 資料

| 項目 | 影響 |
| --- | --- |
| 級距數值未填 | tier 端點回 404、`POST /score` 回 500 |
| `assessments` 缺 `created_at`、`updated_at` 不自動更新 | 「上次更新時間」不可靠 |
| Supabase Storage 未設定 | `storage_path` 未接簽章網址，API 模式下所有照片是同一張佔位圖 |
| 商業欄位（房價／房型／標籤／評分）未涵蓋 | 轉換層填預設值 |
| 整館級分數歸屬 | 需靠假 hotspot 才能存 |
| `audit_log` 外鍵未指定 `ON DELETE` | 會擋住 `space_photos`／`hotspots` 的 CASCADE 刪除 |

### ⚪ 品質債

無測試框架、無 CI（`.github/` 不存在）、無 a11y 自動檢測。
`HotspotPopover` 有 `role="dialog"` 卻無焦點管理。

---

## 6. 待決策事項

這五項會直接改變實作，**在定案前不要動對應的程式碼**。

| # | 決策 | 影響範圍 | 傾向 |
| --- | --- | --- | --- |
| 1 | **是否加入平台審核層** | 商業模式層級。改變信任模型與後台流程 | ⛔ 需先釐清責任歸屬 |
| 2 | 是否新增 `not_met` 狀態 | 顧客端語彙、`STATUS_DISPLAY`、`copy.ts` | 建議加，但措辭避開「不符合」 |
| 3 | 級距數值怎麼切 | tier 端點、評分功能 | 硬條件：最低組 `min_percent` 為 0、各組連續 |
| 4 | `score_percent` 由 AI 或人工 | 顧客端能否顯示 `tier_label` | 若來自 AI，顯示「符合」牴觸紅線 1 |
| 5 | 判定門檻以哪一組為準 | 線上判定結果 | 與法規核對綁定 |

### 6.1 第 1 項為什麼最優先

論點成立：資料由飯店提供也由飯店確認，可信度就等於飯店官網的可信度，
顧客沒有理由繞過平台；而轉換流程是把顧客導回飯店官網直訂，平台在這條路徑上
唯一的附加價值就是「有獨立第三方查過」。

⚠️ **但這是責任的轉移**：平台審核過的資料若出錯，責任可能從飯店移到平台，
與紅線 1 直接衝突。

它也在飯店後台的**上游**——加審核層後，後台需要提交狀態、退回理由、審核端
介面，`source` 三態也不夠用。**先設計後台再決定審核層，等於保證重做一次。**

已有可運作的實作草案可供評估：`m/salvage-db-work` 的
`migration_platform_review.sql`，評估見 [`docs/SALVAGE_TRIAGE.md`](docs/SALVAGE_TRIAGE.md)。

---

## 7. 風險

| 風險 | 現況 | 處置 |
| --- | --- | --- |
| **法規門檻值未經核對** | `verified_by_legal` **46 筆全 `FALSE`** | ⚠️ 外部工作，**現在就該啟動**，前置時間可能很長。核對完成前顧客端不該顯示具體法規數值 |
| **免責聲明措辭未經法律確認** | 文案已寫好，法律顧問未確認 | 企劃書 11.4 節。接上畫面**不等於**這一項完成 |
| 冒充身分 | `user_id` 由呼叫端傳入 | JWT 驗簽（JWKS 已就緒） |
| Supabase 免費方案閒置暫停 | 約一週無活動 | 對外展示前需升方案或定期喚醒 |
| Storage 免費額度 | 約 1GB | Phase 2 要累積數百張標註照片，成本需預估 |

---

## 8. 路線圖

### 近期（不需決策，可立即進行）

1. 合併 `m/a11y-disclaimer-wiring` → 免責聲明上線
2. cherry-pick `docs/SALVAGE_TRIAGE.md` 標「建議採用」的三支 migration：
   `timestamps_and_audit`、`status_derived`、`standard_provenance`
3. JWT 驗簽（ES256／JWKS）取代 `user_id` 由呼叫端傳入
4. 測試框架 + CI

### 中期（需先完成第 6 節的決策）

5. **Stage 5 飯店管理後台**——照片上傳（**必帶 `has_reference_object`**，
   不趁上傳時收就永遠補不回來）、待填值清單、逐項填值、儀表板、
   PDPA 同意流程（**不可預設勾選**）
6. API 部署（Railway／Render）+ 前端切 API 模式

### 平行進行

7. **法規核對**——不依賴任何開發進度，越早開始越好

---

## 9. 開發環境

```bash
# 前端
npm install
npm run dev          # http://localhost:5173，mock 模式
npm run build        # tsc && vite build
npm run lint
npx tsc --noEmit     # 目前零錯誤，請保持

# API
cd api
npm install
cp .env.example .env
npm run dev          # http://localhost:3001
```

Node.js v24。資料庫連線字串放 `api/.env`（已被 gitignore），
**Supabase 要選 Session pooler（埠 5432），不要 Transaction pooler（6543）**。

### 9.1 部署

**只用 Git Integration，不要執行 `npx vercel --prod`。** 手動 CLI 部署會把
當下工作目錄的內容送上線，導致線上跑的東西無法從 git 追溯。完整驗收步驟見
[`docs/DEPLOY_CHECKLIST.md`](docs/DEPLOY_CHECKLIST.md)。

### 9.2 多 agent 協作

一個 agent 一個工作目錄（`git worktree`），分支加 agent 前綴，只有人類按 merge。
規則與事故紀錄見 [`docs/AGENT_DIVISION.md`](docs/AGENT_DIVISION.md)。

---

## 10. 工程慣例

這些是從實際踩過的坑寫出來的，不是風格偏好。

| 慣例 | 原因 |
| --- | --- |
| **查跨 schema 物件用 `pg_catalog`，不用 `information_schema`** | 後者依角色權限過濾，被參照的表在 `auth` schema 時該列不出現，回報「沒有外鍵」但外鍵其實存在。false negative 比查不到更糟 |
| **測試的預期要用斷言，不要寫在註解裡** | 註解式預期本身寫錯時沒有任何東西會發現。曾有一個預期錯了三個月 |
| **新測試要做一次反向驗證** | 一份無法失敗的測試通過了，不構成驗證 |
| **驗收看產物，不看 commit 訊息** | 沒有元件 import 的常數會被 tree-shake，畫面與 commit 訊息都看不出來 |
| **已跑過的 migration 不可修改，只能新增檔案** | |
| **元件內不硬編碼字串**，一律取自 `copy.ts` | 措辭受紅線 1 約束，集中才審查得動 |

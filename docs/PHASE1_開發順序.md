# Phase 1 開發順序（單人作業）

對應開發企劃書第 9 節。企劃書的 4–6 週是按四人分工估的，**單人執行時程會顯著拉長**，因此本文件的排序原則是：

> **每一階段結束都有可交付、可展示的東西。** 任何階段都能停下來，而不是做到一半什麼都不能看。

依賴關係決定順序，不是重要性。

---

## 單人作業下改變的三個決定

| 項目 | 企劃書原案 | 單人調整 | 理由 |
| --- | --- | --- | --- |
| monorepo | `apps/` + `packages/` pnpm workspace | **不做**，維持扁平 `src/`，飯店後台用 `src/admin/` 區隔 | 企劃書 4.1 節的理由是「避免三個前端各自複製核心元件」。單人只有兩個前端，且共用元件不會被複製 — 直接 import 即可。monorepo 的建置與維護成本在單人情境下是純負擔 |
| Code review | 各自 review 對方領域 | **不做 PR review**，但保留 branch + PR 當變更紀錄 | 單人無從 review 自己。PR 仍有價值：留下變更理由、可回溯、可自己隔一天再看 |
| FloatingWidget | Phase 3 | **維持延後** | 企劃書 4.3 節：介面契約依賴主站型別穩定 |

---

## 執行環境：Postgres 與 Supabase 不是二選一

Supabase 跑的就是真正的 PostgreSQL，所以我們的 SQL 在本機純 Postgres 上可以完整驗證。兩者角色分工：

```
本機 PostgreSQL 17.10（埠 5433）  →  開發與測試（RLS 驗證、migration 演練、API 開發）
Supabase                        →  正式環境（DB + Auth + Storage）
```

**對 Supabase 的專屬依賴很小**，整個 SQL 只有：

| 依賴 | 數量 |
| --- | --- |
| `users.id REFERENCES auth.users(id)` | 1 處外鍵 |
| `auth.uid()` | policy 裡 4 處 |
| 其他 Supabase 專屬語法（Storage、Realtime、pgsodium…） | 0 |

其餘全是標準 Postgres。離開 Supabase 的路徑也已現成 —— `db/local/auth_stub.sql` 就是 `auth.users` 與 `auth.uid()` 的替代實作，約 20 行。那個檔案原本只是為了本機測試而寫，剛好證明這層可以抽換。

不用 Supabase 就得自己補 Auth、Storage、Realtime 與資料庫維運。單人、數週內要交付，這些自建不現實 —— 尤其 Auth，涉及飯店身分驗證與 PDPA，自己寫是引入風險而非省錢。

### ⚠️ 兩個 Supabase 限制要先算進計畫

**免費方案的專案會因閒置被暫停**（規則會變，以 pricing 頁為準；目前約一週無活動）。這對本專案是真問題 —— README 寫明 prototype 要「供投資人與飯店業主展示」，對方點連結時專案是暫停狀態就等於 demo 掛掉。要對外展示得升方案或設定期喚醒。

**Storage 免費額度有限**（目前約 1GB）。10 間飯店 × 6 張照片還行，但真實飯店上傳會很快超過，而企劃書 Phase 2 還要累積數百張已標註照片訓練模型。這筆成本要預先估。

---

## Stage 0 — 決策（不寫程式）

這些不定案，後面每一步都會反覆改。單人的好處是不需要開會，但一樣要留下決定。

| # | 要決定的事 | 建議 |
| --- | --- | --- |
| 1 | `users.id` 是否參照 `auth.users(id)` | **是**。否則 `auth.uid()` 對不上，RLS 全失效。資料庫還空著，現在改成本最低 |
| 2 | monorepo 要不要做 | **不做**（見上表） |
| 3 | 座標單位以哪邊為準 | 建議統一 **0–100**，改資料庫註解。前端已大量使用，改前端成本高 |
| 4 | 空間類型中英文 mapping 放哪 | `src/constants/` 單一份，顯示中文、傳英文 |
| 5 | 數值格式化位置 | 資料層存 `NUMERIC` + `unit`，**格式化只在顯示層做** |
| 6 | 「認證」文案改成什麼措辭 | 見 Stage 1，需先定案才動 `copy.ts` |
| 7 | 級距數值（0–100 怎麼切） | 可延後到 Stage 2，但 Stage 3 的 tier 判定需要它 |

`ai_estimated_value` / `ai_confidence` 絕不對顧客端開放 — 這一項沒有討論空間（企劃書 3.2.2、7 節），不列入決策。

---

## Stage 1 — 前端誠信基礎

**不需要任何外部服務，純本機作業。可以立刻開始。**

這是全案最該優先的一段，理由不是技術而是產品：**現有 prototype 對外宣稱「AI 認證通過」，而企劃書 1.1 節明訂系統不對外宣稱提供無障礙認證。** 目前的 demo 與產品定位是矛盾的。

### 內容

1. `Metric` 型別新增 `source: 'ai_detected' | 'hotel_confirmed' | 'unverified'`
2. `Metric.status` 補第三態 `pending_review`
3. 建立 `SOURCE_DISPLAY_STYLE` mapping（企劃書 4.2 節），元件內不寫死判斷
4. `HotspotPopover.tsx` 改為同時讀 `status` 與 `source`
5. Mock 資料涵蓋三種 `source`，看得到視覺差異
6. `copy.ts` 六處「認證」文案改為非認證定位措辭

### 保留單色三重編碼

有一份參照文件建議用紅／黃／綠區分判定程度。**不採用。** README 明確寫「判定結果不靠顏色區分」，改用明度／圖示／線型。對色盲使用者而言三重編碼本來就更可用，在無障礙產品上尤其該保留。

### 交付物

一個**誠實反映三層信任架構**的可展示 prototype。這個階段結束後就能對外 demo，而且不會宣稱做不到的事。

---

## Stage 2 — 資料庫上雲

### 內容

1. 建立 Supabase 專案
2. 依 Stage 0 決策修改 `base_schema.sql` 的 `users` 表
3. 依序執行五份 migration（順序見 `db/migrations/README.md`）
4. 填入 `regulation_standard_tiers` 級距數值
   - 硬條件：最低組 `min_percent` 必須是 0、各組必須連續
5. 建立顧客端用的 column 受限 view + `REVOKE`
6. 建立 RLS policy（依 `hotel_id` 與 `pdpa_consent`）

### 為什麼 view 是必要的而非可選

企劃書 7 節要求顧客看不到 `ai_estimated_value` / `ai_confidence`，而 **RLS 是 row-level，無法隱藏欄位**。若顧客端用 anon key 直接查表，這兩個欄位會一併回傳。所以：RLS 管 row，view 管 column，兩者都要。

### 交付物

可連線的雲端資料庫，且已驗證內部欄位不會外流。

---

## Stage 3 — 後端 API

### 內容

1. Express 專案骨架（部署目標 Railway/Render）
2. 顧客端讀取端點：`GET /api/hotels`、`/api/hotels/:id`、`/api/hotels/:id/assessments`
3. tier 判定邏輯（**放後端，前端不可重算**）
4. 飯店後台端點：`GET /api/admin/hotels/:id/pending`、`PATCH /api/admin/assessments/:id`
5. `audit_log` 寫入（企劃書 3.2.3 節，爭議追溯用）

### tier 判定的正確寫法

```sql
SELECT id FROM regulation_standard_tiers
WHERE regulation_item_code = 'overall_accessibility_score'
  AND min_percent <= :score_percent
ORDER BY tier_order DESC
LIMIT 1;
```

**不要用 `BETWEEN`** — 級距連續時交界值會同時命中兩組並取到較低組（60 分判成「部分符合」而非「符合」）。實測對照表見 `migration_add_accessibility_friendliness_score.sql` 第 5 節。

API 層還要處理：驗證分數落在 0–100；查不到 tier 時回明確錯誤，不可讓 `regulation_tier_id` 靜默寫成 NULL。

### 交付物

可用 curl 驗證的 API，且顧客端回應不含內部欄位、含 `source`。

---

## Stage 4 — 前端接 API

### 內容

1. 建立 `src/api/` 轉換層，集中處理格式落差
2. 顧客端改讀真實 API（`src/data/hotels.ts` 本來就設計成可替換）

### 四個必須在轉換層處理的落差

| 項目 | 前端 | 資料庫 |
| --- | --- | --- |
| 座標 | 0–100 | 註解寫 0~1 |
| 空間類型 | 中文 | 英文 enum |
| 數值 | `"82cm"` 含單位字串 | `NUMERIC` + `unit` 分開 |
| 熱點結構 | 1 hotspot 含多筆 `metrics[]` | 1 hotspot = 1 `feature_type` |

最後一項是結構性的 — 一個前端熱點對到**多筆**資料庫列，轉換層要做 group by。

### 前端不可做的事

`tier_label` 一律用 API 回傳值，不可用 `score_percent` 自行判斷級距。若 `regulation_tier_id` 為 NULL，顯示「尚未評分」或隱藏級距區塊，**不可顯示「不符合」**。

### 交付物

顧客端跑在真實資料上。

---

## Stage 5 — 飯店管理後台

Phase 1 的核心流程。企劃書 5.1 節：**先讓飯店手動填值**，把資料庫結構、確認流程、顧客端呈現跑順，AI 偵測等有真實資料量再導入。

### 內容

1. 照片上傳（Supabase Storage，拖曳 + 空間類型分類）
   - **記得帶 `has_reference_object`** — Phase 1 用不到，但不趁上傳時收就永遠補不回來（企劃書 3.2.4 節）
2. 待確認清單（企劃書寫「AI 初判清單」，但 Phase 1 沒有 AI，實際是「待填值清單」）
3. 逐項填值表單 → 寫入 `confirmed_value`，`source` 轉為 `hotel_confirmed`
4. 儀表板（未確認數量、上次更新時間）
5. PDPA 同意流程（`hotels.pdpa_consent`，不可預設勾選）

### 一個已知的資料缺口

`assessments` 只有 `updated_at`、沒有 `created_at`，且 `updated_at` 不會在 `UPDATE` 時自動更新。「上次更新時間」要能用，得先補欄位或加 trigger（DDL 已寫在 `base_schema.sql` 第 5 節註解）。

### 交付物

完整的「上傳照片 → 填值 → 顧客端看到已確認資料」閉環。**這是 Phase 1 的核心價值。**

---

## Stage 6 — 上線前

### 內容

1. Vercel 部署（前端）+ Railway/Render（API）
2. **法規門檻值核對** — `regulation_standards.verified_by_legal` 目前 42 筆全是 `FALSE`
3. 免責聲明文案

### 兩個不可跳過的前提

**法規核對**：企劃書 11.2 節列為上線前必須處理的風險。門檻值（門淨寬 80cm、門檻 2cm 等）目前是討論階段的假設值，需查證台灣現行法規（可能因建築物年份、類型而異）。**核對完成前，顧客端不該顯示具體法規數值。**

**免責文案**：企劃書 11.4 節建議正式上線前找法律顧問確認措辭，明確表達「本平台資訊僅供參考，非官方認證」。

### 環境變數安全

Vite 只注入 `VITE_` 前綴的變數，而**這些值在 bundle 裡是公開的**。Supabase anon key 可以放（設計上就是公開，靠 RLS 保護），**service_role key 絕對不可以**（它繞過所有 RLS）。部署後搜一次 bundle 確認。

---

## 品質基礎建設（可穿插進行）

目前 repo 完全沒有這些。單人作業下優先度低於功能，但 Stage 3 之後程式量會明顯變大：

| 項目 | 現況 | 建議時機 |
| --- | --- | --- |
| `tsc --noEmit` | 已可用，目前零錯誤 | **持續保持零錯誤** |
| CI（PR 自動 typecheck + build） | 無 `.github/workflows` | Stage 3 前後 |
| ESLint / Prettier | 無 | 隨時，成本低 |
| 測試框架 | 無任何測試 | Stage 3（後端判定邏輯值得測，尤其 tier 交界值） |
| a11y 自動檢測（axe） | 無 | Stage 1 之後。**這是無障礙產品，卻沒有任何 a11y 工具** |

tier 交界值那個 bug 正是「有測試就會被抓到」的典型 — 值得在 Stage 3 補上。

---

## 進度追蹤

工作項目已開成 GitHub issues 並歸入 Phase 1 milestone，每張含驗收標準：

| Stage | 對應 issue |
| --- | --- |
| 0 | #3（users 表）、#13（型別對齊與 monorepo）、#15（文案定位） |
| 1 | #9（型別擴充）、#10（三層信任視覺）、#15（文案） |
| 2 | #4（Supabase + migration）、#6（view + RLS） |
| 3 | #5（Express API） |
| 4 | #11（接 API） |
| 5 | #7（照片上傳）、#8（填值流程）、#14（PDPA） |
| 6 | #12（部署） |

https://github.com/CHUN9701/taiwan-hotel-safety-check/milestone/1

---

## 開發環境

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc && vite build
npx tsc --noEmit # 目前零錯誤，請保持
```

需要 Node.js（開發時使用 v24.18.1）。

本機另有 PostgreSQL 17.10 供 migration 驗證用（埠 5433，資料庫 `hotel_safety_dev`），Stage 2 上雲後可停用。

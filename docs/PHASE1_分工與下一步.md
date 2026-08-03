# Phase 1 分工與下一步

對應開發企劃書第 9 節（里程碑）與第 10 節（分工）。
這份文件的用途是讓三個人**現在就能各自開工**，不必等一次全員會議。

## 人員與負責範圍

企劃書第 10 節原本規劃四人（A/B/C/D），實際執行為三人，其中 B 與 D 合併：

| GitHub | 企劃書代號 | 負責範圍 |
| --- | --- | --- |
| [@billydayo](https://github.com/billydayo) | A | 資料庫 schema、後端 API、評估判定邏輯 |
| [@susarahsu-jpg](https://github.com/susarahsu-jpg) | C | 飯店管理後台、確認流程表單 |
| [@CHUN9701](https://github.com/CHUN9701) | B + D | 共用 UI 元件、三層信任視覺呈現、顧客端外殼、部署 |

Code review 不是獨立的角色 — **誰負責那塊程式碼，就 review 那塊的 PR**。所以資料庫與後端的 PR 由 @billydayo review，前端共用元件與 API 契約相關的 PR 由 @CHUN9701 review。

---

## 一、已經定案的事（不需要再討論）

| 項目 | 決定 |
| --- | --- |
| 後端 | **Node.js + Express，部署 Railway/Render** |
| 資料庫 / Storage / Auth | **Supabase** |
| 前端 | React 18 + TypeScript + Vite 8 + Tailwind v4（沿用現有 prototype） |
| 資料庫 migration | 4 份，已在 PostgreSQL 17.10 實跑通過，見 `db/migrations/README.md` |

**為什麼後端不用 Supabase Edge Functions**：企劃書 2.1 節列的理由是「與團隊 OTA 專案技術棧一致」，但 Edge Functions 跑的是 Deno 不是 Node，共用 Express middleware 與 npm 原生套件會卡。所以是「Node/Express 服務 + Supabase 當資料庫」，不是「全部包在 Supabase 裡」。

**顧客端不直接連 Supabase**。企劃書 7 節要求一般顧客看不到 `hotspots.ai_estimated_value` 與 `ai_confidence`，而 **RLS 做不到這件事**（RLS 是 row-level，無法隱藏欄位）。所以顧客端的讀取要走 Express，或走 column 受限的 view 並 `REVOKE` 底層表權限。

---

## 二、唯一的阻塞項：`users` 表要不要改（@billydayo，最優先）

**這一項沒決定，所有 RLS policy 都不能寫。**

`db/migrations/base_schema.sql` 目前照企劃書 3.1 節原樣，讓 `users.id` 用 `DEFAULT gen_random_uuid()` 自行產生。但我們用 Supabase Auth，而 Auth 自己管一張 `auth.users`。

兩組 UUID 互不相干的後果是：**RLS policy 裡的 `auth.uid()` 回傳 `auth.users.id`，永遠不會等於 `public.users.id`**，所以每一條依使用者身分的 policy 條件都永遠不成立，查詢一律回 0 筆。

Supabase 標準做法：

```sql
CREATE TABLE users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  hotel_id UUID REFERENCES hotels(id),
  role TEXT CHECK (role IN ('hotel_admin','internal_ops','viewer')) NOT NULL,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

**趁資料庫還完全空著的時候改，成本最低。** 有資料之後再改要處理既有 id 的搬遷。

其餘 6 項待決事項（見 `db/migrations/README.md`）不阻塞，可以一邊寫一邊確認。

---

## 三、Day 0 全員共同事項：型別對齊

企劃書 4.2 節說這是平行開發不互相打架的基礎。但**現有 prototype 的資料結構跟資料庫對不上**，以下每一項都要有人決定，否則三個人會各自寫轉換邏輯：

| 項目 | 前端現況（`src/data/hotels.ts`） | 資料庫 | 要做的事 |
| --- | --- | --- | --- |
| 判定狀態 | `'pass' \| 'warn'` 兩態 | `'pass' / 'attention' / 'pending_review'` 三態 | 前端補第三態 |
| **信任來源** | **完全不存在** | `assessments.source` 三值 | **新增**。企劃書 3.2.1 節說此欄位不可省略 |
| 座標單位 | `x`, `y` 為 0–100 百分比 | `x_coord`, `y_coord` 註解寫 0~1 | 定一邊，或在 api-client 統一轉換 |
| 空間類型 | 中文字串 `'玄關' \| '走道' \| …` | 英文 enum `entrance / corridor / bedroom / bathroom / ramp / other` | 建 mapping 表 |
| 熱點結構 | 1 個 hotspot 含 `metrics[]` 多筆指標 | 1 個 hotspot = 1 個 `feature_type` | 1 個前端熱點 → N 筆資料庫列 |
| 數值型別 | `value: string`，含單位（如 `"82cm"`） | `NUMERIC` + `unit` 分開存 | 格式化移到顯示層 |
| 認證起始 | `Hotel.certifiedSince` | 沒有對應欄位 | 見第六節，定位問題 |

**沒有 monorepo 結構。** 企劃書 4.1 節假設 `apps/` + `packages/` 的 pnpm workspace，但 repo 目前是單一 Vite app 的扁平 `src/`。要不要重構成 monorepo 會直接影響 @susarahsu-jpg 的飯店後台放在哪、以及共用元件怎麼被兩個 app 引用，**這件事要先講定**。

三人的情況下，B 與 D 由同一人負責，所以「共用元件」與「顧客端外殼」之間不需要跨人協調；真正的跨人介面只有兩處：**後端 API 契約**（@billydayo ↔ 其他兩人）與**共用元件的引用方式**（@CHUN9701 ↔ @susarahsu-jpg）。

---

## 四、各成員下一步

### @billydayo — 資料庫、後端 API、判定邏輯（企劃書 3、5 節）

1. **決定 `users` 表方案**（見第二節）— 這是全隊的阻塞項，請優先處理
2. Review PR #1（4 份 migration），確認 schema 沒有跟你的 API 設計衝突
3. 建 Supabase 專案，依序跑 4 份 migration：
   `base_schema.sql` → `regulation_standards_schema_and_seed.sql` → `migration_feature_type_to_fk.sql` → `migration_add_accessibility_friendliness_score.sql`
4. 建 Express 專案骨架，先做企劃書 5 節的讀取端點：
   `GET /api/hotels`、`GET /api/hotels/:id`、`GET /api/hotels/:id/assessments`
5. 寫顧客端用的 column 受限 view + `REVOKE`，確保 `ai_estimated_value` / `ai_confidence` 不外流
6. tier 判定邏輯放後端，**不要讓前端自己算級距**。查詢寫法見
   `db/migrations/migration_add_accessibility_friendliness_score.sql` 第 5、8 節

**注意**：級距實際數值還沒定，`regulation_standard_tiers` 目前是空表。填值時最低組的 `min_percent` 必須是 0、各組必須連續，否則查詢會回 0 筆。

### @susarahsu-jpg — 飯店管理後台（企劃書 4.4 節）

這是 Phase 1 的重點新模組，目前 repo 裡完全沒有。可以先做，不用等後端 API 完成：

1. 照片上傳介面（拖曳上傳 + 空間類型分類）
2. 待確認清單（「收件匣」概念，對應 `GET /api/admin/hotels/:id/pending`）
3. 逐項確認／填值表單（對應 `assessments.confirmed_value`）
4. 儀表板（未確認項目數、上次更新時間）

**Phase 1 沒有 AI。** 企劃書 5.1 節明說先讓飯店手動填值，把資料庫結構、確認流程、顧客端呈現跑順，AI 偵測等有真實資料量再導入。所以你的「AI 初判清單」在 Phase 1 是「待填值清單」。

上傳照片時記得帶 `space_photos.has_reference_object` — 拍攝時有已知尺寸參考物入鏡的照片，未來 AI 估算誤差可從 15–25% 降到 5–10%（企劃書 3.2.4 節）。這個欄位在 Phase 1 沒有用途，但不趁上傳時收就永遠補不回來。

共用元件的引用方式要跟 @CHUN9701 對齊（見第三節的 monorepo 問題）。

### @CHUN9701 — 共用 UI 元件、三層信任視覺、顧客端外殼、部署（企劃書 4.2、4.3、8 節）

1. **把 `assessments.source` 的三層信任狀態做進元件** — 這是目前前端最大的缺口，完全還沒有
   - `hotel_confirmed` → 實心圖示／實線
   - `ai_detected` → 虛線外框
   - `unverified` → 灰階／淡化
2. 依企劃書 4.2 節建立 `SOURCE_DISPLAY_STYLE` mapping，全隊共用，**不要在各元件裡各自寫死判斷**
3. `src/components/HotspotPopover.tsx` 目前只判斷 `metric.status === 'pass'`（第 73、83、87 行），需要改成同時讀 `status`（三態）與 `source`（三值）
4. `Metric.status` 補上第三態 `pending_review`
5. 現有 prototype 的 Mock 資料改接真實 API（`src/data/hotels.ts` 是刻意設計成可替換的）
6. Vercel 部署設定
7. **`FloatingWidget` 延後**。企劃書 4.3 節說它的介面契約依賴主站型別穩定，主站還沒穩就先不動

**請保留單色設計語言。** 參照文件建議用紅／黃／綠區分級距，但 prototype 的 README 明確寫「判定結果不靠顏色區分」，改用明度／圖示／線型三重編碼。對色盲使用者來說三重編碼本來就更好，在一個無障礙產品上尤其該保留。

因為 B 與 D 由同一人負責，型別擴充（第 1–4 項）與接 API（第 5 項）不需要跨人等待，建議**先把型別與元件改完再接 API** — 否則接 API 時得同時改型別和元件，兩件事會纏在一起。

---

## 五、Phase 1 檢查清單（企劃書 9 節）

| 狀態 | 項目 | 負責 |
| --- | --- | --- |
| ✅ | 資料庫 schema 建置 — 4 份 migration 已完成並在 PostgreSQL 17.10 驗證 | — |
| ⛔ | **`users` 表方案定案**（阻塞項，卡住所有 RLS） | @billydayo |
| ⬜ | Supabase 專案建立並依序跑完 4 份 migration | @billydayo |
| ⬜ | Express API 骨架 + 讀取端點 | @billydayo |
| ⬜ | 顧客端用的 column 受限 view + `REVOKE` | @billydayo |
| ⬜ | 飯店管理後台：照片上傳 + 手動填值流程 | @susarahsu-jpg |
| ⬜ | 前端型別擴充（`source` 三值 + `status` 三態） | @CHUN9701 |
| ⬜ | 顧客端：三層信任標示呈現 | @CHUN9701 |
| ⬜ | 現有視覺元件改接真實 API | @CHUN9701 |
| ⬜ | Vercel 部署設定 | @CHUN9701 |
| ⬜ | PDPA 同意流程（`hotels.pdpa_consent`） | @billydayo + @susarahsu-jpg |
| ⬜ | 「認證」文案定位修正（見第六節） | 需全隊先確認措辭 |

---

## 六、要注意的定位問題

企劃書 v1.0 第 1.1 節明訂：**本系統不對外宣稱提供無障礙認證**。1.3 節也明訂顧客端呈現的是三層信任狀態，「而非絕對合格／不合格」。

但現有 prototype 的文案與 README 還是舊的「第三方認證」定位。`src/constants/copy.ts` 裡至少有這些：

| 位置 | 現有文案 |
| --- | --- |
| `copy.ts` tagline | `無障礙空間第三方認證入口` |
| `copy.ts` certifiedBadge | `AI 認證通過` |
| `copy.ts` certifiedPill | `AI 認證通過` |
| `copy.ts` title | `合作認證飯店` |
| `copy.ts` mapCaption | `認證據點分布` |
| `copy.ts` certifiedSpacesLabel | `已認證` |
| `README.md` | `無障礙空間第三方認證入口網` |
| `hotels.ts` | `Hotel.certifiedSince`（「認證起始年月」） |

其中 **`AI 認證通過` 最嚴重** — 那正是企劃書 1.1、1.2 節明確禁止的宣稱。

好消息是文案集中在 `constants/copy.ts`（元件內不硬編碼字串），改動範圍可控。

同一個問題的延伸是評分級距的 `tier_label`（「符合」／「部分符合」／「不符合」）：**`score_percent` 由誰產生還沒定案**。若分數來自 AI 推估，在顧客端顯示「符合」就等於在做認證判定，會牴觸同一條原則。這一項需要團隊拍定。

另外，企劃書 11.2 節列的風險仍然成立：**法規門檻值尚未經法務或無障礙專業顧問核對**。`regulation_standards.verified_by_legal` 目前全部是 `FALSE`，正式對外顯示任何門檻值之前應全部轉為 `TRUE`。

---

## 七、開發環境

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc && vite build
```

需要 Node.js（開發時使用 v24.18.1）。`npx tsc --noEmit` 目前零錯誤，請保持。

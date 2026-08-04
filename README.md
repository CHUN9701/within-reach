# WITHIN REACH — 飯店可及性空間資訊平台

無障礙空間**資訊參考平台**。目前處於 Phase 1 開發中，
前端、API、資料庫三層都已可運作，但尚未上雲、尚未有飯店後台。

> repo 名稱 `taiwan-hotel-safety-check` 是早期命名，尚未更名。
> 產品名已由「AI 空間安全實測」改為 **WITHIN REACH**——舊名的「實測」有過度
> 宣稱之虞，與下述產品定位牴觸。

## ⚠️ 產品定位

本系統**不對外宣稱提供無障礙認證**（開發企劃書 1.1 節）。運作方式是三層信任架構：

```
AI 照片初判 ──→ 飯店確認/補值 ──→ 顧客端信任分級呈現
(自動、低成本)   (飯店對自己空間的資料負最終責任)  (誠實標示資料來源)
```

顧客端呈現的是**資料來源的可信度**，而非絕對合格／不合格。任何面向顧客的
文案都不得使用「認證」、「認證通過」、「合格」等措辭。

## 目前進度

階段劃分見 [`docs/PHASE1_開發順序.md`](docs/PHASE1_開發順序.md)。

| Stage | 內容 | 狀態 |
| --- | --- | --- |
| 0 | 技術決策（座標單位、型別對齊、文案定位） | ✅ 已定案 |
| 1 | 前端三層信任架構（`source` × `status` 三重編碼） | ✅ 完成 |
| 2 | 資料庫 schema + RLS + 顧客端 view | ⚠️ 本機 PostgreSQL 17.10 已完整驗證，**Supabase 尚未建立** |
| 3 | Express API（顧客端讀取端點 + tier 判定） | ✅ 顧客端端點完成；飯店後台端點與 `audit_log` 寫入未做 |
| 4 | 前端接 API | ✅ 轉換層完成，預設仍走 mock（見下節） |
| 5 | 飯店管理後台（上傳／填值／PDPA） | ❌ 未開始。**這是 Phase 1 的核心價值** |
| 6 | 部署 + 法規核對 + 免責文案 | ⚠️ 前端已部署；法規核對未做；免責文案見下 |

**⚠️ 「免責文案」有兩件事，不要混為一談：**

| | 狀態 |
| --- | --- |
| 文案已寫好（`DISCLAIMER`，`src/constants/copy.ts`） | ✅ |
| 文案有顯示在畫面上 | 進行中 —— 它曾經**定義了卻沒有任何元件引用**，被 tree-shake 掉，線上 bundle 完全不含免責聲明。整個團隊都以為那塊已經有了 |
| 措辭經法律顧問確認（企劃書 11.4 節） | ❌ **未做，Stage 6 因此仍未完成** |

接上畫面**不等於**這一項完成。已寫好但未接線的安全網比沒有安全網更危險，
因為沒人會再去檢查——這次就是這樣發生的。

最近一次改動：前後端連動，補上 CORS 與四個後端缺陷。

## 系統組成

```
src/          React 前端（顧客端）        :5173
api/          Express API                :3001
db/           PostgreSQL schema 與 seed  :5433（本機）→ Supabase（正式）
docs/         開發順序與階段規劃
```

三者可獨立執行。前端預設不依賴 API 也能跑（mock 模式）。

## 技術棧

**前端**

- Vite 8 + React 18 + TypeScript
- Tailwind CSS v4（`@tailwindcss/vite`）
- lucide-react（圖示）
- 無任何 UI 框架，元件全部手刻

**後端**

- Express 5 + `pg`
- **不需要 build 步驟**——Node 24 原生執行 TypeScript（type stripping）。
  但該模式不支援 constructor parameter property、`enum`、`namespace`，
  用了會拋 `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`，而 `tsc --noEmit` 抓不到，
  改完仍要實際啟動一次。
- PostgreSQL 17.10（本機，埠 5433）／ Supabase（正式）。兩者都是真正的
  PostgreSQL，**切換只需要換 `DATABASE_URL`**。

開發使用 Node.js v24.18.1。

## 開發

### 前端

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc && vite build
npx tsc --noEmit # 目前零錯誤，請保持
```

### API

```bash
cd api
npm install
cp .env.example .env    # 本機預設值可直接用
npm run dev             # http://localhost:3001（--watch 自動重啟）
npm run typecheck
```

### 資料庫

依序執行五份 migration，再跑本機兩份輔助 SQL。順序與理由見
[`db/migrations/README.md`](db/migrations/README.md)。

| # | 檔案 | 內容 |
| --- | --- | --- |
| 0 | `migrations/base_schema.sql` | 六張基礎表 + 外鍵索引 |
| 1 | `migrations/regulation_standards_schema_and_seed.sql` | 法規門檻主表 + 42 筆 seed |
| 2 | `migrations/migration_feature_type_to_fk.sql` | `feature_catalog`，`hotspots.feature_type` 由 CHECK 改外鍵 |
| 3 | `migrations/migration_add_accessibility_friendliness_score.sql` | 級距表、`score_percent` / `regulation_tier_id`、`assessment_results_with_tier` view |
| 4 | `migrations/rls_and_public_views.sql` | 啟用 RLS、`REVOKE` 底層表、建立四個 `public_*` view |
| — | `local/auth_stub.sql` | 本機用的 `auth.users` / `auth.uid()` 替代實作（約 20 行） |
| — | `local/seed_dev.sql` | 開發用資料 |

## 資料來源：mock 與 API 雙軌

前端預設讀 `src/data/hotels.ts` 的 mock 資料，API 模式是 **opt-in**：

```bash
# 專案根目錄 .env.local
VITE_USE_API=true
VITE_API_BASE_URL=http://localhost:3001
```

預設 mock 不是偷懶——這個 prototype 要供投資人與飯店業主展示，而展示不該
依賴 API 與資料庫都在跑。設成 opt-in 之後 demo 永遠打得開，開發時再開 API 模式。

切換邏輯在 [`src/hooks/useCurrentHotel.ts`](src/hooks/useCurrentHotel.ts)，
API 模式下多出 `loading` / `error` 兩種狀態與重試入口。

### API 端點

| 方法 | 路徑 | 角色 |
| --- | --- | --- |
| `GET` | `/health` | — |
| `GET` | `/api/hotels` | anon |
| `GET` | `/api/hotels/:id` | anon |
| `GET` | `/api/hotels/:id/assessments` | anon |
| `GET` | `/api/assessments/:id` | anon |
| `GET` | `/api/regulation-standards/:itemCode/tiers` | anon |
| `POST` | `/api/assessments/:id/score` | authenticated |

三個不可違反的規則（顧客端只查 `public_*` view、一律用 `withRole()` 切角色、
`source` 必須回傳）詳見 [`api/README.md`](api/README.md)。

### 轉換層要處理的四個落差

資料庫的形狀與前端元件想要的形狀不一樣，轉換集中在
[`src/api/client.ts`](src/api/client.ts)，元件不該知道資料庫長什麼樣。

| 項目 | 前端 | 資料庫 |
| --- | --- | --- |
| 座標 | 0–100 | 欄位註解寫 0~1（seed 實際存 0–100，轉換層兩者都容忍） |
| 空間類型 | 中文四類 | 英文 enum 六個值 |
| 數值 | `"82cm"` 含單位字串 | `NUMERIC` + `unit` 分開存 |
| 熱點結構 | 1 hotspot 含多筆 `metrics[]` | 1 hotspot = 1 `feature_type` |

最後一項是結構性的：一個前端熱點對到**多筆**資料庫列，需要 group by。

`tier_label` 一律用 API 回傳值，**前端不可用 `score_percent` 自行判斷級距**。
`regulation_tier_id` 為 NULL 時顯示「尚未評分」，不可顯示「不符合」。

## 視覺語言

磨砂玻璃介面，品牌色為藍（`brand` / `ink` 色階），背景是流動的白↔藍漸層。
所有文字用色以「最差相位」實算 WCAG 對比度，不能只看純白底。

**判定結果不靠顏色區分**，改用三重編碼（明度／圖示／線型），三者都不依賴色相，
因此灰階列印與色盲使用者皆可分辨。判定用的 `signal` / `caution` 色階
**刻意維持無彩度**，與品牌藍嚴格區隔。

**資料來源**決定明度與線型（`SOURCE_DISPLAY_STYLE`，見 [`src/constants/assessment.ts`](src/constants/assessment.ts)）：

| `source` | 明度 | 線型 | 顯示文字 |
| --- | --- | --- | --- |
| `hotel_confirmed` | 深黑 | 實線 | 飯店已確認 |
| `ai_detected` | 中灰 | 虛線外框 | 系統初步偵測，建議洽詢 |
| `unverified` | 淡化 | 極淡實線 | 尚無資訊 |

**判定狀態**決定圖示（`STATUS_DISPLAY`，同一檔案）：

| `status` | 圖示 | 顯示文字 |
| --- | --- | --- |
| `pass` | ✓ | 符合參考門檻 |
| `attention` | △ | 建議留意 |
| `pending_review` | ◌ | 尚未判定 |

這兩組 mapping 是全站唯一來源，**元件內不得各自寫死判斷邏輯**（企劃書 4.2 節）。

`unverified` 的項目不顯示數值——沒有可信來源就不以推測值填充。

相片**保留原始色彩**（早期版本是 `grayscale(1)` 全去飽和），成為畫面上唯一的
色彩來源，與介面的磨砂玻璃形成對比。utility 名稱仍叫 `mono-img` 以免動到
18 個元件的 class，語意已不再是單色。

背景為程序化生成的絲綢刷紋（`AmbientBackground.tsx`）：`feTurbulence` 產生
方向性噪點當亮度紋理，再以第二組較粗的噪點 `feDisplacementMap` 位移產生流動感，
明暗壓縮在 88%~100% 亮度區間，底下疊高斯模糊的藍白光暈。

## 目錄結構

```
src/
  api/client.ts             # API 呼叫層 + 四個格式落差的轉換
  components/
    AmbientBackground.tsx   # 全站流動刷紋背景
    AppHeader.tsx           # 頂部 wordmark 標題區
    IconRail.tsx            # 左側 icon rail
    PhotoFilmstrip.tsx      # 空間照片縮圖列（含橫向模式縮圖）
    MainStage.tsx           # 中央飯店資訊頁 + 空間資訊工具
    AnnotationLayer.tsx     # SVG 動線 + 熱點 + 量測十字線疊加層
    HotspotPopover.tsx      # 熱點數據卡
    MicroDiagrams.tsx       # 迴轉半徑俯視圖 / 門檻剖面圖
    HotelDetails.tsx        # 地址 / 設施 / 說明 / 房價明細
    TourCalendar.tsx        # 入住日選擇
    ConversionBar.tsx       # 房價 + 聯絡 + 官網直訂 CTA
    HotelSidebar.tsx        # 右欄地圖面板（含平板以下橫向卡片列）
    CityMap.tsx             # 程序繪製的單色城市路網
    HotelCard.tsx           # 飯店卡
    FloatingWidget.tsx      # 可嵌入飯店官網的浮動入口 + 側邊面板
    SkeletonPrice.tsx       # PMS 房價載入骨架屏
    Toast.tsx
  constants/
    assessment.ts           # SOURCE_DISPLAY_STYLE / STATUS_DISPLAY（全站唯一來源）
    copy.ts                 # 全站文案與常數（元件內不硬編碼字串）
  data/hotels.ts            # Mock 資料，可直接替換為 API
  hooks/
    useCurrentHotel.ts      # 當前飯店 / 照片 / 標籤篩選 + mock/API 切換
    usePriceReady.ts        # 模擬 PMS 延遲
  lib/booking.ts            # 官網 deep link 組裝

api/src/
  index.ts                  # Express 進入點、CORS 白名單、錯誤處理、graceful shutdown
  db.ts                     # 連線池 + withRole()（SET LOCAL ROLE，交易作用域）
  lib/tiers.ts              # tier 判定與 ApiError
  routes/hotels.ts
  routes/assessments.ts

db/
  migrations/               # 五份 SQL + 執行順序說明
  local/                    # auth stub 與開發 seed、RLS 測試

docs/PHASE1_開發順序.md      # Stage 0–6 規劃與單人作業下的三個調整
```

## Mock 資料

10 間飯店 × 6 張空間照片 × 2~4 個熱點。`pass` / `attention` 並非手寫，
而是由數值對照參考門檻自動判定（門淨寬 ≥ 80cm、門檻 ≤ 2cm、
迴轉半徑 ≥ 150cm、扶手 65–75cm），因此假資料內部一致。

⚠️ **上面那組數字是待查證的假設值，不是台灣現行法規的引用**（企劃書 11.2 節）。
`regulation_standards.verified_by_legal` 目前 42 筆全為 `FALSE`，正式上線前需經
法務或無障礙專業顧問核對。警語就放在數值旁邊而不只寫在文末，是因為讀者通常只讀
到這裡就把數字抄走了。

`source` 由 `SOURCE_CYCLE` 以穩定分佈指派，比例刻意偏向 `hotel_confirmed`，
但保留一定比例的 `ai_detected` 與 `unverified`，讓三種信任層級在畫面上都
看得到。真實情況下 Phase 1 剛上線時 `unverified` 會佔多數。

照片使用 Unsplash 佔位圖，依空間類型（玄關／走道／臥室／浴室）分池取用。

## 轉換流程

「前往官網確認保留」不會實際導向，而是 `console.log` 組裝好的 deep link：

```
https://booking.example.com/checkout?hotelId=…&checkin=…&checkout=…
  &roomType=…&promoCode=AI-ACCESSIBLE
```

日期會隨行程月曆的選擇變動。

## 響應式

| 斷點 | 行為 |
| --- | --- |
| ≥ 1536px | 照片左右浮出「迴轉半徑 / 高低差」側掛數據卡 |
| ≥ 1280px | 右欄地圖面板 |
| ≥ 1024px | 左欄垂直縮圖列 |
| ≥ 768px | 左側 icon rail |
| < 1280px | 右欄改為頁面下方橫向 snap 卡片列 |
| < 1024px | 縮圖列改為中央照片下方橫向列 |

## ⚠️ 已知缺口

**安全**

- **API 的 `user_id` 由呼叫端傳入**，等於任何人都能宣稱自己是任何使用者。
  只適用本機開發，上 Supabase 前必須改成從 `Authorization` header 取 JWT
  驗簽並由 claims 取 `sub`（`api/src/db.ts` 結尾 TODO）。
- RLS policy 與 `auth.uid()` 已在 Supabase 上實際執行過，`users.id` 與
  `auth.users` 的關聯也已生效（依身分的 RLS 有在運作，不是永遠回 0 筆）。
  **但驗證強度有限**：當時的 `rls_test.sql` 把預期寫在註解裡由人眼比對、
  失敗分支只 `RAISE NOTICE`，多數失敗情況下不會讓腳本失敗——事後在裡面找到
  一個寫錯三個月沒被發現的預期。腳本已改為斷言式，需以新版重跑才能宣告通過。
- **Supabase Storage 尚未設定**，`storage_path` 還沒接上簽章網址。

**資料**

- **法規門檻值是待查證的假設值**（企劃書 11.2 節）。
  `regulation_standards.verified_by_legal` 目前 42 筆全為 `FALSE`。
  核對完成前，顧客端不該顯示具體法規數值。
- `regulation_standard_tiers` 的**級距實際數值尚未填**，第 3 份 migration
  第 4 節仍是註解狀態。
- `assessments` 缺 `created_at`，`updated_at` 不會自動更新，「上次更新時間」
  還不可靠。
- 商業欄位（房價、房型、標籤、評分、福利）schema 尚未涵蓋，API 模式下由轉換層
  填預設值。
- `storage_path` 尚未轉成可存取的 URL，API 模式下所有照片先用同一張佔位圖。

其餘待決事項（整館級分數歸屬、`audit_log` 擋刪除等）見
[`db/migrations/README.md`](db/migrations/README.md)。

**品質基礎建設**

目前 repo 沒有 CI、沒有 ESLint / Prettier、**沒有任何測試**，也沒有 a11y 自動
檢測工具（axe）——最後一項對無障礙產品尤其該補。tier 交界值那個 bug 正是
「有測試就會被抓到」的典型。

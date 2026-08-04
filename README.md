# WITHIN REACH — 飯店可及性空間資訊平台

無障礙空間**資訊參考平台**。目前處於 Phase 1 開發中。

前端已部署（mock 資料）、Supabase 已建立且 schema 完整、API 顧客端端點可用。
**尚未有飯店後台**，而後台是 Phase 1 的核心價值。

| | |
| --- | --- |
| 展示站（mock 資料） | https://within-reach-phi.vercel.app |
| 資料庫 | Supabase PostgreSQL 17.6（ap-northeast-2） |
| 開發方式 | 三個 agent 並行，分工見 [`docs/AGENT_DIVISION.md`](docs/AGENT_DIVISION.md) |

⚠️ 展示站上有數個已知問題**修正已寫好但尚未合併**，見文末
[尚未處理的問題](#尚未處理的問題)。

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
| 2 | 資料庫 schema + RLS + 顧客端 view | ✅ Supabase 已建立，9 張表 + 5 個 view，`users.id → auth.users` 外鍵已生效。級距數值未填 |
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

## 三條開發線

三個 Claude agent 並行開發，以**檔案領域**切分，規則與事故紀錄見
[`docs/AGENT_DIVISION.md`](docs/AGENT_DIVISION.md)。

| 線 | 領域 | 已交付 |
| --- | --- | --- |
| **W1** | `api/**`、`db/**`、`README`、契約與分工文件 | API 契約、migration 份數修正、RLS 測試斷言化、資料庫工具鏈、Supabase 連線與現況盤點 |
| **W2** | `src/admin/**`、`src/api/**`、`src/constants/copy.ts` | 顧客端六處措辭修正、`DISCLAIMER` 文案 key、Supabase 維運與 RLS 執行 |
| **M** | `src/components/**`、`index.html`、`public/**`、`.github/**`、測試與部署 | `.gitattributes`、ESLint + Prettier、reduced-motion 修正、免責聲明接線 |

### 資料庫工具鏈（`api/scripts/`）

這台開發機沒有 psql、Docker 或 pgAdmin，改用 repo 既有的 `pg` 相依：

| 腳本 | 用途 |
| --- | --- |
| `run-sql.mjs` | 取代 `psql -v ON_ERROR_STOP=1`。單一交易、錯誤即 ROLLBACK、接起 `RAISE NOTICE` |
| `check-db.mjs` | schema 總覽與關鍵狀態檢查 |
| `check-constraints.mjs` | 用 `pg_constraint` 列出外鍵（**不可用 `information_schema`**，見下） |
| `check-users-alignment.mjs` | `public.users` 與 `auth.users` 的實際資料對齊 |
| `probe-conn.mjs` / `diagnose-conn.mjs` | 連線失敗鑑別 |

⚠️ **查跨 schema 的物件不要用 `information_schema`。** 它的 view 會依目前角色
的權限過濾，被參照的表在 `auth` schema 時該列不會出現，查詢回報「沒有外鍵」——
但外鍵其實存在。這個 false negative 曾讓人誤判 Stage 0 決策 #1 沒做、
以為所有依身分的 RLS 全部失效。查目錄請用 `pg_catalog`。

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

## 尚未處理的問題

依嚴重程度排列。**「修正已寫好」不等於「已解決」**——修正躺在未合併的分支上時，
線上的問題仍然存在。這一節刻意把兩者分開標示。

### 🔴 已公開在線上

展示站 https://within-reach-phi.vercel.app。四個問題原本疊加，目前解決兩個。

| # | 問題 | 狀態 |
| --- | --- | --- |
| 1 | **完全沒有免責聲明** | ❌ **仍在**。文案與三個 key 都在 `copy.ts`，但**沒有元件 import**，整塊被 tree-shake 掉。修正在 `m/a11y-disclaimer-wiring`，未合併 |
| 2 | 顯示未經法務核對的法規門檻值 | ❌ 無修正。`verified_by_legal` 46 筆全 `FALSE`，屬外部工作 |
| 3 | 可被搜尋引擎索引 | ✅ **已解決並實測**：`robots.txt` 回 `Disallow: /`、標頭有 `X-Robots-Tag: noindex, nofollow` |
| 4 | 五個過度宣稱措辭 | ✅ **已解決並實測**：bundle 內五個字串全部消失 |

第 1 項的成因值得永久記住：**已寫好但未接線的安全網，比沒有安全網更危險**，
因為沒人會再去檢查。`DISCLAIMER` 從定義好的那天起就沒被顯示過，而全隊都以為
那塊已經有了；後來有一個 commit 叫「完整實作免責聲明」，內容卻只有文案常數，
接線仍未合併。**驗收要看線上 bundle，不要看 commit 訊息。**

驗收方式（`docs/DEPLOY_CHECKLIST.md` 有完整版）：

```powershell
$u = 'https://within-reach-phi.vercel.app'
$js = [regex]::Match((curl.exe -s $u), 'src="(/assets/[^"]+\.js)"').Groups[1].Value
curl.exe -s "$u$js" | Select-String "非官方無障礙認證"   # 搜得到才算數
```

### 🔴 判定門檻與法規標準不一致

| 項目 | 前端（`src/data/hotels.ts`） | 資料庫標準 |
| --- | --- | --- |
| 門檻高度 | `max 2cm` | 客房門 ≤ 0.5cm、浴室門必須為 0 |
| 扶手高度 | `65–75cm` | `65–70cm` |

線上顯示「門檻 1.8cm ✓ 符合參考門檻」，依資料庫標準那是**不符合**。
判定用的門檻與宣稱依據的標準不是同一組數字。切到 API 模式時會表現成
「同一筆資料判定結果改變」。

### 🟠 安全

- **API 的 `user_id` 由呼叫端 body 傳入**，無任何驗證＝任何人可冒充任何使用者。
  Supabase 的 JWKS 端點已就緒（ES256／EC），驗簽尚未實作。
- ~~RLS 的「驗證通過」不可信~~ → ✅ **已解決**。原 `rls_test.sql` 把預期寫在
  註解裡由人眼比對、失敗分支只 `RAISE NOTICE`，**多數失敗情況下不會讓腳本
  失敗**——裡面躺著一個寫錯三個月沒被發現的預期（測試 4 以為飯店 B 的管理員
  只看得到自己的照片，實際是兩張，因為 permissive policy 之間是 OR 而
  `select_public` 沒有 `TO` 子句）。

  現在是 12 個 `expect_count()` 斷言，已對真正的 Supabase（PostgreSQL 17.6）
  執行並全數通過。**另外做過反向驗證**：故意把一個預期改錯，腳本立即中止並回
  exit 1——證明它確實會失敗。一份無法失敗的測試通過了不構成驗證，所以這一步
  不能省。

  ```bash
  cd api && node --env-file=.env scripts/run-sql.mjs ../db/local/rls_test.sql
  ```

### 🟡 資料

| 項目 | 狀態 |
| --- | --- |
| `regulation_standards.verified_by_legal` | 46 筆全 `FALSE`，法務核對未做 |
| `regulation_standard_tiers` 級距數值 | 未填 → tier 端點回 404、`POST /score` 回 500 |
| `assessments.created_at` | 不存在；`updated_at` 不會自動更新 |
| Supabase Storage | 未設定，`storage_path` 未接簽章網址 |
| 商業欄位（房價／房型／標籤／評分） | schema 未涵蓋，轉換層填預設值 |
| 整館級分數歸屬 | 需靠假 hotspot 才能存 |
| `audit_log` 外鍵 | 未指定 `ON DELETE`，會擋住 `space_photos`／`hotspots` 的 CASCADE 刪除 |

其餘待決事項見 [`db/migrations/README.md`](db/migrations/README.md)。

### 🔵 流程

- **`main` 停滯**：13 條分支有內容未合併，三個 agent 都在產出，但成果全部堆在
  分支上，線上仍是舊的
- **`.gitattributes` 必須最先合併**，否則 Windows／Mac 的換行差異會讓每個 PR
  互相衝突
- **有重複與過時分支待清理**，`docs/AGENT_DIVISION.md` 的「待清理」節有可還原的
  保存指令
- `m/salvage-db-work` **基於舊 `main`**，不可直接合併，需 cherry-pick

### ⚪ 品質債

測試、CI、ESLint／Prettier、axe 的修正都已寫好但未合併。
`HotspotPopover` 有 `role="dialog"` 卻無焦點管理（進行中）。

### 需要人類決策

1. **級距數值怎麼切**——硬條件：最低組 `min_percent` 必須是 0、各組連續不留空隙
2. **`score_percent` 由 AI 推估或人工評分**——決定顧客端能否顯示 `tier_label`
3. **是否新增 `not_met` 狀態**——論點成立，但「不符合」是合格與否的判定，
   牴觸企劃書 1.3 節。建議加但措辭避開「不符合」
4. **是否加入平台審核層**——商業模式層級。平台審核後若出錯，責任可能從飯店
   轉移到平台，與非認證定位直接衝突
5. **判定門檻以哪一組為準**——資料庫標準（線上判定會變嚴）或前端現值（要改資料庫）

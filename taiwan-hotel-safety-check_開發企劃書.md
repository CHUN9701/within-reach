# WITHIN REACH — 飯店無障礙空間資訊平台
## 全端開發企劃書 v2.0

專案代號：`taiwan-hotel-safety-check`　專案名稱：**WITHIN REACH**
文件目的：提供開發團隊共同遵循的技術架構與分工依據
產品定位：**AI 輔助偵測 + 飯店確認 + 平台查核 + 顧客參考建議**（非官方認證）

**v2.0 更新日期**：2026-08-05

### 本次更新摘要

v1.0 是動工前的規劃。以下記錄實際執行後**與規劃不同**或**規劃未涵蓋**的部分：

| 變動 | 說明 |
| --- | --- |
| 新增治理層 | 專案憲章 v1.0.0 與規格驅動開發（GitHub Spec Kit）。v1.0 沒有這一層，見新增的第 0 節 |
| 信任架構擴充 | 三層信任來源之上新增**正交的審核維度**；判定由三態擴充為**四態** |
| 技術棧收斂 | 後端定案為 Express 5 + `pg`，不採 Supabase Edge Functions |
| 分工重構 | 由「四人 A/B/C/D」改為**三條 agent 開發線 + 一條測試線**（W1／W2／M／W3） |
| 風險項目 | 第 11 節四項中，兩項已處理、兩項仍為上線硬阻塞，另新增五項實作後才浮現的風險 |

⚠️ 本文件是**產品與架構的依據**，不是進度看板。逐項任務狀態見
`specs/001-trust-model-accountability/tasks.md`（44 個任務）。

---

## 0. 治理與開發方法（v2.0 新增）

v1.0 假設四個人靠一份文件對齊即可。實際執行後發現不夠——三次事故都不是
「有人不知道規則」，而是「規則沒有可執行的形式」：

- 免責聲明的文案常數存在，但從未被任何元件 import，線上永遠看不到
- `main` 合併後線上毫無變化（沒確認 bundle 雜湊就宣告完成）
- 一份測試的預期寫錯三個月，而測試始終通過

因此建立兩層治理：

### 0.1 專案憲章（`.specify/memory/constitution.md`，v1.0.0）

五條原則，前三條標記為**不可協商**，其移除或實質弱化須由專案負責人明示批准
並載明法律與產品風險評估：

| # | 原則 | 對應本文件 |
| --- | --- | --- |
| I | 不宣稱提供無障礙認證 | 1.1、1.3 節 |
| II | AI 估算值絕不當作事實顯示 | 3.2.1、3.2.2、7 節 |
| III | 判定不依賴顏色 | 4.2 節 |
| IV | **驗收看產物，不看宣稱** | 全域 |
| V | 誠實表態優於推測填充 | 1.3 節 |

原則 IV 的具體要求：測試的預期 MUST 寫成會失敗的斷言，MUST NOT 寫在註解裡
由人眼比對；新增或修改測試 MUST 附一次**反向驗證**（故意使其失敗並確認確實中止）。
前端功能 MUST 對部署後的 bundle 實測，且 MUST 先確認 bundle 雜湊已改變。

**一份無法失敗的測試通過了，不構成驗證。**

### 0.2 規格驅動開發（GitHub Spec Kit）

功能不直接進入實作，先走 constitution → specify → clarify → plan → tasks →
analyze → implement。每一份規格 MUST 說明其如何滿足原則 I–III，無法說明者
MUST NOT 進入 plan 階段。

第一份規格：`specs/001-trust-model-accountability/`（信任模型與責任歸屬）。
它刻意排在飯店管理後台**之前**——若引入審核層，後台需要提交狀態、退回理由與
審核端介面，先做後台等於保證重做一次。

---

## 1. 產品定位與核心原則

### 1.1 定位聲明
本系統**不對外宣稱提供無障礙認證**，而是：
1. 用 AI 從飯店上傳的空間照片，初步偵測可能的無障礙特徵（坡道、扶手、門寬、高低差等）
2. 將偵測結果推送給飯店，由飯店確認或補充實際數值
3. **平台對飯店送出的資料做形式與一致性查核**（v2.0 新增，見 1.4）
4. 將分層標示信任來源的資訊，呈現給有興趣的顧客參考

### 1.2 為什麼這個定位可行（技術依據）
單張照片的量測誤差（依方法不同）：

| 方法 | 誤差 | 本產品是否採用 |
|---|---|---|
| LiDAR / ARKit RoomPlan | 1–3% | 可選用於飯店端未來進階功能 |
| 多張照片攝影測量 | 3–7% | 不採用（成本高於效益） |
| 單照片 + 已知參考物 | 5–10% | **AI 初判採用，僅作趨勢判斷** |
| 單照片無參考物 | 15–25%+ | 不作為判定依據，僅供「有/無」偵測 |

**核心原則：AI 不產生「精確數值判定」，只產生「存在性偵測」與「建議飯店確認」的提示。所有對外顯示的精確數值，來源必須是飯店自填或現場實測。**

### 1.3 三層信任架構（貫穿全系統的核心設計）

```
第一層 AI 照片初判 ──→ 第二層 飯店確認/補值 ──→ 第三層 顧客端信任分級呈現
  (自動、低成本、          (人工、飯店對自己空間            (誠實標示資料來源，
   全面覆蓋)                的資料負最終責任)                 而非絕對合格/不合格)
```

顧客端三種標示狀態：
- **已由飯店確認**（實心圖示／實線）— 可信度最高
- **系統初步偵測，建議入住前確認**（虛線外框）— 對應現有視覺語言的「注意」樣式
- **尚無資訊**（灰階/淡化）— 誠實表態，不硬猜

### 1.3.1 審核狀態是**正交的第二個維度**（v2.0 新增）

⚠️ 系統 MUST NOT 把「平台是否審核」與「資料由誰提供」混為單一欄位。

一筆資料同時具備**來源分級**（飯店已確認／系統初步偵測／尚無資訊）與
**審核狀態**（已審核／未審核），兩者可獨立變化：飯店已確認的資料可能未審核，
系統偵測的資料也可能經審核。

合併成單一列舉（`hotel_confirmed_reviewed` 之類）在狀態增加時呈組合爆炸，
且無法分別查詢「所有未審核的」。

**「未審核」的呈現 MUST NOT 暗示該資料有問題。** 它只表示平台尚未查核，
該筆資料的來源分級與可信度不因此改變。這是 Q1 決策的直接代價，寫壞會讓
整個決策失效。

### 1.3.2 判定狀態由三態擴充為四態（v2.0 新增）

| 內部識別名稱 | 顯示措辭 | 意義 |
| --- | --- | --- |
| `pass` | 符合參考門檻 | 在門檻內 |
| `attention` | 建議留意 | 超出門檻但在留意區間內 |
| `beyond_reference` | **超出參考範圍** | 超出留意區間 |
| `pending_review` | 尚未判定 | 尚無足夠資料判定 |

第四態的意義是區分「不便」與「無法通行」。門檻 80cm、實際 78cm 與實際 60cm，
在三態下都只是「建議留意」，但對輪椅使用者而言前者是不便、後者是過不去。

⚠️⚠️ 內部識別名稱為 `beyond_reference`，**MUST NOT 使用 `not_met`** 或任何帶
「不符合」語意的字。原則 I 禁止平台做出合格與否的判定，而 `not_met` 正是那種
判定的名字。內部命名會塑造思考方式，也遲早會從錯誤訊息、API 回應、log 或前端
class 名稱洩漏到介面上。

**界線值不採統一的偏離百分比。** 門檻 0.5cm、實際 2cm 是 300% 超出；門寬 80cm、
實際 78cm 僅 2.5% 不足——但後者同樣可能無法通行。統一百分比會同時過度標示前者、
忽略後者，兩個方向都錯。首階段僅對通行相關的四個項目（門淨寬、門檻高度、
迴轉半徑、坡道坡度）定義界線，其餘 46 項維持三態。

⚠️ **界線值本身尚未取得**，需專業依據，MUST NOT 自行編造。在填入前，
系統的正確行為是「退回三態」——不是報錯、不是停擺，也不是猜一個值。

### 1.4 平台審核層（v2.0 新增）

v1.0 把資料正確性完全交給飯店，平台不介入。實際規劃時發現這在爭議發生時
站不住腳：顧客看到「浴室門淨寬 82cm」時，這句話的保證強度取決於誰量的、
誰確認的、平台有沒有查過、出錯時誰負責——而這四件事當時沒有一致的答案。

已定案的五項決策（2026-08-04）：

| # | 問題 | 決定 |
| --- | --- | --- |
| Q1 | 平台是否審核飯店送出的資料 | **審核，但未審核者照常呈現並明確標示** |
| Q2 | 審核過的資料出錯時責任歸屬 | **平台就其審核範圍負責**，範圍須對顧客明確界定 |
| Q3 | 數值明顯超出參考範圍時如何呈現 | **新增第四態，措辭為「超出參考範圍」** |
| Q4 | 審核的具體範圍 | **形式查核 + 一致性查核** |
| Q5 | 「顯著超出」的界線 | **每個項目各自定義**，首階段僅涵蓋通行相關項目 |

**Q1 為何不採「全部審核才呈現」**：飯店已送出正確資料但仍在審核佇列時，
顧客端會顯示「尚無資訊」——而資訊其實存在。把「有資料但尚未查核」呈現為
「沒有資料」同樣是失真，牴觸原則 V。

**審核範圍明文限縮為四項，並明文排除一項**：

涵蓋——必填欄位完整／數值落在物理上合理的範圍內／照片可辨識為所宣稱的空間
類型／填報數值與所附照片不相矛盾。

**排除——不查證是否符合建築或無障礙法規。** 那是認證，牴觸原則 I。

⚠️ 審核範圍以**可版本化的顯式定義**儲存（`api/src/lib/review-scope.ts`，
目前版本 `2026-08-A`），不是散落在程式碼中的隱含行為。理由：範圍即責任邊界，
日後範圍變動時，既有審核紀錄的責任範圍必須維持為**當時的範圍**，否則所有歷史
審核的責任會被追溯性地改變。

---

## 2. 系統架構總覽

```
┌─────────────────────────────────────────────────────────────────┐
│                          前端（多角色）                           │
│  ┌──────────────┐  ┌──────────────────┐  ┌────────────────────┐  │
│  │ 顧客端 Web    │  │ 飯店管理後台        │  │ FloatingWidget      │  │
│  │ (React+Vite)  │  │ (React+Vite)      │  │ (可嵌入飯店官網)      │  │
│  └──────┬───────┘  └─────────┬─────────┘  └──────────┬─────────┘  │
└─────────┼────────────────────┼───────────────────────┼───────────┘
          │                    │                        │
          └────────────────────┼────────────────────────┘
                                │  REST / GraphQL API
                     ┌──────────▼──────────┐
                     │   後端 API 服務層      │
                     │  (Node.js 24 +        │
                     │   Express 5 + pg)     │
                     └──────────┬──────────┘
                                │
        ┌───────────────────────┼───────────────────────┐
        │                       │                       │
┌───────▼────────┐   ┌──────────▼─────────┐   ┌──────────▼─────────┐
│  PostgreSQL     │   │  照片儲存 (Storage)  │   │  AI 偵測微服務        │
│  (Supabase)     │   │  Supabase Storage /  │   │  (獨立服務，非同步)   │
│  主資料庫        │   │  S3-compatible       │   │  Phase 2 導入        │
└─────────────────┘   └──────────────────────┘   └──────────────────┘
```

### 2.1 技術棧決策

v2.0 更新為實際採用的版本，並記錄定案後被推翻的選項：

| 層級 | 技術選擇 | 理由 |
|---|---|---|
| 前端框架 | React 18 + TypeScript + **Vite 8** | 沿用現有 prototype，團隊已熟悉 |
| 樣式 | Tailwind CSS v4 | 沿用現有設計系統與磨砂玻璃視覺語言 |
| 狀態管理 | React Context + Hooks（現有 `useCurrentHotel` 模式） | 避免過度工程化，專案規模尚不需要 Redux/Zustand |
| 後端 | **Express 5 + `pg`，Node.js 24** | 定案不採 Supabase Edge Functions，見下 |
| 資料庫 | **PostgreSQL 17**（Supabase／本機皆可） | 需要關聯式資料，且 Supabase 內建 Auth、Storage、Realtime |
| 照片儲存 | Supabase Storage | 與資料庫同平台，簡化權限管理 |
| 認證 | Supabase Auth（ES256／JWKS） | 後端自行驗簽，不信任呼叫端傳入的身分 |
| AI 偵測服務 | 獨立微服務（Phase 2） | 物件偵測運算與主 API 分離，避免拖慢一般 CRUD 請求 |
| 部署 | Vercel（前端）+ Supabase（DB）；API 尚未部署 | 沿用團隊 biomimicry-pattern-hub 專案的部署經驗 |

**為什麼不用 Supabase Edge Functions**：本專案的欄位隔離完全依靠
`REVOKE` 底層表 + 欄位受限 view + `withRole()` 切換角色（見第 7 節）。
這套控制需要對連線角色有明確掌握，而 Edge Functions 的連線模型讓「這次查詢
究竟以什麼角色執行」變得不直觀。原則 II 是不可協商的，控制路徑必須看得懂。

### 2.1.1 Node 原生 TypeScript 的三項限制（v2.0 新增）

API 以 Node 24 的原生 type stripping 執行 `.ts`，不經編譯。因此
**MUST NOT 使用 `enum`、`namespace`、constructor parameter property**——
這三者不是純型別語法，剝除後會留下需要執行的東西。

⚠️ `tsc --noEmit` **抓不到**這類問題（它們在型別層完全合法）。
唯一驗得到的方式是**實際啟動一次**。改動 API 後必須跑起來看。

### 2.1.2 Supabase 連線的兩個地雷（v2.0 新增，實測記錄）

- 連線 MUST 使用 **Session pooler（埠 5432）**，MUST NOT 使用
  Transaction pooler（6543）——後者跑 migration 會出問題
- `VITE_` 前綴的變數會被打包進**公開 bundle**。`service_role` key
  MUST NOT 出現在前端任何位置

---

## 3. 資料庫設計

### 3.1 核心資料表

⚠️ **以下 SQL 是 v1.0 的原始設計，已非現況。** 實際 schema 見
`db/migrations/`（八份，執行順序記於該目錄的 `README.md`）。與此處的主要差異：

- `assessments` 增加 `score_percent`、`regulation_tier_id`（級距評分），
  以及 `review_status` / `reviewed_at` / `reviewed_by` / `review_scope_version`（審核維度）
- `assessments.status` 由三態擴充為四態
- `regulation_standards` 增加 `attention_min` / `attention_max`（第四態界線）
- `hotspots.feature_type` 由 CHECK 改為指向 `feature_catalog` 的外鍵
- 新增 `regulation_standard_tiers` 級距表
- `users.id` 改為 `REFERENCES auth.users(id)`（原設計自行產生 UUID，
  會使 RLS 的 `auth.uid()` 永遠對不上，所有依身分的 RLS 靜默回 0 筆）
- 六張表啟用 RLS + FORCE，並建立四個 `public_*` 欄位受限 view

```sql
-- 飯店基本資料
CREATE TABLE hotels (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  address TEXT NOT NULL,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  contact_email TEXT,
  pdpa_consent BOOLEAN DEFAULT FALSE,      -- 飯店同意資料公開揭露
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 空間照片
CREATE TABLE space_photos (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id) ON DELETE CASCADE,
  space_type TEXT CHECK (space_type IN ('entrance','corridor','bedroom','bathroom','ramp','other')),
  storage_path TEXT NOT NULL,
  uploaded_by UUID REFERENCES users(id),
  captured_at TIMESTAMPTZ,
  has_reference_object BOOLEAN DEFAULT FALSE, -- 拍攝時是否有已知尺寸參考物入鏡
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 熱點（照片上的標註點，對應無障礙特徵）
CREATE TABLE hotspots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id UUID REFERENCES space_photos(id) ON DELETE CASCADE,
  feature_type TEXT CHECK (feature_type IN (
    'door_width','threshold_height','turning_radius','handrail_height','ramp_slope'
  )),
  x_coord DOUBLE PRECISION,   -- 照片上的相對座標 (0~1)
  y_coord DOUBLE PRECISION,
  ai_detected BOOLEAN DEFAULT FALSE,
  ai_confidence NUMERIC(4,3),          -- AI 偵測信心值 0.000~1.000
  ai_estimated_value NUMERIC,          -- AI 估算數值（僅供內部參考，不直接對外顯示）
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 評估結果（核心：資料來源分級的關鍵表）
CREATE TABLE assessments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotspot_id UUID REFERENCES hotspots(id) ON DELETE CASCADE,
  source TEXT CHECK (source IN ('ai_detected','hotel_confirmed','unverified')) NOT NULL,
  confirmed_value NUMERIC,             -- 飯店確認後的實際數值
  confirmed_by UUID REFERENCES users(id),
  status TEXT CHECK (status IN ('pass','attention','pending_review')) NOT NULL,
  regulation_threshold NUMERIC,        -- 對應法規門檻值
  notes TEXT,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- 使用者（飯店管理員 / 內部營運人員）
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  hotel_id UUID REFERENCES hotels(id),
  role TEXT CHECK (role IN ('hotel_admin','internal_ops','viewer')) NOT NULL,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- 稽核紀錄（誰在何時修改了什麼判定，供爭議追溯）
CREATE TABLE audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  assessment_id UUID REFERENCES assessments(id),
  changed_by UUID REFERENCES users(id),
  old_value JSONB,
  new_value JSONB,
  changed_at TIMESTAMPTZ DEFAULT now()
);
```

### 3.2 設計重點說明

1. **`assessments.source` 是整個系統誠信度的關鍵欄位**——任何顯示給顧客的數值，前端都必須依此欄位選擇對應的視覺樣式（實心/虛線/灰階），不可省略。
2. **`ai_estimated_value` 與 `confirmed_value` 分離**——AI 估算值僅供內部比對、訓練資料累積使用，絕不直接顯示為「事實」給顧客。
3. **`audit_log` 是法律風險控管的必要設計**——一旦飯店或顧客對某筆資料有爭議，系統要能回溯是誰、何時、依據什麼改的。
4. **`has_reference_object`** 呼應先前討論：有參考物入鏡的照片，AI 估算誤差可從 15–25% 降到 5–10%，這個欄位讓後續資料分析可以篩選出「較可信」的 AI 初判樣本。

---

## 4. 前端架構

### 4.1 三個前端角色，共用元件庫

```
apps/
  customer-web/        # 顧客端（現有 MainStage / HotelDetails / ConversionBar 為主）
  hotel-admin/          # 飯店管理後台（新增，Phase 1 優先開發）
  floating-widget/       # 可嵌入飯店官網的入口（既有 FloatingWidget.tsx）
packages/
  ui/                   # 共用元件（AnnotationLayer, HotspotPopover, MicroDiagrams）
  types/                 # 共用 TypeScript 型別定義
  api-client/             # 共用 API 呼叫層
```

建議採 monorepo 結構（如 `pnpm workspace` 或 `turborepo`），避免三個前端各自複製 `AnnotationLayer.tsx` 等核心視覺元件，日後維護成本會失控。

### 4.2 核心型別定義（供全隊對齊）

```typescript
// packages/types/src/index.ts

export type AssessmentSource = 'ai_detected' | 'hotel_confirmed' | 'unverified';
export type AssessmentStatus = 'pass' | 'attention' | 'pending_review';
export type FeatureType =
  | 'door_width'
  | 'threshold_height'
  | 'turning_radius'
  | 'handrail_height'
  | 'ramp_slope';

export interface Hotspot {
  id: string;
  photoId: string;
  featureType: FeatureType;
  xCoord: number;
  yCoord: number;
  aiDetected: boolean;
  aiConfidence?: number;
}

export interface Assessment {
  id: string;
  hotspotId: string;
  source: AssessmentSource;
  confirmedValue?: number;
  status: AssessmentStatus;
  regulationThreshold: number;
  notes?: string;
}

// 前端顯示邏輯依此 mapping 決定視覺樣式，全隊共用，避免各自寫死判斷邏輯
export const SOURCE_DISPLAY_STYLE: Record<AssessmentSource, {
  icon: 'solid' | 'dashed' | 'faded';
  label: string;
}> = {
  hotel_confirmed: { icon: 'solid', label: '飯店已確認' },
  ai_detected: { icon: 'dashed', label: '系統初步偵測，建議洽詢' },
  unverified: { icon: 'faded', label: '尚無資訊' },
};
```

### 4.3 顧客端頁面優先順序
1. 飯店卡列表 + 篩選（沿用現有 `HotelCard.tsx` / `CityMap.tsx`）
2. 飯店詳情頁的無障礙資訊區塊（`HotspotPopover.tsx` 改為讀取真實 `Assessment.source` 決定樣式）
3. `FloatingWidget` 嵌入版（延後，待主站穩定後再做，因為它的介面契約依賴主站型別穩定）

### 4.4 飯店管理後台（新增模組，Phase 1 重點）
- 照片上傳介面（拖曳上傳 + 空間類型分類）
- AI 初判結果清單（顯示待確認項目，類似「收件匣」概念）
- 逐項確認/填值表單（對應 `assessments.confirmed_value`）
- 儀表板（尚未確認項目數量、上次更新時間）

---

## 5. 後端 API 設計（核心端點）

```
# 飯店與空間
GET    /api/hotels                       # 顧客端列表
GET    /api/hotels/:id                   # 飯店詳情
POST   /api/hotels/:id/photos            # 上傳空間照片
GET    /api/hotels/:id/assessments       # 該飯店所有無障礙評估項目

# 飯店後台專用（需 Auth）
GET    /api/admin/hotels/:id/pending     # 待確認的 AI 初判清單
PATCH  /api/admin/assessments/:id        # 飯店確認/修改評估值
GET    /api/admin/hotels/:id/audit-log   # 查詢修改紀錄

# AI 偵測（Phase 2，非同步任務）
POST   /api/ai/detect                    # 送出照片，回傳 job_id
GET    /api/ai/detect/:jobId             # 查詢偵測結果狀態
```

### 5.1 AI 偵測服務的非同步設計理由
物件偵測運算耗時（可能數秒至數十秒），不應阻塞一般 API 請求。建議流程：
1. 飯店上傳照片 → 立即回應「上傳成功，分析中」
2. 後端將任務丟進 Queue（可用 Supabase 的 pg_cron 或簡單的 job table，不需要一開始就上 Redis/RabbitMQ）
3. AI 微服務消化任務，寫回 `hotspots.ai_detected` / `ai_estimated_value`
4. 飯店後台輪詢或用 Supabase Realtime 訂閱更新

**Phase 1 不需要做到這一步**——先讓飯店手動填值，把資料庫結構、確認流程、顧客端呈現都跑順，AI 偵測放在有真實資料量之後再導入（也才有訓練/驗證資料可用）。

---

## 6. AI 偵測模組（Phase 2 規劃，先不動工）

### 6.1 分階段導入建議

| 階段 | 範圍 | 技術方案 |
|---|---|---|
| Phase 2a | 「有/無」二元偵測（有無坡道、有無扶手、有無明顯高低差） | 現成物件偵測模型微調（YOLO 系列），準確度天花板較高，符合前述可行度分析 |
| Phase 2b | 門淨寬粗估（搭配參考物） | 需要 `has_reference_object=true` 的照片才啟用，否則不產生估算值 |
| Phase 2c | 門檻高度、扶手高度、迴轉半徑 | **不建議做自動判定**，維持人工填值 |
| 暫不考慮 | 坡道角度自動判定 | 需要現場角度感測器（手機陀螺儀），非照片分析範疇，若要做應是獨立的「坡度測量」小工具，不放在照片分析管線裡 |

### 6.2 訓練資料需求（呼應第 3 節資料庫設計）
- 需累積至少數百張**已標註 + 已由飯店確認實際數值**的照片，才有意義開始訓練/微調模型
- 建議 Phase 1 上線後，把飯店確認流程當作資料蒐集管道，半年後視資料量再評估是否啟動 Phase 2

---

## 7. 權限與資料治理

| 角色 | 權限範圍 |
|---|---|
| `viewer`（一般顧客） | 只能讀取 `hotel_confirmed` 與 `ai_detected` 狀態的公開資訊，看不到內部 `ai_estimated_value` 原始數字 |
| `hotel_admin` | 可管理自己飯店的照片、確認/修改評估值，看得到 AI 初判細節 |
| `internal_ops`（你們團隊） | 全域讀取權限，用於維運與資料品質監控 |

**PDPA 合規**：`hotels.pdpa_consent` 欄位需在飯店註冊時強制勾選同意，才能將其資料對顧客端公開，這點延續你先前 DTC CRM 專案已建立的合規欄位設計慣例。

### 7.1 RLS 無法達成欄位隔離（v2.0 新增，這是實作時最關鍵的修正）

v1.0 的第 7 節寫「`viewer` 看不到 `ai_estimated_value`」，但沒說怎麼做到。
實作時才確認：**RLS 是 row-level，無法隱藏欄位。** 顧客端若以 anon key 直接
查表，那些欄位會一併回傳。

實際採用的三層作法：

| 機制 | 負責 |
| --- | --- |
| `REVOKE` `anon` / `authenticated` 對底層表的權限 | 阻止直接查表 |
| 欄位受限的 `public_*` view | **column 篩選** |
| RLS policy | **row 篩選**（飯店範圍、`pdpa_consent`） |

四個顧客端 view：`public_hotels`、`public_space_photos`、`public_hotspots`、
`public_assessments`。

⚠️ 重建 view 時 **MUST NOT 使用 `SELECT *`**。兩個理由都不是風格問題：
(a) 會把 `confirmed_by`、`reviewed_by`、`ai_estimated_value` 一併外洩；
(b) Postgres 建立 view 時就把 `*` 展開並凍結欄位清單，日後底層表加欄位
view 不會自動帶出——看起來沒事，實際上新欄位永遠到不了顧客端。
`assessment_results_with_tier` 已經踩過這個坑。

### 7.2 `audit_log` 的隔離依賴 RLS，不是依賴權限（v2.0 新增，實測更正）

規格初稿寫「`audit_log` 已 `REVOKE` `anon` / `authenticated`」。
2026-08-05 以斷言實測後確認**那不是事實**：

| 角色 | `audit_log` 的 SELECT 權限 | 隔離依據 |
| --- | --- | --- |
| `anon` | ❌ 無 | 表權限已收回 |
| `authenticated` | ✅ **有** | 完全依賴 RLS 逐列篩選 |

`authenticated` 有權限是**刻意的**：policy 讓飯店管理員讀自己飯店的稽核紀錄、
營運端讀全部。後端以 `withRole('authenticated')` 查詢並由 RLS 篩選，而不是用
`service_role` 繞過 RLS——後者一旦端點的過濾條件寫錯就是全量外洩，沒有第二道防線。

**代價是該角色的隔離完全依賴 `audit_log` 的 RLS 同時 ENABLE 與 FORCE**，
少了任何一個就讀得到全部稽核紀錄，且失敗方式是靜默的。已加斷言守住這兩件事。

### 7.3 兩個會靜默失效的設定（v2.0 新增）

- API 以資料庫擁有者連線。**不切換角色會繞過所有 RLS 且不會報錯。**
- `set_config('request.jwt.claim.sub', $1, true)` 第三個參數 MUST 為 `true`
  （交易作用域）。`false` 會讓身分殘留在連線上，**連線池環境下造成隨機越權**。

---

## 8. 部署架構

```
前端 (customer-web / hotel-admin) ──→ Vercel（沿用團隊既有部署經驗）
後端 API ──────────────────────────→ Supabase Edge Functions 或獨立 Node 服務（Railway/Render）
資料庫 ──────────────────────────→ Supabase PostgreSQL
照片儲存 ────────────────────────→ Supabase Storage
AI 偵測微服務（Phase 2）───────────→ 獨立容器化服務，可先用 Modal / Replicate 等按用量計費的 GPU 服務，避免前期自建 GPU 主機的固定成本
```

---

## 9. 開發階段與里程碑

**進度以 2026-08-05 為準。** 逐項任務見
`specs/001-trust-model-accountability/tasks.md`（44 個任務）。

### Phase 1（建議 4–6 週，優先上線）

- [x] **資料庫 schema 建置**（第 3 節）
      八份 SQL 在 PostgreSQL 17.10 依序零錯誤跑完；六張基礎表、`regulation_standards`
      46 筆、`feature_catalog` 38 筆、級距表、RLS + 四個 `public_*` view，
      以及審核維度與第四態兩份新 migration
- [x] **顧客端三層信任標示呈現**（`SOURCE_DISPLAY_STYLE` 邏輯）已部署
- [x] **免責聲明**完整實作並實測可見（曾發生「文案存在但從未 import」的事故）
- [~] **改接真實 API** — 轉換層曾丟棄 8 個法規判定欄位（門檻、級距、評分、備註），
      已修復；`Metric` 型別擴充進行中
- [ ] **飯店管理後台：照片上傳 + 手動填值流程** — 阻塞於 JWT 驗簽
- [ ] **PDPA 同意流程** — 同上

### Phase 1.5（v2.0 新增：信任模型與責任歸屬，`specs/001`）

規格、計畫、任務與跨產物一致性分析皆已完成。實作進度 **7 / 44**：

| 階段 | 狀態 |
| --- | --- |
| Phase 1 Setup（T001–T002） | ✅ 審核範圍顯式定義、四態判定函式 |
| Phase 2 Foundational（T003–T009） | ✅ T003–T007／⬜ T008 JWT（阻塞）／⬜ T009 |
| Phase 3 US1 顧客端（T010–T019、T044） | ⬜ MVP 切片，Phase 2 完成後可獨立交付 |
| Phase 4 US2 飯店端（T020–T029、T043） | ⬜ 全部依賴 T008 |
| Phase 5 US3 追溯（T030–T036、T042） | ⬜ 依賴 `audit_log` trigger |
| Phase 6 Polish（T037–T041） | ⬜ |

**MVP 範圍 = Phase 1 + 2 + 3。** 交付「顧客能分辨資料可信度與查核狀態」，
此時審核仍由資料庫直接操作、飯店以既有途徑填值，但顧客端的信任模型已完整且誠實。
這是最小的有價值切片——它獨立解決了「平台的資料憑什麼比飯店官網可信」。

### Phase 2（Phase 1 上線並累積資料後再啟動，未動工）
- [ ] AI「有/無」二元偵測模型導入
- [ ] 飯店後台顯示 AI 初判提示，供飯店快速確認
- [ ] 資料品質監控儀表板（AI 準確度追蹤）

⚠️ 目前 Phase 1 **沒有 AI 偵測能力**。「系統初步偵測」這一級在此階段實際上
不會產生新資料，但分級本身仍須存在以支援後續階段。

### Phase 3（視商業驗證結果評估，未動工）
- [ ] 門淨寬粗估功能（需參考物）
- [ ] FloatingWidget 正式對外釋出

### 尚未納入規格的方向（v2.0 新增）

以下屬**商業資料**，`specs/001` 的 Assumptions 明文排除，若要做須另開 `002`
並走完整的 specify → plan → tasks：

| 項目 | 現況 | 備註 |
| --- | --- | --- |
| 可及性標籤（如「推車友善」） | 資料庫無 | 方向定為**衍生**而非儲存：飯店自己勾就是無來源的行銷詞，牴觸原則 II。但衍生規則需專業依據 |
| 訂房連結 | 資料庫無 | 現有文案「前往官網確認保留」已是導向官網的立場，`hotels` 加一個 `official_booking_url` 即可 |
| 房價／可訂日期／直訂 | 資料庫無 | 需房型／房價／庫存三張表加金流。**會把平台從資訊平台變成交易平台，責任性質完全改變**，屬產品定位決策 |

現行 schema 只設計了「可及性資訊平台」，還沒設計「訂房平台」。

---

## 10. 開發線分工對照全端架構

v1.0 規劃四位人類成員 A/B/C/D。實際執行改為**四條 agent 開發線**，
職責邊界以**檔案路徑**界定而非以模組概念界定——概念邊界在多 agent 平行
開發下不可執行，路徑邊界可以。

| 線 | 負責範圍 | 檔案領域 |
|---|---|---|
| **W1** | 後端／資料庫，兼主導分配。另持有顧客端文案的措辭審查權、憲章與 SDD 規格 | `api/**`、`db/**`、`docs/`、`.specify/**`、`specs/**`、`README.md` |
| **W2** | 飯店管理後台前端、API 轉換層、顧客端文案常數 | `src/admin/**`、`src/api/**`、`src/constants/copy.ts` |
| **M** | 共用 UI 元件、三層信任視覺呈現、樣式、顧客端外殼、部署設定 | `src/components/**`、`src/index.css`、`src/App.tsx`、`src/hooks`、`src/data/hotels.ts`、`src/constants/assessment.ts`、`src/lib`、`index.html`、`public`、`.github`、根目錄工具設定、`vercel.json` |
| **W3** | 測試與驗收基礎建設（v2.0 新增） | `api/test/**`、`src/__tests__/**`、測試設定 |

**為什麼 W3 存在**：原則 IV 是這個專案最痛的地方，而測試任務原本散在三條線上
（judge 測試在 W1、CI 在 M、來源標示斷言在 M），沒有人負責讓它們可重複執行。
把它獨立成一條線，是因為「驗證」本身就是一項工作，不是每個人的附帶義務。

### 10.1 多 agent 協作的三條硬規則（v2.0 新增，皆有事故背書）

1. **每個 agent MUST 有獨立工作目錄（`git worktree`）。**
   共用目錄會導致 commit 落在他人分支並掃入他人未完成的變更。
   已實際發生一次：W1 在共用目錄 commit，HEAD 已被切到 W2 的分支，
   結果 W1 的後端檔案落到 W2 的 PR 上並被推出去。
2. **分支名 MUST 帶 agent 前綴**（`w1/`、`w2/`、`m/`、`w3/`）。
3. **每個路徑 MUST 有且只有一個負責 agent。** 未列於分工表的新路徑歸建立者
   所有，並 MUST 於同一個 PR 補入分工表。

### 10.2 合併規則

**只有人類執行合併。** Agent MUST NOT 自行合併，MUST NOT 直接推送 `main`。
變更 MUST 走 branch + PR。涉及面向顧客文案的 PR MUST 於標題標注 `[COPY]`。

Agent 遇到需要人類決策的事項（產品定位、法規數值、責任歸屬）MUST NOT 自行
決定——寫入相關文件，並改做同一條線上不需該決策的項目。

---

## 11. 風險與待決事項（需團隊討論）

### 11.1 v1.0 四項的現況

| # | 項目 | 現況 |
| --- | --- | --- |
| 1 | 飯店填值的誠實性誰把關 | **已處理**——引入平台審核層（1.4 節），範圍明文限縮為形式與一致性查核。申訴機制仍待設計 |
| 2 | 法規門檻值需法務或無障礙專業顧問確認 | ❌ **仍為上線硬阻塞**，見 11.2 |
| 3 | AI 偵測服務的成本模型 | 未啟動，Phase 2 前不需決定 |
| 4 | 顧客端免責聲明文案需法律顧問看過 | **部分處理**——文案已實作並實測可見，且已移除六處過度宣稱措辭。**但仍未經法律顧問確認** |

### 11.2 兩項外部前置（不因任何開發進度而解除）

| 資料 | 現況 | 阻擋什麼 |
| --- | --- | --- |
| 法規門檻值 | `regulation_standards.verified_by_legal` **46 筆全為 `FALSE`** | 顧客端顯示任何具體法規數值 |
| 第四態的界線值 | `attention_min` / `attention_max` 全為 `NULL`，尚未定義 | 第四態實際觸發 |

兩者皆需法務或無障礙專業顧問，且屬同一類工作，**建議合併為一次委外**。
此為外部前置，不依賴任何開發進度，**越早啟動越好**。

⚠️ 在取得之前，資料結構、審核流程、呈現方式、判定邏輯的實作**皆不受阻**——
只是第四態不會實際觸發，而具體法規數值不對顧客顯示。系統在此狀態下的正確
行為是「退回三態」與「不顯示數值」，不是報錯或停擺。

### 11.3 待專案負責人裁決（v2.0 新增，agent 不得自行決定）

| # | 問題 | 影響 |
| --- | --- | --- |
| **D1** | 審核通過後參考門檻變動，平台的審核責任是否延續？ | 選「凍結」需為 `assessments` 新增門檻版本欄位。審核範圍已版本化，門檻卻沒有——門檻一改，既有判定就無法還原當時的依據 |
| **D2** | 飯店修改已審核通過的數值，顧客端應看到什麼？ | 目前實作為「值保留、審核狀態重設為未審核」，但**沒有任何 FR 支撐**，規格初稿誤引了一條不相干的條文 |
| **D3** | 第四態的交界值算「符合」還是「超出參考範圍」？ | 已隔離為單一常數，裁決後改一個值即可。偏保守會多標示，偏寬鬆會漏標——使用者是輪椅使用者，漏標的代價是到現場才發現過不去 |

### 11.4 實作後才浮現的風險（v2.0 新增）

1. **測試的隔離性不足。** `db/local/rls_test.sql` 的斷言是絕對筆數，
   資料庫若有開發用 seed 資料就會失敗。納入 CI 前必須先修，否則會得到一個
   **永遠失敗**的測試——那和永遠通過一樣沒有價值。
2. **斷言可能因為錯的理由通過。** 一條驗證 `anon` 讀不到 `audit_log` 的斷言，
   即使把權限放開仍是綠的——因為它捕捉的錯誤碼可以來自另一個原因。
   已改為直接斷言權限本身。**這類缺陷只有反向驗證抓得到。**
3. **設計文件與實際 schema 會分歧。** 規格曾寫「`audit_log` 已對
   `authenticated` 收回權限」，實測發現並沒有，而且沒收回是刻意的。
   文件寫的是意圖，schema 才是事實。
4. **`assessments` 缺 `created_at`**，且 `updated_at` 不會自動更新。
   沒有 `created_at` 會讓「取某 hotspot 最新評估」的查詢不可靠。
5. **`audit_log` 會擋住刪除。** 外鍵未指定 `ON DELETE`，這對稽核用途是對的，
   但會讓 `space_photos` / `hotspots` 的 `ON DELETE CASCADE` 在有稽核紀錄時
   整串失敗。與 PDPA 的刪除權存在張力，屬法遵決策。

### 11.5 尚未驗證的項目

- **Supabase Storage 相關設定**——`storage_path` 尚未接上簽章網址
- **真實 JWT 簽發與 Auth 註冊流程**——本機以替身測試，測不到真實驗簽
- **API 尚未部署**，僅前端在 Vercel 上

---

*本文件為團隊內部開發依據。v1.0 為動工前規劃，v2.0 記錄實際執行後的修正。
標記為「已定案」的決策以 `.specify/memory/constitution.md` 與
`specs/` 下的規格為準；本文件若與其衝突，以憲章優先。*

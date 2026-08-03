# 飯店無障礙空間 AI 輔助建議系統
## 全端開發企劃書 v1.0

專案代號：`taiwan-hotel-safety-check`
文件目的：提供 4 人開發團隊共同遵循的技術架構與分工依據
產品定位：**AI 輔助偵測 + 飯店確認 + 顧客參考建議**（非官方認證）

---

## 1. 產品定位與核心原則

### 1.1 定位聲明
本系統**不對外宣稱提供無障礙認證**，而是：
1. 用 AI 從飯店上傳的空間照片，初步偵測可能的無障礙特徵（坡道、扶手、門寬、高低差等）
2. 將偵測結果推送給飯店，由飯店確認或補充實際數值
3. 將分層標示信任來源的資訊，呈現給有興趣的顧客參考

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
                     │  (Node.js + Express   │
                     │   或 Supabase Edge)   │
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

| 層級 | 技術選擇 | 理由 |
|---|---|---|
| 前端框架 | React 18 + TypeScript + Vite | 沿用現有 prototype，團隊已熟悉 |
| 樣式 | Tailwind CSS v4 | 沿用現有設計系統與磨砂玻璃視覺語言 |
| 狀態管理 | React Context + Hooks（現有 `useCurrentHotel` 模式） | 避免過度工程化，專案規模尚不需要 Redux/Zustand |
| 後端 | Node.js + Express（或 Supabase Edge Functions） | 與團隊另一專案（OTA 平台）技術棧一致，可共用經驗與元件 |
| 資料庫 | PostgreSQL（透過 Supabase） | 需要關聯式資料（飯店-照片-熱點-確認紀錄），且 Supabase 內建 Auth、Storage、Realtime，降低基礎建設成本 |
| 照片儲存 | Supabase Storage | 與資料庫同平台，簡化權限管理 |
| AI 偵測服務 | 獨立微服務（Phase 2） | 物件偵測運算與主 API 分離，避免拖慢一般 CRUD 請求 |
| 部署 | Vercel（前端）+ Supabase（後端/DB） | 沿用團隊 biomimicry-pattern-hub 專案的部署經驗 |

---

## 3. 資料庫設計

### 3.1 核心資料表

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

### Phase 1（建議 4–6 週，優先上線）
- [ ] 資料庫 schema 建置（第 3 節）
- [ ] 飯店管理後台：照片上傳 + 手動填值流程
- [ ] 顧客端：三層信任標示呈現（`SOURCE_DISPLAY_STYLE` 邏輯）
- [ ] 沿用現有 Mock 資料的視覺元件，改接真實 API
- [ ] PDPA 同意流程

### Phase 2（Phase 1 上線並累積資料後再啟動）
- [ ] AI「有/無」二元偵測模型導入
- [ ] 飯店後台顯示 AI 初判提示，供飯店快速確認
- [ ] 資料品質監控儀表板（AI 準確度追蹤）

### Phase 3（視商業驗證結果評估）
- [ ] 門淨寬粗估功能（需參考物）
- [ ] FloatingWidget 正式對外釋出

---

## 10. 四人分工對照全端架構

| 成員 | 負責範圍 | 對應本文件章節 |
|---|---|---|
| A | 資料庫 schema、後端 API、評估判定邏輯 | 第 3、5 節 |
| B | 共用 UI 元件（AnnotationLayer / HotspotPopover / MicroDiagrams）、三層信任視覺呈現 | 第 4.2、4.3 節 |
| C | 飯店管理後台（新模組）、確認流程表單 | 第 4.4 節 |
| D | 顧客端外殼、FloatingWidget、部署設定 | 第 4.3、8 節 |

**Day 0 全員共同事項**：對齊第 4.2 節的 `types/index.ts`，這是四人平行開發不互相打架的基礎。

---

## 11. 風險與待決事項（需團隊討論）

1. **飯店填值的誠實性誰把關？** 目前設計把數值責任交給飯店，但若飯店刻意填錯數值，系統需要什麼樣的申訴/檢舉機制？
2. **法規門檻值的來源需要法務或無障礙專業顧問確認**，目前門淨寬 80cm、門檻 2cm 等數值是先前討論假設值，正式上線前需查證台灣現行法規（可能因建築物年份、類型而異）。
3. **AI 偵測服務的成本模型**——Phase 2 若導入，需先抓 GPU 按用量計費的預算，避免一開始就自建固定成本的基礎設施。
4. **顧客端免責聲明文案**——法務用語需明確表達「本平台資訊僅供參考，非官方認證」，建議正式上線前找法律顧問看過措辭。

---

*本文件為團隊內部開發依據，數值與時程為初步規劃，實際執行請依團隊討論結果調整。*

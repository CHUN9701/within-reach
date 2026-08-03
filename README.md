# AI 空間安全實測 — Prototype

無障礙空間**資訊參考平台**的展示型原型。
供投資人與飯店業主展示用，**全部使用 Mock 資料，無真實後端**。

## ⚠️ 產品定位

本系統**不對外宣稱提供無障礙認證**（開發企劃書 1.1 節）。運作方式是三層信任架構：

```
AI 照片初判 ──→ 飯店確認/補值 ──→ 顧客端信任分級呈現
(自動、低成本)   (飯店對自己空間的資料負最終責任)  (誠實標示資料來源)
```

顧客端呈現的是**資料來源的可信度**，而非絕對合格／不合格。任何面向顧客的
文案都不得使用「認證」、「認證通過」、「合格」等措辭。

（產品名稱中的「實測」仍有過度宣稱之虞，更名屬品牌決策，尚未處理。）

## 技術棧

- Vite 8 + React 18 + TypeScript
- Tailwind CSS v4（`@tailwindcss/vite`）
- lucide-react（圖示）
- 無任何 UI 框架，元件全部手刻

## 開發

```bash
npm install
npm run dev      # http://localhost:5173
npm run build    # tsc && vite build
```

## 視覺語言

嚴格單色的磨砂玻璃介面（Apple Vision Pro 風格）：僅中性灰／銀／白／深黑，
不使用任何彩度。所有相片以 CSS `grayscale(1)` 去飽和。

判定結果不靠顏色區分，改用三重編碼（明度／圖示／線型），三者都不依賴色相，
因此灰階列印與色盲使用者皆可分辨。

**資料來源**決定明度與線型（`SOURCE_DISPLAY_STYLE`，見 `src/constants/assessment.ts`）：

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

`unverified` 的項目不顯示數值 —— 沒有可信來源就不以推測值填充。

色彩 token 保留 `brand` / `signal` / `caution` 語意名稱（`src/index.css`），
目前全部映射到中性灰，日後要換回品牌深藍只需改該區塊。

背景為程序化生成的白色絲綢刷紋（`AmbientBackground.tsx`）：
`feTurbulence` 產生方向性噪點當亮度紋理，再以第二組較粗的噪點
`feDisplacementMap` 位移產生流動感，明暗壓縮在 88%~100% 亮度區間。

## 目錄結構

```
src/
  components/
    AmbientBackground.tsx   # 全站流動刷紋背景
    IconRail.tsx            # 左側 icon rail
    PhotoFilmstrip.tsx      # 空間照片縮圖列（含橫向模式縮圖）
    MainStage.tsx           # 中央飯店資訊頁 + AI 實測工具
    AnnotationLayer.tsx     # SVG 動線 + 熱點 + 量測十字線疊加層
    HotspotPopover.tsx      # 熱點實測數據卡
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
  constants/copy.ts         # 全站文案與常數（元件內不硬編碼字串）
  data/hotels.ts            # Mock 資料，可直接替換為 API
  hooks/
    useCurrentHotel.ts      # 當前飯店 / 照片 / 標籤篩選的單一狀態來源
    usePriceReady.ts        # 模擬 PMS 延遲
  lib/booking.ts            # 官網 deep link 組裝
```

## Mock 資料

10 間飯店 × 6 張空間照片 × 2~4 個熱點。`pass` / `attention` 並非手寫，
而是由數值對照參考門檻自動判定（門淨寬 ≥ 80cm、門檻 ≤ 2cm、
迴轉半徑 ≥ 150cm、扶手 65–75cm），因此假資料內部一致。

`source` 由 `SOURCE_CYCLE` 以穩定分佈指派，比例刻意偏向 `hotel_confirmed`，
但保留一定比例的 `ai_detected` 與 `unverified`，讓三種信任層級在畫面上都
看得到。真實情況下 Phase 1 剛上線時 `unverified` 會佔多數。

⚠️ 上述門檻值目前是**待查證的假設值**（企劃書 11.2 節），正式上線前需經法務
或無障礙專業顧問核對台灣現行法規。資料庫 `regulation_standards.verified_by_legal`
目前 42 筆全為 `FALSE`。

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

# Taiwan Hotel Safety Check — Prototype

台灣飯店安全檢測 —— 無障礙空間第三方認證入口。

無障礙空間第三方認證入口的展示型原型（B2C 認證入口網 + 中央分析工具）。
供投資人與飯店業主展示用，**全部使用 Mock 資料，無真實後端**。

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
介面本身不使用任何彩度。**相片保留原色**（`photo-img`，僅做輕微對比與亮度修正、
飽和度略降 0.92，免得彩度搶過疊加層的白線與量測卡）——照片是畫面上唯一有彩度的
元素，而判定結果不依賴顏色，所以這不影響可讀性。

判定結果不靠顏色區分，改用三重編碼：

| 狀態 | 明度 | 圖示 | 線型 |
| --- | --- | --- | --- |
| 通過 | 深黑 | ✓ | 實線 |
| 注意 | 中灰 | △ | 虛線外框 |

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
    MainStage.tsx           # 中央飯店資訊頁 + 安全實測工具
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

10 間飯店 × 6 張空間照片 × 2~4 個熱點。`pass` / `warn` 並非手寫，
而是由實測數值對照法規門檻自動判定（門淨寬 ≥ 80cm、門檻 ≤ 2cm、
迴轉半徑 ≥ 150cm、扶手 65–75cm），因此假資料內部一致。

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

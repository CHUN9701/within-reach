import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  BadgeCheck,
  MapPin,
  RotateCcw,
  Ruler,
  Search,
  Sparkles,
} from 'lucide-react'
import type { Hotel, SpacePhoto } from '../data/hotels'
import { MAIN_STAGE, NAV, VIEW_MODES } from '../constants/copy'
import type { ViewModeId } from '../constants/copy'
import { SOURCE_DISPLAY_STYLE, STATUS_DISPLAY } from '../constants/assessment'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'
import { measureFor } from '../lib/measure'
import type { MeasureView } from '../lib/measure'
import AnnotationLayer from './AnnotationLayer'
import ConversionBar from './ConversionBar'
import Disclaimer from './Disclaimer'
import HotelDetails from './HotelDetails'
import { FilmstripThumb } from './PhotoFilmstrip'
import TourCalendar from './TourCalendar'
import { ThresholdProfile, TurningRadiusDiagram } from './MicroDiagrams'

interface Props {
  hotel: Hotel
  photo: SpacePhoto
  priceReady: boolean
  onNotify: (message: string) => void
  offsetDays: number
  onSelectDate: (offsetDays: number) => void
  /** 平板以下改在照片下方顯示的橫向縮圖列 */
  onSelectPhoto: (photoId: string) => void
}

/**
 * 掃描光帶的時長。**必須與 index.css 的 `--animate-sweep` 一致** ——
 * 這個常數決定何時把 `sweeping` 收回 false，太短會把光帶砍在畫面中央。
 */
const SWEEP_MS = 1150

/** 中央主舞台：飯店資訊頁 + AI 空間實測工具 */
export default function MainStage({
  hotel,
  photo,
  priceReady,
  onNotify,
  offsetDays,
  onSelectDate,
  onSelectPhoto,
}: Props) {
  const [mode, setMode] = useState<ViewModeId>('route')
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null)
  const [sweeping, setSweeping] = useState(false)
  const sweepTimer = useRef<number | null>(null)
  const reducedMotion = usePrefersReducedMotion()

  // 切換照片或模式時，收起既有的數據卡
  useEffect(() => setActiveHotspotId(null), [photo.id, mode])

  /*
    離開畫面時清掉計時器。沒有這段的話，在掃描途中換飯店（HotelSidebar 會讓
    MainStage 重新掛載）會對已卸載的元件呼叫 setSweeping，React 18 雖然不再
    警告，但那個 timer 仍會多跑一次沒有意義的狀態更新。
  */
  useEffect(
    () => () => {
      if (sweepTimer.current !== null) window.clearTimeout(sweepTimer.current)
    },
    [],
  )

  /**
   * 一鍵總覽：切到熱點檢視並回報這張照片各筆資料的來源分佈。
   *
   * ⚠️ 這個按鈕**不執行任何 AI 分析**。企劃書 5.1 節明訂 Phase 1 不做 AI
   * 偵測——先讓飯店手動填值，把資料庫結構、確認流程、顧客端呈現跑順，
   * 等有真實資料量再導入（那時才有訓練/驗證資料可用）。
   *
   * 所以這裡做的是「把已有的資訊一次攤開」：切換到熱點檢視，並統計
   * 已確認／初步偵測／尚無資訊各幾筆。這是誠實可交付的行為，不會讓使用者
   * 誤以為系統剛剛做了什麼量測。
   *
   * ⚠️ 掃描光帶是**揭露動畫，不是進度指示**。這個區別在本專案不是修辭 ——
   * 憲章原則 I 禁止面向顧客的介面暗示我們做了檢測或實測，而「掃描條」正是
   * 最容易被讀成「系統正在量」的視覺語言。三個設計決定把它壓回揭露語義：
   *
   *   1. **不加任何新文案。** 按鈕維持「一鍵總覽」，沒有「分析中…」之類的字。
   *      光帶掠過的是一張**早就標好點的照片**，不是一張正在被處理的照片。
   *   2. **標註點跟著光線出現，而不是在光線之後才算出來。** 延遲純粹依 y 座標
   *      排（見 AnnotationLayer 的 revealDelayFor），資料在點按鈕之前就都在
   *      photo.hotspots 裡了 —— 動畫只是決定「先看到哪一個」。
   *   3. **時長固定 1.15 秒且與資料無關。** 一旦時長會隨資料量變長，它就變成
   *      進度指示了，那就是在宣稱有運算發生。
   *
   * 統計 toast 在光帶結束後才跳，讓「看完再讀數字」的節奏成立；但偏好減少
   * 動態時立刻跳 —— 那些使用者看不到動畫，沒有理由讓他們多等 1.15 秒。
   */
  function handleQuickScan() {
    setMode('hotspots')
    setActiveHotspotId(null)

    const metrics = photo.hotspots.flatMap((h) => h.metrics)
    const count = (s: string) => metrics.filter((m) => m.source === s).length
    const notify = () =>
      onNotify(
        `${photo.hotspots.length} 個標註點／已確認 ${count('hotel_confirmed')} 項、` +
          `初步偵測 ${count('ai_detected')} 項、尚無資訊 ${count('unverified')} 項`,
      )

    if (reducedMotion) {
      notify()
      return
    }

    if (sweepTimer.current !== null) window.clearTimeout(sweepTimer.current)
    setSweeping(true)
    sweepTimer.current = window.setTimeout(() => {
      setSweeping(false)
      sweepTimer.current = null
      notify()
    }, SWEEP_MS)
  }

  /*
    判定不在這裡算。`measureFor` 從 metrics 取已判好的 status 與 source，
    本檔不再出現任何門檻數字——原本這兩行是
      (photo.turningRadiusCm ?? 0) >= 150
      (photo.thresholdCm ?? 0) <= 2
    `?? 0` 在 API 模式下會讓「沒有資料」變成 0，而 0 <= 2 成立，畫面就會對
    我們根本沒有的資料顯示「符合」。詳見 src/lib/measure.ts 的檔頭。
  */
  const turning = measureFor(photo, 'turning')
  const threshold = measureFor(photo, 'threshold')

  return (
    <section className="glass flex min-w-0 flex-1 flex-col gap-3 p-4">
      {/* ---------- 頂列：搜尋 / 頭像 / 位置 ---------- */}
      <header className="flex shrink-0 items-center gap-3">
        <div className="glass-inset flex min-w-0 flex-1 items-center gap-2 px-4 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-ink-500" strokeWidth={1.5} />
          <input
            type="search"
            placeholder={NAV.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-[13px] font-light text-ink-700 outline-none placeholder:text-ink-500"
          />
        </div>

        {/*
          行政區。資料庫只有完整地址，API 模式下 region 為 undefined ——
          退回顯示完整地址而不是只留一個圖示。地址可能很長，因此限寬並截斷。
        */}
        <span className="inline-flex max-w-[220px] shrink-0 items-center gap-1.5 rounded-full bg-white/50 px-3 py-2 text-[12px] font-light text-ink-700 ring-1 ring-white/70">
          <MapPin className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
          <span className="truncate">{hotel.region ?? hotel.address}</span>
        </span>

        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-600 text-[12px] font-medium text-white ring-2 ring-white/70"
          title={NAV.profileName}
        >
          {NAV.profileInitial}
        </span>
      </header>

      {/* ---------- 主體：大圖 + 詳情欄 ---------- */}
      <div className="flex min-h-0 flex-1 flex-col gap-4 lg:flex-row">
        {/* 大圖 */}
        <div className="flex min-h-[320px] min-w-0 flex-1 flex-col gap-3 lg:min-h-0">
          <div className="relative min-h-0 flex-1 overflow-hidden rounded-3xl bg-neutral-200 ring-1 ring-white/60">
            <img
              key={photo.id}
              src={photo.url}
              alt={`${hotel.name} ${photo.caption}`}
              className="mono-img h-full w-full animate-fade-in object-cover"
            />
            <AnnotationLayer
              photo={photo}
              mode={mode}
              activeHotspotId={activeHotspotId}
              onSelectHotspot={setActiveHotspotId}
              revealing={sweeping}
            />

            {/* 空間類型 */}
            <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
              <span className="rounded-full bg-black/55 px-3 py-1 text-[11px] font-light text-white backdrop-blur-sm">
                {photo.spaceType}｜{photo.caption}
              </span>
            </div>

            <div className="pointer-events-none absolute right-4 top-4 flex items-center gap-2">
              {mode === 'hotspots' && (
                <span className="rounded-full bg-white/75 px-3 py-1 text-[11px] font-light text-ink-700 backdrop-blur-sm">
                  {MAIN_STAGE.hotspotHint}
                </span>
              )}
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-600 px-3 py-1 text-[11px] font-medium text-white">
                <BadgeCheck className="h-3.5 w-3.5" strokeWidth={2} />
                {MAIN_STAGE.certifiedPill}
              </span>
            </div>

            {/* 側掛數據卡：迴轉半徑 */}
            <MeasureCard
              side="left"
              icon={
                <RotateCcw
                  className="h-3.5 w-3.5 text-ink-600"
                  strokeWidth={1.5}
                />
              }
              title={MAIN_STAGE.turningCardTitle}
              hint={MAIN_STAGE.turningCardHint}
              measure={turning}
              diagram={(cm, pass) => (
                <TurningRadiusDiagram radiusCm={cm} pass={pass} />
              )}
            />

            {/* 側掛數據卡：高低差 */}
            <MeasureCard
              side="right"
              icon={
                <Ruler className="h-3.5 w-3.5 text-ink-600" strokeWidth={1.5} />
              }
              title={MAIN_STAGE.thresholdCardTitle}
              hint={MAIN_STAGE.thresholdCardHint}
              measure={threshold}
              diagram={(cm, pass) => (
                <ThresholdProfile heightCm={cm} pass={pass} />
              )}
            />

            {/*
              掃描光帶。放在照片容器的最後 → 疊在照片、標註層與側掛卡之上。

              `sweeping` false 時整層不渲染（不是設 opacity 0）：CSS 的
              reduced-motion 只能把 animation 關成 none，那會讓光帶**停在第一個
              關鍵影格留在畫面上**，所以要不要存在必須由 JS 決定。同時
              false→true 的重新掛載也順便讓動畫每次都從頭播。

              aria-hidden：這是純裝飾。真正要傳達給輔助科技的是掃描結束後那則
              統計 toast（Toast 元件本身有 role="status"），不是這道光。
            */}
            {sweeping && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-30 overflow-hidden rounded-3xl"
              >
                <div className="animate-sweep absolute inset-0">
                  {/*
                    光暈往上拖曳，亮線壓在下緣 —— 兩者的相對位置就是 sweep
                    keyframe 那組 -100% → 4% 位移能整段留在畫面內的原因。

                    用 brand（#4670c5）而非 signal：signal-500 是 #202023，
                    近黑色，拿來當光暈會在照片上掠過一片**陰影**而不是光。
                  */}
                  {/*
                    光暈限在動畫元素的下緣三分之一，不是鋪滿整個 inset-0 ——
                    鋪滿的話亮線以上全部蒙一層藍霧，實測截圖看起來是「照片被蓋上
                    一層霧」而不是「一道光掠過」。收窄之後光暈只跟在亮線後面。
                  */}
                  <div className="absolute inset-x-0 bottom-0 h-2/5 bg-gradient-to-b from-transparent via-brand-600/14 to-brand-600/34" />
                  <div className="absolute inset-x-0 bottom-0 h-[1.5px] bg-white shadow-[0_0_20px_5px_rgb(255_255_255/0.6)]" />
                </div>
              </div>
            )}
          </div>

          {/* 橫向縮圖列（平板以下取代左欄） */}
          <div className="scroll-slim -mx-1 flex shrink-0 gap-2 overflow-x-auto px-1 pb-1 lg:hidden">
            {hotel.photos.map((item) => (
              <FilmstripThumb
                key={item.id}
                photo={item}
                active={item.id === photo.id}
                onSelect={onSelectPhoto}
                className="w-[104px]"
              />
            ))}
          </div>

          {/* 模式切換 + 一鍵總覽 */}
          <div className="flex shrink-0 flex-wrap items-center justify-center gap-2">
            <div className="glass-inset inline-flex gap-1 p-1.5">
              {VIEW_MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`rounded-full px-5 py-2 text-[12px] transition ${
                    mode === item.id
                      ? 'glass-button glass-button-active font-medium'
                      : 'font-light text-ink-700 hover:bg-white/70'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/*
              一鍵總覽。互動效果與 Liquid Glass demo 的 Generate 一致：
              hover 上移 2px、按下縮到 0.99。實作在 glass-button utility 裡，
              所以全站的玻璃按鈕行為一致。
            */}
            {/*
              掃描期間 disabled：重複點擊會讓光帶從頭重播、標註點再閃一次，
              看起來像出了錯。1.15 秒的鎖不會讓人覺得卡住。

              ⚠️ 標籤在掃描期間**不換字**。換成「分析中…」就是宣稱有運算發生，
              違反憲章原則 I（見 handleQuickScan 的註解）。變化只在 icon 的透明度
              脈動 —— 純視覺回饋，不做任何陳述。
            */}
            <button
              type="button"
              onClick={handleQuickScan}
              disabled={sweeping}
              className="glass-button inline-flex items-center gap-2 px-6 py-2.5 text-[13px] font-semibold text-ink-900 disabled:cursor-default"
            >
              <Sparkles
                className={`h-4 w-4 text-brand-700 ${sweeping ? 'animate-pulse' : ''}`}
                strokeWidth={2}
              />
              {MAIN_STAGE.quickScanLabel}
            </button>
          </div>
        </div>

        {/* 詳情欄 */}
        <HotelDetails hotel={hotel} priceReady={priceReady} />
      </div>

      {/* ---------- 行程月曆 ---------- */}
      <div className="shrink-0">
        <TourCalendar offsetDays={offsetDays} onSelect={onSelectDate} />
      </div>

      {/* ---------- 轉換列 ---------- */}
      <div className="shrink-0">
        <ConversionBar
          hotel={hotel}
          priceReady={priceReady}
          onNotify={onNotify}
          offsetDays={offsetDays}
        />
      </div>

      {/*
        ---------- 免責聲明（FR-006）----------

        ⚠️ 這是主畫面上唯一常駐的免責聲明，不要移除或改成只在展開時出現。

        FR-006：任何顯示數值的畫面 MUST 可見免責聲明。這個 section 就是顯示
        數值的地方——熱點判定、迴轉半徑、高低差、房價全在這裡。

        在此之前 Disclaimer 只掛在三個地方：FloatingWidget 的側邊面板、
        HotspotPopover、以及嵌入版 Widget。前兩者都包在「使用者主動點開」的
        條件裡，所以**靜止的主畫面上一句免責聲明都沒有**。W1 以無頭 Chrome
        實測 API 模式：`section[aria-label="免責聲明"]` 為 null、
        HTML 不含「僅供參考」。已複現屬實。

        這與本專案第一次事故同型——文案存在、元件沒接上、測試全綠。差別是
        上次是常數沒被 import（整個 bundle 都沒有），這次是元件被掛在使用者
        不點就走不到的分支上。**「元件有被 import」不等於「畫面上看得到」。**

        放在轉換列之後：免責聲明要出現在做出宣稱的地方，而轉換列是整個頁面
        商業意圖最強的一段（房價與訂房 CTA），揭露緊接其後最合適。
        不放頁尾的理由見 Disclaimer 元件本身的註解——App.tsx 是 xl:h-screen，
        桌機版沒有捲動，頁尾永遠看不到。
      */}
      <div className="shrink-0">
        <Disclaimer />
      </div>
    </section>
  )
}

/**
 * 側掛數據卡。原本左右兩張卡各自寫一份幾乎相同的 JSX，判定與圖示也各寫一次；
 * 收成一個元件之後，「一種量測怎麼呈現」只有一個地方定義。
 *
 * 三件事由資料決定，不由這裡決定：
 *   - 判定（`status`）來自資料層，本元件不比較任何門檻
 *   - 明度與線型來自 `SOURCE_DISPLAY_STYLE`（憲章原則 II：數值必須帶來源）
 *   - 圖示（✓／△／—）來自 `STATUS_DISPLAY`
 *
 * `measure` 為 null 時整張卡不渲染 —— 空卡片會讓人以為資料還在載入。
 */
function MeasureCard({
  side,
  icon,
  title,
  hint,
  measure,
  diagram,
}: {
  side: 'left' | 'right'
  icon: ReactNode
  title: string
  hint: string
  measure: MeasureView | null
  /** 微型示意圖。只有在有可顯示數值時才會被呼叫 */
  diagram: (cm: number, pass: boolean) => ReactNode
}) {
  if (!measure) return null

  const sourceStyle = SOURCE_DISPLAY_STYLE[measure.source]
  const statusStyle = STATUS_DISPLAY[measure.status]

  return (
    <div
      className={`pointer-events-none absolute top-1/2 hidden w-[136px] -translate-y-1/2 rounded-3xl border border-white/70 bg-white/70 p-3 shadow-lg shadow-black/15 backdrop-blur-xl 2xl:block ${
        side === 'left' ? 'left-3' : 'right-3'
      }`}
    >
      <div className="mb-1 flex items-center gap-1.5">
        {icon}
        <span className="text-[10px] font-light text-ink-600">{title}</span>
      </div>

      {/*
        數值與判定圖示。明度由 source 決定（飯店已確認最深、尚無資訊最淺），
        圖示由 status 決定。兩者都不依賴色相，灰階列印仍可分辨。
      */}
      <div
        className={`mb-1.5 text-lg font-medium tabular-nums ${sourceStyle.value}`}
        title={`${statusStyle.label}｜${sourceStyle.hint}`}
      >
        {measure.valueText ?? sourceStyle.label}
        <span className="ml-1">{statusStyle.glyph}</span>
      </div>

      {/*
        來源標示。側掛卡原本完全沒有這一層 —— 顧客看到一個數字卻無從得知
        它是飯店確認的還是系統推測的。badge 的邊框線型即第三重編碼。
      */}
      {/*
        用 rounded-lg 而非 rounded-full：卡片只有 136px 寬，
        「系統初步偵測，建議洽詢」會折成兩行，膠囊形狀在多行時會歪掉。
      */}
      <div
        className={`mb-1.5 block rounded-lg px-1.5 py-0.5 text-[9px] font-light leading-3.5 ${sourceStyle.badge}`}
      >
        {sourceStyle.label}
      </div>

      {measure.diagramCm !== undefined &&
        diagram(measure.diagramCm, measure.status === 'pass')}

      <p className="mt-1 text-[9px] font-light leading-3.5 text-ink-600">
        {hint}
      </p>
    </div>
  )
}

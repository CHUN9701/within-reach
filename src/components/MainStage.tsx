import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  BadgeCheck,
  MapPin,
  RotateCcw,
  Ruler,
  ImagePlus,
  Search,
  Sparkles,
} from 'lucide-react'
import type { Hotel, SpacePhoto } from '../data/hotels'
import { MAIN_STAGE, NAV, VIEW_MODES } from '../constants/copy'
import type { ViewModeId } from '../constants/copy'
import { SOURCE_DISPLAY_STYLE, STATUS_DISPLAY } from '../constants/assessment'
import { measureFor } from '../lib/measure'
import { ScanError, scanPhoto, toScaledDataUrl } from '../lib/aiScan'
import type { MeasureView } from '../lib/measure'
import { REVEAL_SWEEP_MS } from '../lib/reveal'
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

  /*
    揭露動效的狀態。

    存的是「正在揭露哪一張照片」而不是一個布林值，`revealing` 由它衍生。
    這樣切換照片時光帶會**自動**消失，不需要一個 effect 去同步狀態 ——
    光帶掃的是上一張照片，換圖之後它掃過的是新照片，而待播報的統計卻是舊
    照片的，所以必須中止。用衍生值取代 setState-in-effect 也讓 lint 保持乾淨。

    `revealKey` 每完成一次總覽就 +1，AnnotationLayer 用它當標註點 key 的一部分
    —— key 改變會讓節點重新掛載，彈入動畫因此重播。這比另開一個「正在彈入」
    的狀態加第二個時器簡單，也不需要清理。
  */
  /*
    照片初判。

    使用者選的圖留在瀏覽器（object URL），**不上傳、不儲存**；只有縮圖後的
    base64 送去做一次推論。`pendingScan` 保存那份 base64：選好圖之後畫面先顯示
    照片但沒有標註點，等按下一鍵總覽才真的呼叫模型 —— 這樣「掃描」這個動作與
    實際的推論對應得上，而不是先算完再放一段裝飾動畫。
  */
  const [localPhoto, setLocalPhoto] = useState<SpacePhoto | null>(null)
  const [pendingScan, setPendingScan] = useState<string | null>(null)
  const fileInput = useRef<HTMLInputElement>(null)

  /*
    畫面一律讀 activePhoto。本機照片存在時它優先，既有的判定、標註、側掛卡
    全部照舊運作 —— 初判不需要另寫一套呈現。
  */
  const activePhoto = localPhoto ?? photo

  const [revealFor, setRevealFor] = useState<string | null>(null)
  const [revealKey, setRevealKey] = useState(0)
  const revealTimer = useRef<number | null>(null)
  const revealing = revealFor === activePhoto.id

  // 切換照片或模式時，收起既有的數據卡
  useEffect(() => setActiveHotspotId(null), [activePhoto.id, mode])

  /*
    時器回呼要判斷「結果是否還屬於當前照片」，但閉包裡拿不到最新的 photo.id，
    所以用 ref 追蹤。在 effect 裡寫 ref 而不是渲染期間寫，避免並行渲染下的
    重複寫入；這個 effect 不呼叫 setState，因此不觸發 set-state-in-effect。
  */
  const currentPhotoId = useRef(activePhoto.id)
  useEffect(() => {
    currentPhotoId.current = activePhoto.id
  }, [activePhoto.id])

  // 卸載時清掉時器，否則會對已卸載的元件呼叫 setState
  useEffect(
    () => () => {
      if (revealTimer.current !== null) {
        window.clearTimeout(revealTimer.current)
      }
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
   */
  /**
   * 選擇本機照片。
   *
   * 選好之後畫面立刻顯示照片，但**沒有標註點** —— 那些要等按下一鍵總覽才由
   * 模型產生。先顯示照片是為了讓使用者確認選對了圖。
   *
   * object URL 要手動釋放，否則每選一次都留一份在記憶體裡。
   */
  async function handlePickPhoto(file: File) {
    try {
      const dataUrl = await toScaledDataUrl(file)
      const objectUrl = URL.createObjectURL(file)

      setLocalPhoto((prev) => {
        if (prev) URL.revokeObjectURL(prev.url)
        return {
          id: `local-${objectUrl.slice(-12)}`,
          url: objectUrl,
          spaceType: '走道',
          caption: MAIN_STAGE.pickedPhotoCaption,
          hotspots: [],
        }
      })
      setPendingScan(dataUrl)
      setMode('hotspots')
      setActiveHotspotId(null)
    } catch {
      onNotify(MAIN_STAGE.photoReadFailed)
    }
  }

  /** 卸載時釋放 object URL */
  useEffect(
    () => () => {
      setLocalPhoto((prev) => {
        if (prev) URL.revokeObjectURL(prev.url)
        return null
      })
    },
    [],
  )

  /**
   * 一鍵總覽。兩條路徑：
   *
   * **有待初判的本機照片** —— 光帶掃描期間真的在等模型回應，掃完後標註點是
   * 模型產生的。動效長度與推論時間取較長者，所以動畫不會在推論還沒結束時就
   * 結束、也不會為了等動畫而延遲已經拿到的結果。
   *
   * **沒有** —— 把示範資料裡已有的資訊一次攤開並統計來源分佈。這個路徑
   * 不執行任何推論。
   */
  async function handleQuickScan() {
    if (revealing) return

    setMode('hotspots')
    setActiveHotspotId(null)

    if (pendingScan !== null) {
      await runScan(pendingScan)
      return
    }

    const metrics = activePhoto.hotspots.flatMap((h) => h.metrics)
    const count = (s: string) => metrics.filter((m) => m.source === s).length
    const summary =
      `${activePhoto.hotspots.length} 個標註點／已確認 ${count('hotel_confirmed')} 項、` +
      `初步偵測 ${count('ai_detected')} 項、尚無資訊 ${count('unverified')} 項`

    /*
      減少動態偏好：直接跳到結果，不跑光帶也不延遲播報。
      查 matchMedia 而不是只靠 CSS —— CSS 能藏住光帶，但藏不掉那 1.4 秒的等待。
      對偏好減少動態的使用者來說，無故延遲 1.4 秒才出現結果本身就是問題。
    */
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setRevealKey((k) => k + 1)
      onNotify(summary)
      return
    }

    const target = activePhoto.id
    setRevealFor(target)
    revealTimer.current = window.setTimeout(() => {
      revealTimer.current = null
      // 中途換過照片：這次的統計已經不是畫面上那張照片的，不播報
      if (currentPhotoId.current !== target) return
      setRevealFor(null)
      setRevealKey((k) => k + 1)
      /*
        播報排在光帶之後：快訊說「3 個標註點」時，畫面上那 3 個點必須已經在
        彈出。先播報後顯示會讓螢幕閱讀器使用者與視覺使用者看到不同步的狀態。
      */
      onNotify(summary)
    }, REVEAL_SWEEP_MS)
  }

  /**
   * 執行一次初判。
   *
   * 動效與推論並行，取較長者：`Promise.allSettled` 讓光帶至少走完一趟，
   * 同時不會為了湊時間而延遲已經回來的結果。減少動態偏好下不跑光帶，
   * 但仍要等推論 —— 那個等待是真的在做事，不是裝飾。
   */
  async function runScan(dataUrl: string) {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const target = activePhoto.id
    if (!reduce) setRevealFor(target)

    const [scan] = await Promise.allSettled([
      scanPhoto(dataUrl, activePhoto.url),
      reduce
        ? Promise.resolve()
        : new Promise((r) => window.setTimeout(r, REVEAL_SWEEP_MS)),
    ])

    setRevealFor(null)

    if (scan.status === 'rejected') {
      const reason: unknown = scan.reason
      onNotify(
        reason instanceof ScanError ? reason.message : MAIN_STAGE.scanFailed,
      )
      return
    }

    const result = scan.value
    setLocalPhoto(result.photo)
    setPendingScan(null)
    setRevealKey((k) => k + 1)

    const n = result.photo.hotspots.length
    onNotify(
      n === 0
        ? MAIN_STAGE.scanFoundNothing
        : `${MAIN_STAGE.scanFoundPrefix}${n}${MAIN_STAGE.scanFoundSuffix}`,
    )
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
              key={activePhoto.id}
              src={activePhoto.url}
              alt={`${hotel.name} ${activePhoto.caption}`}
              className="mono-img h-full w-full animate-fade-in object-cover"
            />
            <AnnotationLayer
              photo={activePhoto}
              mode={mode}
              activeHotspotId={activeHotspotId}
              onSelectHotspot={setActiveHotspotId}
              revealing={revealing}
              revealKey={revealKey}
            />

            {/* 空間類型 */}
            <div className="pointer-events-none absolute left-4 top-4 flex items-center gap-2">
              <span className="rounded-full bg-black/55 px-3 py-1 text-[11px] font-light text-white backdrop-blur-sm">
                {activePhoto.spaceType}｜{activePhoto.caption}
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
          </div>

          {/* 橫向縮圖列（平板以下取代左欄） */}
          <div className="scroll-slim -mx-1 flex shrink-0 gap-2 overflow-x-auto px-1 pb-1 lg:hidden">
            {hotel.photos.map((item) => (
              <FilmstripThumb
                key={item.id}
                photo={item}
                active={localPhoto === null && item.id === photo.id}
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
              選擇本機照片。隱藏原生 input 而用按鈕代理：原生檔案輸入無法套用
              玻璃樣式，但仍要保留它 —— 它承載鍵盤與輔助技術的可及性，
              自己刻一個 div 會失去那些行為。
            */}
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0]
                // 清掉 value，選同一個檔案第二次仍會觸發 change
                e.target.value = ''
                if (file) void handlePickPhoto(file)
              }}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={revealing}
              className="glass-button inline-flex items-center gap-2 px-5 py-2.5 text-[13px] font-light text-ink-800 disabled:cursor-default disabled:opacity-70"
            >
              <ImagePlus className="h-4 w-4 text-ink-600" strokeWidth={1.75} />
              {MAIN_STAGE.pickPhotoLabel}
            </button>

            <button
              type="button"
              onClick={() => void handleQuickScan()}
              disabled={revealing}
              aria-busy={revealing}
              className="glass-button inline-flex items-center gap-2 px-6 py-2.5 text-[13px] font-semibold text-ink-900 disabled:cursor-default disabled:opacity-70"
            >
              <Sparkles className="h-4 w-4 text-brand-700" strokeWidth={2} />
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

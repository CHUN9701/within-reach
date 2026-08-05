import { useEffect, useState } from 'react'
import { BadgeCheck, MapPin, RotateCcw, Ruler, Search, Sparkles } from 'lucide-react'
import type { Hotel, SpacePhoto } from '../data/hotels'
import { MAIN_STAGE, NAV, VIEW_MODES } from '../constants/copy'
import type { ViewModeId } from '../constants/copy'
import AnnotationLayer from './AnnotationLayer'
import ConversionBar from './ConversionBar'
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

  // 切換照片或模式時，收起既有的數據卡
  useEffect(() => setActiveHotspotId(null), [photo.id, mode])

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
  function handleQuickScan() {
    setMode('hotspots')
    setActiveHotspotId(null)

    const metrics = photo.hotspots.flatMap((h) => h.metrics)
    const count = (s: string) => metrics.filter((m) => m.source === s).length

    onNotify(
      `${photo.hotspots.length} 個標註點／已確認 ${count('hotel_confirmed')} 項、` +
        `初步偵測 ${count('ai_detected')} 項、尚無資訊 ${count('unverified')} 項`,
    )
  }

  const turningPass = (photo.turningRadiusCm ?? 0) >= 150
  const thresholdPass = (photo.thresholdCm ?? 0) <= 2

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
            <div className="pointer-events-none absolute left-3 top-1/2 hidden w-[136px] -translate-y-1/2 rounded-3xl border border-white/70 bg-white/70 p-3 shadow-lg shadow-black/15 backdrop-blur-xl 2xl:block">
              <div className="mb-1 flex items-center gap-1.5">
                <RotateCcw className="h-3.5 w-3.5 text-ink-600" strokeWidth={1.5} />
                <span className="text-[10px] font-light text-ink-600">
                  {MAIN_STAGE.turningCardTitle}
                </span>
              </div>
              <div
                className={`mb-1.5 text-lg font-medium tabular-nums ${
                  turningPass ? 'text-signal-600' : 'text-caution-600'
                }`}
              >
                {photo.turningRadiusCm} cm{turningPass ? ' ✓' : ' △'}
              </div>
              <TurningRadiusDiagram
                radiusCm={photo.turningRadiusCm ?? 0}
                pass={turningPass}
              />
              <p className="mt-1 text-[9px] font-light leading-3.5 text-ink-600">
                {MAIN_STAGE.turningCardHint}
              </p>
            </div>

            {/* 側掛數據卡：高低差 */}
            <div className="pointer-events-none absolute right-3 top-1/2 hidden w-[136px] -translate-y-1/2 rounded-3xl border border-white/70 bg-white/70 p-3 shadow-lg shadow-black/15 backdrop-blur-xl 2xl:block">
              <div className="mb-1 flex items-center gap-1.5">
                <Ruler className="h-3.5 w-3.5 text-ink-600" strokeWidth={1.5} />
                <span className="text-[10px] font-light text-ink-600">
                  {MAIN_STAGE.thresholdCardTitle}
                </span>
              </div>
              <div
                className={`mb-1.5 text-lg font-medium tabular-nums ${
                  thresholdPass ? 'text-signal-600' : 'text-caution-600'
                }`}
              >
                {photo.thresholdCm} {MAIN_STAGE.thresholdUnit}
                {thresholdPass ? ' ✓' : ' △'}
              </div>
              <ThresholdProfile
                heightCm={photo.thresholdCm ?? 0}
                pass={thresholdPass}
              />
              <p className="mt-1 text-[9px] font-light leading-3.5 text-ink-600">
                {MAIN_STAGE.thresholdCardHint}
              </p>
            </div>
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
            <button
              type="button"
              onClick={handleQuickScan}
              className="glass-button inline-flex items-center gap-2 px-6 py-2.5 text-[13px] font-semibold text-ink-900"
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
    </section>
  )
}

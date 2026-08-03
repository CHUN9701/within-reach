import { useEffect, useState } from 'react'
import { BadgeCheck, MapPin, RotateCcw, Ruler, Search } from 'lucide-react'
import type { Hotel, SpacePhoto } from '../data/hotels'
import { BRAND, MAIN_STAGE, NAV, VIEW_MODES } from '../constants/copy'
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

  const turningPass = (photo.turningRadiusCm ?? 0) >= 150
  const thresholdPass = (photo.thresholdCm ?? 0) <= 2

  return (
    <section className="glass flex min-w-0 flex-1 flex-col gap-3 p-4">
      {/* ---------- 頂列：字標 / 搜尋 / 頭像 / 位置 ---------- */}
      <header className="flex shrink-0 items-center gap-3">
        {/* 字標。刻意只有文字，不重複 icon rail 已經有的品牌標記——兩者在
            ≥768px 會並排出現。rail 在 768px 以下收起，所以這裡從 sm 起就顯示，
            成為小螢幕上唯一的品牌露出。中文副標留給 lg 以上，窄螢幕下它會
            擠掉搜尋框的可用寬度。 */}
        <div className="hidden shrink-0 flex-col justify-center sm:flex">
          <span className="text-[13px] font-medium leading-tight tracking-tight text-neutral-800">
            <span className="lg:hidden">{BRAND.shortName}</span>
            <span className="hidden lg:inline">{BRAND.name}</span>
          </span>
          <span className="hidden text-[10.5px] font-light leading-tight tracking-[0.08em] text-neutral-500 lg:block">
            {BRAND.nameZh}
          </span>
        </div>
        <span className="hidden h-8 w-px shrink-0 bg-neutral-300/70 sm:block" aria-hidden="true" />

        <div className="glass-inset flex min-w-0 flex-1 items-center gap-2 px-4 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-neutral-400" strokeWidth={1.5} />
          <input
            type="search"
            placeholder={NAV.searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-[13px] font-light text-neutral-700 outline-none placeholder:text-neutral-400"
          />
        </div>

        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-white/50 px-3 py-2 text-[12px] font-light text-neutral-600 ring-1 ring-white/70">
          <MapPin className="h-3.5 w-3.5" strokeWidth={1.5} />
          {hotel.region}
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
              className="photo-img h-full w-full animate-fade-in object-cover"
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
                <span className="rounded-full bg-white/75 px-3 py-1 text-[11px] font-light text-neutral-700 backdrop-blur-sm">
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
                <RotateCcw className="h-3.5 w-3.5 text-neutral-500" strokeWidth={1.5} />
                <span className="text-[10px] font-light text-neutral-500">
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
              <p className="mt-1 text-[9px] font-light leading-3.5 text-neutral-500">
                {MAIN_STAGE.turningCardHint}
              </p>
            </div>

            {/* 側掛數據卡：高低差 */}
            <div className="pointer-events-none absolute right-3 top-1/2 hidden w-[136px] -translate-y-1/2 rounded-3xl border border-white/70 bg-white/70 p-3 shadow-lg shadow-black/15 backdrop-blur-xl 2xl:block">
              <div className="mb-1 flex items-center gap-1.5">
                <Ruler className="h-3.5 w-3.5 text-neutral-500" strokeWidth={1.5} />
                <span className="text-[10px] font-light text-neutral-500">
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
              <p className="mt-1 text-[9px] font-light leading-3.5 text-neutral-500">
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

          {/* 模式切換 */}
          <div className="flex shrink-0 justify-center">
            <div className="inline-flex gap-1 rounded-full bg-white/50 p-1.5 ring-1 ring-white/70">
              {VIEW_MODES.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setMode(item.id)}
                  className={`rounded-full px-5 py-2 text-[12px] transition ${
                    mode === item.id
                      ? 'bg-brand-600 font-medium text-white shadow-md shadow-black/20'
                      : 'font-light text-neutral-600 hover:bg-white/70'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>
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

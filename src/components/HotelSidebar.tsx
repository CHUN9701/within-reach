import type { Hotel } from '../data/hotels'
import type { A11yTag } from '../constants/copy'
import { A11Y_TAGS, SIDEBAR } from '../constants/copy'
import CityMap from './CityMap'
import HotelCard from './HotelCard'

interface Props {
  hotels: Hotel[]
  filteredHotels: Hotel[]
  activeHotelId: string
  activeTags: A11yTag[]
  onSelectHotel: (hotelId: string) => void
  onToggleTag: (tag: A11yTag) => void
  onClearTags: () => void
}

/**
 * 右欄：城市地圖為底，合作飯店卡垂直堆疊其上。
 * 平板以下由 App 改為頁面下方的橫向滾動卡片列。
 */
export default function HotelSidebar({
  hotels,
  filteredHotels,
  activeHotelId,
  activeTags,
  onSelectHotel,
  onToggleTag,
  onClearTags,
}: Props) {
  return (
    <aside className="glass relative hidden w-[352px] shrink-0 flex-col overflow-hidden xl:flex">
      {/* 底圖：城市道路網 */}
      <CityMap
        /* 沒有座標就不畫點。退回畫面中心會讓所有飯店疊成一個點，
           看起來像地圖壞了而不是資料缺席 */
        points={hotels.flatMap((h) =>
          h.mapPoint
            ? [
                {
                  id: h.id,
                  x: h.mapPoint.x,
                  y: h.mapPoint.y,
                  active: h.id === activeHotelId,
                },
              ]
            : [],
        )}
      />

      <div className="relative flex min-h-0 flex-1 flex-col">
        <header className="px-4 pb-3 pt-4">
          <div className="flex items-baseline gap-2">
            <h2 className="text-[15px] font-medium text-ink-900">
              {SIDEBAR.title}
            </h2>
            <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-medium tabular-nums text-white">
              {filteredHotels.length} {SIDEBAR.countUnit}
            </span>
          </div>
          <p className="mt-0.5 text-[10px] font-light text-ink-600">
            {SIDEBAR.mapCaption}
          </p>

          {/* 標籤快篩 */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            <FilterPill
              label={SIDEBAR.filterAllLabel}
              active={activeTags.length === 0}
              onClick={onClearTags}
            />
            {A11Y_TAGS.map((tag) => (
              <FilterPill
                key={tag}
                label={tag}
                active={activeTags.includes(tag)}
                onClick={() => onToggleTag(tag)}
              />
            ))}
          </div>
        </header>

        {/* 飯店卡列 */}
        <div className="scroll-slim flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3 pb-4">
          {filteredHotels.length === 0 ? (
            <p className="mt-8 text-center text-[12px] font-light text-ink-600">
              {SIDEBAR.emptyLabel}
            </p>
          ) : (
            filteredHotels.map((hotel) => (
              <HotelCard
                key={hotel.id}
                hotel={hotel}
                active={hotel.id === activeHotelId}
                onSelect={onSelectHotel}
              />
            ))
          )}
        </div>
      </div>
    </aside>
  )
}

/** 平板以下：頁面下方的橫向滾動飯店卡列 */
export function HotelStrip({
  filteredHotels,
  activeHotelId,
  activeTags,
  onSelectHotel,
  onToggleTag,
  onClearTags,
}: Omit<Props, 'hotels'>) {
  return (
    <section className="glass shrink-0 px-4 py-4 xl:hidden">
      <header className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="text-[14px] font-medium text-ink-900">
          {SIDEBAR.title}
        </h2>
        <span className="rounded-full bg-brand-600 px-2 py-0.5 text-[10px] font-medium tabular-nums text-white">
          {filteredHotels.length} {SIDEBAR.countUnit}
        </span>
        <div className="ml-auto flex flex-wrap gap-1.5">
          <FilterPill
            label={SIDEBAR.filterAllLabel}
            active={activeTags.length === 0}
            onClick={onClearTags}
          />
          {A11Y_TAGS.map((tag) => (
            <FilterPill
              key={tag}
              label={tag}
              active={activeTags.includes(tag)}
              onClick={() => onToggleTag(tag)}
            />
          ))}
        </div>
      </header>

      {filteredHotels.length === 0 ? (
        <p className="py-6 text-center text-[12px] font-light text-ink-600">
          {SIDEBAR.emptyLabel}
        </p>
      ) : (
        <div className="scroll-slim -mx-1 flex snap-x snap-mandatory gap-2 overflow-x-auto px-1 pb-1">
          {filteredHotels.map((hotel) => (
            <HotelCard
              key={hotel.id}
              hotel={hotel}
              active={hotel.id === activeHotelId}
              onSelect={onSelectHotel}
              horizontal
            />
          ))}
        </div>
      )}
    </section>
  )
}

export function FilterPill({
  label,
  active,
  onClick,
}: {
  label: string
  active: boolean
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`rounded-full px-3 py-1.5 text-[11px] transition ${
        active
          ? 'bg-brand-600 font-medium text-white shadow-sm shadow-black/20'
          : 'bg-white/55 font-light text-ink-700 ring-1 ring-white/70 hover:bg-white/80'
      }`}
    >
      {label}
    </button>
  )
}

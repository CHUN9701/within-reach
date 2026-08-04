import type { Hotel } from '../data/hotels'
import type { A11yTag } from '../constants/copy'
import { A11Y_TAGS, SIDEBAR } from '../constants/copy'
import HotelCard from './HotelCard'

interface Props {
  /*
   * 全部飯店（未經標籤篩選）原本只給底圖畫標記點用。底圖移除後這個 prop
   * 不再需要 —— 清單本身讀的是 filteredHotels。
   */
  filteredHotels: Hotel[]
  activeHotelId: string
  activeTags: A11yTag[]
  onSelectHotel: (hotelId: string) => void
  onToggleTag: (tag: A11yTag) => void
  onClearTags: () => void
}

/**
 * 右欄：合作飯店卡垂直堆疊。
 * 平板以下由 App 改為頁面下方的橫向滾動卡片列。
 */
export default function HotelSidebar({
  filteredHotels,
  activeHotelId,
  activeTags,
  onSelectHotel,
  onToggleTag,
  onClearTags,
}: Props) {
  return (
    <aside className="glass relative hidden w-[352px] shrink-0 flex-col overflow-hidden xl:flex">
      {/*
       * 這裡原本鋪一張 CityMap（程序繪製的示意路網）當底圖，卡片疊在上面。
       * 移除的理由：卡片幾乎蓋滿整個面板，路網只從卡片之間的縫隙露出來，
       * 讀起來是雜訊而不是地圖 —— 而且它是「示意」路網，不是真實地理位置，
       * 留著會讓人以為那些線代表實際街道。
       *
       * CityMap.tsx 保留未刪：等真的接上地圖服務時，那支元件的座標投影與
       * 標記樣式還用得到。要恢復的話把這段換回 <CityMap points={...} /> 即可，
       * 座標來源是 Hotel.mapPoint（client.ts 的 projectToMap 仍在產生它）。
       */}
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
            {SIDEBAR.listCaption}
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

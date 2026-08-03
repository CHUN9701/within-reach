import { Star } from 'lucide-react'
import type { Hotel } from '../data/hotels'
import { SIDEBAR, withWidth } from '../constants/copy'

interface Props {
  hotel: Hotel
  active: boolean
  onSelect: (hotelId: string) => void
  /** 平板以下的橫向卡片 */
  horizontal?: boolean
}

/** 疊在地圖上的透明玻璃飯店卡 */
export default function HotelCard({
  hotel,
  active,
  onSelect,
  horizontal = false,
}: Props) {
  return (
    <button
      type="button"
      onClick={() => onSelect(hotel.id)}
      aria-current={active}
      className={`group rounded-3xl p-2.5 text-left backdrop-blur-xl transition ${
        active
          ? 'bg-white/85 ring-2 ring-brand-600 shadow-lg shadow-black/15'
          : 'bg-white/45 ring-1 ring-white/70 hover:bg-white/70'
      } ${horizontal ? 'w-[252px] shrink-0 snap-start' : 'w-full'}`}
    >
      <div className="flex items-start gap-3">
        <img
          src={withWidth(hotel.photos[0].url, 200)}
          alt=""
          loading="lazy"
          className="photo-img h-14 w-14 shrink-0 rounded-2xl object-cover ring-1 ring-white/60"
        />

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <h3 className="truncate text-[13px] font-medium text-neutral-900">
              {hotel.name}
            </h3>
            <span className="ml-auto shrink-0 text-[11px] font-light tabular-nums text-neutral-500">
              {hotel.priceLevel}
            </span>
          </div>

          <div className="mt-0.5 flex items-center gap-2 text-[10px] font-light text-neutral-500">
            <span className="truncate">{hotel.region}</span>
            <span className="inline-flex shrink-0 items-center gap-0.5 text-neutral-700">
              <Star className="h-2.5 w-2.5 fill-neutral-700" strokeWidth={0} />
              {hotel.rating.toFixed(1)}
            </span>
          </div>

          <ul className="mt-1.5 flex flex-wrap gap-1">
            {hotel.tags.map((tag) => (
              <li
                key={tag}
                className="rounded-full border border-neutral-900/12 px-1.5 py-0.5 text-[9px] font-light text-neutral-600"
              >
                {tag}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-neutral-900/8 pt-2 text-[10px] font-light text-neutral-500">
        <span>
          {SIDEBAR.certifiedSpacesLabel}
          <span className="mx-1 text-[12px] font-medium tabular-nums text-neutral-800">
            {hotel.photos.length}
          </span>
          {SIDEBAR.spacesUnit}
        </span>
        <span className="tabular-nums">{hotel.certifiedSince}</span>
      </div>
    </button>
  )
}

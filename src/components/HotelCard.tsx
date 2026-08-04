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
  /*
   * 「已確認 N 個空間」數的是**已由飯店確認的空間**，不是照片數。
   * API 模式下列表只有聚合值（`/api/hotels` 的 confirmed_spaces）；mock 模式
   * 沒有那個欄位，就從 photos 自己算。原本直接用 `photos.length`，在 mock 下
   * 把「有幾張照片」講成「已確認幾個空間」，在 API 下則永遠是 0 或 1。
   */
  const confirmedSpaces =
    hotel.confirmedSpaces ??
    hotel.photos.filter((photo) =>
      photo.hotspots.some((hotspot) =>
        // 「已審核」數的是**平台核可過**的空間，不是飯店提交過的。
        // 這是平台獨立性的核心 —— 用 source 來數等於把飯店自己的說法
        // 算成平台的背書。
        hotspot.metrics.some((metric) => metric.reviewStatus === 'approved'),
      ),
    ).length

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
        {/*
         * 封面照可能不存在：API 模式下 `/api/hotels` 只回基本欄位，清單裡
         * 除了當前飯店以外都沒有照片（見 useCurrentHotel 的清單組裝）。
         * 原本寫 `hotel.photos[0].url`，該路徑一進 API 模式就整張卡崩潰。
         */}
        {hotel.photos[0] ? (
          <img
            src={withWidth(hotel.photos[0].url, 200)}
            alt=""
            loading="lazy"
            className="mono-img h-14 w-14 shrink-0 rounded-2xl object-cover ring-1 ring-white/60"
          />
        ) : (
          <div
            className="h-14 w-14 shrink-0 rounded-2xl bg-brand-100 ring-1 ring-white/60"
            aria-hidden="true"
          />
        )}

        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <h3 className="truncate text-[13px] font-medium text-ink-900">
              {hotel.name}
            </h3>
            {hotel.priceLevel && (
              <span className="ml-auto shrink-0 text-[11px] font-light tabular-nums text-ink-600">
                {hotel.priceLevel}
              </span>
            )}
          </div>

          <div className="mt-0.5 flex items-center gap-2 text-[10px] font-light text-ink-600">
            {/* 沒有行政區欄位時退回顯示地址，而不是猜前三個字 */}
            <span className="truncate">{hotel.region ?? hotel.address}</span>
            {/* 評分缺值就整塊不渲染 —— ★0.0 會被讀成「評分很差」，比空白更糟 */}
            {hotel.rating !== undefined && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-ink-700">
                <Star className="h-2.5 w-2.5 fill-neutral-700" strokeWidth={0} />
                {hotel.rating.toFixed(1)}
              </span>
            )}
          </div>

          <ul className="mt-1.5 flex flex-wrap gap-1">
            {hotel.tags.map((tag) => (
              <li
                key={tag}
                className="rounded-full border border-neutral-900/12 px-1.5 py-0.5 text-[9px] font-light text-ink-700"
              >
                {tag}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-neutral-900/8 pt-2 text-[10px] font-light text-ink-600">
        <span>
          {SIDEBAR.certifiedSpacesLabel}
          <span className="mx-1 text-[12px] font-medium tabular-nums text-ink-800">
            {confirmedSpaces}
          </span>
          {SIDEBAR.spacesUnit}
        </span>
        <span className="tabular-nums">{hotel.certifiedSince ?? ''}</span>
      </div>
    </button>
  )
}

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
        {/*
          ⚠️ photos 可能是空陣列，不能直接取 [0]。

          API 模式下清單只帶回基本資料，照片在選定某間飯店後才另外抓
          （useCurrentHotel 刻意如此，避免一次拉回所有飯店的所有熱點）。
          因此未被選中的飯店，photos 就是 []。

          原本寫 `hotel.photos[0].url` 會在那些卡片上拋
          「Cannot read properties of undefined」——**整個 app 白畫面**，
          而且只在 API 模式下發生，mock 模式永遠測不到。

          缺照片時不渲染縮圖，也不放假圖：憲章原則 V 要求沒有可信來源時
          明確表態，一張佔位圖會讓使用者以為那就是這間飯店的樣子。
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
            aria-hidden
            className="h-14 w-14 shrink-0 rounded-2xl bg-white/40 ring-1 ring-white/60"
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
            {/* 沒有行政區欄位時退回顯示地址，而不是留一片空白 */}
            <span className="truncate">{hotel.region ?? hotel.address}</span>
            {/* 評分缺值就整塊不渲染 —— 顯示 ★0.0 會被讀成「評分很差」，
                那比空白更糟：它是一個看起來像事實的假數字 */}
            {hotel.rating !== undefined && (
              <span className="inline-flex shrink-0 items-center gap-0.5 text-ink-700">
                <Star className="h-2.5 w-2.5 fill-neutral-700" strokeWidth={0} />
                {hotel.rating.toFixed(1)}
              </span>
            )}
          </div>

          {/* 標籤是商業欄位，API 模式下為 undefined —— 沒有標籤就不留下空的
              <ul> 與它的上方間距 */}
          {hotel.tags !== undefined && hotel.tags.length > 0 && (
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
          )}
        </div>
      </div>

      <div className="mt-2 flex items-center justify-between border-t border-neutral-900/8 pt-2 text-[10px] font-light text-ink-600">
        <span>
          {SIDEBAR.certifiedSpacesLabel}
          <span className="mx-1 text-[12px] font-medium tabular-nums text-ink-800">
            {hotel.photos.length}
          </span>
          {SIDEBAR.spacesUnit}
        </span>
        <span className="tabular-nums">{hotel.certifiedSince}</span>
      </div>
    </button>
  )
}

import { ArrowUpRight, Gift, Phone } from 'lucide-react'
import type { Hotel } from '../data/hotels'
import { CALENDAR, CONVERSION } from '../constants/copy'
import { buildBookingDeepLink } from '../lib/booking'
import { SOURCE_DISPLAY_STYLE } from '../constants/assessment'
import SkeletonPrice from './SkeletonPrice'

interface Props {
  hotel: Hotel
  priceReady: boolean
  onNotify: (message: string) => void
  /** 入住日距今天數，會帶進 deep link */
  offsetDays?: number
  compact?: boolean
}

/** 吸底玻璃轉換列：房價 + 直訂福利 + 聯絡／前往官網 */
export default function ConversionBar({
  hotel,
  priceReady,
  onNotify,
  offsetDays,
  compact = false,
}: Props) {
  function handleBooking() {
    const url = buildBookingDeepLink(hotel, offsetDays)
    // Prototype：不實際導向，改為輸出 deep link 供串接驗證
    console.log('[deep link]', url)
    onNotify(CONVERSION.toastMessage)
  }

  return (
    <div
      className={`glass-dark flex flex-wrap items-center gap-x-5 gap-y-3 px-5 ${
        compact ? 'py-3' : 'py-4'
      }`}
    >
      {/* 房價 */}
      <div className="min-w-[8.5rem]">
        {hotel.price === undefined ? (
          /* 缺房價時只留 CTA，不顯示 NT$ 0 */
          <div className="text-[11px] font-light text-white/75">
            {SOURCE_DISPLAY_STYLE.unverified.label}
          </div>
        ) : priceReady ? (
          <div className="animate-fade-in">
            <div className="text-[11px] font-light text-white/80">
              {CONVERSION.priceLabel}
            </div>
            <div className="flex items-baseline gap-1">
              <span className="text-[13px] font-light text-white/85">
                {CONVERSION.currency}
              </span>
              <span
                className={`font-medium tabular-nums text-white ${
                  compact ? 'text-2xl' : 'text-[28px]'
                }`}
              >
                {hotel.price.toLocaleString('zh-TW')}
              </span>
              <span className="text-[11px] font-light text-white/80">
                {CONVERSION.perNight}
              </span>
            </div>
          </div>
        ) : (
          <SkeletonPrice compact={compact} />
        )}
      </div>

      {/* 直訂福利。perks 是商業欄位，API 模式下為 undefined —— 沒有的時候
          不要留下一塊沒有內容的容器與它的間距 */}
      {!compact && hotel.perks !== undefined && hotel.perks.length > 0 && (
        <div className="hidden items-center gap-2 xl:flex">
          <div className="flex flex-wrap gap-1.5">
            {hotel.perks.map((perk) => (
              <span
                key={perk}
                className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-light text-white/85 ring-1 ring-white/20"
              >
                <Gift className="h-3 w-3" strokeWidth={1.5} />
                {perk}
              </span>
            ))}
          </div>
        </div>
      )}

      <div
        className={`ml-auto flex items-center gap-2 ${compact ? 'w-full' : ''}`}
      >
        {/* 次要：聯絡飯店 */}
        {!compact && (
          <button
            type="button"
            onClick={() => onNotify(CALENDAR.contactLabel)}
            className="inline-flex items-center gap-1.5 rounded-full border border-white/25 px-4 py-3 text-[13px] font-light text-white/85 transition hover:bg-white/10"
          >
            <Phone className="h-3.5 w-3.5" strokeWidth={1.5} />
            {CALENDAR.contactLabel}
          </button>
        )}

        {/* 主要：前往官網 */}
        <button
          type="button"
          onClick={handleBooking}
          className={`group inline-flex items-center gap-2 rounded-full bg-white font-medium text-ink-900 shadow-lg shadow-black/25 transition hover:bg-neutral-100 active:scale-[0.98] ${
            compact
              ? 'w-full justify-center px-5 py-3 text-sm'
              : 'px-6 py-3.5 text-[13px]'
          }`}
        >
          {CONVERSION.ctaLabel}
          <ArrowUpRight
            className="h-4 w-4 transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
            strokeWidth={2}
          />
        </button>
      </div>
    </div>
  )
}

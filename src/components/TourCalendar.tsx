import { CALENDAR, STAY_NIGHTS } from '../constants/copy'
import { getStayDates } from '../lib/booking'

interface Props {
  /** 目前選定的入住日（距今天數） */
  offsetDays: number
  onSelect: (offsetDays: number) => void
  /** 可選天數視窗 */
  span?: number
}

/** 極簡單色行程月曆：一列可選入住日 */
export default function TourCalendar({
  offsetDays,
  onSelect,
  span = 12,
}: Props) {
  const today = new Date()
  const days = Array.from({ length: span }, (_, i) => {
    const date = new Date(today)
    date.setDate(date.getDate() + offsetDays - 3 + i)
    return { date, offset: offsetDays - 3 + i }
  }).filter((d) => d.offset >= 0)

  const { checkin, checkout } = getStayDates(offsetDays)

  return (
    <div className="min-w-0 flex-1">
      <div className="mb-2 flex items-baseline gap-3">
        <h3 className="text-[11px] font-light tracking-wide text-neutral-500">
          {CALENDAR.title}
        </h3>
        <span className="text-[11px] font-light tabular-nums text-neutral-600">
          {checkin} → {checkout}
          <span className="ml-1.5 text-neutral-400">
            {STAY_NIGHTS} {CALENDAR.nightsUnit}
          </span>
        </span>
      </div>

      <div className="scroll-slim flex gap-1.5 overflow-x-auto pb-1">
        {days.map(({ date, offset }) => {
          const active = offset === offsetDays
          return (
            <button
              key={offset}
              type="button"
              onClick={() => onSelect(offset)}
              aria-current={active}
              className={`flex h-[52px] w-[46px] shrink-0 flex-col items-center justify-center gap-0.5 rounded-2xl transition ${
                active
                  ? 'bg-brand-600 text-white shadow-md shadow-black/20'
                  : 'bg-white/50 text-neutral-600 ring-1 ring-white/70 hover:bg-white/80'
              }`}
            >
              <span
                className={`text-[10px] font-light ${
                  active ? 'text-white/70' : 'text-neutral-400'
                }`}
              >
                {CALENDAR.weekdays[date.getDay()]}
              </span>
              <span className="text-[15px] font-medium tabular-nums">
                {date.getDate()}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

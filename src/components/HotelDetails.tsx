import {
  ArrowUpDown,
  Bath,
  BedDouble,
  Car,
  Coffee,
  MapPin,
  ShieldCheck,
  Star,
  Wifi,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Hotel } from '../data/hotels'
import type { FacilityId } from '../constants/copy'
import {
  CONVERSION,
  DETAIL,
  FACILITIES,
  MAIN_STAGE,
  STAY_NIGHTS,
} from '../constants/copy'
import { SOURCE_DISPLAY_STYLE } from '../constants/assessment'
import SkeletonPrice from './SkeletonPrice'

const FACILITY_ICONS: Record<FacilityId, LucideIcon> = {
  bed: BedDouble,
  bath: Bath,
  wifi: Wifi,
  parking: Car,
  elevator: ArrowUpDown,
  breakfast: Coffee,
}

interface Props {
  hotel: Hotel
  priceReady: boolean
}

/** 中央資訊頁右側的飯店詳情欄 */
export default function HotelDetails({ hotel, priceReady }: Props) {
  const auditCount = hotel.photos.reduce(
    (sum, photo) => sum + photo.hotspots.length,
    0,
  )
  /*
   * 設施是商業欄位，API 模式下為 undefined。收斂成一個區域變數而不是在兩個
   * 取用點各寫一次 `?? []`：兩處若不一致（一處判 undefined、一處判空陣列）
   * 就會出現「有標題沒內容」的破格。
   */
  const facilities = hotel.facilities ?? []
  /*
   * 房價是 mock-only 資料（商業欄位，schema 尚未涵蓋）。缺值時整個房價明細
   * 不渲染，而不是顯示 NT$ 0 —— 那會被讀成「免費」。
   */
  const tax =
    hotel.price === undefined ? undefined : Math.round(hotel.price * 0.1)
  const total =
    hotel.price === undefined || tax === undefined
      ? undefined
      : (hotel.price + tax) * STAY_NIGHTS

  return (
    <div className="scroll-slim flex w-full flex-col gap-4 overflow-y-auto lg:w-[268px] lg:shrink-0">
      {/* 名稱與評分 */}
      <div>
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-[22px] font-light leading-7 tracking-tight text-ink-900">
            {hotel.name}
          </h1>
          {hotel.rating !== undefined && (
            <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-ink-800">
              <Star className="h-3.5 w-3.5 fill-neutral-800" strokeWidth={0} />
              {hotel.rating.toFixed(1)}
            </span>
          )}
        </div>
        <p className="mt-1.5 text-[15px] font-medium text-ink-700">
          {hotel.roomName}
        </p>
        <p className="mt-2 flex items-start gap-1.5 text-[11px] font-light leading-4 text-ink-600">
          <MapPin className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
          {hotel.address}
        </p>
      </div>

      {/* 認證摘要（深色玻璃重點卡） */}
      <div className="glass-dark px-4 py-3">
        <div className="flex items-center gap-1.5 text-[11px] font-light text-white/80">
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
          {MAIN_STAGE.certifiedPill}
        </div>
        <div className="mt-2 flex items-end gap-4">
          <div>
            <div className="text-2xl font-medium tabular-nums text-white">
              {auditCount}
            </div>
            <div className="text-[10px] font-light text-white/80">
              {DETAIL.auditCountLabel}
              {DETAIL.auditCountUnit}
            </div>
          </div>
          <div className="border-l border-white/15 pl-4">
            <div className="text-2xl font-medium tabular-nums text-white">
              {hotel.photos.length}
            </div>
            <div className="text-[10px] font-light text-white/80">
              {DETAIL.certifiedSpacesShort}
            </div>
          </div>
          {/* 沿用下方設施區塊的作法：沒有值就連標題一起收起。
              只剩標題的區塊看起來像壞掉，而 certifiedSince 屬於商業欄位，
              API 模式下為 undefined（hotels 表沒有這個欄位） */}
          {hotel.certifiedSince !== undefined && (
            <div className="ml-auto text-right">
              <div className="text-[11px] font-light text-white/80">
                {DETAIL.certifiedSince}
              </div>
              <div className="text-[13px] font-medium tabular-nums text-white">
                {hotel.certifiedSince}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* 設施。沒有資料時連標題一起收起 —— 只剩標題的區塊看起來像壞掉，
          而設施清單屬於商業欄位（schema 尚未涵蓋），API 模式下為 undefined */}
      {facilities.length > 0 && (
        <section>
          <h3 className="mb-2 text-[11px] font-light tracking-wide text-ink-600">
            {DETAIL.facilityLabel}
          </h3>
          <ul className="flex flex-wrap gap-1.5">
            {FACILITIES.filter((f) => facilities.includes(f.id)).map((f) => {
              const Icon = FACILITY_ICONS[f.id]
              return (
                <li
                  key={f.id}
                  className="inline-flex items-center gap-1.5 rounded-full bg-white/55 px-2.5 py-1.5 text-[11px] font-light text-ink-700 ring-1 ring-white/70"
                >
                  <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                  {f.label}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {/* 說明。同理，缺值時整段不渲染 */}
      {hotel.description && (
        <section>
          <h3 className="mb-1.5 text-[11px] font-light tracking-wide text-ink-600">
            {DETAIL.descriptionLabel}
          </h3>
          <p className="text-[12px] font-light leading-5 text-ink-700">
            {hotel.description}
          </p>
        </section>
      )}

      {/* 房價明細 */}
      <section className="rounded-3xl bg-white/45 px-4 py-3 ring-1 ring-white/70">
        <h3 className="mb-2 text-[11px] font-light tracking-wide text-ink-600">
          {DETAIL.pricingLabel}
        </h3>
        {hotel.price === undefined ||
        tax === undefined ||
        total === undefined ? (
          /*
           * 房價不在資料庫裡。用與三層信任第三態相同的措辭（「尚無資訊」），
           * 而不是 NT$ 0 —— 一致地表達「沒有這筆資料」，而且 0 會被讀成免費。
           */
          <p className="text-[12px] font-light text-ink-600">
            {SOURCE_DISPLAY_STYLE.unverified.label}
          </p>
        ) : priceReady ? (
          <dl className="animate-fade-in space-y-1.5 text-[12px]">
            <Row
              label={`${DETAIL.baseRateLabel} × ${STAY_NIGHTS} ${DETAIL.nightsLabel}`}
              value={`${CONVERSION.currency} ${hotel.price.toLocaleString('zh-TW')}`}
            />
            <Row
              label={DETAIL.taxLabel}
              value={`${CONVERSION.currency} ${tax.toLocaleString('zh-TW')}`}
            />
            <div className="mt-2 flex items-baseline justify-between border-t border-neutral-900/10 pt-2">
              <dt className="text-[12px] font-medium text-ink-700">
                {DETAIL.totalLabel}
              </dt>
              <dd className="text-[17px] font-medium tabular-nums text-ink-900">
                {CONVERSION.currency} {total.toLocaleString('zh-TW')}
              </dd>
            </div>
          </dl>
        ) : (
          <SkeletonPrice compact />
        )}
      </section>
    </div>
  )
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-2">
      <dt className="font-light text-ink-600">{label}</dt>
      <dd className="tabular-nums text-ink-700">{value}</dd>
    </div>
  )
}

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
  const tax = Math.round(hotel.price * 0.1)
  const total = (hotel.price + tax) * STAY_NIGHTS

  return (
    <div className="scroll-slim flex w-full flex-col gap-4 overflow-y-auto lg:w-[268px] lg:shrink-0">
      {/* 名稱與評分 */}
      <div>
        <div className="flex items-start justify-between gap-2">
          <h1 className="text-[22px] font-light leading-7 tracking-tight text-neutral-900">
            {hotel.name}
          </h1>
          <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-[12px] font-medium text-neutral-800">
            <Star className="h-3.5 w-3.5 fill-neutral-800" strokeWidth={0} />
            {hotel.rating.toFixed(1)}
          </span>
        </div>
        <p className="mt-1.5 text-[15px] font-medium text-neutral-700">
          {hotel.roomName}
        </p>
        <p className="mt-2 flex items-start gap-1.5 text-[11px] font-light leading-4 text-neutral-500">
          <MapPin className="mt-px h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
          {hotel.address}
        </p>
      </div>

      {/* 認證摘要（深色玻璃重點卡） */}
      <div className="glass-dark px-4 py-3">
        <div className="flex items-center gap-1.5 text-[11px] font-light text-white/60">
          <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />
          {MAIN_STAGE.certifiedPill}
        </div>
        <div className="mt-2 flex items-end gap-4">
          <div>
            <div className="text-2xl font-medium tabular-nums text-white">
              {auditCount}
            </div>
            <div className="text-[10px] font-light text-white/50">
              {DETAIL.auditCountLabel}
              {DETAIL.auditCountUnit}
            </div>
          </div>
          <div className="border-l border-white/15 pl-4">
            <div className="text-2xl font-medium tabular-nums text-white">
              {hotel.photos.length}
            </div>
            <div className="text-[10px] font-light text-white/50">
              {DETAIL.certifiedSpacesShort}
            </div>
          </div>
          <div className="ml-auto text-right">
            <div className="text-[11px] font-light text-white/50">
              {DETAIL.certifiedSince}
            </div>
            <div className="text-[13px] font-medium tabular-nums text-white">
              {hotel.certifiedSince}
            </div>
          </div>
        </div>
      </div>

      {/* 設施 */}
      <section>
        <h3 className="mb-2 text-[11px] font-light tracking-wide text-neutral-500">
          {DETAIL.facilityLabel}
        </h3>
        <ul className="flex flex-wrap gap-1.5">
          {FACILITIES.filter((f) => hotel.facilities.includes(f.id)).map((f) => {
            const Icon = FACILITY_ICONS[f.id]
            return (
              <li
                key={f.id}
                className="inline-flex items-center gap-1.5 rounded-full bg-white/55 px-2.5 py-1.5 text-[11px] font-light text-neutral-700 ring-1 ring-white/70"
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                {f.label}
              </li>
            )
          })}
        </ul>
      </section>

      {/* 說明 */}
      <section>
        <h3 className="mb-1.5 text-[11px] font-light tracking-wide text-neutral-500">
          {DETAIL.descriptionLabel}
        </h3>
        <p className="text-[12px] font-light leading-5 text-neutral-600">
          {hotel.description}
        </p>
      </section>

      {/* 房價明細 */}
      <section className="rounded-3xl bg-white/45 px-4 py-3 ring-1 ring-white/70">
        <h3 className="mb-2 text-[11px] font-light tracking-wide text-neutral-500">
          {DETAIL.pricingLabel}
        </h3>
        {priceReady ? (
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
              <dt className="text-[12px] font-medium text-neutral-700">
                {DETAIL.totalLabel}
              </dt>
              <dd className="text-[17px] font-medium tabular-nums text-neutral-900">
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
      <dt className="font-light text-neutral-500">{label}</dt>
      <dd className="tabular-nums text-neutral-700">{value}</dd>
    </div>
  )
}

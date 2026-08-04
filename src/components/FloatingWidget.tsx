import { useEffect, useState } from 'react'
import { Accessibility, ScanEye, X } from 'lucide-react'
import type { Hotel, SpacePhoto } from '../data/hotels'
import { MAIN_STAGE, WIDGET } from '../constants/copy'
import AnnotationLayer from './AnnotationLayer'
import ConversionBar from './ConversionBar'
import Disclaimer from './Disclaimer'

interface Props {
  hotel: Hotel
  photo: SpacePhoto
  priceReady: boolean
  onNotify: (message: string) => void
  offsetDays: number
}

/**
 * 可嵌入飯店官網的浮動入口。
 * 本 Prototype 直接掛在首頁示範；日後會單獨打包成 <script> Widget。
 */
export default function FloatingWidget({
  hotel,
  photo,
  priceReady,
  onNotify,
  offsetDays,
}: Props) {
  const [open, setOpen] = useState(false)
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }
    document.addEventListener('keydown', onKeyDown)
    return () => document.removeEventListener('keydown', onKeyDown)
  }, [open])

  // 換飯店時收起既有數據卡
  useEffect(() => setActiveHotspotId(null), [photo.id])

  return (
    <>
      {/* ---------- 浮動圖標 ---------- */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="group fixed bottom-6 right-6 z-50 flex items-center gap-3"
          aria-label={WIDGET.triggerLabel}
        >
          {/* Hover 提示 */}
          <span className="pointer-events-none max-w-0 overflow-hidden whitespace-nowrap rounded-full bg-neutral-900/85 text-[12px] font-light text-white opacity-0 backdrop-blur-md transition-all duration-300 group-hover:max-w-[280px] group-hover:px-4 group-hover:py-2.5 group-hover:opacity-100">
            {WIDGET.hoverTip}
          </span>

          <span className="relative grid h-14 w-14 shrink-0 place-items-center">
            {/* 微光呼吸 */}
            <span className="absolute inset-0 animate-breathe rounded-full bg-neutral-900/35" />
            <span className="relative grid h-14 w-14 place-items-center rounded-full bg-neutral-900/85 text-white shadow-xl shadow-black/35 ring-1 ring-white/25 backdrop-blur-xl transition group-hover:scale-105">
              <ScanEye className="h-6 w-6" strokeWidth={1.5} />
              <Accessibility
                className="absolute bottom-1 right-1 h-4.5 w-4.5 rounded-full bg-white p-0.5 text-ink-900"
                strokeWidth={2.5}
              />
            </span>
          </span>
        </button>
      )}

      {/* ---------- 側邊面板 ---------- */}
      {open && (
        <>
          <div
            className="fixed inset-0 z-40 bg-neutral-900/15 backdrop-blur-[2px]"
            onClick={() => setOpen(false)}
          />
          <aside className="glass animate-slide-in fixed bottom-4 right-4 top-4 z-50 flex w-[min(420px,33vw)] min-w-[320px] flex-col gap-3 p-4">
            <header className="flex items-start gap-2">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-2xl bg-neutral-900 text-white">
                <ScanEye className="h-4.5 w-4.5" strokeWidth={1.5} />
              </span>
              <div className="min-w-0 flex-1">
                <h2 className="text-[14px] font-medium text-ink-900">
                  {WIDGET.panelTitle}
                </h2>
                <p className="truncate text-[11px] font-light text-ink-600">
                  {hotel.name}｜{hotel.roomName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label={WIDGET.closeLabel}
                className="rounded-full p-1.5 text-ink-600 transition hover:bg-white/70 hover:text-ink-800"
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </header>

            <p className="text-[11px] font-light text-ink-600">
              {WIDGET.panelSubtitle}
            </p>

            {/* 照片 + 熱點（精簡版） */}
            <div className="relative min-h-[220px] flex-1 overflow-hidden rounded-3xl bg-neutral-200 ring-1 ring-white/60">
              <img
                key={photo.id}
                src={photo.url}
                alt={`${hotel.name} ${photo.caption}`}
                className="mono-img h-full w-full animate-fade-in object-cover"
              />
              <AnnotationLayer
                photo={photo}
                mode="hotspots"
                activeHotspotId={activeHotspotId}
                onSelectHotspot={setActiveHotspotId}
                compact
              />
              <span className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-light text-white backdrop-blur-sm">
                {photo.spaceType}｜{MAIN_STAGE.hotspotHint}
              </span>
            </div>

            <ConversionBar
              hotel={hotel}
              priceReady={priceReady}
              onNotify={onNotify}
              offsetDays={offsetDays}
              compact
            />

            {/*
             * 這個元件會嵌在飯店自己的官網上，宣稱責任比站內更重 ——
             * 訪客在飯店官網看到的資訊，更容易被理解成飯店的官方保證。
             */}
            <Disclaimer compact />

            <p className="text-center text-[10px] font-light text-ink-500">
              {WIDGET.embedNote}
            </p>
          </aside>
        </>
      )}
    </>
  )
}

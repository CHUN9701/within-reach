import { useEffect, useRef } from 'react'
import { CheckCircle2, TriangleAlert, X } from 'lucide-react'
import type { Hotspot } from '../data/hotels'
import { MAIN_STAGE } from '../constants/copy'

interface Props {
  hotspot: Hotspot
  index: number
  onClose: () => void
}

/** 熱點數據卡：點擊外部即關閉 */
export default function HotspotPopover({ hotspot, index, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!ref.current?.contains(event.target as Node)) onClose()
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('mousedown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [onClose])

  // 靠近右／下邊界時翻轉展開方向，避免溢出照片
  const flipX = hotspot.x > 62
  const flipY = hotspot.y > 60

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={hotspot.label}
      className="absolute z-30 w-60 animate-fade-in"
      style={{
        left: `${hotspot.x}%`,
        top: `${hotspot.y}%`,
        transform: `translate(${flipX ? 'calc(-100% - 22px)' : '22px'}, ${
          flipY ? 'calc(-100% + 14px)' : '-14px'
        })`,
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="rounded-3xl border border-white/60 bg-white/75 p-4 shadow-xl shadow-black/25 backdrop-blur-xl">
        <div className="mb-3 flex items-start gap-2">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-600 text-[11px] font-medium text-white">
            {index + 1}
          </span>
          <span className="text-[13px] font-medium leading-5 text-neutral-900">
            {hotspot.label}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={MAIN_STAGE.closeLabel}
            className="ml-auto -mr-1 -mt-1 rounded-full p-1 text-neutral-500 transition hover:bg-white/70 hover:text-neutral-800"
          >
            <X className="h-3.5 w-3.5" strokeWidth={2} />
          </button>
        </div>

        <dl className="space-y-2">
          {hotspot.metrics.map((metric) => (
            <div
              key={metric.name}
              className={`flex items-baseline justify-between gap-3 rounded-2xl px-3 py-2 ${
                metric.status === 'pass'
                  ? 'bg-white/65'
                  : 'border border-dashed border-neutral-900/25 bg-white/40'
              }`}
            >
              <dt className="text-[11px] font-light text-neutral-500">
                {metric.name}
              </dt>
              <dd
                className={`flex items-center gap-1.5 text-[15px] font-medium tabular-nums ${
                  metric.status === 'pass' ? 'text-signal-600' : 'text-caution-600'
                }`}
              >
                {metric.value}
                {metric.status === 'pass' ? (
                  <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={2.25} />
                ) : (
                  <TriangleAlert className="h-3.5 w-3.5" strokeWidth={2.25} />
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  )
}

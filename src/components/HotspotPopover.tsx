import { useEffect, useRef } from 'react'
import { CheckCircle2, CircleDashed, TriangleAlert, X } from 'lucide-react'
import type { Hotspot } from '../data/hotels'
import { MAIN_STAGE } from '../constants/copy'
import type { AssessmentStatus } from '../constants/assessment'
import { SOURCE_DISPLAY_STYLE, STATUS_DISPLAY } from '../constants/assessment'

/** 判定狀態的圖示編碼（三重編碼之一，不依賴色相） */
const STATUS_ICON: Record<AssessmentStatus, typeof CheckCircle2> = {
  pass: CheckCircle2,
  attention: TriangleAlert,
  pending_review: CircleDashed,
}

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
          {hotspot.metrics.map((metric) => {
            // 視覺樣式一律取自 SOURCE_DISPLAY_STYLE，元件內不寫死 source 判斷
            // （企劃書 4.2 節）
            const sourceStyle = SOURCE_DISPLAY_STYLE[metric.source]
            const statusInfo = STATUS_DISPLAY[metric.status]
            const StatusIcon = STATUS_ICON[metric.status]

            return (
              <div
                key={metric.name}
                className={`rounded-2xl px-3 py-2 ${sourceStyle.container}`}
              >
                <div className="flex items-baseline justify-between gap-3">
                  <dt className="text-[11px] font-light text-neutral-500">
                    {metric.name}
                  </dt>
                  <dd
                    className={`flex items-center gap-1.5 text-[15px] font-medium tabular-nums ${sourceStyle.value}`}
                  >
                    {/* 沒有可信來源就沒有數值可顯示，不以推測值填充 */}
                    {metric.value ?? MAIN_STAGE.noDataValue}
                    <StatusIcon
                      className="h-3.5 w-3.5"
                      strokeWidth={2.25}
                      aria-hidden="true"
                    />
                  </dd>
                </div>

                {/*
                  資料來源標示。企劃書 3.2.1 節要求顯示給顧客的數值必須標明
                  來源，不可省略 —— 所以這一行是無條件渲染的。
                */}
                <p
                  className={`mt-1.5 inline-flex rounded-full px-2 py-0.5 text-[10px] font-light leading-4 ${sourceStyle.badge}`}
                  title={`${sourceStyle.hint}（${statusInfo.hint}）`}
                >
                  {sourceStyle.label}
                </p>
                <span className="sr-only">
                  {statusInfo.label}。{sourceStyle.hint}
                </span>
              </div>
            )
          })}
        </dl>
      </div>
    </div>
  )
}

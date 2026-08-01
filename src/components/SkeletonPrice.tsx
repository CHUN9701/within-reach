import { CONVERSION } from '../constants/copy'

interface Props {
  compact?: boolean
}

/** 模擬 PMS / 訂房系統回應延遲的骨架屏 */
export default function SkeletonPrice({ compact = false }: Props) {
  return (
    <div
      className="flex flex-col gap-2"
      role="status"
      aria-label={CONVERSION.priceLoadingLabel}
    >
      <Bar className={compact ? 'h-2.5 w-16' : 'h-3 w-20'} />
      <Bar className={compact ? 'h-6 w-28' : 'h-8 w-40'} />
      {!compact && <Bar className="h-2.5 w-24" />}
    </div>
  )
}

function Bar({ className }: { className: string }) {
  return (
    <span
      className={`animate-shimmer rounded-full bg-[length:220%_100%] ${className}`}
      style={{
        backgroundImage:
          'linear-gradient(90deg, rgb(120 120 124 / 0.20) 0%, rgb(255 255 255 / 0.75) 45%, rgb(120 120 124 / 0.20) 90%)',
      }}
    />
  )
}

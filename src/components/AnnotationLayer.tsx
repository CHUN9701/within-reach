import type { CSSProperties, ReactNode } from 'react'
import { Flag, MapPin, Ruler } from 'lucide-react'
import type { SpacePhoto } from '../data/hotels'
import type { ViewModeId } from '../constants/copy'
import { MAIN_STAGE, SCAN_SWEEP_MS } from '../constants/copy'
import HotspotPopover from './HotspotPopover'
import { ThresholdProfile } from './MicroDiagrams'

interface Props {
  photo: SpacePhoto
  mode: ViewModeId
  activeHotspotId: string | null
  onSelectHotspot: (id: string | null) => void
  /** 精簡版（浮動 Widget 側邊面板）縮小標註尺寸 */
  compact?: boolean
  /** 掃描進行中：畫掃描帶，且熱點先不出現 */
  scanning?: boolean
}

/** 由 path d 字串取出起點與終點座標（資料皆為 0-100 座標空間） */
function pathEnds(d?: string): { start: [number, number]; end: [number, number] } | null {
  if (!d) return null
  const pairs = d.match(/-?\d+(?:\.\d+)?,-?\d+(?:\.\d+)?/g)
  if (!pairs || pairs.length < 2) return null
  const toPair = (s: string) => s.split(',').map(Number) as [number, number]
  return { start: toPair(pairs[0]), end: toPair(pairs[pairs.length - 1]) }
}

const STEP_METRIC = /門檻|高低差|軌道/

export default function AnnotationLayer({
  photo,
  mode,
  activeHotspotId,
  onSelectHotspot,
  compact = false,
  scanning = false,
}: Props) {
  const ends = pathEnds(photo.pathLine)
  const activeIndex = photo.hotspots.findIndex((h) => h.id === activeHotspotId)
  const activeHotspot = activeIndex >= 0 ? photo.hotspots[activeIndex] : null
  const thresholdPass = (photo.thresholdCm ?? 0) <= 2

  const stepHotspots = photo.hotspots.filter((h) =>
    h.metrics.some((m) => STEP_METRIC.test(m.name)),
  )

  return (
    <div
      className="absolute inset-0 overflow-hidden rounded-3xl"
      onClick={() => onSelectHotspot(null)}
    >
      {/* ---------- SVG 線條層 ---------- */}
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        className="pointer-events-none absolute inset-0 h-full w-full"
      >
        {mode === 'route' && photo.pathLine && (
          <>
            <path
              d={photo.pathLine}
              fill="none"
              stroke="rgb(255 255 255 / 0.55)"
              strokeWidth={compact ? 5 : 7}
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={photo.pathLine}
              fill="none"
              stroke="var(--color-signal-500)"
              strokeWidth={compact ? 2 : 2.5}
              strokeLinecap="round"
              strokeDasharray="9 8"
              vectorEffect="non-scaling-stroke"
              className="animate-dash"
            />
          </>
        )}

        {/* 量測十字線 */}
        {mode === 'route' && (
          <g
            stroke="rgb(255 255 255 / 0.75)"
            strokeWidth="1"
            vectorEffect="non-scaling-stroke"
          >
            <path d="M50 34 V66" vectorEffect="non-scaling-stroke" />
            <path d="M30 50 H70" vectorEffect="non-scaling-stroke" />
            <path d="M30 46 V54" vectorEffect="non-scaling-stroke" />
            <path d="M70 46 V54" vectorEffect="non-scaling-stroke" />
          </g>
        )}

        {/* 高低差：地坪基準線 */}
        {mode === 'threshold' && (
          <g vectorEffect="non-scaling-stroke">
            <path
              d="M4 78 H96"
              stroke="rgb(255 255 255 / 0.8)"
              strokeWidth="1"
              strokeDasharray="5 5"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d="M4 84 H96"
              stroke={
                thresholdPass
                  ? 'var(--color-signal-500)'
                  : 'var(--color-caution-500)'
              }
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )}
      </svg>

      {/* ---------- 動線起點／終點 ---------- */}
      {mode === 'route' && ends && (
        <>
          <RouteEndpoint
            x={ends.start[0]}
            y={ends.start[1]}
            label={MAIN_STAGE.routeStartLabel}
            icon={<MapPin className="h-3 w-3" strokeWidth={2.5} />}
            compact={compact}
          />
          <RouteEndpoint
            x={ends.end[0]}
            y={ends.end[1]}
            label={MAIN_STAGE.routeEndLabel}
            icon={<Flag className="h-3 w-3" strokeWidth={2.5} />}
            compact={compact}
          />
        </>
      )}

      {/* ---------- 量測十字線標註 ---------- */}
      {/* 淨寬標註：沒有量測值就不顯示標籤（會變成「主動線淨寬 cm」），
          十字線本身仍畫出來，因為它標的是位置而不是數值 */}
      {mode === 'route' && photo.clearanceCm !== undefined && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-3"
          style={{ marginTop: compact ? 8 : 14 }}
        >
          <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/55 px-2.5 py-1 text-[10px] font-medium tracking-wide text-white backdrop-blur-sm">
            <Ruler className="h-3 w-3" strokeWidth={2} />
            {MAIN_STAGE.crosshairCaption} {photo.clearanceCm} cm
          </span>
        </div>
      )}

      {/* ---------- 熱點 ---------- */}
      {/* 由上往下的掃描帶。時間長度取自 SCAN_SWEEP_MS，與 MainStage 的計時器
          同一個來源，所以掃描線抵達底部的瞬間正好是熱點浮現的瞬間 */}
      {scanning && (
        <div
          className="scan-band animate-scan-sweep"
          style={{ '--scan-ms': `${SCAN_SWEEP_MS}ms` } as CSSProperties}
          aria-hidden="true"
        />
      )}

      {!scanning &&
        (mode === 'hotspots' || mode === 'route') &&
        photo.hotspots.map((hotspot, index) => {
          const numbered = mode === 'hotspots'
          const isActive = hotspot.id === activeHotspotId
          return (
            <button
              key={hotspot.id}
              type="button"
              aria-label={hotspot.label}
              onClick={(e) => {
                e.stopPropagation()
                onSelectHotspot(isActive ? null : hotspot.id)
              }}
              className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
              style={{ left: `${hotspot.x}%`, top: `${hotspot.y}%` }}
            >
              {/* 逐一浮現而非整組同時跳出：讀起來像「一個一個被找出來」。
                  最後一個延遲約 0.2s，不會拖慢整體感受 */}
              <span
                className="animate-dot-pop relative grid place-items-center"
                style={{ animationDelay: `${index * 70}ms` }}
              >
                <span
                  className={`absolute rounded-full bg-white/70 animate-breathe ${
                    numbered ? 'h-7 w-7' : 'h-5 w-5'
                  }`}
                />
                <span
                  className={`relative grid place-items-center rounded-full font-medium text-white ring-2 ring-white/80 transition ${
                    isActive
                      ? 'scale-110 bg-brand-600 shadow-lg shadow-brand-900/30'
                      : 'bg-brand-600/85 hover:scale-110 hover:bg-brand-600'
                  } ${
                    numbered
                      ? compact
                        ? 'h-5 w-5 text-[10px]'
                        : 'h-6.5 w-6.5 text-[11px]'
                      : 'h-3 w-3'
                  }`}
                >
                  {numbered ? index + 1 : null}
                </span>
              </span>
            </button>
          )
        })}

      {/* ---------- 高低差量測點 ---------- */}
      {mode === 'threshold' &&
        stepHotspots.map((hotspot) => (
          <button
            key={hotspot.id}
            type="button"
            aria-label={hotspot.label}
            onClick={(e) => {
              e.stopPropagation()
              onSelectHotspot(
                hotspot.id === activeHotspotId ? null : hotspot.id,
              )
            }}
            className="absolute z-20 -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${hotspot.x}%`, top: `${hotspot.y}%` }}
          >
            <span
              className={`inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10px] font-medium text-white shadow-lg backdrop-blur-sm transition hover:scale-105 ${
                thresholdPass ? 'bg-signal-500/90' : 'bg-caution-500/90'
              }`}
            >
              <Ruler className="h-3 w-3" strokeWidth={2} />
              {hotspot.label}
            </span>
          </button>
        ))}

      {/* ---------- 高低差剖面卡 ---------- */}
      {mode === 'threshold' && (
        <div
          className={`pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-3xl border border-white/60 bg-white/75 px-4 py-3 shadow-lg backdrop-blur-xl ${
            compact ? 'w-40' : 'w-52'
          }`}
        >
          <div className="mb-1 text-[11px] font-light text-slate-600">
            {MAIN_STAGE.thresholdCardTitle}
          </div>
          <ThresholdProfile
            heightCm={photo.thresholdCm ?? 0}
            pass={thresholdPass}
          />
        </div>
      )}

      {/* ---------- 熱點數據卡 ---------- */}
      {activeHotspot && (
        <HotspotPopover
          hotspot={activeHotspot}
          index={activeIndex}
          onClose={() => onSelectHotspot(null)}
        />
      )}
    </div>
  )
}

function RouteEndpoint({
  x,
  y,
  label,
  icon,
  compact,
}: {
  x: number
  y: number
  label: string
  icon: ReactNode
  compact: boolean
}) {
  return (
    <div
      className="pointer-events-none absolute z-10 flex -translate-x-1/2 -translate-y-1/2 items-center gap-1.5"
      style={{ left: `${x}%`, top: `${y}%` }}
    >
      <span className="grid h-5 w-5 place-items-center rounded-full bg-signal-500 text-white ring-2 ring-white/80">
        {icon}
      </span>
      {!compact && (
        <span className="whitespace-nowrap rounded-full bg-slate-900/55 px-2 py-0.5 text-[10px] font-light text-white backdrop-blur-sm">
          {label}
        </span>
      )}
    </div>
  )
}

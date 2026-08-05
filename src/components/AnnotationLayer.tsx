import type { CSSProperties, ReactNode } from 'react'
import { Flag, MapPin, Ruler } from 'lucide-react'
import type { SpacePhoto } from '../data/hotels'
import type { ViewModeId } from '../constants/copy'
import { MAIN_STAGE } from '../constants/copy'
import { SOURCE_DISPLAY_STYLE, STATUS_DISPLAY } from '../constants/assessment'
import { measureFor } from '../lib/measure'
import {
  REVEAL_MS_VAR,
  REVEAL_STAGGER_MS,
  REVEAL_SWEEP_MS,
} from '../lib/reveal'
import HotspotPopover from './HotspotPopover'
import { ThresholdProfile } from './MicroDiagrams'

interface Props {
  photo: SpacePhoto
  mode: ViewModeId
  activeHotspotId: string | null
  onSelectHotspot: (id: string | null) => void
  /** 精簡版（浮動 Widget 側邊面板）縮小標註尺寸 */
  compact?: boolean
  /** 揭露光帶正在掃過。此期間標註點不顯示 —— 光帶「揭露」它們才有意義 */
  revealing?: boolean
  /**
   * 每完成一次揭露就遞增。作為標註點 key 的一部分，用來讓節點重新掛載並重播
   * 彈入動畫。為 0 時（尚未按過總覽）不套用彈入 —— 首次載入已經有照片的
   * 進場動畫，再疊一層會顯得吵。
   */
  revealKey?: number
}

/** 由 path d 字串取出起點與終點座標（資料皆為 0-100 座標空間） */
function pathEnds(
  d?: string,
): { start: [number, number]; end: [number, number] } | null {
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
  revealing = false,
  revealKey = 0,
}: Props) {
  const ends = pathEnds(photo.pathLine)
  const activeIndex = photo.hotspots.findIndex((h) => h.id === activeHotspotId)
  const activeHotspot = activeIndex >= 0 ? photo.hotspots[activeIndex] : null

  /*
    原本是 `const thresholdPass = (photo.thresholdCm ?? 0) <= 2` —— 門檻數字
    寫死在元件裡，且缺值時 `?? 0` 會判成「符合」。改為向資料層取已判好的結果。
    見 src/lib/measure.ts 的檔頭。
  */
  const threshold = measureFor(photo, 'threshold')
  const clearance = measureFor(photo, 'clearance')
  const thresholdPass = threshold?.status === 'pass'

  const stepHotspots = photo.hotspots.filter((h) =>
    h.metrics.some((m) => STEP_METRIC.test(m.name)),
  )

  return (
    <div
      className="absolute inset-0 overflow-hidden rounded-3xl"
      onClick={() => onSelectHotspot(null)}
    >
      {/*
        ---------- 揭露光帶 ----------
        由上緣掃到下緣。時間由 --reveal-ms 帶入，單一來源在 src/lib/reveal.ts；
        CSS 端有備援預設值，所以即使這裡漏設也不會變成 0s。

        aria-hidden：這是純裝飾的動態，它要傳達的資訊由光帶結束後的快訊播報。
        讓螢幕閱讀器讀到一個空的裝飾層只會製造噪音。
      */}
      {revealing && (
        <div
          className="reveal-band pointer-events-none z-30"
          aria-hidden="true"
          style={{ [REVEAL_MS_VAR]: `${REVEAL_SWEEP_MS}ms` } as CSSProperties}
        />
      )}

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

        {/* 高低差：地坪基準線。沒有高低差資料就不畫——圖形本身是一種宣稱 */}
        {mode === 'threshold' && threshold && (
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

      {/*
        ---------- 量測十字線標註 ----------
        原本直接印 `{photo.clearanceCm} cm`：那個純量沒有 source，缺值時會渲染成
        「主動線淨寬  cm」（單位前面沒有數字）。改為取 metric，缺值時整個標註
        不顯示，並在有數值時附上來源作為 title。
      */}
      {mode === 'route' && clearance?.valueText && (
        <div
          className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 translate-y-3"
          style={{ marginTop: compact ? 8 : 14 }}
        >
          <span
            className="inline-flex items-center gap-1.5 rounded-full bg-slate-900/55 px-2.5 py-1 text-[10px] font-medium tracking-wide text-white backdrop-blur-sm"
            title={`${SOURCE_DISPLAY_STYLE[clearance.source].label}｜${
              STATUS_DISPLAY[clearance.status].label
            }`}
          >
            <Ruler className="h-3 w-3" strokeWidth={2} />
            {MAIN_STAGE.crosshairCaption} {clearance.valueText}
          </span>
        </div>
      )}

      {/* ---------- 熱點 ---------- */}
      {(mode === 'hotspots' || mode === 'route') &&
        !revealing &&
        photo.hotspots.map((hotspot, index) => {
          const numbered = mode === 'hotspots'
          const isActive = hotspot.id === activeHotspotId
          return (
            <button
              /*
                key 帶上 revealKey：值一改，React 會卸載舊節點並掛載新的，
                彈入動畫因此重播。用 key 而不是另開一個狀態，是為了不必再管
                「動畫何時結束」——瀏覽器自己會處理。
              */
              key={`${hotspot.id}-${revealKey}`}
              type="button"
              aria-label={hotspot.label}
              onClick={(e) => {
                e.stopPropagation()
                onSelectHotspot(isActive ? null : hotspot.id)
              }}
              className={`absolute z-20 -translate-x-1/2 -translate-y-1/2 ${
                revealKey > 0 ? 'animate-dot-pop' : ''
              }`}
              style={{
                left: `${hotspot.x}%`,
                top: `${hotspot.y}%`,
                // 逐一浮現而非同時：同時出現看起來像重繪，逐一才讀得出數量
                animationDelay:
                  revealKey > 0 ? `${index * REVEAL_STAGGER_MS}ms` : undefined,
              }}
            >
              <span className="relative grid place-items-center">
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
      {mode === 'threshold' && threshold?.diagramCm !== undefined && (
        <div
          className={`pointer-events-none absolute bottom-4 left-1/2 -translate-x-1/2 rounded-3xl border border-white/60 bg-white/75 px-4 py-3 shadow-lg backdrop-blur-xl ${
            compact ? 'w-40' : 'w-52'
          }`}
        >
          <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-light text-slate-600">
            <span>{MAIN_STAGE.thresholdCardTitle}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 text-[9px] leading-3 ${
                SOURCE_DISPLAY_STYLE[threshold.source].badge
              }`}
            >
              {SOURCE_DISPLAY_STYLE[threshold.source].label}
            </span>
          </div>
          <ThresholdProfile
            heightCm={threshold.diagramCm}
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

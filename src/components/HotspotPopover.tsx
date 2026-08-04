import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { CheckCircle2, CircleDashed, TriangleAlert, X } from 'lucide-react'
import type { Hotspot } from '../data/hotels'
import { MAIN_STAGE } from '../constants/copy'
import type { AssessmentStatus } from '../constants/assessment'
import { SOURCE_DISPLAY_STYLE, STATUS_DISPLAY } from '../constants/assessment'
import Disclaimer from './Disclaimer'

/** 判定狀態的圖示編碼（三重編碼之一，不依賴色相） */
const STATUS_ICON: Record<AssessmentStatus, typeof CheckCircle2> = {
  pass: CheckCircle2,
  attention: TriangleAlert,
  pending_review: CircleDashed,
}

/** 卡片與熱點圓點之間的水平間距 */
const ANCHOR_GAP = 22
/** 卡片與容器邊緣的最小留白 */
const EDGE_MARGIN = 8

interface Placement {
  left: number
  top: number
  maxWidth: number
  maxHeight: number
}

/**
 * 依實際量測結果決定卡片位置。
 *
 * 原本用 `hotspot.x > 62` / `hotspot.y > 60` 這類硬編碼閾值判斷翻轉方向，
 * 有兩個問題：卡片高度是動態的（1–3 筆 metric 差約 52px），而容器尺寸是
 * 響應式的（同一個百分比座標在不同斷點對應完全不同的像素）。父層是
 * `overflow-hidden`，超出的部分會被靜默裁掉 —— 沒有滾動條也沒有提示。
 *
 * 這裡改成先量測卡片與容器的實際像素尺寸，優先往右下展開，放不下才翻轉，
 * 最後再夾限到容器範圍內。夾限是關鍵：即使卡片比容器還高，也只會貼齊邊緣
 * 而不會被裁掉內容。
 */
function computePlacement(
  card: HTMLElement,
  container: HTMLElement,
  xPercent: number,
  yPercent: number,
): Placement {
  const containerW = container.clientWidth
  const containerH = container.clientHeight
  const cardW = card.offsetWidth
  const cardH = card.offsetHeight

  const anchorX = (xPercent / 100) * containerW
  const anchorY = (yPercent / 100) * containerH

  // 水平：優先放右側，右側放不下才翻到左側
  const right = anchorX + ANCHOR_GAP
  const left = right + cardW <= containerW - EDGE_MARGIN
    ? right
    : anchorX - ANCHOR_GAP - cardW

  // 垂直：優先往下展開，下方放不下才改為往上
  const down = anchorY - 14
  const top = down + cardH <= containerH - EDGE_MARGIN
    ? down
    : anchorY + 14 - cardH

  // 夾限：保證兩軸都留在容器內。容器比卡片還小時退為貼齊左上角
  const maxLeft = Math.max(EDGE_MARGIN, containerW - cardW - EDGE_MARGIN)
  const maxTop = Math.max(EDGE_MARGIN, containerH - cardH - EDGE_MARGIN)

  return {
    left: Math.min(Math.max(left, EDGE_MARGIN), maxLeft),
    top: Math.min(Math.max(top, EDGE_MARGIN), maxTop),
    // 尺寸上限讓卡片在極小容器下改為內部捲動，而不是被父層裁掉。
    // 手機斷點（約 380x230）搭配 3 筆 metric 時卡片會高於容器可用高度，
    // 這時夾限只能貼齊邊緣、仍會少一截，必須靠捲動才不會遺失資訊。
    maxWidth: Math.max(0, containerW - EDGE_MARGIN * 2),
    maxHeight: Math.max(0, containerH - EDGE_MARGIN * 2),
  }
}

interface Props {
  hotspot: Hotspot
  index: number
  onClose: () => void
}

/** 熱點數據卡：點擊外部即關閉 */
export default function HotspotPopover({ hotspot, index, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null)
  const [placement, setPlacement] = useState<Placement | null>(null)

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

  /**
   * useLayoutEffect 而非 useEffect：它在瀏覽器繪製前執行，所以量測後設定的
   * 位置會在同一次繪製生效，不會出現卡片先閃在錯誤位置再跳走。
   * placement 為 null 時以 visibility:hidden 渲染 —— 仍佔版面因此量得到尺寸，
   * 但不會被看到。
   */
  useLayoutEffect(() => {
    const card = ref.current
    const container = card?.offsetParent
    if (!card || !(container instanceof HTMLElement)) return

    const update = () =>
      setPlacement(computePlacement(card, container, hotspot.x, hotspot.y))

    update()

    // 容器尺寸會隨斷點與視窗改變，卡片高度會隨 metric 數量改變
    const observer = new ResizeObserver(update)
    observer.observe(container)
    observer.observe(card)
    return () => observer.disconnect()
  }, [hotspot.x, hotspot.y, hotspot.metrics])

  return (
    <div
      ref={ref}
      role="dialog"
      aria-label={hotspot.label}
      className="absolute z-30 w-60 animate-fade-in"
      style={{
        left: placement ? `${placement.left}px` : `${hotspot.x}%`,
        top: placement ? `${placement.top}px` : `${hotspot.y}%`,
        maxWidth: placement?.maxWidth,
        maxHeight: placement?.maxHeight,
        visibility: placement ? undefined : 'hidden',
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div className="max-h-full overflow-y-auto overscroll-contain rounded-3xl border border-white/60 bg-white/75 p-4 shadow-xl shadow-black/25 backdrop-blur-xl">
        <div className="mb-3 flex items-start gap-2">
          <span className="mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-600 text-[11px] font-medium text-white">
            {index + 1}
          </span>
          <span className="text-[13px] font-medium leading-5 text-ink-900">
            {hotspot.label}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label={MAIN_STAGE.closeLabel}
            className="ml-auto -mr-1 -mt-1 rounded-full p-1 text-ink-600 transition hover:bg-white/70 hover:text-ink-800"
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
                className={`flex items-baseline justify-between gap-2 rounded-2xl px-3 py-2 ${sourceStyle.container}`}
                title={`${sourceStyle.hint}（${statusInfo.hint}）`}
              >
                {/*
                  名稱與來源標示同一行 —— 徽章原本獨立成行會讓每筆 metric
                  多約 26px，九成熱點有 2 筆 metric，卡片會高出約 52px 而被
                  父層的 overflow-hidden 裁掉。
                */}
                <div className="min-w-0">
                  <dt className="truncate text-[11px] font-light text-ink-600">
                    {metric.name}
                  </dt>
                  {/*
                    資料來源標示。企劃書 3.2.1 節要求顯示給顧客的數值必須
                    標明來源，不可省略 —— 所以無條件渲染。
                  */}
                  <span
                    className={`mt-0.5 inline-flex max-w-full truncate rounded-full px-1.5 text-[10px] font-light leading-[15px] ${sourceStyle.badge}`}
                  >
                    {sourceStyle.label}
                  </span>
                </div>

                <dd
                  className={`flex shrink-0 items-center gap-1.5 text-[15px] font-medium tabular-nums ${sourceStyle.value}`}
                >
                  {/* 沒有可信來源就沒有數值可顯示，不以推測值填充 */}
                  {metric.value ?? MAIN_STAGE.noDataValue}
                  <StatusIcon
                    className="h-3.5 w-3.5"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                </dd>

                <span className="sr-only">
                  {statusInfo.label}。{sourceStyle.hint}
                </span>
              </div>
            )
          })}
        </dl>

        {/*
         * 免責聲明放在數值下方，而不是頁尾。
         *
         * 頁尾在桌機版看不到（App.tsx 是 xl:h-screen，沒有捲動），而且揭露
         * 應該出現在**做出宣稱的地方** —— 這張卡就是顯示具體數值的地方，
         * 也是四個疊加風險裡最需要它的一處。
         */}
        <div className="mt-3">
          <Disclaimer compact />
        </div>
      </div>
    </div>
  )
}

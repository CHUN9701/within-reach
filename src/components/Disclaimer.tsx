import { useId, useState } from 'react'
import { ChevronDown, Info } from 'lucide-react'
import { DISCLAIMER } from '../constants/copy'

/**
 * 免責聲明。
 *
 * ## 為什麼要有這個元件
 *
 * `DISCLAIMER` 在 copy.ts 定義得很完整，但**沒有任何元件引用它**，所以它被
 * tree-shake 掉了 —— production bundle 完全不含免責聲明。線上因此同時存在
 * 四個疊加的問題：沒有免責聲明、顯示 `verified_by_legal` 全為 FALSE 的法規
 * 門檻值、可被搜尋引擎索引、以及若干過度宣稱的措辭。
 *
 * ## 為什麼不放頁尾
 *
 * `App.tsx` 是 `xl:h-screen`，桌機版沒有捲動，頁尾永遠看不到。免責聲明必須
 * 出現在**做出宣稱的地方** —— 數值旁邊。
 *
 * ## 視覺上刻意不做成「角落小灰字」
 *
 * 這是法規揭露，不是裝飾。刻意做得不顯眼在法律上等於沒揭露。所以：
 *   · 文字色用 ink-700（白底對比 10.21，遠高於 AA 的 4.5）而不是 ink-500
 *   · 有邊框與底色，是一個可辨識的區塊，不是飄在角落的一行字
 *   · 展開後的完整版用 ink-800，比 short 更深而不是更淡
 *
 * ## 字串一律來自 copy.ts
 *
 * 元件內不硬編碼任何面向顧客的字串（企劃書 4.2 節）。展開／收合的標籤與
 * 區塊名稱都取自 `DISCLAIMER`（`expandLabel` / `collapseLabel` / `ariaLabel`，
 * 由 W2 提供）。箭頭圖示 `aria-hidden`，開合狀態由 `aria-expanded` 傳達。
 *
 * ⚠️ short 文字**常駐可見**，不藏在展開之後。揭露如果要點一下才看得到，
 * 在法律上與沒有揭露的距離很近；可展開的只是完整版。
 */
export default function Disclaimer({
  /** 精簡版（浮動 Widget 側邊面板）縮小內距 */
  compact = false,
}: {
  compact?: boolean
}) {
  const [expanded, setExpanded] = useState(false)
  const longId = useId()

  return (
    <section
      aria-label={DISCLAIMER.ariaLabel}
      className={`rounded-2xl border border-ink-900/15 bg-white/55 ${
        compact ? 'px-2.5 py-2' : 'px-3 py-2.5'
      }`}
    >
      {/* short 常駐可見：這是揭露本身，不是展開後才出現的補充 */}
      <p className="flex items-start gap-1.5 text-[11px] font-normal leading-4 text-ink-700">
        <Info
          className="mt-px h-3.5 w-3.5 shrink-0 text-ink-600"
          strokeWidth={2}
          aria-hidden="true"
        />
        <span className="min-w-0 flex-1">{DISCLAIMER.short}</span>
      </p>

      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        aria-controls={longId}
        className="mt-1 flex items-center gap-0.5 rounded text-[11px] font-medium leading-4 text-brand-700 underline decoration-brand-700/40 underline-offset-2 hover:decoration-brand-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-700"
      >
        {expanded ? DISCLAIMER.collapseLabel : DISCLAIMER.expandLabel}
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 transition-transform ${
            expanded ? 'rotate-180' : ''
          }`}
          strokeWidth={2}
          aria-hidden="true"
        />
      </button>

      {/*
       * 收合時不渲染而非 `hidden`：`display: none` 的內容螢幕閱讀器讀不到，
       * 但留在 DOM 裡又會讓 Tab 順序與搜尋結果包含看不見的文字。
       * 由 aria-expanded 表達狀態、由條件渲染控制存在，兩者一致。
       */}
      {expanded && (
        <p
          id={longId}
          className="mt-2 border-t border-ink-900/10 pt-2 text-[11px] font-normal leading-5 text-ink-800"
        >
          {DISCLAIMER.long}
        </p>
      )}
    </section>
  )
}

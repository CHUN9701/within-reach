import { BRAND } from '../constants/copy'

/**
 * 頂部標題區。
 *
 * 版面：英文主標題 CLEARWAY 為視覺主體，中文副標題說明系統功能，
 * 右側留白供日後放使用者選單或語言切換。
 *
 * 文字用色一律取自 ink 色階而非 neutral。背景是流動的白↔藍漸層，
 * 而這個面板是半透明玻璃，底下顏色會隨動畫變化——用 neutral 灰在藍色相位
 * 下對比度會掉。ink-900 是唯一連深藍相位都通過 WCAG AA 的文字色。
 */
export default function AppHeader() {
  return (
    <header className="glass flex shrink-0 items-end justify-between gap-4 px-5 py-3.5 sm:px-7 sm:py-4">
      <div className="min-w-0">
        <h1 className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          {/*
            兩個字以不同字重排列，是常見的 wordmark 手法——同字級、同字距，
            靠字重製造層次，比純粹放大更有設計感。
            font-light 在此可行是因為字級夠大（≥24px）：WCAG 對大字的對比
            要求是 3:1，而 ink-900 於玻璃合成底色最差為 4.94，仍有餘裕。
          */}
          <span className="whitespace-nowrap text-2xl tracking-[0.16em] text-ink-900 sm:text-[27px]">
            <span className="font-extralight">WITHIN</span>
            <span className="font-medium"> REACH</span>
          </span>
          <span
            aria-hidden="true"
            className="hidden h-4 w-px shrink-0 bg-ink-900/25 sm:block"
          />
          {/* 中文副標題：解釋系統功能。小字所以用足夠深的 ink-800 */}
          <span className="hidden truncate text-[13px] font-normal text-ink-800 sm:block">
            {BRAND.nameZh}
          </span>
        </h1>

        {/* 手機版把副標題移到第二行，避免擠壓主標題 */}
        <p className="mt-1 truncate text-[12px] text-ink-800 sm:hidden">
          {BRAND.nameZh}
        </p>

        <p className="mt-1 hidden truncate text-[12px] text-ink-700 md:block">
          {BRAND.headerNote}
        </p>
      </div>

      {/*
        右側預留空間：日後可放使用者選單、語言切換、登入入口。
        目前為空，但保留 flex 位置讓標題不會被未來的元件推移。
      */}
      <div className="shrink-0" />
    </header>
  )
}

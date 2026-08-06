import { useEffect, useState } from 'react'

const QUERY = '(prefers-reduced-motion: reduce)'

/**
 * 系統的「減少動態」偏好。
 *
 * index.css 已經用 `@media (prefers-reduced-motion: reduce)` 把全站的 CSS 動畫
 * 收斂掉，但有兩件事 CSS 關不掉：
 *
 *   1. **不該渲染的圖層**。掃描光帶是一整層覆蓋在照片上的元素，把 animation
 *      設成 none 只會讓它停在第一個關鍵影格然後**留在畫面上**。要真正消失得由
 *      JS 決定不渲染。
 *   2. **跟著動畫走的時序**。一鍵總覽的統計 toast 原本排在掃描結束後才跳，
 *      動畫關掉時這個延遲就沒有意義了 —— 偏好減少動態的人要的是資訊直接出現，
 *      不是等一個看不到的動畫跑完。
 *
 * 訂閱 change 而非只讀一次：使用者可能在使用途中改系統設定（macOS 與 Windows
 * 都不需重開瀏覽器），只在 mount 時讀會讓畫面停在舊偏好。
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () => window.matchMedia?.(QUERY).matches ?? false,
  )

  useEffect(() => {
    const mql = window.matchMedia?.(QUERY)
    if (!mql) return

    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches)
    mql.addEventListener('change', onChange)
    return () => mql.removeEventListener('change', onChange)
  }, [])

  return reduced
}

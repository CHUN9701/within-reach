import { useEffect, useState } from 'react'

/** 模擬向飯店 PMS 取得即時房價的延遲（骨架屏 → 淡入） */
export function usePriceReady(key: string, delayMs = 1500): boolean {
  const [ready, setReady] = useState(false)

  useEffect(() => {
    setReady(false)
    const timer = window.setTimeout(() => setReady(true), delayMs)
    return () => window.clearTimeout(timer)
  }, [key, delayMs])

  return ready
}

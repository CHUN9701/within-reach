import { useCallback, useEffect, useState } from 'react'
import { AdminApiError } from '../api/admin'
import { ADMIN } from '../constants/copy'

type State<T> =
  | { status: 'loading'; data: null; error: null }
  | { status: 'ready'; data: T; error: null }
  | { status: 'error'; data: null; error: string }

/**
 * 後台頁面共用的載入狀態。
 *
 * 錯誤訊息依契約 0.1 分流：**404 不可說成「查無資料」**——後端刻意不區分
 * 「不存在」與「存在但你無權看」，因為回答「這間未同意公開的飯店存在」
 * 本身就是洩漏。所以 404 一律顯示「無法取得資料」。
 */
export function useAdminResource<T>(
  load: () => Promise<T>,
  deps: unknown[],
): State<T> & { reload: () => void } {
  const [state, setState] = useState<State<T>>({
    status: 'loading',
    data: null,
    error: null,
  })
  const [nonce, setNonce] = useState(0)

  const reload = useCallback(() => setNonce((n) => n + 1), [])

  useEffect(() => {
    let cancelled = false
    /*
      刻意不在 effect body 同步 setState 重置為 loading：
      1. 那會觸發連鎖渲染（react-hooks/set-state-in-effect）。
      2. 初始狀態本來就是 loading，首次載入不需要重置。
      3. reload 時保留舊資料到新資料回來為止，避免填完一筆就整頁閃一次
         「載入中」——清單有十幾列時那個閃爍很干擾。
    */
    load()
      .then((data) => {
        if (!cancelled) setState({ status: 'ready', data, error: null })
      })
      .catch((err: unknown) => {
        if (cancelled) return
        // 明確標註 string：ADMIN 是 as const，否則 message 會被推導成字面型別
        let message: string = ADMIN.errorGeneric
        if (err instanceof AdminApiError) {
          message = err.isUnavailable
            ? ADMIN.errorUnavailable
            : err.isAuthProblem
              ? ADMIN.errorAuth
              : err.message
        }
        setState({ status: 'error', data: null, error: message })
      })

    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, nonce])

  return { ...state, reload }
}

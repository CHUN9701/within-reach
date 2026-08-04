import { useCallback, useEffect, useState } from 'react'

/**
 * 極簡 hash 路由。
 *
 * 刻意不引入 react-router：
 * 1. 後台只有四個平坦頁面，沒有巢狀路由、沒有 loader、沒有 code splitting 需求。
 * 2. 加 router 要動 `package.json`，而 AGENT_DIVISION 把它列為衝突熱點
 *    （M 會加 devDeps），骨架階段不值得為此製造一次跨線協調。
 * 3. 用 hash 而非 history API，因為 Vercel 的靜態部署沒有設 SPA rewrite，
 *    直接開 `/admin` 會 404；`#/admin` 不會碰到伺服器路由。
 *
 * 日後需要巢狀路由或深連結時再換掉，換的時候只有本檔與 AdminApp 受影響。
 */

export const ADMIN_ROUTES = ['dashboard', 'pending', 'upload', 'consent'] as const
export type AdminRoute = (typeof ADMIN_ROUTES)[number]

const PREFIX = '#/admin'

function parse(hash: string): AdminRoute | null {
  if (!hash.startsWith(PREFIX)) return null
  const rest = hash.slice(PREFIX.length).replace(/^\//, '')
  if (rest === '') return 'dashboard'
  return (ADMIN_ROUTES as readonly string[]).includes(rest)
    ? (rest as AdminRoute)
    : 'dashboard'
}

/** 目前是否位於後台。回傳 null 代表不在後台，App 應渲染顧客端。 */
export function useAdminRoute(): {
  route: AdminRoute | null
  navigate: (to: AdminRoute) => void
  exit: () => void
} {
  const [route, setRoute] = useState<AdminRoute | null>(() =>
    parse(window.location.hash),
  )

  useEffect(() => {
    const onHashChange = () => setRoute(parse(window.location.hash))
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  const navigate = useCallback((to: AdminRoute) => {
    window.location.hash = `${PREFIX}/${to}`
  }, [])

  const exit = useCallback(() => {
    window.location.hash = ''
  }, [])

  return { route, navigate, exit }
}

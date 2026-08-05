import AdminShell from './AdminShell'
import DashboardPage from './pages/DashboardPage'
import PendingListPage from './pages/PendingListPage'
import PhotoUploadPage from './pages/PhotoUploadPage'
import ConsentPage from './pages/ConsentPage'
import type { AdminRoute } from './useAdminRoute'

interface Props {
  route: AdminRoute
  onNavigate: (to: AdminRoute) => void
  onExit: () => void
}

/**
 * 後台進入點。
 *
 * TODO 目前飯店以固定值代入。真正的來源是登入使用者的 `users.hotel_id`
 * ——RLS 已經保證飯店管理員只看得到自己的飯店（已在 Supabase 實測），
 * 所以接上 JWT 後這個常數會由 claims 推導，不需要讓使用者選。
 */
const CURRENT_HOTEL_ID = '11111111-1111-1111-1111-111111111111'

export default function AdminApp({ route, onNavigate, onExit }: Props) {
  return (
    <AdminShell route={route} onNavigate={onNavigate} onExit={onExit}>
      {route === 'dashboard' && <DashboardPage hotelId={CURRENT_HOTEL_ID} />}
      {route === 'pending' && <PendingListPage hotelId={CURRENT_HOTEL_ID} />}
      {route === 'upload' && <PhotoUploadPage hotelId={CURRENT_HOTEL_ID} />}
      {route === 'consent' && <ConsentPage hotelId={CURRENT_HOTEL_ID} />}
    </AdminShell>
  )
}

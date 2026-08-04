import { useCallback } from 'react'
import { ADMIN } from '../../constants/copy'
import { getSummary } from '../../api/admin'
import { useAdminResource } from '../useAdminResource'
import AdminState from '../AdminState'

interface Props {
  hotelId: string
}

/**
 * 儀表板：未確認數量與上次更新時間。
 *
 * ⚠️ `last_updated_at` 可能是 `null`（契約 3 節）。`assessments` 沒有
 * `created_at`，`updated_at` 也不會在 UPDATE 時自動更新，W1 會補欄位與
 * trigger。在那之前直接 `new Date(null)` 會得到 Invalid Date 並印在畫面上。
 * mock 刻意固定回 null，讓這條路徑在開發階段就一定會被走到。
 */
export default function DashboardPage({ hotelId }: Props) {
  const load = useCallback(() => getSummary(hotelId), [hotelId])
  const { status, data, error, reload } = useAdminResource(load, [hotelId])

  if (status !== 'ready') {
    return <AdminState status={status} error={error} onRetry={reload} />
  }

  const stats = [
    { label: ADMIN.dashboard.totalLabel, value: data.total },
    { label: ADMIN.dashboard.confirmedLabel, value: data.confirmed },
    { label: ADMIN.dashboard.pendingLabel, value: data.pending },
  ]

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-[16px] font-medium text-ink-900">
        {ADMIN.nav.dashboard}
      </h1>

      <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-3xl bg-white/70 px-4 py-3.5 ring-1 ring-white/60"
          >
            <dt className="text-[11px] font-light text-ink-600">{s.label}</dt>
            <dd className="mt-1 text-[24px] font-light tabular-nums text-ink-900">
              {s.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="rounded-3xl bg-white/70 px-4 py-3.5 ring-1 ring-white/60">
        <p className="text-[11px] font-light text-ink-600">
          {ADMIN.dashboard.lastUpdatedLabel}
        </p>
        <p className="mt-1 text-[14px] text-ink-900">
          {/* null 走這條分支，絕不可交給 new Date() */}
          {data.last_updated_at === null
            ? ADMIN.dashboard.lastUpdatedUnknown
            : new Date(data.last_updated_at).toLocaleString('zh-TW')}
        </p>
        {data.last_updated_at === null && (
          <p className="mt-1.5 text-[11px] font-light leading-5 text-ink-600">
            {ADMIN.dashboard.lastUpdatedNote}
          </p>
        )}
      </div>
    </div>
  )
}

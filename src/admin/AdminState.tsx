import { ADMIN } from '../constants/copy'

interface Props {
  status: 'loading' | 'error'
  error: string | null
  onRetry: () => void
}

/** 後台共用的載入／錯誤狀態。錯誤訊息已在 useAdminResource 依契約 0.1 分流。 */
export default function AdminState({ status, error, onRetry }: Props) {
  if (status === 'loading') {
    return (
      <p role="status" className="py-10 text-center text-[13px] text-ink-700">
        {ADMIN.loadingLabel}
      </p>
    )
  }

  return (
    <div role="alert" className="py-10 text-center">
      <p className="text-[14px] font-medium text-ink-900">{error}</p>
      <button
        type="button"
        onClick={onRetry}
        className="glass-button mt-4 px-5 py-2 text-[13px] font-semibold text-ink-900 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
      >
        {ADMIN.retryLabel}
      </button>
    </div>
  )
}

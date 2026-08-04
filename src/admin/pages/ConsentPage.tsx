import { useCallback, useState } from 'react'
import { ADMIN } from '../../constants/copy'
import { getConsent, patchConsent } from '../../api/admin'
import { useAdminResource } from '../useAdminResource'
import AdminState from '../AdminState'

interface Props {
  hotelId: string
}

/**
 * PDPA 同意流程。
 *
 * ⚠️ **不可預設勾選。** 這個開關直接決定飯店資料會不會對顧客公開
 * （`pdpa_consent = FALSE` 的飯店不會出現在任何顧客端端點）。預設勾選等同於
 * 代替飯店做了同意的意思表示，那不是 UI 便利性問題，是同意是否有效的問題。
 *
 * 因此初始值一律取自伺服器，載入失敗時**不預設為 true**。
 */
export default function ConsentPage({ hotelId }: Props) {
  const load = useCallback(() => getConsent(hotelId), [hotelId])
  const { status, data, error, reload } = useAdminResource(load, [hotelId])

  if (status !== 'ready') {
    return <AdminState status={status} error={error} onRetry={reload} />
  }

  return <ConsentForm hotelId={hotelId} initial={data} />
}

function ConsentForm({ hotelId, initial }: { hotelId: string; initial: boolean }) {
  const [checked, setChecked] = useState(initial)
  const [saving, setSaving] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  async function save() {
    setSaving(true)
    setMessage(null)
    try {
      const res = await patchConsent(hotelId, checked)
      setChecked(res.pdpa_consent)
      setMessage('已儲存')
    } catch {
      setMessage(ADMIN.errorGeneric)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="flex max-w-lg flex-col gap-5">
      <h1 className="text-[16px] font-medium text-ink-900">
        {ADMIN.consent.title}
      </h1>

      <p
        className="text-[13px] font-medium text-ink-900"
        role="status"
        aria-live="polite"
      >
        {checked ? ADMIN.consent.onLabel : ADMIN.consent.offLabel}
      </p>

      <label className="flex items-start gap-2.5 rounded-3xl bg-white/70 px-4 py-3.5 text-[13px] leading-6 text-ink-800 ring-1 ring-white/60">
        <input
          type="checkbox"
          checked={checked}
          disabled={saving}
          onChange={(e) => setChecked(e.target.checked)}
          className="mt-1 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        />
        <span>
          {ADMIN.consent.checkboxLabel}
          <span className="mt-1 block text-[11px] font-light leading-5 text-ink-600">
            {ADMIN.consent.description}
          </span>
        </span>
      </label>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={save}
          disabled={saving}
          className="glass-button px-5 py-2 text-[13px] font-semibold text-ink-900 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {ADMIN.consent.saveLabel}
        </button>
        {message && (
          <span role="status" className="text-[12px] text-ink-800">
            {message}
          </span>
        )}
      </div>
    </div>
  )
}

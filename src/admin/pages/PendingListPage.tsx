import { useCallback, useState } from 'react'
import { ADMIN } from '../../constants/copy'
import {
  getPending,
  patchAssessment,
  toNumber,
  type PendingItem,
} from '../../api/admin'
import { useAdminResource } from '../useAdminResource'
import AdminState from '../AdminState'

interface Props {
  hotelId: string
}

/**
 * 待填值清單 + 逐項填值。Phase 1 的核心動作。
 *
 * ⚠️ 前端**不送 `source`、不自算 `status`**（契約 3 節）。兩者都是後端保證的
 * 副作用：填值後 `source` 轉 `hotel_confirmed`、`status` 由數值對照門檻判定，
 * 並寫入 `audit_log`。前端自算會產生兩套判定邏輯，遲早分歧。
 */
export default function PendingListPage({ hotelId }: Props) {
  const load = useCallback(() => getPending(hotelId), [hotelId])
  const { status, data, error, reload } = useAdminResource(load, [hotelId])

  if (status !== 'ready') {
    return <AdminState status={status} error={error} onRetry={reload} />
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-[16px] font-medium text-ink-900">
          {ADMIN.pending.title}
        </h1>
        <p className="mt-1 text-[12px] font-light leading-6 text-ink-700">
          {ADMIN.pending.subtitle}
        </p>
      </div>

      {data.pending.length === 0 ? (
        <p className="py-8 text-center text-[13px] text-ink-700">
          {ADMIN.pending.emptyLabel}
        </p>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {data.pending.map((item) => (
            <PendingRow key={item.assessment_id} item={item} onSaved={reload} />
          ))}
        </ul>
      )}
    </div>
  )
}

function PendingRow({
  item,
  onSaved,
}: {
  item: PendingItem
  onSaved: () => void
}) {
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)

  const threshold = toNumber(item.regulation_threshold)
  const inputId = `value-${item.assessment_id}`

  async function save(next: number | null) {
    setSaving(true)
    setFailed(null)
    try {
      await patchAssessment(item.assessment_id, { confirmed_value: next })
      onSaved()
    } catch {
      setFailed(ADMIN.errorGeneric)
    } finally {
      setSaving(false)
    }
  }

  const parsed = toNumber(value)
  const canSave = !saving && value.trim() !== '' && parsed !== null

  return (
    <li className="rounded-3xl bg-white/70 px-4 py-3.5 ring-1 ring-white/60">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span className="text-[14px] font-medium text-ink-900">
          {item.feature_label}
        </span>
        <span className="text-[11px] font-light text-ink-600">
          {/* 參考門檻只陳述數值，不加「安全」「合格」等判定措辭 */}
          {ADMIN.pending.referenceLabel}
          {'：'}
          {threshold === null
            ? '—'
            : `${item.measurement_type === 'max' ? '≤' : '≥'} ${threshold}${item.unit}`}
        </span>
      </div>

      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <label htmlFor={inputId} className="text-[12px] font-light text-ink-700">
          {ADMIN.pending.valueLabel}
        </label>
        <input
          id={inputId}
          type="number"
          inputMode="decimal"
          step="0.1"
          value={value}
          disabled={saving}
          onChange={(e) => setValue(e.target.value)}
          className="w-28 rounded-2xl bg-white px-3 py-1.5 text-[13px] tabular-nums text-ink-900 ring-1 ring-ink-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600"
        />
        <span className="text-[12px] font-light text-ink-600">{item.unit}</span>

        <button
          type="button"
          disabled={!canSave}
          onClick={() => save(parsed)}
          className="glass-button px-4 py-1.5 text-[12px] font-semibold text-ink-900 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {saving ? ADMIN.pending.savingLabel : ADMIN.pending.saveLabel}
        </button>

        {item.confirmed_value !== null && (
          <button
            type="button"
            disabled={saving}
            onClick={() => save(null)}
            title={ADMIN.pending.clearHint}
            className="px-2 py-1.5 text-[12px] font-light text-ink-600 underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            {ADMIN.pending.clearLabel}
          </button>
        )}
      </div>

      {failed && (
        <p role="alert" className="mt-2 text-[12px] text-ink-900">
          {failed}
        </p>
      )}
    </li>
  )
}

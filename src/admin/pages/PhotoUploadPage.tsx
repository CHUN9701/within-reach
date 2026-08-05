import { useState } from 'react'
import { ADMIN } from '../../constants/copy'
import { uploadPhoto, type AdminSpaceType } from '../../api/admin'

interface Props {
  hotelId: string
}

/** 資料庫的英文 enum 與後台顯示用的中文對照 */
const SPACE_TYPES: { value: AdminSpaceType; label: string }[] = [
  { value: 'entrance', label: '玄關' },
  { value: 'corridor', label: '走道' },
  { value: 'bedroom', label: '臥室' },
  { value: 'bathroom', label: '浴室' },
  { value: 'ramp', label: '坡道' },
  { value: 'other', label: '其他' },
]

/**
 * 照片上傳。
 *
 * ⚠️ `has_reference_object` 必須在上傳時收集（企劃書 3.2.4 節）。
 *
 * 它是 `boolean | null` 三態而不是 `boolean`，**這是刻意的**：`false` 的意思是
 * 「使用者看過這題並回答沒有」，`null` 的意思是「還沒回答」。若用 boolean 並
 * 預設 false，兩者就分不出來，而且事後沒有任何方法補問——沒人記得三個月前
 * 那張照片裡有沒有可供比例校正的參考物。這是唯一一個「現在不問就永久遺失」
 * 的欄位，因此擋在送出前面。
 */
export default function PhotoUploadPage({ hotelId }: Props) {
  const [file, setFile] = useState<File | null>(null)
  const [spaceType, setSpaceType] = useState<AdminSpaceType>('entrance')
  const [hasReference, setHasReference] = useState<boolean | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [message, setMessage] = useState<string | null>(null)

  const missingReference = hasReference === null
  const canSubmit = file !== null && !missingReference && !submitting

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!file || hasReference === null) return
    setSubmitting(true)
    setMessage(null)
    try {
      await uploadPhoto({
        file,
        hotel_id: hotelId,
        space_type: spaceType,
        has_reference_object: hasReference,
      })
      setFile(null)
      setHasReference(null)
      setMessage('已上傳')
    } catch {
      setMessage(ADMIN.errorGeneric)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <form onSubmit={submit} className="flex max-w-lg flex-col gap-5">
      <h1 className="text-[16px] font-medium text-ink-900">
        {ADMIN.upload.title}
      </h1>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="photo-file" className="text-[12px] text-ink-800">
          {ADMIN.upload.fileLabel}
        </label>
        <input
          id="photo-file"
          type="file"
          accept="image/*"
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className="text-[13px] text-ink-800 file:mr-3 file:rounded-2xl file:border-0 file:bg-ink-900 file:px-4 file:py-1.5 file:text-[12px] file:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="space-type" className="text-[12px] text-ink-800">
          {ADMIN.upload.spaceTypeLabel}
        </label>
        <select
          id="space-type"
          value={spaceType}
          onChange={(e) => setSpaceType(e.target.value as AdminSpaceType)}
          className="w-40 rounded-2xl bg-white px-3 py-1.5 text-[13px] text-ink-900 ring-1 ring-ink-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand-600"
        >
          {SPACE_TYPES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>

      {/* ---------- 參考物：唯一「現在不問就永久遺失」的欄位 ---------- */}
      <fieldset className="flex flex-col gap-2 rounded-3xl border border-ink-200 px-4 py-3.5">
        <legend className="px-1 text-[12px] font-medium text-ink-900">
          {ADMIN.upload.referenceObjectLabel}
        </legend>
        <p className="text-[11px] font-light leading-5 text-ink-600">
          {ADMIN.upload.referenceObjectHint}
        </p>
        <div className="mt-1 flex gap-4">
          {[
            { v: true, label: ADMIN.upload.referenceObjectYes },
            { v: false, label: ADMIN.upload.referenceObjectNo },
          ].map(({ v, label }) => (
            <label key={String(v)} className="flex items-center gap-2 text-[13px] text-ink-800">
              <input
                type="radio"
                name="has-reference-object"
                /* 兩個 radio 都不預設 checked —— null 代表尚未回答 */
                checked={hasReference === v}
                onChange={() => setHasReference(v)}
                className="focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
              />
              {label}
            </label>
          ))}
        </div>
        {missingReference && (
          <p className="mt-1 text-[11px] font-light text-ink-700">
            {ADMIN.upload.referenceObjectRequired}
          </p>
        )}
      </fieldset>

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={!canSubmit}
          className="glass-button px-5 py-2 text-[13px] font-semibold text-ink-900 disabled:opacity-40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
        >
          {ADMIN.upload.submitLabel}
        </button>
        {message && (
          <span role="status" className="text-[12px] text-ink-800">
            {message}
          </span>
        )}
      </div>
    </form>
  )
}

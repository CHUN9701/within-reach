import { useCallback, useEffect, useMemo, useState } from 'react'
import { hotels as mockHotels } from '../data/hotels'
import type { Hotel, SpacePhoto } from '../data/hotels'
import type { A11yTag } from '../constants/copy'
import { ApiClientError, fetchHotel, fetchHotelList } from '../api/client'

/**
 * 資料來源由環境變數決定。
 *
 * 預設是 mock，理由不是偷懶：README 寫明這個 prototype 要供投資人與飯店
 * 業主展示，而展示不該依賴 API 與資料庫都在跑。設成 opt-in 之後，demo
 * 永遠打得開，開發時再開 API 模式。
 *
 * 開啟方式：在專案根目錄的 .env.local 加入
 *   VITE_USE_API=true
 *   VITE_API_BASE_URL=http://localhost:3001
 */
const USE_API = import.meta.env.VITE_USE_API === 'true'

export type DataStatus = 'loading' | 'ready' | 'error'

export interface CurrentHotelState {
  hotels: Hotel[]
  filteredHotels: Hotel[]
  /** API 模式下資料未就緒時為 null。元件不該在 null 時被渲染 */
  hotel: Hotel | null
  photo: SpacePhoto | null
  activeTags: A11yTag[]
  status: DataStatus
  error: string | null
  /** 資料來自 API 或 mock，供介面標示 */
  source: 'api' | 'mock'
  selectHotel: (hotelId: string) => void
  selectPhoto: (photoId: string) => void
  toggleTag: (tag: A11yTag) => void
  clearTags: () => void
  retry: () => void
}

/** 全站當前飯店／當前照片／標籤篩選的單一狀態來源 */
export function useCurrentHotel(): CurrentHotelState {
  const [hotels, setHotels] = useState<Hotel[]>(USE_API ? [] : mockHotels)
  const [hotelId, setHotelId] = useState<string | null>(
    USE_API ? null : mockHotels[0].id,
  )
  const [photoId, setPhotoId] = useState<string | null>(
    USE_API ? null : mockHotels[0].photos[0].id,
  )
  const [activeTags, setActiveTags] = useState<A11yTag[]>([])
  const [status, setStatus] = useState<DataStatus>(USE_API ? 'loading' : 'ready')
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  /* ---------------- API 模式：載入飯店清單 ---------------- */
  useEffect(() => {
    if (!USE_API) return
    let cancelled = false

    setStatus('loading')
    setError(null)

    fetchHotelList()
      .then(async (list) => {
        if (cancelled) return
        if (list.length === 0) {
          throw new ApiClientError(
            404,
            '資料庫沒有任何已同意公開的飯店。請確認 db/local/seed_dev.sql 已執行，且 hotels.pdpa_consent 為 true。',
          )
        }
        // 清單頁只需要基本資料，詳情另外抓——避免一次拉回所有飯店的所有熱點
        const detail = await fetchHotel(list[0].id)
        if (cancelled) return

        /*
         * 只把「當前那一間」換成完整詳情，其餘保留列表版本。
         *
         * 原本是 `{ ...detail, id, name, address, photos: [] }` —— 那個展開會
         * 把第一間的房價、評分、標籤、說明複製給其他每一間，畫面上看不出是
         * 假的（右欄會顯示錯誤的地區與 ★0.0）。而 `as Hotel` 讓 tsc 檢查不到。
         * 現在 fetchHotelList 已回傳只填真實欄位的 Hotel，直接用即可。
         */
        setHotels(list.map((h) => (h.id === detail.id ? detail : h)))
        setHotelId(detail.id)
        setPhotoId(detail.photos[0]?.id ?? null)
        setStatus('ready')
      })
      .catch((err: unknown) => {
        if (cancelled) return
        setError(
          err instanceof ApiClientError
            ? err.message
            : `載入失敗：${String(err)}`,
        )
        setStatus('error')
      })

    return () => {
      cancelled = true
    }
  }, [reloadKey])

  const hotel = useMemo(
    () => hotels.find((h) => h.id === hotelId) ?? hotels[0] ?? null,
    [hotels, hotelId],
  )

  const photo = useMemo(() => {
    if (!hotel) return null
    return hotel.photos.find((p) => p.id === photoId) ?? hotel.photos[0] ?? null
  }, [hotel, photoId])

  const filteredHotels = useMemo(() => {
    if (activeTags.length === 0) return hotels
    return hotels.filter((h) => activeTags.every((t) => h.tags.includes(t)))
  }, [hotels, activeTags])

  const selectHotel = useCallback(
    (nextId: string) => {
      const existing = hotels.find((h) => h.id === nextId)
      if (!existing) return

      setHotelId(nextId)

      // mock 模式資料已完整；API 模式下清單項目沒有照片，要補抓詳情
      if (!USE_API || existing.photos.length > 0) {
        setPhotoId(existing.photos[0]?.id ?? null)
        return
      }

      setStatus('loading')
      fetchHotel(nextId)
        .then((detail) => {
          setHotels((prev) => prev.map((h) => (h.id === nextId ? detail : h)))
          setPhotoId(detail.photos[0]?.id ?? null)
          setStatus('ready')
        })
        .catch((err: unknown) => {
          setError(
            err instanceof ApiClientError ? err.message : `載入失敗：${String(err)}`,
          )
          setStatus('error')
        })
    },
    [hotels],
  )

  const selectPhoto = useCallback((nextPhotoId: string) => {
    setPhotoId(nextPhotoId)
  }, [])

  const toggleTag = useCallback((tag: A11yTag) => {
    setActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    )
  }, [])

  const clearTags = useCallback(() => setActiveTags([]), [])

  const retry = useCallback(() => setReloadKey((k) => k + 1), [])

  return {
    hotels,
    filteredHotels,
    hotel,
    photo,
    activeTags,
    status,
    error,
    source: USE_API ? 'api' : 'mock',
    selectHotel,
    selectPhoto,
    toggleTag,
    clearTags,
    retry,
  }
}

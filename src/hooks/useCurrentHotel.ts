import { useCallback, useEffect, useMemo, useState } from 'react'
import { hotels as mockHotels } from '../data/hotels'
import type { Hotel, SpacePhoto } from '../data/hotels'
import type { A11yTag } from '../constants/copy'
import {
  ApiClientError,
  fetchHotel,
  fetchHotelList,
  projectToMapPoint,
} from '../api/client'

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

        setHotels(
          list.map((h) =>
            h.id === detail.id
              ? detail
              : ({
                  ...detail,
                  id: h.id,
                  name: h.name,
                  address: h.address,
                  photos: [],
                  /*
                   * ⚠️ 凡是「由這一間的資料推導出來」的欄位，都必須重算，
                   * 不能沿用展開進來的 detail 值。
                   *
                   * 這是物件展開最容易漏掉的一類 bug：型別完全正確、
                   * 編譯通過、值也存在，只是**全部是同一個值**。
                   * 實測時的症狀是「晴海行旅 台北中山」顯示為「南投縣」，
                   * 以及所有飯店在地圖上疊成同一個點。
                   */
                  region: h.address.slice(0, 3),
                  mapPoint: projectToMapPoint(h.lat, h.lng),
                } as Hotel),
          ),
        )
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
    /*
     * `tags` 為 undefined 代表「我們沒有這間飯店的標籤資料」，不是「它沒有這
     * 些特性」。因此篩選時不視為命中 —— 把未知說成符合，等於替飯店做出我們
     * 無法佐證的宣稱（憲章原則 V）。
     *
     * ⚠️ 已知的介面缺口：API 模式下所有飯店的 tags 都是 undefined（`hotels`
     * 表沒有這個欄位），所以一旦選了標籤，清單會變成 0 筆而畫面沒有任何解釋。
     * 正確的處理是顯示「目前沒有標籤資料可供篩選」而不是空清單，但那需要新增
     * 面向顧客的文案（copy.ts 是 W2 的領域）。已在 issue #36 第 5 節回報。
     */
    return hotels.filter((h) =>
      activeTags.every((t) => h.tags?.includes(t) ?? false),
    )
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

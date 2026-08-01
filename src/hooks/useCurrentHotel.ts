import { useCallback, useMemo, useState } from 'react'
import { hotels } from '../data/hotels'
import type { Hotel, SpacePhoto } from '../data/hotels'
import type { A11yTag } from '../constants/copy'

export interface CurrentHotelState {
  hotels: Hotel[]
  filteredHotels: Hotel[]
  hotel: Hotel
  photo: SpacePhoto
  activeTags: A11yTag[]
  selectHotel: (hotelId: string) => void
  selectPhoto: (photoId: string) => void
  toggleTag: (tag: A11yTag) => void
  clearTags: () => void
}

/** 全站當前飯店／當前照片／標籤篩選的單一狀態來源 */
export function useCurrentHotel(): CurrentHotelState {
  const [hotelId, setHotelId] = useState<string>(hotels[0].id)
  const [photoId, setPhotoId] = useState<string>(hotels[0].photos[0].id)
  const [activeTags, setActiveTags] = useState<A11yTag[]>([])

  const hotel = useMemo(
    () => hotels.find((h) => h.id === hotelId) ?? hotels[0],
    [hotelId],
  )

  const photo = useMemo(
    () => hotel.photos.find((p) => p.id === photoId) ?? hotel.photos[0],
    [hotel, photoId],
  )

  const filteredHotels = useMemo(() => {
    if (activeTags.length === 0) return hotels
    return hotels.filter((h) => activeTags.every((t) => h.tags.includes(t)))
  }, [activeTags])

  const selectHotel = useCallback((nextId: string) => {
    const next = hotels.find((h) => h.id === nextId)
    if (!next) return
    setHotelId(next.id)
    setPhotoId(next.photos[0].id) // 切換飯店時，主舞台回到第一張空間照片
  }, [])

  const selectPhoto = useCallback((nextPhotoId: string) => {
    setPhotoId(nextPhotoId)
  }, [])

  const toggleTag = useCallback((tag: A11yTag) => {
    setActiveTags((prev) =>
      prev.includes(tag) ? prev.filter((t) => t !== tag) : [...prev, tag],
    )
  }, [])

  const clearTags = useCallback(() => setActiveTags([]), [])

  return {
    hotels,
    filteredHotels,
    hotel,
    photo,
    activeTags,
    selectHotel,
    selectPhoto,
    toggleTag,
    clearTags,
  }
}

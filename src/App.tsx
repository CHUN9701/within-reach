import { useCallback, useState } from 'react'
import { STAY_OFFSET_DAYS } from './constants/copy'
import { useCurrentHotel } from './hooks/useCurrentHotel'
import { usePriceReady } from './hooks/usePriceReady'
import AmbientBackground from './components/AmbientBackground'
import AppHeader from './components/AppHeader'
import IconRail from './components/IconRail'
import PhotoFilmstrip from './components/PhotoFilmstrip'
import MainStage from './components/MainStage'
import HotelSidebar, { HotelStrip } from './components/HotelSidebar'
import FloatingWidget from './components/FloatingWidget'
import Toast from './components/Toast'

export default function App() {
  const {
    hotels,
    filteredHotels,
    hotel,
    photo,
    activeTags,
    selectHotel,
    selectPhoto,
    toggleTag,
    clearTags,
  } = useCurrentHotel()

  const priceReady = usePriceReady(hotel.id)
  const [toast, setToast] = useState<string | null>(null)
  const [stayOffset, setStayOffset] = useState(STAY_OFFSET_DAYS)

  const notify = useCallback((message: string) => setToast(message), [])
  const dismissToast = useCallback(() => setToast(null), [])

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <AmbientBackground />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1600px] flex-col gap-4 p-4 xl:h-screen">
        <AppHeader />

        <div className="flex min-h-0 flex-1 gap-4">
          <IconRail />

          <PhotoFilmstrip
            photos={hotel.photos}
            activePhotoId={photo.id}
            onSelect={selectPhoto}
          />

          <MainStage
            hotel={hotel}
            photo={photo}
            priceReady={priceReady}
            onNotify={notify}
            offsetDays={stayOffset}
            onSelectDate={setStayOffset}
            onSelectPhoto={selectPhoto}
          />

          <HotelSidebar
            hotels={hotels}
            filteredHotels={filteredHotels}
            activeHotelId={hotel.id}
            activeTags={activeTags}
            onSelectHotel={selectHotel}
            onToggleTag={toggleTag}
            onClearTags={clearTags}
          />
        </div>

        {/* 平板以下：右欄改為下方橫向滾動卡片列 */}
        <HotelStrip
          filteredHotels={filteredHotels}
          activeHotelId={hotel.id}
          activeTags={activeTags}
          onSelectHotel={selectHotel}
          onToggleTag={toggleTag}
          onClearTags={clearTags}
        />
      </div>

      <FloatingWidget
        hotel={hotel}
        photo={photo}
        priceReady={priceReady}
        onNotify={notify}
        offsetDays={stayOffset}
      />

      <Toast message={toast} onDismiss={dismissToast} />
    </div>
  )
}

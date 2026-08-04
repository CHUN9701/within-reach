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
    status,
    error,
    selectHotel,
    selectPhoto,
    toggleTag,
    clearTags,
    retry,
  } = useCurrentHotel()

  const priceReady = usePriceReady(hotel?.id ?? '')
  const [toast, setToast] = useState<string | null>(null)
  const [stayOffset, setStayOffset] = useState(STAY_OFFSET_DAYS)

  const notify = useCallback((message: string) => setToast(message), [])
  const dismissToast = useCallback(() => setToast(null), [])

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <AmbientBackground />

      <div className="relative z-10 mx-auto flex min-h-screen max-w-[1600px] flex-col gap-4 p-4 xl:h-screen">
        <AppHeader />

        {/*
          API 模式下資料未就緒時，不渲染主要內容——下游元件都假設 hotel 與
          photo 非 null。mock 模式下 status 一開始就是 ready，這兩段不會出現。
        */}
        {status !== 'ready' || !hotel || !photo ? (
          <div className="glass flex min-h-0 flex-1 items-center justify-center p-8">
            <div className="max-w-md text-center">
              {status === 'error' ? (
                <>
                  <p className="text-[15px] font-medium text-ink-900">
                    無法載入資料
                  </p>
                  {/* 錯誤訊息要具體，否則使用者無從判斷是 API 沒開還是資料有問題 */}
                  <p className="mt-2 text-[13px] leading-6 text-ink-700">
                    {error}
                  </p>
                  <button
                    type="button"
                    onClick={retry}
                    className="glass-button mt-5 px-6 py-2.5 text-[13px] font-semibold text-ink-900"
                  >
                    重新載入
                  </button>
                </>
              ) : (
                <p className="text-[14px] text-ink-700" role="status">
                  正在載入飯店資料…
                </p>
              )}
            </div>
          </div>
        ) : (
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
            /* 月曆右側的定位器。沒有座標的飯店不畫點（API 模式下若
               lat/lng 為 null 會是 undefined），active 標出目前選定那間 */
            mapPoints={hotels.flatMap((h) =>
              h.mapPoint
                ? [
                    {
                      id: h.id,
                      x: h.mapPoint.x,
                      y: h.mapPoint.y,
                      active: h.id === hotel.id,
                    },
                  ]
                : [],
            )}
            priceReady={priceReady}
            onNotify={notify}
            offsetDays={stayOffset}
            onSelectDate={setStayOffset}
            onSelectPhoto={selectPhoto}
          />

          <HotelSidebar
            filteredHotels={filteredHotels}
            activeHotelId={hotel.id}
            activeTags={activeTags}
            onSelectHotel={selectHotel}
            onToggleTag={toggleTag}
            onClearTags={clearTags}
          />
        </div>
        )}

        {/* 平板以下：右欄改為下方橫向滾動卡片列 */}
        {hotel && (
          <HotelStrip
            filteredHotels={filteredHotels}
            activeHotelId={hotel.id}
            activeTags={activeTags}
            onSelectHotel={selectHotel}
            onToggleTag={toggleTag}
            onClearTags={clearTags}
          />
        )}
      </div>

      {hotel && photo && (
        <FloatingWidget
          hotel={hotel}
          photo={photo}
          priceReady={priceReady}
          onNotify={notify}
          offsetDays={stayOffset}
        />
      )}

      <Toast message={toast} onDismiss={dismissToast} />
    </div>
  )
}

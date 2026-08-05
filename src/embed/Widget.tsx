import { useState } from 'react'
import type { SpacePhoto } from '../data/hotels'
import { VIEW_MODES, type ViewModeId, BRAND } from '../constants/copy'
import AnnotationLayer from '../components/AnnotationLayer'
import Disclaimer from '../components/Disclaimer'

interface Props {
  photo: SpacePhoto
  hotelName: string
  /** 資料是否為示意值。mock 來源必須為 true */
  demoData: boolean
}

/**
 * 嵌入飯店網站用的可及性資訊卡。
 *
 * 刻意**重用**主站的 AnnotationLayer 與 Disclaimer，不另寫一份。
 *
 * 理由不是省工：判定與來源分級的呈現邏輯如果存在兩份，兩份就會分歧，
 * 而分歧的那一份會出現在飯店官網上——那是我們最不希望它出錯的位置，
 * 也是我們最不容易發現它出錯的位置。M 在階段 1 才剛把三處各自寫死的
 * 判定收斂成單一來源，這裡不該立刻再開一個分身。
 *
 * 本元件只負責組裝：照片、標註層、檢視模式、品牌、免責聲明。
 */
export default function Widget({ photo, hotelName, demoData }: Props) {
  const [mode, setMode] = useState<ViewModeId>('hotspots')
  const [activeHotspotId, setActiveHotspotId] = useState<string | null>(null)

  return (
    <section
      className="flex flex-col gap-3 rounded-2xl bg-white/70 p-3 text-ink-900"
      aria-label={`${hotelName} 可及性空間資訊`}
    >
      {/*
        品牌 MUST 可見。
        這塊資訊出現在飯店自己的網站上，顧客預設會把畫面上的一切當成飯店的
        說法。少了來源標示，平台的參考資訊會被讀成飯店的自我認證——那正是
        憲章原則 I 要防的事，而在嵌入情境下風險比自家網站高。
      */}
      <header className="flex items-baseline justify-between gap-2">
        <p className="text-xs font-medium tracking-wide text-ink-700">
          {BRAND.nameEn ?? 'WITHIN REACH'}
        </p>
        <p className="text-xs text-ink-700">{photo.caption}</p>
      </header>

      {/*
        示意資料的標示。
        原則 V：沒有可信來源時 MUST 明確表態。mock 產生的數值看起來與實測值
        完全一樣，不標示的話，顧客會把示範資料當成這間飯店的真實量測結果——
        而使用者可能據此決定要不要訂房。
      */}
      {demoData && (
        <p
          role="note"
          className="rounded-lg border border-ink-900/15 bg-white/60 px-2.5 py-1.5 text-xs text-ink-800"
        >
          本區塊為示範資料，非實際量測結果，不可作為訂房決策依據。
        </p>
      )}

      <div className="flex flex-wrap gap-1.5">
        {VIEW_MODES.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setMode(item.id)}
            aria-pressed={mode === item.id}
            className={`rounded-full px-2.5 py-1 text-xs transition ${
              mode === item.id
                ? 'bg-ink-900 text-white'
                : 'border border-ink-900/20 text-ink-700'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <div className="relative overflow-hidden rounded-xl">
        <img
          src={photo.url}
          alt={photo.caption}
          className="block w-full"
          loading="lazy"
        />
        <AnnotationLayer
          photo={photo}
          mode={mode}
          activeHotspotId={activeHotspotId}
          onSelectHotspot={setActiveHotspotId}
          compact
        />
      </div>

      {/*
        ⚠️ 免責聲明 MUST 常駐可見，MUST NOT 移到展開之後或收合掉（FR-006）。
        Disclaimer 元件自身已保證 short 版常駐，這裡只要不把它藏起來。
      */}
      <Disclaimer compact />
    </section>
  )
}

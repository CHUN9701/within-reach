import { Check } from 'lucide-react'
import type { SpacePhoto } from '../data/hotels'
import { FILMSTRIP, withWidth } from '../constants/copy'

interface Props {
  photos: SpacePhoto[]
  activePhotoId: string
  onSelect: (photoId: string) => void
}

/**
 * 當前飯店的空間照片縮圖列。
 * 桌機為左側垂直捲動欄；平板以下由 App 改為中央照片下方的橫向列。
 */
export default function PhotoFilmstrip({
  photos,
  activePhotoId,
  onSelect,
}: Props) {
  return (
    <aside className="glass hidden w-[140px] shrink-0 flex-col px-3 py-4 lg:flex">
      <header className="mb-3 px-1">
        <h2 className="text-[13px] font-medium text-neutral-800">
          {FILMSTRIP.title}
        </h2>
        <p className="mt-0.5 text-[10px] font-light text-neutral-500">
          {FILMSTRIP.subtitle}
        </p>
      </header>

      <div className="scroll-slim -mr-1 flex min-h-0 flex-1 flex-col gap-2.5 overflow-y-auto pr-1">
        {photos.map((photo) => (
          <FilmstripThumb
            key={photo.id}
            photo={photo}
            active={photo.id === activePhotoId}
            onSelect={onSelect}
            className="w-full"
          />
        ))}
      </div>
    </aside>
  )
}

/** 單張縮圖，直向與橫向列共用 */
export function FilmstripThumb({
  photo,
  active,
  onSelect,
  className = '',
}: {
  photo: SpacePhoto
  active: boolean
  onSelect: (photoId: string) => void
  className?: string
}) {
  return (
    <button
      type="button"
      onClick={() => onSelect(photo.id)}
      aria-current={active}
      aria-label={`${photo.spaceType}｜${photo.caption}`}
      className={`group relative aspect-4/3 shrink-0 overflow-hidden rounded-2xl transition ${
        active
          ? 'ring-2 ring-brand-600 ring-offset-2 ring-offset-white/40'
          : 'ring-1 ring-white/60 hover:ring-2 hover:ring-white'
      } ${className}`}
    >
      <img
        src={withWidth(photo.url, 320)}
        alt=""
        loading="lazy"
        className={`photo-img h-full w-full object-cover transition duration-500 ${
          active ? '' : 'opacity-85 group-hover:opacity-100'
        }`}
      />
      <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 to-transparent px-2 pb-1.5 pt-4 text-left text-[10px] font-light text-white">
        {photo.spaceType}
      </span>
      {active && (
        <span
          className="absolute right-1.5 top-1.5 grid h-4.5 w-4.5 place-items-center rounded-full bg-white text-brand-700 shadow"
          title={FILMSTRIP.certifiedTip}
        >
          <Check className="h-3 w-3" strokeWidth={3} />
        </span>
      )}
    </button>
  )
}

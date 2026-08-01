import { useState } from 'react'
import { Accessibility, Home, Map, ScanEye, Search, Settings } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { BRAND, RAIL_ITEMS } from '../constants/copy'

const ICONS: Record<(typeof RAIL_ITEMS)[number]['id'], LucideIcon> = {
  home: Home,
  search: Search,
  map: Map,
  settings: Settings,
}

/** 左側極簡 icon rail */
export default function IconRail() {
  const [active, setActive] = useState<string>(RAIL_ITEMS[0].id)

  return (
    <nav className="glass hidden w-[68px] shrink-0 flex-col items-center gap-2 px-2 py-4 md:flex">
      {/* 品牌標記 */}
      <span
        className="relative mb-3 grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-600 text-white shadow-lg shadow-black/25"
        title={BRAND.name}
      >
        <ScanEye className="h-5 w-5" strokeWidth={1.5} />
        <Accessibility
          className="absolute -bottom-1 -right-1 h-4.5 w-4.5 rounded-full bg-white p-0.5 text-brand-600 ring-1 ring-black/10"
          strokeWidth={2.25}
        />
      </span>

      {RAIL_ITEMS.map((item) => {
        const Icon = ICONS[item.id]
        const isActive = active === item.id
        return (
          <button
            key={item.id}
            type="button"
            title={item.label}
            aria-label={item.label}
            aria-current={isActive}
            onClick={() => setActive(item.id)}
            className={`grid h-11 w-11 place-items-center rounded-2xl transition ${
              isActive
                ? 'bg-white/85 text-brand-700 shadow-md shadow-black/10'
                : 'text-neutral-500 hover:bg-white/55 hover:text-neutral-800'
            }`}
          >
            <Icon className="h-[18px] w-[18px]" strokeWidth={1.5} />
          </button>
        )
      })}
    </nav>
  )
}

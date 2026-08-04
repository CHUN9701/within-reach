import type { ReactNode } from 'react'
import { ADMIN, BRAND } from '../constants/copy'
import { IS_MOCK } from '../api/admin'
import { ADMIN_ROUTES, type AdminRoute } from './useAdminRoute'

interface Props {
  route: AdminRoute
  onNavigate: (to: AdminRoute) => void
  onExit: () => void
  children: ReactNode
}

/**
 * 後台外框：側欄導覽 + 內容區。
 *
 * 沿用顧客端的磨砂玻璃語彙（`glass` / `ink` 色階），但**不用流動背景**——
 * 後台是長時間停留的工作介面，持續動畫會干擾填值這種需要專注的操作，
 * 也對前庭覺敏感的使用者不友善。
 */
export default function AdminShell({ route, onNavigate, onExit, children }: Props) {
  return (
    <div className="min-h-screen bg-ink-50/40">
      <div className="mx-auto flex min-h-screen max-w-[1280px] flex-col gap-4 p-4 lg:flex-row">
        {/* ---------- 側欄 ---------- */}
        <nav
          aria-label={ADMIN.title}
          className="glass flex shrink-0 flex-col gap-4 p-4 lg:w-56"
        >
          <div className="flex flex-col gap-0.5">
            <span className="text-[11px] font-light tracking-wide text-ink-600">
              {BRAND.name}
            </span>
            <span className="text-[14px] font-medium text-ink-900">
              {ADMIN.title}
            </span>
          </div>

          <ul className="flex flex-row gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
            {ADMIN_ROUTES.map((r) => {
              const active = r === route
              return (
                <li key={r}>
                  <button
                    type="button"
                    onClick={() => onNavigate(r)}
                    aria-current={active ? 'page' : undefined}
                    className={[
                      'w-full whitespace-nowrap rounded-2xl px-3.5 py-2 text-left text-[13px] transition',
                      'focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600',
                      active
                        ? 'bg-ink-900 font-medium text-white'
                        : 'font-light text-ink-700 hover:bg-white/70',
                    ].join(' ')}
                  >
                    {ADMIN.nav[r]}
                  </button>
                </li>
              )
            })}
          </ul>

          <button
            type="button"
            onClick={onExit}
            className="mt-auto rounded-2xl px-3.5 py-2 text-left text-[12px] font-light text-ink-600 transition hover:bg-white/70 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-600"
          >
            ← 回到顧客端
          </button>
        </nav>

        {/* ---------- 內容 ---------- */}
        <main className="glass min-w-0 flex-1 p-5">
          {/*
            示範資料的標示不可省略。後台的填值動作看起來會成功，若不明講
            資料沒有真的寫入，飯店員工會以為已經填好了——這正是本專案已經
            發生過三次的「以為做完了」。
          */}
          {IS_MOCK && (
            <p
              role="status"
              className="mb-4 rounded-2xl border border-dashed border-ink-300 px-3.5 py-2.5 text-[12px] font-light leading-6 text-ink-700"
            >
              <span className="font-medium text-ink-900">{ADMIN.mockBadge}</span>
              {'　'}
              {ADMIN.mockNote}
            </p>
          )}
          {children}
        </main>
      </div>
    </div>
  )
}

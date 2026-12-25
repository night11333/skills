// 화면 틀: 왼쪽 메뉴(짙은 청록 바탕) + 위쪽 줄(아이디, 로그아웃) + 본문
import { LogOut, Menu, X } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AppMark } from '@/components/brand'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Loading, cn } from '@/components/ui'
import { countByMenu } from '@/domain/records'
import { useAuth, useMe } from '@/lib/auth'
import { config } from '@/lib/config'
import { useUnconfirmed } from '@/lib/data'
import { buildNav } from './nav'

const NAV = buildNav(config)

export function AppShell() {
  const me = useMe()
  const { signOut } = useAuth()
  const loc = useLocation()
  const [mobile, setMobile] = useState(false)
  // 메뉴 옆에 확인을 기다리는 기록의 수를 보여 준다.
  const waiting = countByMenu(useUnconfirmed().data ?? [])

  useEffect(() => setMobile(false), [loc.pathname])

  const sidebar = (
    <nav className="flex h-full flex-col bg-brand-900 text-brand-100" aria-label="주 메뉴">
      <div className="flex items-center gap-3 px-4 pt-5 pb-4">
        <AppMark className="h-8 w-8 text-white" />
        <p className="min-w-0 truncate text-[15px] leading-tight font-bold text-white">{config.title}</p>
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        {NAV.map((item) => {
          const Icon = item.icon
          const count = item.menuKey ? (waiting[item.menuKey] ?? 0) : 0
          return (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] transition-colors',
                  isActive ? 'bg-white/12 font-semibold text-white' : 'text-brand-200 hover:bg-white/5 hover:text-white',
                )
              }
            >
              <Icon className={cn('h-4 w-4 shrink-0 text-brand-300', item.later && 'opacity-60')} />
              <span className={cn('min-w-0 flex-1 truncate', item.later && 'opacity-70')}>{item.label}</span>
              {item.later && <span className="rounded-md bg-white/10 px-1.5 py-0.5 text-[11px] font-medium text-brand-200">나중에</span>}
              {count > 0 && (
                <span className="tabular rounded-full bg-amber-300 px-1.5 text-[11px] font-semibold text-amber-950" title="아직 확인하지 않은 기록">
                  {count}
                </span>
              )}
            </NavLink>
          )
        })}
      </div>
    </nav>
  )

  return (
    <div className="flex h-full">
      <aside className="no-print hidden w-60 shrink-0 lg:block">{sidebar}</aside>
      {mobile && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobile(false)} />
          <div className="absolute inset-y-0 left-0 w-64 max-w-[85vw]">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-14 shrink-0 items-center gap-2 border-b border-sand-200 bg-white px-3 sm:px-5">
          <button type="button" className="rounded-lg p-2 text-slate-600 hover:bg-sand-100 lg:hidden" onClick={() => setMobile((v) => !v)} aria-label="메뉴">
            {mobile ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 lg:invisible">{config.title}</p>
          <p className="mx-1 max-w-[40vw] truncate text-sm font-semibold text-slate-900">{me.loginId}</p>
          <button type="button" onClick={() => void signOut()} className="rounded-lg p-2 text-slate-600 hover:bg-sand-100" title="로그아웃" aria-label="로그아웃">
            <LogOut className="h-5 w-5" />
          </button>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto px-3 py-5 sm:px-6">
          <div className="mx-auto max-w-[1200px]">
            <ErrorBoundary key={loc.pathname}>
              <Suspense fallback={<Loading />}>
                <Outlet />
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>
    </div>
  )
}

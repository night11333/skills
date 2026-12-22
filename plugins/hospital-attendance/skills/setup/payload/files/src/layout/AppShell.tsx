// 화면 틀: 왼쪽 메뉴(짙은 청록 바탕) + 위쪽 줄(이름, 역할, 로그아웃) + 본문
import { ChevronDown, LogOut, Menu, X } from 'lucide-react'
import { Suspense, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { BrandMark, copyrightLine } from '@/components/brand'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { Loading, cn } from '@/components/ui'
import { ROLE_LABEL } from '@/domain/roles'
import { useAlerts } from '@/lib/alerts'
import { useAuth, useMe } from '@/lib/auth'
import { useSettings } from '@/lib/data'
import { visibleNav } from './nav'

function useOpenGroups(path: string, groups: { key: string; items: { to: string }[] }[]) {
  const [open, setOpen] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(localStorage.getItem('nav-open') ?? '{}')
    } catch {
      return {}
    }
  })
  useEffect(() => {
    const g = groups.find((x) => x.items.some((i) => i.to !== '/' && path.startsWith(i.to)))
    if (g && !open[g.key]) setOpen((o) => ({ ...o, [g.key]: true }))
    // 경로가 바뀔 때만 연다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path])
  useEffect(() => {
    try {
      localStorage.setItem('nav-open', JSON.stringify(open))
    } catch {
      // 저장하지 못해도 메뉴는 그대로 쓴다
    }
  }, [open])
  return [open, setOpen] as const
}

export function AppShell() {
  const me = useMe()
  const { signOut } = useAuth()
  const settings = useSettings()
  // 메뉴 '알림 모아 보기' 옆에 보여 줄 숫자: 처리할 일과 아직 보지 않은 소식
  const alertCount = useAlerts().count
  const loc = useLocation()
  const [mobile, setMobile] = useState(false)
  const groups = visibleNav(me)
  const [open, setOpen] = useOpenGroups(loc.pathname, groups)

  useEffect(() => setMobile(false), [loc.pathname])

  const sidebar = (
    <nav className="flex h-full flex-col bg-brand-900 text-brand-100" aria-label="주 메뉴">
      <div className="flex items-center gap-3 px-4 pt-5 pb-4">
        <BrandMark className="h-8 text-white" accent="var(--color-sand-300)" />
        <div className="min-w-0 leading-tight">
          <p className="truncate text-[15px] font-bold text-white">{settings.data?.hospital.name || '우리병원'}</p>
          <p className="text-[11px] tracking-wide text-brand-300">업무 자동화 시스템</p>
        </div>
      </div>
      <div className="flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
        {groups.map((g) => {
          const Icon = g.icon
          const flat = g.key === 'home' || g.items.length === 1
          const isOpen = flat || open[g.key]
          return (
            <div key={g.key}>
              {!flat && (
                <button
                  type="button"
                  onClick={() => setOpen((o) => ({ ...o, [g.key]: !o[g.key] }))}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-[13.5px] font-medium text-brand-100 hover:bg-white/5"
                  aria-expanded={!!isOpen}
                >
                  <Icon className="h-4 w-4 shrink-0 text-brand-300" />
                  <span className="flex-1 text-left">{g.label}</span>
                  <ChevronDown className={cn('h-3.5 w-3.5 text-brand-300 transition-transform', isOpen && 'rotate-180')} />
                </button>
              )}
              {isOpen && (
                <div className={cn(!flat && 'mb-1 ml-[18px] space-y-0.5 pl-2.5')}>
                  {g.items.map((i) => {
                    const ItemIcon = i.icon ?? Icon
                    return (
                      <NavLink
                        key={i.to}
                        to={i.to}
                        end={i.to === '/' || i.to === '/stock' || i.to === '/settings'}
                        className={({ isActive }) =>
                          cn(
                            'flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[13.5px] transition-colors',
                            isActive ? 'bg-white/12 font-semibold text-white' : 'text-brand-200 hover:bg-white/5 hover:text-white',
                          )
                        }
                      >
                        {flat && <ItemIcon className="h-4 w-4 shrink-0 text-brand-300" />}
                        <span className="flex-1">{g.key !== 'home' && g.items.length === 1 ? g.label : i.label}</span>
                        {i.to === '/alerts' && alertCount > 0 && (
                          <span className="tabular rounded-full bg-amber-400 px-1.5 text-[11px] font-bold text-slate-900" aria-label={`알림 ${alertCount}건`}>
                            {alertCount > 99 ? '99+' : alertCount}
                          </span>
                        )}
                      </NavLink>
                    )
                  })}
                </div>
              )}
            </div>
          )
        })}
      </div>
      <div className="border-t border-white/10 px-4 py-3 text-[11px] text-brand-300">{copyrightLine()}</div>
    </nav>
  )

  return (
    <div className="flex h-full">
      <aside className="no-print hidden w-60 shrink-0 lg:block">{sidebar}</aside>
      {mobile && (
        <div className="no-print fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setMobile(false)} />
          <div className="absolute inset-y-0 left-0 w-64">{sidebar}</div>
        </div>
      )}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="no-print flex h-14 shrink-0 items-center gap-2 border-b border-sand-200 bg-white px-3 sm:px-5">
          <button type="button" className="rounded-lg p-2 text-slate-600 hover:bg-sand-100 lg:hidden" onClick={() => setMobile((v) => !v)} aria-label="메뉴">
            {mobile ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex-1" />
          <div className="mx-1 text-right leading-tight">
            <p className="text-sm font-semibold text-slate-900">{me.name}</p>
            <p className="text-[11px] text-slate-500">{ROLE_LABEL[me.role]}</p>
          </div>
          <button type="button" onClick={() => void signOut()} className="rounded-lg p-2 text-slate-600 hover:bg-sand-100" title="로그아웃" aria-label="로그아웃">
            <LogOut className="h-5 w-5" />
          </button>
        </header>
        <main className="min-w-0 flex-1 overflow-y-auto px-3 py-5 sm:px-6">
          <div className="mx-auto max-w-[1440px]">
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

// 로그인 상태에 따라 화면을 고르고, 주소마다 화면을 잇는다.
// 로그인하지 않으면 로그인 화면만 보인다. 자료는 DB의 RLS가 한 번 더 막는다.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { AppLockup } from '@/components/brand'
import { NotFound } from '@/components/NotFound'
import { ConfirmProvider, Loading, Note, ToastProvider } from '@/components/ui'
import { LoginPage } from '@/features/auth/LoginPage'
import { AppShell } from '@/layout/AppShell'
import { AuthProvider, useAuth } from '@/lib/auth'
import { config } from '@/lib/config'
import { supabaseReady } from '@/lib/supabase'

const DashboardPage = lazy(() => import('@/features/home/DashboardPage'))
const MenuPage = lazy(() => import('@/features/records/MenuPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: true, staleTime: 15_000 } },
})

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">{children}</div>
    </div>
  )
}

/** 주소와 공개 키가 없을 때 넣는 방법을 알려 준다. */
function SetupNotice() {
  return (
    <Centered>
      <AppLockup title={config.title} className="mb-6" />
      <h1 className="text-lg font-bold text-slate-900">Supabase 연결이 아직 없어요</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">
        프로그램 폴더 맨 위의 <code className="rounded bg-sand-100 px-1">.env.local</code> 파일에 Supabase 주소와 공개 키를 넣은 뒤 화면을 껐다 켜 주세요. 넣는 값은 <code className="rounded bg-sand-100 px-1">.env.example</code> 파일에 적혀 있어요.
      </p>
      <Note tone="warn" className="mt-4">
        Secret key와 DB 비밀번호는 이 파일에 넣지 않아요.
      </Note>
    </Centered>
  )
}

function Screens() {
  const { state } = useAuth()

  // 로그아웃하면 읽어 둔 기록을 화면 기억에서 지운다.
  useEffect(() => {
    if (state.status === 'signedOut') queryClient.clear()
  }, [state.status])

  if (state.status === 'loading') {
    return (
      <Centered>
        <Loading />
      </Centered>
    )
  }
  if (state.status === 'signedOut') return <LoginPage />

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="m/:menuKey" element={<MenuPage />} />
        <Route path="settings" element={<SettingsPage />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

export default function App() {
  // 브라우저 탭의 이름도 설정 파일의 title 을 따른다.
  useEffect(() => {
    document.title = config.title
  }, [])

  if (!supabaseReady) return <SetupNotice />
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <ConfirmProvider>
          <BrowserRouter>
            <AuthProvider>
              <Screens />
            </AuthProvider>
          </BrowserRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}

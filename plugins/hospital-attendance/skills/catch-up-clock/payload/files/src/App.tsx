// 로그인 상태에 따라 화면을 고르고, 주소마다 화면을 잇는다.
// 주소를 직접 열어도 권한이 없으면 '권한이 없어요'를 보여 준다. 자료는 DB의 RLS가 한 번 더 막는다.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { BrandLockup } from '@/components/brand'
import { Button, ConfirmProvider, Loading, Note, ToastProvider } from '@/components/ui'
import { roleAtLeast, type Role } from '@/domain/roles'
import { LoginPage } from '@/features/auth/LoginPage'
import { AppShell } from '@/layout/AppShell'
import { AuthProvider, useAuth, useMe } from '@/lib/auth'
import { supabaseReady } from '@/lib/supabase'

const DashboardPage = lazy(() => import('@/features/home/DashboardPage'))
const MePage = lazy(() => import('@/features/home/MePage'))
const EmployeesPage = lazy(() => import('@/features/employees/EmployeesPage'))
const TodayPage = lazy(() => import('@/features/attendance/TodayPage'))
const RecordsPage = lazy(() => import('@/features/attendance/RecordsPage'))
const KioskPage = lazy(() => import('@/features/attendance/KioskPage'))
const LeavePage = lazy(() => import('@/features/leave/LeavePage'))
const SummaryPage = lazy(() => import('@/features/monthly/SummaryPage'))
const SchedulePage = lazy(() => import('@/features/schedule/SchedulePage'))
const AlertsPage = lazy(() => import('@/features/alerts/AlertsPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const UsersPage = lazy(() => import('@/features/settings/UsersPage'))
const PasswordPage = lazy(() => import('@/features/settings/PasswordPage'))

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 15_000 } },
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
      <BrandLockup className="mb-6" />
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

export function NoAccess() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <h1 className="text-lg font-semibold text-slate-900">권한이 없어요</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">이 화면은 지금 역할로는 볼 수 없어요. 필요하면 총괄실장에게 물어봐 주세요.</p>
    </div>
  )
}

function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <h1 className="text-lg font-semibold text-slate-900">찾는 화면이 없어요</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">주소를 다시 확인하거나 왼쪽 메뉴에서 골라 주세요.</p>
    </div>
  )
}

function Need({ min, children }: { min: Role; children: ReactNode }) {
  const me = useMe()
  return roleAtLeast(me.role, min) ? <>{children}</> : <NoAccess />
}

function Home() {
  const me = useMe()
  return roleAtLeast(me.role, 'manager') ? <DashboardPage /> : <Navigate to="/me" replace />
}

function Screens() {
  const { state, refresh, signOut } = useAuth()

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
  if (state.status === 'signedOut') return <LoginPage notice={state.notice} />
  if (state.status === 'error') {
    return (
      <Centered>
        <Note tone="error">{state.message}</Note>
        <div className="mt-4 flex gap-2">
          <Button variant="primary" onClick={() => void refresh()}>
            다시 불러오기
          </Button>
          <Button onClick={() => void signOut()}>로그아웃</Button>
        </div>
      </Centered>
    )
  }
  // 출퇴근 단말기 계정은 출퇴근 화면 하나만 쓴다. 어느 주소로 들어와도 그 화면이 나온다.
  if (state.me.role === 'kiosk') {
    return (
      <Suspense
        fallback={
          <Centered>
            <Loading />
          </Centered>
        }
      >
        <KioskPage />
      </Suspense>
    )
  }

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="me" element={<MePage />} />
        <Route
          path="hr/today"
          element={
            <Need min="manager">
              <TodayPage />
            </Need>
          }
        />
        <Route
          path="hr/summary"
          element={
            <Need min="manager">
              <SummaryPage />
            </Need>
          }
        />
        <Route path="hr/schedule" element={<SchedulePage />} />
        <Route path="hr/attendance" element={<RecordsPage />} />
        <Route path="hr/leave" element={<LeavePage />} />
        <Route path="alerts" element={<AlertsPage />} />
        <Route
          path="hr/employees"
          element={
            <Need min="manager">
              <EmployeesPage />
            </Need>
          }
        />
        <Route
          path="settings"
          element={
            <Need min="admin">
              <SettingsPage />
            </Need>
          }
        />
        <Route
          path="settings/users"
          element={
            <Need min="admin">
              <UsersPage />
            </Need>
          }
        />
        <Route path="settings/password" element={<PasswordPage />} />
        <Route path="login" element={<Navigate to="/" replace />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  )
}

export default function App() {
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

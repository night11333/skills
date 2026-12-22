// 로그인 상태에 따라 화면을 고르고, 주소마다 화면을 잇는다.
// 주소를 직접 열어도 권한이 없으면 '권한이 없어요'를 보여 준다. 자료는 DB의 RLS가 한 번 더 막는다.
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, useEffect, type ReactNode } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import { BrandLockup } from '@/components/brand'
import { Button, ConfirmProvider, Loading, Note, ToastProvider } from '@/components/ui'
import { roleAtLeast, type Role } from '@/domain/roles'
import { LoginPage } from '@/features/auth/LoginPage'
import { NeedStockWrite } from '@/features/stock/NeedStock'
import { AppShell } from '@/layout/AppShell'
import { AuthProvider, useAuth, useMe } from '@/lib/auth'
import { supabaseReady } from '@/lib/supabase'

const DashboardPage = lazy(() => import('@/features/home/DashboardPage'))
const MePage = lazy(() => import('@/features/home/MePage'))
const EmployeesPage = lazy(() => import('@/features/employees/EmployeesPage'))
const SettingsPage = lazy(() => import('@/features/settings/SettingsPage'))
const UsersPage = lazy(() => import('@/features/settings/UsersPage'))
const PasswordPage = lazy(() => import('@/features/settings/PasswordPage'))
const StockPage = lazy(() => import('@/features/stock/StockPage'))
const StockTxPage = lazy(() => import('@/features/stock/StockTxPage'))
const ReorderPage = lazy(() => import('@/features/stock/ReorderPage'))
const CountPage = lazy(() => import('@/features/stock/CountPage'))
const ItemsPage = lazy(() => import('@/features/stock/ItemsPage'))
const MaterialsPage = lazy(() => import('@/features/stock/MaterialsPage'))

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

/** 출퇴근 단말기 계정은 출퇴근 화면 하나만 쓴다. 그 화면은 ② 출퇴근에서 만든다. */
function KioskHold() {
  const { signOut } = useAuth()
  return (
    <Centered>
      <BrandLockup className="mb-6" />
      <h1 className="text-lg font-bold text-slate-900">출퇴근 단말기 계정이에요</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-600">출퇴근 화면은 아직 준비하고 있어요. 다른 메뉴는 이 계정으로 볼 수 없어요.</p>
      <Button className="mt-5" onClick={() => void signOut()}>
        로그아웃
      </Button>
    </Centered>
  )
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
  if (state.me.role === 'kiosk') return <KioskHold />

  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<Home />} />
        <Route path="me" element={<MePage />} />
        <Route
          path="hr/employees"
          element={
            <Need min="manager">
              <EmployeesPage />
            </Need>
          }
        />
        <Route path="stock" element={<StockPage />} />
        <Route path="stock/tx" element={<StockTxPage />} />
        <Route
          path="stock/reorder"
          element={
            <NeedStockWrite>
              <ReorderPage />
            </NeedStockWrite>
          }
        />
        <Route
          path="stock/count"
          element={
            <NeedStockWrite>
              <CountPage />
            </NeedStockWrite>
          }
        />
        <Route
          path="stock/items"
          element={
            <Need min="manager">
              <ItemsPage />
            </Need>
          }
        />
        <Route
          path="stock/materials"
          element={
            <Need min="manager">
              <MaterialsPage />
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

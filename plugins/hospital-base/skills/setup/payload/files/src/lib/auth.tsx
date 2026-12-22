// 로그인 상태. Supabase Auth의 로그인 정보에 계정 표(accounts)의 역할을 이어 붙인다.
import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toLoginEmail, toLoginId } from '@/domain/loginId'
import { roleAtLeast, type Role } from '@/domain/roles'
import { explain, supabase } from './supabase'
import type { AccountWithEmployee, Me } from './types'

type AuthState =
  | { status: 'loading' }
  | { status: 'signedOut'; notice?: string }
  | { status: 'error'; message: string }
  | { status: 'ready'; me: Me }

interface AuthValue {
  state: AuthState
  /** 아이디(또는 다른 프로그램에서 만든 계정의 이메일)와 비밀번호로 들어온다 */
  signIn: (loginId: string, password: string) => Promise<string | null>
  signOut: (notice?: string) => Promise<void>
  /** 계정이나 직원 정보를 고친 뒤 다시 읽는다 */
  refresh: () => Promise<void>
}

const AuthCtx = createContext<AuthValue | null>(null)

/** 들어오지 못하는 까닭을 알려 주는 말(my_status 함수의 답) */
const STATUS_NOTICE: Record<string, string> = {
  none: '이 계정은 아직 역할이 정해지지 않았어요. 총괄실장에게 계정을 확인해 달라고 해 주세요.',
  blocked: '로그인이 막힌 계정이에요. 총괄실장에게 물어봐 주세요.',
  left: '퇴사 처리된 계정이라 들어올 수 없어요.',
}

// 표를 이어 읽을 때 외래 키 이름을 적는다(개발 계획 2-6의 1번).
const ACCOUNT_SELECT =
  'user_id, employee_id, role, perms, active, email, display_name, created_at, updated_at, employee:employees!accounts_employee_id_fkey(id, name, dept, position, status, hire_date, leave_date)'

async function loadMe(session: Session): Promise<{ me: Me } | { notice: string } | { error: string }> {
  const status = await supabase.rpc('my_status')
  if (status.error) return { error: explain(status.error) }
  if (status.data !== 'ok') return { notice: STATUS_NOTICE[String(status.data)] ?? STATUS_NOTICE.none }

  const res = await supabase.from('accounts').select(ACCOUNT_SELECT).eq('user_id', session.user.id).maybeSingle()
  if (res.error) return { error: explain(res.error) }
  const account = res.data as unknown as AccountWithEmployee | null
  if (!account) return { notice: STATUS_NOTICE.none }

  return {
    me: {
      userId: account.user_id,
      email: session.user.email ?? account.email ?? '',
      role: account.role,
      perms: account.perms ?? [],
      employeeId: account.employee_id,
      name: account.employee?.name || account.display_name || toLoginId(session.user.email) || '이름 없음',
      employee: account.employee,
    },
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined)
  const [state, setState] = useState<AuthState>({ status: 'loading' })
  const [notice, setNotice] = useState<string | undefined>()

  // 1. 로그인 정보가 바뀌는 것을 듣는다. 이 안에서는 DB를 부르지 않는다(멈춤을 피하려고).
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const signOut = useCallback(async (why?: string) => {
    setNotice(why)
    await supabase.auth.signOut()
    setSession(null)
  }, [])

  const userId = session?.user.id
  const load = useCallback(async () => {
    if (session === undefined) return
    if (!session) {
      setState({ status: 'signedOut', notice })
      return
    }
    const result = await loadMe(session)
    if ('me' in result) setState({ status: 'ready', me: result.me })
    else if ('notice' in result) await signOut(result.notice)
    else setState({ status: 'error', message: result.error })
    // session 전체가 아니라 사용자만 본다(토큰을 새로 받을 때마다 다시 읽지 않게).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, session === undefined, notice, signOut])

  // 2. 로그인한 사람이 바뀌면 계정과 역할을 읽는다.
  useEffect(() => {
    void load()
  }, [load])

  // 3. 화면으로 돌아올 때 다시 확인한다(그사이 퇴사 처리나 로그인 막기가 있었는지).
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible') void load()
    }
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [load])

  const signIn = useCallback(async (loginId: string, password: string) => {
    setNotice(undefined)
    const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(loginId), password })
    return error ? explain(error) : null
  }, [])

  const value = useMemo<AuthValue>(() => ({ state, signIn, signOut, refresh: load }), [state, signIn, signOut, load])
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>
}

export function useAuth(): AuthValue {
  const v = useContext(AuthCtx)
  if (!v) throw new Error('AuthProvider 안에서만 쓸 수 있어요.')
  return v
}

/** 로그인한 사람. 로그인한 화면(AppShell 아래)에서만 쓴다. */
export function useMe(): Me {
  const { state } = useAuth()
  if (state.status !== 'ready') throw new Error('로그인한 뒤에만 쓸 수 있어요.')
  return state.me
}

export const useCan = (min: Role) => roleAtLeast(useMe().role, min)

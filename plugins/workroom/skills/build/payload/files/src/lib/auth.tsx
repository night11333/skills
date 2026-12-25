// 로그인 상태. 쓰는 사람이 한 명이라 Supabase Auth의 로그인 정보만 본다(역할이나 계정 표가 없다).
import type { Session } from '@supabase/supabase-js'
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { toLoginEmail, toLoginId } from '@/domain/loginId'
import { explain, supabase } from './supabase'
import type { Me } from './types'

type AuthState = { status: 'loading' } | { status: 'signedOut' } | { status: 'ready'; me: Me }

interface AuthValue {
  state: AuthState
  /** 아이디와 비밀번호로 들어온다. 실패하면 안내 글을 돌려준다. */
  signIn: (loginId: string, password: string) => Promise<string | null>
  signOut: () => Promise<void>
}

const AuthCtx = createContext<AuthValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  // undefined: 아직 확인하는 중, null: 로그인하지 않음
  const [session, setSession] = useState<Session | null | undefined>(undefined)

  // 로그인 정보가 바뀌는 것을 듣는다. 이 안에서는 DB를 부르지 않는다(멈춤을 피하려고).
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  const signIn = useCallback(async (loginId: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email: toLoginEmail(loginId), password })
    return error ? explain(error) : null
  }, [])

  const signOut = useCallback(async () => {
    await supabase.auth.signOut()
    setSession(null)
  }, [])

  // session 전체가 아니라 사용자만 본다(토큰을 새로 받을 때마다 화면을 다시 그리지 않게).
  const userId = session?.user.id
  const email = session?.user.email ?? ''
  const state = useMemo<AuthState>(() => {
    if (session === undefined) return { status: 'loading' }
    if (!userId) return { status: 'signedOut' }
    return { status: 'ready', me: { userId, email, loginId: toLoginId(email) } }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session === undefined, userId, email])

  const value = useMemo<AuthValue>(() => ({ state, signIn, signOut }), [state, signIn, signOut])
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

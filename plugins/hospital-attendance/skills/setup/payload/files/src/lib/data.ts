// 화면이 쓰는 자료 읽기·쓰기. 권한은 DB의 RLS가 막고, 여기서는 요청만 보낸다.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PermTag, Role } from '@/domain/roles'
import { mergeSettings, type Settings } from '@/domain/settings'
import { supabase } from './supabase'
import type { AccountWithEmployee, Employee } from './types'

// ---------- 직원 명부 ----------

export function useEmployees() {
  return useQuery({
    queryKey: ['employees'],
    queryFn: async () => {
      const { data, error } = await supabase.from('employees').select('*').order('hire_date', { ascending: true }).order('name')
      if (error) throw error
      return data as Employee[]
    },
  })
}

export type EmployeeInput = Pick<
  Employee,
  'name' | 'emp_no' | 'dept' | 'position' | 'job' | 'hire_date' | 'leave_date' | 'status' | 'work_days' | 'work_start' | 'work_end' | 'break_min' | 'clock_exempt' | 'memo'
>

export function useSaveEmployee() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, values }: { id?: string; values: Partial<EmployeeInput> }) => {
      const query = id ? supabase.from('employees').update(values).eq('id', id) : supabase.from('employees').insert(values)
      const { data, error } = await query.select('*').single()
      if (error) throw error
      return data as Employee
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['employees'] }),
  })
}

// ---------- 계정 ----------

// 표를 이어 읽을 때 외래 키 이름을 적는다(개발 계획 2-6의 1번).
const ACCOUNT_SELECT =
  'user_id, employee_id, role, perms, active, email, display_name, created_at, updated_at, employee:employees!accounts_employee_id_fkey(id, name, dept, position, status, hire_date, leave_date)'

export function useAccounts(enabled = true) {
  return useQuery({
    queryKey: ['accounts'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('accounts').select(ACCOUNT_SELECT).order('created_at')
      if (error) throw error
      return data as unknown as AccountWithEmployee[]
    },
  })
}

export function useUpdateAccount() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, values }: { userId: string; values: { role?: Role; perms?: PermTag[]; employee_id?: string | null } }) => {
      const { error } = await supabase.from('accounts').update(values).eq('user_id', userId)
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts'] }),
  })
}

type AdminUsersRequest =
  | { action: 'create'; email: string; password: string; role: Role; perms?: PermTag[]; employee_id?: string | null; display_name?: string | null }
  | { action: 'set_active'; user_id: string; active: boolean }
  | { action: 'reset_password'; user_id: string; password: string }

/** 계정 만들기·막기·비밀번호 초기화는 서버 함수(medipeople-admin-users)만 한다. */
export async function callAdminUsers(body: AdminUsersRequest): Promise<void> {
  const { data, error } = await supabase.functions.invoke('medipeople-admin-users', { body })
  if (error) {
    // 함수가 돌려준 안내 문구가 있으면 그대로 보여 준다.
    const res = (error as { context?: Response }).context
    let message = ''
    try {
      message = ((await res?.json()) as { error?: string } | undefined)?.error ?? ''
    } catch {
      message = ''
    }
    throw new Error(message || '서버 함수를 부르지 못했어요. 잠시 뒤에 다시 해 주세요.')
  }
  if ((data as { error?: string } | null)?.error) throw new Error((data as { error: string }).error)
}

export function useAdminUsers() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: callAdminUsers,
    onSuccess: () => qc.invalidateQueries({ queryKey: ['accounts'] }),
  })
}

// ---------- 병원 설정 ----------

export function useSettings() {
  return useQuery({
    queryKey: ['settings'],
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('hospital_settings').select('data').eq('id', 1).maybeSingle()
      if (error) throw error
      return mergeSettings(data?.data)
    },
  })
}

export function useSaveSettings() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (next: Settings) => {
      // 고친 줄이 돌아오지 않으면 권한이 없어 바뀌지 않은 것이다.
      const { data, error } = await supabase.from('hospital_settings').update({ data: next }).eq('id', 1).select('id')
      if (error) throw error
      if (!data?.length) throw new Error('권한이 없어요.')
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['settings'] }),
  })
}

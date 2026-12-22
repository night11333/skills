// ② 출퇴근 자료 읽기·쓰기. 표는 읽기만 하고, 쓰기는 모두 DB 함수(supabase/migrations/att_01_attendance.sql)를 부른다.
// 권한은 DB가 막는다. 여기서는 요청만 보낸다.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { Attendance, AttendanceCorrection, AttendanceRequest } from './types'

const ATTENDANCE = 'id, employee_id, work_date, clock_in, clock_out, source, note, absent_confirmed, created_at, updated_at'
// 표를 이어 읽을 때 외래 키 이름을 적는다(개발 계획 2-6의 1번).
const REQUEST =
  'id, employee_id, work_date, req_in, req_out, reason, status, decided_name, decided_at, decide_note, created_at, employee:employees!attendance_requests_employee_id_fkey(name, dept)'
const CORRECTION =
  'id, attendance_id, employee_id, work_date, kind, before_in, before_out, after_in, after_out, reason, request_id, actor_name, created_at, employee:employees!attendance_corrections_employee_id_fkey(name, dept)'

/** DB의 '08:52:00'을 '08:52'로 */
export const hhmm = (t: string | null | undefined) => (t ? t.slice(0, 5) : '')

/** 한 번에 1,000줄까지만 오므로 끝까지 나눠 읽는다. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw error
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

/** 기간 안의 출퇴근 기록. employeeId를 주면 그 직원 것만. */
export function useAttendance(from: string, to: string, employeeId?: string | null, opts: { enabled?: boolean; refetchMs?: number } = {}) {
  return useQuery({
    queryKey: ['attendance', from, to, employeeId ?? 'all'],
    enabled: opts.enabled ?? true,
    refetchInterval: opts.refetchMs,
    queryFn: () =>
      readAll<Attendance>((a, b) => {
        let q = supabase.from('attendance').select(ATTENDANCE).gte('work_date', from).lte('work_date', to)
        if (employeeId) q = q.eq('employee_id', employeeId)
        return q.order('work_date').order('id').range(a, b)
      }),
  })
}

/** 수정 요청: 기다리는 것은 모두, 처리한 것은 그 기간의 것만 */
export function useAttendanceRequests(from: string, to: string) {
  return useQuery({
    queryKey: ['attendance-requests', from, to],
    queryFn: () =>
      readAll<AttendanceRequest>((a, b) =>
        supabase
          .from('attendance_requests')
          .select(REQUEST)
          .or(`status.eq.신청,and(work_date.gte.${from},work_date.lte.${to})`)
          .order('created_at', { ascending: false })
          .range(a, b),
      ),
  })
}

/** 기다리는 수정 요청 수(대시보드와 메뉴 표시에 쓴다) */
export function useOpenRequestCount(enabled = true) {
  return useQuery({
    queryKey: ['attendance-requests', 'open-count'],
    enabled,
    queryFn: async () => {
      const { count, error } = await supabase.from('attendance_requests').select('id', { count: 'exact', head: true }).eq('status', '신청')
      if (error) throw error
      return count ?? 0
    },
  })
}

/** 정정 이력. employeeId와 date를 주면 그 직원의 그날 것만. */
export function useCorrections(from: string, to: string, employeeId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ['attendance-corrections', from, to, employeeId ?? 'all'],
    enabled,
    queryFn: () =>
      readAll<AttendanceCorrection>((a, b) => {
        let q = supabase.from('attendance_corrections').select(CORRECTION).gte('work_date', from).lte('work_date', to)
        if (employeeId) q = q.eq('employee_id', employeeId)
        return q.order('created_at', { ascending: false }).range(a, b)
      }),
  })
}

/** 내가 출퇴근 기록을 고칠 수 있는 직원(직원 번호 모음) */
export function useFixable(enabled = true) {
  return useQuery({
    queryKey: ['attendance-fixable'],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('attendance_fixable')
      if (error) throw error
      return new Set((data ?? []) as string[])
    },
  })
}

/** 출퇴근 PIN을 정한 직원(직원 번호 모음). PIN 값은 누구도 읽지 못한다. */
export function usePinHolders(enabled = true) {
  return useQuery({
    queryKey: ['pin-holders'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('pin_holders')
      if (error) throw error
      return new Set((data ?? []) as string[])
    },
  })
}

function useRefresh() {
  const qc = useQueryClient()
  return () =>
    Promise.all([
      qc.invalidateQueries({ queryKey: ['attendance'] }),
      qc.invalidateQueries({ queryKey: ['attendance-requests'] }),
      qc.invalidateQueries({ queryKey: ['attendance-corrections'] }),
    ])
}

export interface ClockResult {
  ok: boolean
  error?: string
  action?: 'in' | 'out'
  name?: string
  time?: string
  work_date?: string
}

/** 내 화면의 출근·퇴근 버튼 */
export function useClockSelf() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (action: 'in' | 'out') => {
      const { data, error } = await supabase.rpc('clock_self', { p_action: action })
      if (error) throw error
      return data as ClockResult
    },
    onSuccess: refresh,
  })
}

/** 단말기에서 사번과 PIN으로 찍는다. 틀리면 ok=false와 안내 문구가 온다. */
export async function kioskClock(empNo: string, pin: string, action: 'in' | 'out'): Promise<ClockResult> {
  const { data, error } = await supabase.rpc('kiosk_clock', { p_emp_no: empNo, p_pin: pin, p_action: action })
  if (error) throw error
  return data as ClockResult
}

export function useSetPin() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ employeeId, pin }: { employeeId: string; pin: string }) => {
      const { error } = await supabase.rpc('set_employee_pin', { p_employee: employeeId, p_pin: pin })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pin-holders'] }),
  })
}

/** 실장이 기록을 넣거나 고친다(사유 필수, 이력이 남는다) */
export function useSaveAttendance() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { employeeId: string; date: string; clockIn: string; clockOut: string; reason: string }) => {
      const { error } = await supabase.rpc('save_attendance', {
        p_employee: v.employeeId,
        p_date: v.date,
        p_in: v.clockIn || null,
        p_out: v.clockOut || null,
        p_reason: v.reason,
      })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 결근이 맞다고 확인하거나 그 확인을 푼다 */
export function useConfirmAbsence() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { employeeId: string; date: string; confirm: boolean; reason?: string }) => {
      const { error } = await supabase.rpc('confirm_absence', { p_employee: v.employeeId, p_date: v.date, p_confirm: v.confirm, p_reason: v.reason ?? null })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 내 기록을 고쳐 달라고 요청한다 */
export function useRequestFix() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { date: string; clockIn: string; clockOut: string; reason: string }) => {
      const { error } = await supabase.rpc('request_attendance_fix', { p_date: v.date, p_in: v.clockIn || null, p_out: v.clockOut || null, p_reason: v.reason })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useCancelRequest() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('cancel_attendance_request', { p_id: id })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 수정 요청을 승인하거나 반려한다 */
export function useDecideRequest() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { id: string; approve: boolean; note?: string }) => {
      const { error } = await supabase.rpc('decide_attendance_request', { p_id: v.id, p_approve: v.approve, p_note: v.note ?? null })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export interface ImportOutcome {
  inserted: number
  updated: number
  unchanged: number
  skipped: number
  skipped_rows: { employee_id: string; work_date: string; why: string }[]
}

/** 지문기 파일에서 읽어 묶은 줄을 넣는다 */
export function useImportAttendance() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (rows: { employee_id: string; work_date: string; clock_in: string; clock_out: string | null }[]) => {
      const { data, error } = await supabase.rpc('import_attendance', { p_rows: rows })
      if (error) throw error
      return data as ImportOutcome
    },
    onSuccess: refresh,
  })
}

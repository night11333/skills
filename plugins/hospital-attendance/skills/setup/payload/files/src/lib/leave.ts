// ③ 휴가·연차 자료 읽기·쓰기. 표는 읽기만 하고, 쓰기는 모두 DB 함수(supabase/migrations/att_03_leave.sql)를 부른다.
// 권한은 DB가 막는다. 여기서는 요청만 보낸다.
import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { PlanExtra } from '@/domain/attendance'
import { attendanceCheck, leaveBalance, priorPeriod, type LeaveBalance, type PriorAttendance } from '@/domain/leave'
import type { Settings } from '@/domain/settings'
import type { StaffShort } from '@/domain/staffing'
import { addMonths, monthRange, todayKST } from '@/domain/dates'
import { useSchedules } from './schedule'
import { supabase } from './supabase'
import type { Employee, EmployeeAbsence, LeaveGrant, LeaveRequest } from './types'

// 표를 이어 읽을 때 외래 키 이름을 적는다(개발 계획 2-6의 1번).
const REQUEST =
  'id, employee_id, leave_type, start_date, end_date, days, reason, status, proxy, entered_name, decided_name, decided_at, decide_note, proposed_start, proposed_end, staff_short, created_at, updated_at, employee:employees!leave_requests_employee_id_fkey(name, dept)'
const GRANT =
  'id, employee_id, grant_date, kind, days, reason, actor_name, created_at, canceled_at, canceled_name, cancel_note, employee:employees!leave_grants_employee_id_fkey(name, dept)'
const ABSENCE = 'id, employee_id, start_date, end_date, kind, memo, actor_name, created_at'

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

/** numeric 칸은 글자로 올 수 있어 숫자로 바꾼다. */
const withDays = <T extends { days: number }>(rows: T[]): T[] => rows.map((r) => ({ ...r, days: Number(r.days) }))

/** 휴가 신청. 직원은 자기 것만, 실장·팀장 이상은 모두 온다(DB가 가른다). employeeId를 주면 그 직원 것만. */
export function useLeaves(employeeId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ['leave', 'requests', employeeId ?? 'all'],
    enabled,
    queryFn: async () =>
      withDays(
        await readAll<LeaveRequest>((a, b) => {
          let q = supabase.from('leave_requests').select(REQUEST)
          if (employeeId) q = q.eq('employee_id', employeeId)
          return q.order('start_date', { ascending: false }).order('id').range(a, b)
        }),
      ),
  })
}

/** 연차 조정·대체휴무. 취소한 줄도 함께 온다(화면이 흐리게 보여 준다). */
export function useLeaveGrants(employeeId?: string | null, enabled = true) {
  return useQuery({
    queryKey: ['leave', 'grants', employeeId ?? 'all'],
    enabled,
    queryFn: async () =>
      withDays(
        await readAll<LeaveGrant>((a, b) => {
          let q = supabase.from('leave_grants').select(GRANT)
          if (employeeId) q = q.eq('employee_id', employeeId)
          return q.order('grant_date', { ascending: false }).order('id').range(a, b)
        }),
      ),
  })
}

/** 휴직 기간(뺀 줄은 오지 않는다) */
export function useAbsences(enabled = true) {
  return useQuery({
    queryKey: ['leave', 'absences'],
    enabled,
    queryFn: () =>
      readAll<EmployeeAbsence>((a, b) => supabase.from('employee_absences').select(ABSENCE).is('removed_at', null).order('start_date').order('id').range(a, b)),
  })
}

/** 내가 휴가를 승인·반려할 수 있는 직원(직원 번호 모음) */
export function useLeaveDecidable(enabled = true) {
  return useQuery({
    queryKey: ['leave', 'decidable'],
    enabled,
    staleTime: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('leave_decidable')
      if (error) throw error
      return new Set((data ?? []) as string[])
    },
  })
}

/** 실장이 '결근'으로 확인한 날(고르는 규칙 '출근율 80% 확인'을 켰을 때만 읽는다) */
export function useConfirmedAbsentDays(from: string, enabled: boolean) {
  return useQuery({
    queryKey: ['attendance', 'absent-confirmed', from],
    enabled,
    queryFn: () =>
      readAll<{ employee_id: string; work_date: string }>((a, b) =>
        supabase.from('attendance').select('employee_id, work_date').eq('absent_confirmed', true).gte('work_date', from).order('work_date').order('id').range(a, b),
      ),
  })
}

/**
 * 출퇴근 판정에 넘길 자료: 직원마다 승인된 휴가, 휴직 기간, 근무표(근태관리 스킬의 근무표).
 * 출퇴근 화면(②)이 이것을 받아 planDay에 넘긴다. 그래서 승인된 휴가인 날은 결근으로 세지 않고, 근무표가 정한 날은 근무표의 시각으로 판정한다.
 * range를 넘기지 않으면 지난달 첫날부터 다음 달 끝날까지의 근무표를 읽는다. 다른 달을 보는 화면은 그 기간을 넘긴다.
 */
export function usePlanExtras(enabled = true, range?: { from: string; to: string }) {
  const leaves = useLeaves(null, enabled)
  const absences = useAbsences(enabled)
  const month = todayKST().slice(0, 7)
  const from = range?.from ?? monthRange(addMonths(month, -1)).from
  const to = range?.to ?? monthRange(addMonths(month, 1)).to
  const shifts = useSchedules(from, to, enabled)
  const extraOf = useMemo(() => {
    const map = new Map<string, Required<PlanExtra>>()
    const slot = (id: string) => {
      let v = map.get(id)
      if (!v) map.set(id, (v = { leaves: [], absences: [], shifts: [] }))
      return v
    }
    for (const l of leaves.data ?? []) if (l.status === '승인') slot(l.employee_id).leaves.push(l)
    for (const a of absences.data ?? []) slot(a.employee_id).absences.push(a)
    for (const c of shifts.data ?? []) slot(c.employee_id).shifts.push(c)
    return (employeeId: string): PlanExtra | undefined => map.get(employeeId)
  }, [leaves.data, absences.data, shifts.data])
  return { extraOf, leaves, absences, shifts, isLoading: leaves.isLoading || absences.isLoading || shifts.isLoading, error: leaves.error ?? absences.error ?? shifts.error }
}

/** 직원마다 남은 연차를 계산한다. 계산은 src/domain/leave.ts가 하고, 여기서는 자료를 모아 넘긴다. */
export function useLeaveBalances(employees: Employee[] | undefined, settings: Settings | undefined, asOf: string, enabled = true) {
  const leaves = useLeaves(null, enabled)
  const grants = useLeaveGrants(null, enabled)
  const absences = useAbsences(enabled)
  const rateOn = Boolean(settings?.leave.opt_attendance_rate)
  const absentFrom = `${Number(asOf.slice(0, 4)) - 2}-01-01`
  const absent = useConfirmedAbsentDays(absentFrom, enabled && rateOn)

  const data = useMemo(() => {
    if (!employees || !settings || !leaves.data || !grants.data || !absences.data) return undefined
    if (rateOn && !absent.data) return undefined
    const rules = settings.leave
    const out = new Map<string, LeaveBalance & { prior: (PriorAttendance & { workDays: number; absent: number; from: string; to: string }) | null }>()
    for (const e of employees) {
      const mine = leaves.data.filter((l) => l.employee_id === e.id)
      const myGrants = grants.data.filter((g) => g.employee_id === e.id && !g.canceled_at)
      let prior: (PriorAttendance & { workDays: number; absent: number; from: string; to: string }) | null = null
      if (rateOn) {
        const at = rules.opt_exact_year && e.leave_date && e.leave_date < asOf ? e.leave_date : asOf
        const p = priorPeriod(e, at, rules.basis)
        if (p) {
          const days = (absent.data ?? []).filter((d) => d.employee_id === e.id).map((d) => d.work_date)
          const myAbsences = absences.data.filter((a) => a.employee_id === e.id)
          prior = { ...attendanceCheck(e, p.from, p.to, days, settings, myAbsences), ...p }
        }
      }
      out.set(e.id, { ...leaveBalance(e, asOf, rules.basis, mine, myGrants, { exactYear: rules.opt_exact_year, prior, manual: rules.accrual === 'manual' }), prior })
    }
    return out
  }, [employees, settings, leaves.data, grants.data, absences.data, absent.data, rateOn, asOf])

  return { data, leaves, grants, absences, isLoading: leaves.isLoading || grants.isLoading || absences.isLoading || (rateOn && absent.isLoading), error: leaves.error ?? grants.error ?? absences.error ?? absent.error }
}

function useRefresh() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['leave'] })
}

/** 휴가를 신청한다. employeeId를 주면 그 직원 대신 넣는다(승인할 수 있는 사람만, 바로 승인된다). */
export function useLeaveRequest() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { type: string; start: string; end: string; reason: string; employeeId?: string | null; staffAck?: boolean }) => {
      const { error } = await supabase.rpc('leave_request', {
        p_type: v.type,
        p_start: v.start,
        p_end: v.end,
        p_reason: v.reason || null,
        p_employee: v.employeeId ?? null,
        p_staff_ack: v.staffAck ?? false,
      })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 휴가를 취소한다. 승인된 휴가를 승인한 사람이 취소할 때는 까닭을 적는다. */
export function useLeaveCancel() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { id: string; note?: string }) => {
      const { error } = await supabase.rpc('leave_cancel', { p_id: v.id, p_note: v.note ?? null })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 휴가 신청을 승인하거나 반려한다 */
export function useLeaveDecide() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { id: string; approve: boolean; note?: string; staffAck?: boolean }) => {
      const { error } = await supabase.rpc('leave_decide', { p_id: v.id, p_approve: v.approve, p_note: v.note ?? null, p_staff_ack: v.staffAck ?? false })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 반려하는 대신 다른 날을 제안한다(병원 설정에서 켠 병원만) */
export function useLeavePropose() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { id: string; start: string; end: string; note: string; staffAck?: boolean }) => {
      const { error } = await supabase.rpc('leave_propose', { p_id: v.id, p_start: v.start, p_end: v.end, p_note: v.note, p_staff_ack: v.staffAck ?? false })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/**
 * 근태관리 스킬: 휴가로 필수 인원보다 적어지는 날(DB 함수 leave_staff_check). 이름 없이 날짜, 부서, 인원만 온다.
 * 신청하는 직원은 자기 휴가를, 승인하는 사람은 그 직원의 휴가를 본다. id를 주면 그 신청을 빼고 센다.
 */
export function useStaffCheck(v: { type: string; start: string; end: string; employeeId?: string | null; id?: string | null } | null) {
  return useQuery({
    queryKey: ['leave', 'staff-check', v],
    enabled: Boolean(v && v.start && v.end && v.start <= v.end),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('leave_staff_check', {
        p_type: v!.type,
        p_start: v!.start,
        p_end: v!.end,
        p_employee: v!.employeeId ?? null,
        p_id: v!.id ?? null,
      })
      if (error) throw error
      return ((data ?? []) as StaffShort[]).map((s) => ({ ...s, need: Number(s.need), have: Number(s.have) }))
    },
  })
}

/** DB가 '필수 인원보다 적어지는 날이 있어요'라고 돌려보냈는가(병원 설정이 '한 번 더 묻고 승인'일 때). 확인받고 staffAck를 켜서 다시 보낸다. */
export function isStaffShortError(e: unknown): boolean {
  return (e as { hint?: string } | null)?.hint === 'staff_short'
}

/** 날짜를 바꾸자는 제안에 답한다 */
export function useLeaveAnswer() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { id: string; accept: boolean }) => {
      const { error } = await supabase.rpc('leave_answer', { p_id: v.id, p_accept: v.accept })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 연차 조정이나 대체휴무를 한 줄 적는다 */
export function useGrantAdd() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { employeeId: string; date: string; kind: string; days: number; reason: string }) => {
      const { error } = await supabase.rpc('leave_grant_add', { p_employee: v.employeeId, p_date: v.date, p_kind: v.kind, p_days: v.days, p_reason: v.reason })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useGrantCancel() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { id: string; note: string }) => {
      const { error } = await supabase.rpc('leave_grant_cancel', { p_id: v.id, p_note: v.note })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 휴직 기간을 넣거나 고친다 */
export function useAbsenceSave() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (v: { id?: string | null; employeeId: string; start: string; end: string | null; kind?: string; memo?: string }) => {
      const { error } = await supabase.rpc('absence_save', { p_id: v.id ?? null, p_employee: v.employeeId, p_start: v.start, p_end: v.end || null, p_kind: v.kind || null, p_memo: v.memo || null })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useAbsenceRemove() {
  const refresh = useRefresh()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('absence_remove', { p_id: id })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

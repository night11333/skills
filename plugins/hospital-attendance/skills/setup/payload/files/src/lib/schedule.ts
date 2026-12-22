// 근무표 자료 읽기·쓰기(근태관리 스킬, 완성본 ④에서 근무표만 뗌). 표는 읽기만 하고, 쓰기는 DB 함수(supabase/migrations/att_06_schedule.sql)를 부른다.
// 권한은 DB가 막는다. 여기서는 요청만 보낸다.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from './supabase'
import type { ScheduleMonth, ScheduleRow } from './types'

const CELL = 'id, employee_id, work_date, shift_code, off, start_time, end_time, break_min, memo, updated_name, updated_at'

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

/**
 * 기간 안의 근무표 칸. 근무 종류가 적힌 칸만 온다(비운 칸은 직원의 기본 근무로 본다).
 * 직원은 공개한 달의 칸과, 자기 칸 가운데 오늘까지의 날만 받는다(DB가 가른다).
 */
export function useSchedules(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['schedule', 'cells', from, to],
    enabled,
    queryFn: () =>
      readAll<ScheduleRow>((a, b) =>
        supabase.from('schedules').select(CELL).not('shift_code', 'is', null).gte('work_date', from).lte('work_date', to).order('work_date').order('id').range(a, b),
      ),
  })
}

/** 근무표를 공개한 달 */
export function useScheduleMonths(enabled = true) {
  return useQuery({
    queryKey: ['schedule', 'months'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('schedule_months').select('month, published, published_at, published_name')
      if (error) throw error
      return (data ?? []) as ScheduleMonth[]
    },
  })
}

/** 직원이 근무표를 볼 때 쓰는 자료: 같이 일하는 사람의 이름과 부서, 승인된 휴가의 날짜(종류와 사유는 오지 않는다) */
export interface ScheduleBoard {
  published: boolean
  people: { id: string; name: string; dept: string | null }[]
  leaves: { employee_id: string; start_date: string; end_date: string; partial: boolean }[]
}

/**
 * 직원은 직원 명부에서 자기 줄만 읽는다. 그래서 공개한 달의 근무표에 나올 이름은 DB 함수(att_06)로 받는다.
 * 공개하지 않은 달은 빈 목록이 온다.
 */
export function useScheduleBoard(month: string, enabled = true) {
  return useQuery({
    queryKey: ['schedule', 'board', month],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('schedule_board', { p_month: month })
      if (error) throw error
      const v = (data ?? {}) as Partial<ScheduleBoard>
      return { published: Boolean(v.published), people: v.people ?? [], leaves: v.leaves ?? [] } as ScheduleBoard
    },
  })
}

function useRefreshSchedule() {
  const qc = useQueryClient()
  return () => Promise.all([qc.invalidateQueries({ queryKey: ['schedule'] }), qc.invalidateQueries({ queryKey: ['leave'] })])
}

/** 근무표 칸을 한꺼번에 저장한다. shift_code가 null이면 그 칸을 비운다. */
export function useScheduleSave() {
  const refresh = useRefreshSchedule()
  return useMutation({
    mutationFn: async (cells: { employee_id: string; work_date: string; shift_code: string | null }[]) => {
      const { data, error } = await supabase.rpc('schedule_save', { p_cells: cells })
      if (error) throw error
      return Number(data ?? 0)
    },
    onSuccess: refresh,
  })
}

/** 그 달의 근무표를 직원에게 공개하거나 다시 감춘다 */
export function useSchedulePublish() {
  const refresh = useRefreshSchedule()
  return useMutation({
    mutationFn: async (v: { month: string; on: boolean }) => {
      const { error } = await supabase.rpc('schedule_publish', { p_month: v.month, p_on: v.on })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

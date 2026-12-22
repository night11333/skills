// 월 근태 자료 모으기. 완성본 ④의 src/lib/payroll.ts에서 월 근태 부분만 가져왔다(근태관리 스킬).
// 근무표 스킬을 설치하면 usePlanExtras가 근무표도 넘겨, 근무표가 정한 날은 근무표로 판정한다.
import { useMemo } from 'react'
import { employedIn, type DayResult } from '@/domain/attendance'
import { daysBetween, monthRange } from '@/domain/dates'
import { judgeDays, monthSpan, summarizeMonth, type MonthSummary } from '@/domain/monthly'
import { useAttendance } from './attendance'
import { useEmployees, useSettings } from './data'
import { usePlanExtras } from './leave'
import { useToday } from './today'
import type { Employee } from './types'

export interface MonthPerson {
  emp: Employee
  /** 그 달의 첫 주 월요일부터 마지막 주 일요일까지의 판정 */
  days: DayResult[]
  summary: MonthSummary
}

/**
 * 그 달의 직원별 근태 합계. 실장·팀장 이상은 모든 직원, 직원은 자기 것만 계산된다(읽는 자료를 DB가 가른다).
 * 그 달에 하루라도 재직한 직원만 넣는다.
 */
export function useMonthAttendance(month: string, enabled = true) {
  const today = useToday()
  const span = useMemo(() => monthSpan(month), [month])
  const employees = useEmployees()
  const settings = useSettings()
  const records = useAttendance(span.from, span.to, null, { enabled })
  const extras = usePlanExtras(enabled)

  const people = useMemo<MonthPerson[] | undefined>(() => {
    if (!enabled || !employees.data || !settings.data || !records.data || extras.isLoading) return undefined
    const { from, to } = monthRange(month)
    const dates = daysBetween(span.from, span.to)
    const byKey = new Map(records.data.map((r) => [`${r.employee_id}|${r.work_date}`, r]))
    return employees.data
      .filter((e) => employedIn(e, from, to))
      .map((emp) => {
        const days = judgeDays(emp, dates, (d) => byKey.get(`${emp.id}|${d}`), settings.data, extras.extraOf(emp.id), today)
        return { emp, days, summary: summarizeMonth(days, month, settings.data.work) }
      })
      .sort((a, b) => (a.emp.dept ?? '').localeCompare(b.emp.dept ?? '') || a.emp.name.localeCompare(b.emp.name))
  }, [enabled, employees.data, settings.data, records.data, extras.isLoading, extras.extraOf, month, span, today])

  return {
    people,
    employees,
    settings,
    records,
    extras,
    isLoading: employees.isLoading || settings.isLoading || records.isLoading || extras.isLoading,
    error: employees.error ?? settings.error ?? records.error ?? extras.error,
  }
}

// ④ 근무표: 근무 종류, 근무표 칸, 최소 인원 확인.
// 근무표가 그날의 근무를 정하는 일은 판정 파일(attendance.ts의 planDay)이 한다. 여기서는 칸을 만들고 세는 일만 한다.
import { planDay, type DayPlan, type PlanEmployee, type PlanExtra, type PlanShift } from './attendance'
import { hm, weekday } from './dates'
import type { Settings, ShiftType } from './settings'

/** 근무표 한 칸(DB의 schedules 표 한 줄에서 판정에 쓰는 칸) */
export interface ScheduleCell extends PlanShift {
  employee_id: string
  shift_code: string
}

export const shiftOf = (shifts: ShiftType[], code: string | null | undefined): ShiftType | undefined => shifts.find((s) => s.code === code)

/** 근무 종류의 근무 시간(분, 휴게 뺌). 쉬는 날은 0 */
export function shiftMinutes(s: ShiftType): number {
  if (s.off) return 0
  const a = hm(s.start)
  let b = hm(s.end)
  if (a === null || b === null) return 0
  if (b <= a) b += 1440
  return Math.max(0, b - a - (Number(s.break_min) || 0))
}

/** 근무 종류를 글자로: 09:00~18:00(휴게 60분), 쉬는 날 */
export function shiftLabel(s: ShiftType): string {
  if (s.off) return '쉬는 날'
  return `${s.start}~${s.end}${s.break_min ? `(휴게 ${s.break_min}분)` : ''}`
}

/** 근무 종류 목록을 확인한다. 문제가 없으면 null. DB 함수는 코드가 설정에 있는지만 본다. */
export function shiftsProblem(shifts: ShiftType[]): string | null {
  if (shifts.length === 0) return '근무 종류를 하나 이상 넣어 주세요.'
  const seen = new Set<string>()
  for (const s of shifts) {
    const code = s.code.trim()
    if (!code) return '근무 종류의 코드를 넣어 주세요.'
    if (code.length > 4) return `코드 '${code}'가 너무 길어요. 4자까지 넣어 주세요.`
    if (seen.has(code)) return `코드 '${code}'가 두 번 있어요.`
    seen.add(code)
    if (!s.name.trim()) return `코드 '${code}'의 이름을 넣어 주세요.`
    if (s.off) continue
    const a = hm(s.start)
    const b = hm(s.end)
    if (a === null || b === null) return `'${s.name}'의 시작과 끝 시각을 넣어 주세요.`
    if (a === b) return `'${s.name}'의 시작과 끝 시각이 같아요.`
    const span = b > a ? b - a : b + 1440 - a
    const brk = Number(s.break_min)
    if (!Number.isFinite(brk) || brk < 0 || brk >= span) return `'${s.name}'의 휴게 시간을 확인해 주세요.`
  }
  if (!shifts.some((s) => s.off)) return '쉬는 날로 쓰는 근무 종류를 하나 둬 주세요(예: OFF).'
  return null
}

/**
 * 근로기준법 제54조의 휴게(4시간에 30분, 8시간에 1시간)보다 짧은 근무 종류의 이름.
 * 저장을 막지 않고 알려 주기만 한다. 휴게를 어떻게 줄지는 병원이 정한다.
 */
export function shortBreakShifts(shifts: ShiftType[]): string[] {
  const out: string[] = []
  for (const s of shifts) {
    if (s.off) continue
    const a = hm(s.start)
    let b = hm(s.end)
    if (a === null || b === null) continue
    if (b <= a) b += 1440
    const worked = b - a - (Number(s.break_min) || 0)
    const need = worked >= 480 ? 60 : worked >= 240 ? 30 : 0
    if ((Number(s.break_min) || 0) < need) out.push(s.name)
  }
  return out
}

/** 근무 종류로 근무표 한 칸을 만든다 */
export function cellOf(shift: ShiftType, employeeId: string, date: string): ScheduleCell {
  return {
    employee_id: employeeId,
    work_date: date,
    shift_code: shift.code,
    off: shift.off,
    start_time: shift.off ? null : shift.start,
    end_time: shift.off ? null : shift.end,
    break_min: shift.off ? 0 : Number(shift.break_min) || 0,
  }
}

type DaySettings = Pick<Settings, 'holidays_extra' | 'holidays_removed'>

/**
 * [빈칸을 기본 근무로 채우기]가 그날 넣을 근무 종류.
 * 직원의 기본 근무와 시각이 같은 근무 종류를 찾는다. 쉬는 날이면 쉬는 날 종류를 넣는다.
 * 같은 시각의 근무 종류가 없거나 재직 기간 밖·휴직 중인 날이면 넣지 않는다(null).
 */
export function defaultShiftFor(emp: PlanEmployee, date: string, settings: DaySettings & Pick<Settings, 'shifts'>, extra?: Pick<PlanExtra, 'absences'>): ShiftType | null {
  const base = planDay(emp, date, settings, { absences: extra?.absences })
  if (base.off) return null
  if (!base.work) return settings.shifts.find((s) => s.off) ?? null
  return (
    settings.shifts.find((s) => {
      if (s.off) return false
      const a = hm(s.start)
      let b = hm(s.end)
      if (a === null || b === null) return false
      if (b <= a) b += 1440
      return a === base.start && b === base.end && (Number(s.break_min) || 0) === base.breakMin
    }) ?? null
  )
}

/** 근무표 줄의 합계: 근무하는 날, 쉬는 날, 근무 시간(분). 하루 휴가인 날은 근무하는 날로 세지 않는다. */
export function scheduleStats(plans: DayPlan[]): { work: number; off: number; minutes: number } {
  let work = 0
  let off = 0
  let minutes = 0
  for (const p of plans) {
    if (p.off) continue
    if (p.work && !p.fullLeave && p.start !== null && p.end !== null) {
      work += 1
      minutes += Math.max(0, p.end - p.start - p.breakMin - (p.flex || 0))
    } else off += 1
  }
  return { work, off, minutes }
}

export interface StaffingGap {
  date: string
  dept: string
  need: number
  have: number
}

/** 병원 설정의 최소 인원에서 그 부서의 그날 값. 요일은 월요일부터 일곱 칸이다. */
export function staffingNeed(staffing: Settings['staffing'], dept: string, date: string): number {
  const row = staffing[dept]
  if (!Array.isArray(row)) return 0
  return Math.max(0, Number(row[(weekday(date) + 6) % 7]) || 0)
}

/**
 * 최소 인원보다 적은 날. 부서마다 그날 근무하는 사람을 세고, 하루 휴가를 승인받은 사람은 뺀다(반차는 근무로 센다).
 * plans는 직원과 날짜마다 planDay가 돌려준 근무 계획이다. closed가 참인 날(공휴일·병원 휴진일)은 세지 않는다.
 */
export function staffingGaps(people: { dept: string | null; plans: DayPlan[] }[], dates: string[], staffing: Settings['staffing'], closed?: (date: string) => boolean): StaffingGap[] {
  const out: StaffingGap[] = []
  const depts = Object.keys(staffing)
  for (const date of dates) {
    if (closed?.(date)) continue
    for (const dept of depts) {
      const need = staffingNeed(staffing, dept, date)
      if (need <= 0) continue
      let have = 0
      for (const p of people) {
        if (p.dept !== dept) continue
        const plan = p.plans.find((x) => x.date === date)
        if (plan && plan.work && !plan.fullLeave) have += 1
      }
      if (have < need) out.push({ date, dept, need, have })
    }
  }
  return out
}

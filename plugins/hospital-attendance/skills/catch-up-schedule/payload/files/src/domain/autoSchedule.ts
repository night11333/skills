// 근무표 자동 작성(근태관리 스킬에서 새로 만듦). 완성본에는 없다.
// 규칙(2026-12-22 사용자 확인):
//  1. 직원마다 근무 요일과 기본 근무(근무 종류)를 넣는다. 공휴일·병원 휴진일과 직원이 쉬는 요일은 '휴무'로 둔다.
//  2. 승인된 하루 휴가는 그 칸을 비워 휴가로 보이게 한다. 반차인 날은 기본 근무 그대로 두고 판정이 반차로 처리한다.
//  3. 부서의 필수 인원보다 모자라는 날은 그날 쉬는 같은 부서 직원 가운데 이번 달에 채워 넣은 날이 가장 적은 사람부터 넣는다.
//     같으면 이번 달 근무일이 적은 사람, 그다음 직원 명부 순서. 한 주(월~일)에 6일을 넘게, 52시간을 넘게 넣지 않는다.
//  4. 그래도 모자라는 날은 '모자라는 날'로 돌려주고 사람이 손으로 고친다. 이미 손으로 넣은 칸(keep)은 바꾸지 않는다.
import { planDay, type PlanAbsence, type PlanEmployee, type PlanLeave } from './attendance'
import { hm, weekStart, weekday } from './dates'
import { holidayName } from './holidays'
import { cellOf, defaultShiftFor, staffingNeed, type ScheduleCell, type StaffingGap } from './schedule'
import type { Settings, ShiftType } from './settings'

export interface AutoEmployee extends PlanEmployee {
  id: string
  name: string
  dept: string | null
}

export interface AutoInput {
  employees: AutoEmployee[]
  /** 근무표를 짜는 날들(보통 한 달) */
  dates: string[]
  settings: Pick<Settings, 'shifts' | 'staffing' | 'holidays_extra' | 'holidays_removed'> & { work?: Pick<Settings['work'], 'weekly_limit_hours'> }
  /** 직원마다 승인된 휴가 */
  leaves?: Record<string, PlanLeave[]>
  /** 직원마다 휴직 기간 */
  absences?: Record<string, PlanAbsence[]>
  /** 이미 손으로 넣은 칸. 자동 작성이 바꾸지 않는다 */
  keep?: ScheduleCell[]
  /** 모자라는 날에 채워 넣을 근무 종류 코드. 요일마다(월=0 … 일=6) 줄 수 있고, 없으면 그 직원의 기본 근무, 그것도 없으면 첫 근무 종류 */
  fillShift?: Partial<Record<number, string>>
}

export interface AutoResult {
  cells: ScheduleCell[]
  /** 자동으로 채운 칸(모자라는 날에 넣은 칸) */
  filled: ScheduleCell[]
  /** 채우고도 모자라는 날 */
  gaps: StaffingGap[]
  /** 직원마다 이번 달 근무일과 채워 넣은 날 */
  counts: Record<string, { work: number; filled: number }>
}

const FULL_LEAVE = (t: string) => !['오전반차', '오후반차', '반반차'].includes(t)

function minutesOf(s: ShiftType): number {
  const a = hm(s.start)
  let b = hm(s.end)
  if (s.off || a === null || b === null) return 0
  if (b <= a) b += 1440
  return Math.max(0, b - a - (Number(s.break_min) || 0))
}

function cellMinutes(c: ScheduleCell): number {
  if (c.off) return 0
  const a = hm(c.start_time)
  let b = hm(c.end_time)
  if (a === null || b === null) return 0
  if (b <= a) b += 1440
  return Math.max(0, b - a - (Number(c.break_min) || 0))
}

export function autoSchedule(input: AutoInput): AutoResult {
  const { employees, dates, settings } = input
  const offShift = settings.shifts.find((s) => s.off)
  const limit = (Number(settings.work?.weekly_limit_hours) || 52) * 60
  const key = (emp: string, date: string) => `${emp}|${date}`
  const cells = new Map<string, ScheduleCell>()
  const kept = new Set<string>()
  for (const c of input.keep ?? []) {
    cells.set(key(c.employee_id, c.work_date), c)
    kept.add(key(c.employee_id, c.work_date))
  }

  const onLeave = (emp: string, date: string) => (input.leaves?.[emp] ?? []).some((l) => FULL_LEAVE(l.leave_type) && l.start_date <= date && date <= l.end_date)
  const closed = (date: string) => holidayName(date, settings) !== null

  // 1·2. 기본 근무로 채운다
  for (const e of employees) {
    for (const d of dates) {
      if (kept.has(key(e.id, d))) continue
      const plan = planDay(e, d, settings, { absences: input.absences?.[e.id] })
      if (plan.off) continue // 재직 기간 밖이거나 휴직
      if (!plan.work) {
        if (offShift) cells.set(key(e.id, d), cellOf(offShift, e.id, d))
        continue
      }
      if (onLeave(e.id, d)) continue // 하루 휴가: 칸을 비워 휴가로 보이게 한다
      const s = defaultShiftFor(e, d, settings, { absences: input.absences?.[e.id] })
      if (s) cells.set(key(e.id, d), cellOf(s, e.id, d))
      else
        cells.set(key(e.id, d), {
          employee_id: e.id,
          work_date: d,
          shift_code: '기본',
          off: false,
          start_time: e.work_start,
          end_time: e.work_end,
          break_min: e.break_min,
        })
    }
  }

  const working = (emp: string, date: string) => {
    const c = cells.get(key(emp, date))
    return Boolean(c && !c.off)
  }
  const counts: AutoResult['counts'] = Object.fromEntries(employees.map((e) => [e.id, { work: dates.filter((d) => working(e.id, d)).length, filled: 0 }]))
  const weekOf = (emp: string, date: string) => {
    const ws = weekStart(date)
    let days = 0
    let minutes = 0
    for (const c of cells.values()) {
      if (c.employee_id !== emp || c.off || weekStart(c.work_date) !== ws) continue
      days += 1
      minutes += cellMinutes(c)
    }
    return { days, minutes }
  }

  // 3. 모자라는 날을 채운다
  const filled: ScheduleCell[] = []
  const gaps: StaffingGap[] = []
  const depts = Object.keys(settings.staffing)
  for (const d of dates) {
    if (closed(d)) continue
    const dow = (weekday(d) + 6) % 7
    for (const dept of depts) {
      const need = staffingNeed(settings.staffing, dept, d)
      if (need <= 0) continue
      const members = employees.filter((e) => e.dept === dept)
      let have = members.filter((e) => working(e.id, d)).length
      while (have < need) {
        const pick = members
          .filter((e) => {
            if (working(e.id, d) || kept.has(key(e.id, d)) || onLeave(e.id, d)) return false
            if (planDay(e, d, settings, { absences: input.absences?.[e.id] }).off) return false
            const s = fillFor(e, dow)
            const w = weekOf(e.id, d)
            return Boolean(s) && w.days < 6 && w.minutes + minutesOf(s!) <= limit
          })
          .sort((a, b) => counts[a.id].filled - counts[b.id].filled || counts[a.id].work - counts[b.id].work || employees.indexOf(a) - employees.indexOf(b))[0]
        if (!pick) break
        const c = cellOf(fillFor(pick, dow)!, pick.id, d)
        cells.set(key(pick.id, d), c)
        filled.push(c)
        counts[pick.id].filled += 1
        counts[pick.id].work += 1
        have += 1
      }
      if (have < need) gaps.push({ date: d, dept, need, have })
    }
  }

  function fillFor(e: AutoEmployee, dow: number): ShiftType | null {
    const code = input.fillShift?.[dow]
    const byCode = code ? settings.shifts.find((s) => s.code === code && !s.off) : undefined
    if (byCode) return byCode
    const own = settings.shifts.find((s) => !s.off && s.start === e.work_start && s.end === e.work_end && (Number(s.break_min) || 0) === e.break_min)
    return own ?? settings.shifts.find((s) => !s.off) ?? null
  }

  const out = [...cells.values()].sort((a, b) => a.work_date.localeCompare(b.work_date) || employees.findIndex((e) => e.id === a.employee_id) - employees.findIndex((e) => e.id === b.employee_id))
  return { cells: out, filled, gaps, counts }
}

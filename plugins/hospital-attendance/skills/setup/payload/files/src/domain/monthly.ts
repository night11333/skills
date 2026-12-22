// 월 근태: 하루 판정(attendance.ts)을 달과 주로 모은다. 완성본 ④에서 가져왔고, 근태관리 스킬은 근무표 없이 직원의 기본 근무로 판정한다.
// 하루의 판정은 바꾸지 않는다. 여기서 새로 정하는 것은 주 40시간을 넘은 연장(주 연장) 하나다.
import { PARTIAL_LEAVES, cutOvertime, evaluateDay, nightOverlap, planDay, type ClockRecord, type DayResult, type PlanEmployee, type PlanExtra } from './attendance'
import { addDays, monthRange, weekStart } from './dates'
import type { Settings, WorkRules } from './settings'

/** 한 주(월요일 시작)의 합계 */
export interface WeekSum {
  /** 그 주의 월요일 */
  start: string
  /** 정해진 근무 시간(분) */
  scheduled: number
  /** 실제 근무 시간(분). 쉬는 날 근무도 넣는다 */
  worked: number
  /** 주 한도(기본 52시간)를 넘었는가 */
  over: boolean
  /** 주 40시간을 넘어 연장으로 더한 분. 이 달에 넣지 않는 주는 0 */
  weeklyOt: number
  /** 그 주에 결근(확인 전 포함)이 있는가 */
  absent: boolean
  /** 주 연장과 주휴를 이 달에 넣는 주인가. 그 주의 일요일이 이 달에 들면 넣는다 */
  counted: boolean
}

export interface MonthSummary {
  month: string
  /** 근무해야 하는 날(휴가인 날 포함) */
  workDays: number
  /** 출근 기록이 있는 날 */
  attendDays: number
  lateCount: number
  lateMin: number
  earlyCount: number
  earlyMin: number
  /** 실장이 확인한 결근 */
  absentDays: number
  /** 아직 확인하지 않은 결근 */
  absentOpenDays: number
  /** 확인한 결근으로 빠진 정해진 근무 시간(분) */
  absentMin: number
  missingOut: number
  scheduledMin: number
  workedMin: number
  /** 근무일의 근무 시간에서 하루 기준 초과 분을 뺀 것(분). 시급제의 기본 시간이다 */
  regularMin: number
  /** 하루 기준 인정 연장(분) */
  otMin: number
  /** 주 40시간을 넘은 연장(분). 하루 기준 연장과 겹치지 않는다 */
  weeklyOtMin: number
  holidayMin: number
  holidayOver8Min: number
  nightMin: number
  /** 휴가 종류마다 쓴 일수 */
  leaveDays: Record<string, number>
  leaveTotal: number
  /** 휴가 종류마다 쉰 시간(분). 하루 휴가는 그날 정해진 근무 시간, 반차는 그 절반, 반반차는 1/4 */
  leaveMin: Record<string, number>
  /** 하루 휴가인 날에 출근 기록이 있는 날짜. 마감 전에 사람이 확인한다 */
  leaveWorkDates: string[]
  overWeeks: number
  weeks: WeekSum[]
}

/** 주 연장을 세는 기준 시간(분): 주 40시간 */
export const WEEK_BASE_MIN = 2400

/** 시급제 직원이 근무 시작 전에 찍은 시간을 세는 방법(병원 설정의 급여 기준) */
export type HourlyStart = 'shift' | 'clock' | 'unit'

/** 근무 시작 전에 찍은 분. 근무일이 아니거나 하루 휴가이거나 퇴근을 찍지 않은 날은 0이다. */
export function earlyIn(r: DayResult): number {
  if (!r.plan.work || r.plan.fullLeave || r.plan.start === null || r.clockIn === null || r.clockOut === null) return 0
  return Math.max(0, r.plan.start - r.clockIn)
}

/**
 * 시급제 급여에서 빼는 분: 근무 시작 전에 찍은 시간 가운데 급여로 세지 않는 만큼이다.
 * shift는 모두 빼고, clock은 빼지 않고, unit은 연장과 같은 단위로 끊고 남는 분만 뺀다.
 */
export function startCut(r: DayResult, mode: HourlyStart, w: WorkRules): number {
  if (mode === 'clock') return 0
  const early = Math.min(earlyIn(r), r.worked)
  return mode === 'unit' ? early - cutOvertime(early, w) : early
}

const isAbsent = (s: string) => s === '결근' || s === '결근(확인 전)'

/**
 * 한 직원의 한 달을 모은다.
 * days에는 그 달의 첫 주 월요일부터 마지막 주 일요일까지의 판정 결과를 넘긴다(앞뒤 달의 며칠이 섞인다).
 * 달의 합계는 그 달의 날만 세고, 앞뒤 달의 날은 주 합계에만 쓴다.
 *
 * 주 연장: 한 주의 근무일 근무 시간에서 하루 기준 초과 분을 뺀 합이 40시간을 넘으면 넘은 분을 연장으로 더한다.
 * - 하루 기준으로 이미 연장으로 본 시간과 겹치지 않게 그 분은 먼저 뺀다(끊겨서 인정되지 않은 분도 뺀다).
 * - 쉬는 날 근무는 휴일근무로 따로 세므로 넣지 않는다. 유급 휴가도 실제 근무가 아니라 넣지 않는다.
 * - 달이 바뀌는 주는 그 주의 일요일이 든 달에 넣는다.
 * - 병원 설정에서 주 연장을 끄면 0이다.
 *
 * hourlyStart는 시급제 직원의 급여를 셀 때만 넘긴다. 근무 시작 전에 찍은 시간을 급여에 넣지 않는 만큼 기본 시간, 연장, 야간을 줄인다.
 * 근무 시간(workedMin)과 주 한도는 실제로 머문 시간이라 그대로 둔다.
 */
export function summarizeMonth(days: DayResult[], month: string, w: WorkRules, hourlyStart: HourlyStart = 'clock'): MonthSummary {
  const { from, to } = monthRange(month)
  const s: MonthSummary = {
    month,
    workDays: 0,
    attendDays: 0,
    lateCount: 0,
    lateMin: 0,
    earlyCount: 0,
    earlyMin: 0,
    absentDays: 0,
    absentOpenDays: 0,
    absentMin: 0,
    missingOut: 0,
    scheduledMin: 0,
    workedMin: 0,
    regularMin: 0,
    otMin: 0,
    weeklyOtMin: 0,
    holidayMin: 0,
    holidayOver8Min: 0,
    nightMin: 0,
    leaveDays: {},
    leaveTotal: 0,
    leaveMin: {},
    leaveWorkDates: [],
    overWeeks: 0,
    weeks: [],
  }
  const weeks = new Map<string, WeekSum & { base: number }>()
  const limit = (Number(w.weekly_limit_hours) || 0) * 60

  for (const r of days) {
    const p = r.plan
    const cut = startCut(r, hourlyStart, w)
    const otRaw = w.ot_basis === 'over_8h' && cut > 0 ? Math.max(0, r.worked - cut - 480) : r.otRaw
    const ot = otRaw === r.otRaw ? r.ot : cutOvertime(otRaw, w)
    const night = cut > 0 && r.clockIn !== null ? Math.max(0, r.night - nightOverlap(r.clockIn, r.clockIn + cut, w)) : r.night
    const regular = p.work && !p.fullLeave && r.status !== '휴일근무' ? Math.max(0, r.worked - cut - otRaw) : 0
    const ws = weekStart(r.date)
    let wk = weeks.get(ws)
    if (!wk) weeks.set(ws, (wk = { start: ws, scheduled: 0, worked: 0, over: false, weeklyOt: 0, absent: false, counted: false, base: 0 }))
    wk.scheduled += p.work && !p.fullLeave ? r.scheduled : 0
    wk.worked += r.worked
    wk.base += regular
    if (isAbsent(r.status)) wk.absent = true

    if (r.date < from || r.date > to) continue
    if (p.work) s.workDays += 1
    if (r.clockIn !== null) s.attendDays += 1
    if (r.late > 0) {
      s.lateCount += 1
      s.lateMin += r.late
    }
    if (r.early > 0) {
      s.earlyCount += 1
      s.earlyMin += r.early
    }
    if (r.status === '결근') {
      s.absentDays += 1
      s.absentMin += r.scheduled
    }
    if (r.status === '결근(확인 전)') s.absentOpenDays += 1
    if (r.status === '퇴근 누락') s.missingOut += 1
    if (p.work && !p.fullLeave) s.scheduledMin += r.scheduled
    s.workedMin += r.worked
    s.regularMin += regular
    if (p.work) s.otMin += ot
    s.holidayMin += r.holiday
    s.holidayOver8Min += r.holidayOver8
    s.nightMin += night
    if (p.leave) {
      for (const t of p.leave.split('·')) {
        const unit = PARTIAL_LEAVES.includes(t) ? (t === '반반차' ? 0.25 : 0.5) : 1
        s.leaveDays[t] = (s.leaveDays[t] ?? 0) + unit
        s.leaveTotal += unit
        // 하루 휴가인 날은 r.scheduled가 그날 정해진 근무 시간 전체다. 반차인 날은 남은 절반이라 같은 값이 쉰 시간이다.
        const min = t === '반반차' ? (p.fullLeave ? Math.round(r.scheduled / 4) : p.flex) : p.fullLeave && unit < 1 ? Math.round(r.scheduled * unit) : r.scheduled
        s.leaveMin[t] = (s.leaveMin[t] ?? 0) + min
      }
      if (p.fullLeave && r.clockIn !== null) s.leaveWorkDates.push(r.date)
    }
  }

  for (const wk of [...weeks.values()].sort((a, b) => a.start.localeCompare(b.start))) {
    const sunday = addDays(wk.start, 6)
    // 이 달과 겹치지 않는 주는 뺀다.
    if (sunday < from || wk.start > to) continue
    wk.over = limit > 0 && wk.worked > limit
    wk.counted = sunday >= from && sunday <= to
    if (wk.counted && w.weekly_ot !== false) wk.weeklyOt = cutOvertime(Math.max(0, wk.base - WEEK_BASE_MIN), w)
    if (wk.over) s.overWeeks += 1
    s.weeklyOtMin += wk.weeklyOt
    s.weeks.push({ start: wk.start, scheduled: wk.scheduled, worked: wk.worked, over: wk.over, weeklyOt: wk.weeklyOt, absent: wk.absent, counted: wk.counted })
  }
  return s
}

/** 달의 판정에 필요한 날짜: 첫 주 월요일부터 마지막 주 일요일까지 */
export function monthSpan(month: string): { from: string; to: string } {
  const r = monthRange(month)
  return { from: weekStart(r.from), to: addDays(weekStart(r.to), 6) }
}

/** 여러 직원의 합계(화면의 합계 줄) */
export function totalOf(list: MonthSummary[]) {
  const sum = (f: (s: MonthSummary) => number) => list.reduce((n, s) => n + f(s), 0)
  return {
    lateCount: sum((s) => s.lateCount),
    lateMin: sum((s) => s.lateMin),
    earlyCount: sum((s) => s.earlyCount),
    absentDays: sum((s) => s.absentDays + s.absentOpenDays),
    missingOut: sum((s) => s.missingOut),
    workedMin: sum((s) => s.workedMin),
    otMin: sum((s) => s.otMin + s.weeklyOtMin),
    holidayMin: sum((s) => s.holidayMin + s.holidayOver8Min),
    nightMin: sum((s) => s.nightMin),
    leaveTotal: sum((s) => s.leaveTotal),
    overWeeks: sum((s) => s.overWeeks),
  }
}

type JudgeEmployee = PlanEmployee & { clock_exempt?: boolean }

/**
 * 한 직원의 여러 날을 판정한다(월 근태와 급여가 쓴다).
 * 출퇴근을 찍지 않는 직원은 기록이 없는 지난 근무일을 결근으로 보지 않고, 정해진 근무를 한 것으로 본다.
 * 실장이 '결근'으로 확인한 날은 그대로 결근이다.
 */
export function judgeDays(
  emp: JudgeEmployee,
  dates: string[],
  recOf: (date: string) => ClockRecord | null | undefined,
  settings: Pick<Settings, 'work' | 'holidays_extra' | 'holidays_removed'>,
  extra: PlanExtra | undefined,
  today: string,
): DayResult[] {
  return dates.map((d) => {
    const rec = recOf(d)
    const r = evaluateDay(planDay(emp, d, settings, extra), rec, settings.work, today)
    if (emp.clock_exempt && !rec && r.status === '결근(확인 전)') return { ...r, status: '정상', worked: r.scheduled }
    return r
  })
}

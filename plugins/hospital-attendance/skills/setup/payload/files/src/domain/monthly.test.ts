// 월 근태 정답표. 완성본 ④의 stage04.test.ts '월 근태'에서 가져왔다(근태관리 스킬).
// 근무표 없이 판정하니, 완성본에서 근무표로 토요일 근무를 넣은 예는 '토요일도 기본 근무인 직원'으로 바꿨다.
import { describe, expect, it } from 'vitest'
import { evaluateDay, planDay, type DayResult, type PlanEmployee, type PlanExtra } from './attendance'
import { daysBetween } from './dates'
import { monthSpan, summarizeMonth } from './monthly'
import { DEFAULT_SETTINGS, type WorkRules } from './settings'

const S = DEFAULT_SETTINGS
const W: WorkRules = { ...S.work }
const emp: PlanEmployee = { hire_date: '2025-03-10', leave_date: null, status: '재직', work_days: ['월', '화', '수', '목', '금'], work_start: '09:00', work_end: '18:00', break_min: 60 }
// 토요일에도 기본 근무(09:00~18:00, 휴게 60분, 8시간)인 직원. 한 주가 48시간이라 40시간을 넘은 8시간(480분)이 주 연장이다.
const sixDay: PlanEmployee = { ...emp, work_days: ['월', '화', '수', '목', '금', '토'] }

const MON = '2026-10-12'
const TUE = '2026-10-13'
const SAT = '2026-10-17'
const AFTER = '2026-11-02' // 판정하는 날(10월이 모두 지난 날)
const MONTH = '2026-10'

const toClock = (min: number) => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`

/** 한 달의 판정 결과. 따로 적지 않은 근무일은 정해진 시각에 출근하고 퇴근한 것으로 본다. */
function monthOf(clocks: Record<string, [string | null, string | null] | null> = {}, opts: { extra?: PlanExtra; w?: WorkRules; who?: PlanEmployee; month?: string; today?: string } = {}): DayResult[] {
  const who = opts.who ?? emp
  const { from, to } = monthSpan(opts.month ?? MONTH)
  return daysBetween(from, to).map((d) => {
    const plan = planDay(who, d, S, opts.extra)
    let c = clocks[d]
    if (c === undefined) c = plan.work && !plan.fullLeave && plan.start !== null ? [toClock(plan.start), toClock(plan.end!)] : null
    return evaluateDay(plan, c ? { clock_in: c[0], clock_out: c[1] } : null, opts.w ?? W, opts.today ?? AFTER)
  })
}
const sum = (days: DayResult[], w: WorkRules = W) => summarizeMonth(days, MONTH, w)

describe('월 근태', () => {
  it('2026년 10월을 정해진 시각대로 다녔다 → 근무일 20일(대체공휴일 10-05와 한글날 10-09는 쉼), 근무 160시간, 연장 0', () => {
    const m = sum(monthOf())
    expect(m.workDays).toBe(20)
    expect(m.attendDays).toBe(20)
    expect(m.workedMin).toBe(160 * 60)
    expect(m.otMin).toBe(0)
    expect(m.weeklyOtMin).toBe(0)
    expect(m.overWeeks).toBe(0)
  })
  it('지각, 조퇴, 결근, 퇴근 누락을 센다', () => {
    const m = sum(monthOf({ [MON]: ['09:10', '18:00'], [TUE]: ['09:00', '17:30'], '2026-10-14': null, '2026-10-15': ['09:00', null] }))
    expect([m.lateCount, m.lateMin]).toEqual([1, 10])
    expect([m.earlyCount, m.earlyMin]).toEqual([1, 30])
    expect(m.absentOpenDays).toBe(1)
    expect(m.absentDays).toBe(0)
    expect(m.missingOut).toBe(1)
  })
  it('주 40시간을 넘은 근무: 월~토 기본 근무(48시간) → 그 주의 주 연장 480분, 하루 기준 연장은 0', () => {
    const m = sum(monthOf({}, { who: sixDay }))
    expect(m.otMin).toBe(0)
    expect(m.weeks.find((w) => w.start === MON)?.weeklyOt).toBe(480)
  })
  it('병원 설정에서 주 연장을 끄면 0분이다(하루 기준으로만 센다)', () => {
    const w = { ...W, weekly_ot: false }
    expect(sum(monthOf({}, { who: sixDay, w }), w).weeklyOtMin).toBe(0)
  })
  it('하루 기준으로 이미 센 연장과 겹치지 않는다: 월요일 09:00~21:00(연장 180분) + 토요일 근무 → 그 주의 주 연장은 그대로 480분', () => {
    const m = sum(monthOf({ [MON]: ['09:00', '21:00'] }, { who: sixDay }))
    expect(m.otMin).toBe(180)
    expect(m.weeks.find((w) => w.start === MON)?.weeklyOt).toBe(480)
  })
  it('근무 요일이 아닌 토요일에 나온 날은 휴일근무로 세고 주 연장에 넣지 않는다', () => {
    const m = sum(monthOf({ [SAT]: ['09:00', '15:00'] }))
    expect(m.holidayMin).toBe(330)
    expect(m.weeklyOtMin).toBe(0)
  })
  it('주 한도(52시간)를 넘은 주를 센다: 월~금 09:00~21:00(55시간)', () => {
    const clocks = Object.fromEntries(daysBetween(MON, '2026-10-16').map((d) => [d, ['09:00', '21:00'] as [string, string]]))
    const m = sum(monthOf(clocks))
    expect(m.overWeeks).toBe(1)
    expect(m.otMin).toBe(900)
  })
  it('휴가 일수와 쉰 시간을 종류마다 모은다: 연차 1일(480분), 오후반차 0.5일(240분), 무급휴가 1일(480분)', () => {
    const leaves = [
      { leave_type: '연차', start_date: MON, end_date: MON },
      { leave_type: '오후반차', start_date: TUE, end_date: TUE },
      { leave_type: '무급휴가', start_date: '2026-10-14', end_date: '2026-10-14' },
    ]
    const m = sum(monthOf({ [TUE]: ['09:00', '13:00'] }, { extra: { leaves } }))
    expect(m.leaveDays).toEqual({ 연차: 1, 오후반차: 0.5, 무급휴가: 1 })
    expect(m.leaveMin).toEqual({ 연차: 480, 오후반차: 240, 무급휴가: 480 })
    expect(m.leaveTotal).toBe(2.5)
    expect(m.absentOpenDays).toBe(0)
  })
  it('하루 휴가인 날에 출근 기록이 있으면 날짜를 따로 모으고 휴일근무로 세지 않는다', () => {
    const m = sum(monthOf({ [MON]: ['09:00', '12:00'] }, { extra: { leaves: [{ leave_type: '연차', start_date: MON, end_date: MON }] } }))
    expect(m.leaveWorkDates).toEqual([MON])
    expect(m.holidayMin).toBe(0)
  })
})

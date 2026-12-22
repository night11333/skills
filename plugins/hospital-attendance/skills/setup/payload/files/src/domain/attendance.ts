// 근태 판정. 그날의 근무 계획과 출퇴근 기록을 견주어 지각·조퇴·결근·연장·휴일·야간 근무를 계산한다.
// 판정은 이 파일 하나에서만 한다. 근무표(④)가 생기면 planDay만 고친다.
// ③ 휴가·연차에서 더한 것: 승인된 휴가와 휴직 기간을 planDay가 받는다(PlanExtra). 넘기지 않으면 ②와 똑같이 판정한다.
import { WEEKDAY_KO, hm, weekday } from './dates'
import { holidayName } from './holidays'
import type { Settings, WorkRules } from './settings'

/** 판정에 쓰는 직원 정보(직원 명부의 칸 이름과 같다) */
export interface PlanEmployee {
  hire_date: string
  leave_date: string | null
  status?: string
  work_days: string[] | null
  work_start: string | null
  work_end: string | null
  break_min: number | null
}

/** 판정에 쓰는 출퇴근 기록 한 줄 */
export interface ClockRecord {
  clock_in: string | null
  clock_out: string | null
  /** 실장이 '결근이 맞다'고 확인했는지 */
  absent_confirmed?: boolean
}

export interface DayPlan {
  date: string
  /** 근무해야 하는 날인가 */
  work: boolean
  /** 정해진 출근·퇴근 시각(분). 자정을 넘는 근무는 end가 1440보다 크다 */
  start: number | null
  end: number | null
  breakMin: number
  /** 쉬는 까닭: 공휴일 이름, '휴직', 없으면 null */
  holiday: string | null
  off: '휴직' | '재직 기간 밖' | null
  /** 그날 승인된 휴가 이름(③). 없으면 null. 근무일이 아닌 날에는 넣지 않는다 */
  leave: string | null
  /** 하루를 통째로 쉬는 휴가인가. 이런 날은 출근 기록이 없어도 결근이 아니라 '휴가'다 */
  fullLeave: boolean
  /** 반반차로 줄어드는 분. 늦게 나왔으면 출근 쪽에서, 제때 나왔으면 퇴근 쪽에서 뺀다 */
  flex: number
  /** 근무표가 정한 날이면 그 근무 코드(④). 근무표가 없는 날은 넣지 않는다 */
  shift?: string | null
  /** 근무표가 그날을 정했는가(④). 근무든 휴무든 근무표에 칸이 있으면 true */
  byShift?: boolean
}

/** 승인된 휴가 한 줄(그 직원의 것만 넘긴다) */
export interface PlanLeave {
  leave_type: string
  start_date: string
  end_date: string
}

/** 휴직 기간 한 줄(그 직원의 것만 넘긴다). 끝나는 날이 비면 아직 휴직 중이다 */
export interface PlanAbsence {
  start_date: string
  end_date: string | null
}

/** 근무표 한 칸(④). 그 직원의 그날 근무를 정한다. off면 그날은 쉰다 */
export interface PlanShift {
  work_date: string
  shift_code?: string | null
  off: boolean
  start_time: string | null
  end_time: string | null
  break_min: number | null
}

/** ③에서 더한 것: 그 직원의 승인된 휴가와 휴직 기간. ④에서 더한 것: 그 직원의 근무표 */
export interface PlanExtra {
  leaves?: PlanLeave[]
  absences?: PlanAbsence[]
  shifts?: PlanShift[]
}

/** 하루의 일부만 쉬는 휴가 */
export const PARTIAL_LEAVES = ['오전반차', '오후반차', '반반차']

type PlanSettings = Pick<Settings, 'holidays_extra' | 'holidays_removed'>

/**
 * 그날의 근무 계획. 직원의 기본 근무 요일과 시각을 쓰고, 공휴일은 쉬는 날로 본다.
 * extra를 넘기면 승인된 휴가와 휴직 기간을 반영한다.
 * - 하루 휴가: 근무 시각은 그대로 두고 fullLeave만 켠다(그날은 기록이 있든 없든 '휴가'이고 지각·조퇴를 매기지 않는다).
 * - 오전반차: 출근 시각 = 시작 + 소정근로의 절반 + 휴게. 오후반차: 퇴근 시각 = 시작 + 소정근로의 절반. 반차인 날은 휴게를 빼지 않는다.
 * - 반반차: 소정근로의 1/4을 flex에 담는다.
 * - 휴직 기간을 적은 직원은 그 기간만, 적지 않은 직원은 지금 상태가 '휴직'이면 모든 날을 휴직으로 본다.
 * - 근무표(④): 그날 근무표 칸이 있으면 직원의 기본 근무 대신 근무표의 시각을 쓴다. 순서는 휴가 → 근무표 → 직원 기본 근무다.
 *   근무표가 휴무로 정한 날은 쉬는 날이고, 공휴일이나 근무 요일이 아닌 날도 근무표가 근무로 정하면 근무일이다.
 */
export function planDay(emp: PlanEmployee, date: string, settings: PlanSettings, extra?: PlanExtra): DayPlan {
  const holiday = holidayName(date, settings)
  let work = false
  let start: number | null = null
  let end: number | null = null
  let breakMin = 0
  let off: DayPlan['off'] = null

  const days = emp.work_days ?? ['월', '화', '수', '목', '금']
  // 근무표에 그날 칸이 있으면 근무표를 따른다(④). 공휴일이나 근무 요일이 아닌 날에도 근무표가 근무로 정하면 근무일이다.
  const shift = extra?.shifts?.find((s) => s.work_date === date)
  if (shift) {
    if (!shift.off) {
      start = hm(shift.start_time)
      end = hm(shift.end_time)
      breakMin = Number(shift.break_min ?? 0) || 0
      work = start !== null && end !== null
    }
  } else if (days.includes(WEEKDAY_KO[weekday(date)]) && !holiday) {
    start = hm(emp.work_start || '09:00')
    end = hm(emp.work_end || '18:00')
    breakMin = Number(emp.break_min ?? 60) || 0
    work = start !== null && end !== null
  }
  if (start !== null && end !== null && end <= start) end += 1440

  if (!emp.hire_date || date < emp.hire_date || (emp.leave_date && date > emp.leave_date)) {
    work = false
    off = '재직 기간 밖'
  } else if (
    extra?.absences?.length ? extra.absences.some((a) => a.start_date <= date && (!a.end_date || date <= a.end_date)) : emp.status === '휴직'
  ) {
    // 휴직 중인 날은 결근으로 세지 않는다.
    work = false
    off = '휴직'
  }
  if (!work) {
    start = null
    end = null
    breakMin = 0
  }

  let leave: string | null = null
  let fullLeave = false
  let flex = 0
  const todays = work ? (extra?.leaves ?? []).filter((l) => l.start_date <= date && date <= l.end_date) : []
  if (todays.length && start !== null && end !== null) {
    const base = start
    const sched = end - start - breakMin
    leave = [...new Set(todays.map((l) => l.leave_type))].join('·')
    fullLeave = todays.some((l) => !PARTIAL_LEAVES.includes(l.leave_type))
    let s = start
    let e = end
    let brk = breakMin
    for (const l of todays) {
      if (l.leave_type === '오전반차') {
        s = base + Math.round(sched / 2) + breakMin
        brk = 0
      } else if (l.leave_type === '오후반차') {
        e = base + Math.round(sched / 2)
        brk = 0
      } else if (l.leave_type === '반반차') flex += Math.round(sched / 4)
    }
    if (e - s - brk - flex <= 0) fullLeave = true
    if (fullLeave) flex = 0
    else {
      start = s
      end = e
      breakMin = brk
    }
  }
  const plan: DayPlan = { date, work, start, end, breakMin, holiday, off, leave, fullLeave, flex }
  if (shift) {
    plan.shift = shift.shift_code ?? null
    plan.byShift = true
  }
  return plan
}

export type DayStatus =
  | '정상'
  | '지각'
  | '조퇴'
  | '지각·조퇴'
  | '결근(확인 전)'
  | '결근'
  | '휴무'
  | '휴가'
  | '휴일근무'
  | '퇴근 누락'
  | '근무 중'
  | '출근 전'
  | '예정'

export interface DayResult {
  date: string
  plan: DayPlan
  clockIn: number | null
  /** 퇴근 시각(분). 자정을 넘겨 퇴근했으면 1440보다 크다 */
  clockOut: number | null
  status: DayStatus
  /** 정해진 근무 시간(분, 휴게 뺌) */
  scheduled: number
  /** 실제 근무 시간(분, 휴게 뺌) */
  worked: number
  late: number
  early: number
  /** 기록상 초과 분: 끊기 전의 연장 분 */
  otRaw: number
  /** 인정 연장 분: 병원 설정의 방식으로 끊은 뒤 */
  ot: number
  /** 쉬는 날 근무 가운데 8시간까지(분) */
  holiday: number
  /** 쉬는 날 근무 가운데 8시간을 넘은 부분(분) */
  holidayOver8: number
  /** 야간 근무(분) */
  night: number
}

type OtRules = Pick<WorkRules, 'ot_mode' | 'ot_unit_min' | 'ot_min_minutes'>

/** 연장 분을 병원 설정대로 끊는다. exact면 그대로, unit이면 최소 분보다 짧으면 0, 아니면 단위로 끊고 남는 분은 버린다. */
export function cutOvertime(minutes: number, w: OtRules): number {
  const m = Math.max(0, Math.round(minutes))
  if (w.ot_mode === 'exact') return m
  const unit = Math.max(1, Number(w.ot_unit_min) || 1)
  if (m < (Number(w.ot_min_minutes) || 0)) return 0
  return Math.floor(m / unit) * unit
}

/** 야간 시간대(기본 22:00~06:00)와 겹치는 분. a, b는 그날 0시부터 센 분이고 b는 1440을 넘을 수 있다. */
export function nightOverlap(a: number, b: number, w: Pick<WorkRules, 'night_start' | 'night_end'>): number {
  const ns = hm(w.night_start) ?? 1320
  let ne = hm(w.night_end) ?? 360
  if (ne <= ns) ne += 1440
  let total = 0
  for (const k of [-1, 0, 1]) {
    total += Math.max(0, Math.min(b, ne + k * 1440) - Math.max(a, ns + k * 1440))
  }
  return total
}

/**
 * 하루 판정.
 * - 지각: 출근이 시작 시각 + 지각 유예보다 늦으면 지각이고, 지각 분은 시작 시각부터 센다.
 * - 조퇴: 퇴근이 끝 시각보다 이르면 그 차이.
 * - 연장: 기준(정해진 퇴근 뒤 / 하루 8시간 넘김)에 따라 초과 분을 구하고 설정대로 끊는다.
 * - 근무 시간: 근무일에 4시간 이상 머물면 직원의 휴게를 뺀다. 쉬는 날은 4시간 이상 30분, 8시간 이상 60분을 뺀다.
 * - 근무일인데 출근 기록이 없는 지난 날은 '결근(확인 전)', 실장이 확인하면 '결근'.
 * - 하루 휴가를 승인받은 날에 '휴가'(③). 그날 출근 기록이 있어도 지각·조퇴·연장을 매기지 않고, 찍은 시각과 일한 시간만 남긴다.
 */
export function evaluateDay(plan: DayPlan, rec: ClockRecord | null | undefined, w: WorkRules, today: string): DayResult {
  const inM = hm(rec?.clock_in)
  let outM = hm(rec?.clock_out)
  if (inM !== null && outM !== null && outM < inM) outM += 1440
  const workDay = plan.work && plan.start !== null && plan.end !== null
  const r: DayResult = {
    date: plan.date,
    plan,
    clockIn: inM,
    clockOut: outM,
    status: '예정',
    scheduled: workDay ? Math.max(0, plan.end! - plan.start! - plan.breakMin - (plan.flex || 0)) : 0,
    worked: 0,
    late: 0,
    early: 0,
    otRaw: 0,
    ot: 0,
    holiday: 0,
    holidayOver8: 0,
    night: 0,
  }

  if (inM !== null && outM !== null) {
    const span = outM - inM
    const brk = workDay ? (span >= 240 ? plan.breakMin : 0) : span >= 480 ? 60 : span >= 240 ? 30 : 0
    r.worked = Math.max(0, span - brk)
    r.night = nightOverlap(inM, outM, w)
  }

  if (!workDay) {
    if (inM !== null) {
      if (outM !== null) {
        const hw = cutOvertime(r.worked, w)
        r.otRaw = r.worked
        r.holiday = Math.min(hw, 480)
        r.holidayOver8 = Math.max(0, hw - 480)
        r.status = '휴일근무'
      } else r.status = plan.date < today ? '퇴근 누락' : '근무 중'
    } else r.status = '휴무'
    return r
  }

  let start = plan.start!
  let end = plan.end!
  if (plan.fullLeave) {
    // 하루 휴가인 날: 잠깐 나와 찍은 기록이 있어도 지각·조퇴로 보지 않는다. 휴가를 취소하고 근무로 볼지는 사람이 정한다.
    r.status = '휴가'
    return r
  }
  if (inM === null) {
    r.status = plan.date < today ? (rec?.absent_confirmed ? '결근' : '결근(확인 전)') : plan.date === today ? '출근 전' : '예정'
    return r
  }
  const grace = Number(w.late_grace_min) || 0
  if (plan.flex) {
    // 반반차: 늦게 나왔으면 아침에 쓴 것으로, 제때 나왔으면 저녁에 쓴 것으로 본다.
    if (inM > start + grace) start += plan.flex
    else end -= plan.flex
  }
  if (inM > start + grace) r.late = inM - start
  if (outM === null) {
    r.status = plan.date < today ? '퇴근 누락' : r.late ? '지각' : '근무 중'
    return r
  }
  if (outM < end) r.early = end - outM
  r.otRaw = w.ot_basis === 'over_8h' ? Math.max(0, r.worked - 480) : Math.max(0, outM - end)
  r.ot = cutOvertime(r.otRaw, w)
  r.status = r.late && r.early ? '지각·조퇴' : r.late ? '지각' : r.early ? '조퇴' : '정상'
  return r
}

/**
 * 오늘 화면에 보여 줄 상태. 오늘 '출근 전'인데 시작 시각 + 지각 유예가 지났으면 '미출근'으로 바꾼다.
 * 지난 날의 판정은 바꾸지 않는다.
 */
export function liveStatus(r: DayResult, today: string, nowMin: number, w: Pick<WorkRules, 'late_grace_min'>): DayStatus | '미출근' {
  if (r.date === today && r.status === '출근 전' && r.plan.start !== null && nowMin > r.plan.start + (Number(w.late_grace_min) || 0)) return '미출근'
  return r.status
}

/** 그 기간에 재직한 직원인가(입사일과 퇴사일로 본다) */
/**
 * 그날 그 직원을 출퇴근 표에 올릴지.
 * 기록이 있으면 올린다. 기록이 없으면 그날 재직했고 출퇴근을 찍는 직원만 올린다.
 * 출퇴근을 찍지 않는 직원(대표원장 등)은 기록이 없는 날이 '미출근'이나 '결근(확인 전)'으로 보이지 않는다.
 */
export function listedOn(e: { hire_date: string; leave_date: string | null; status?: string; clock_exempt?: boolean }, date: string, hasRecord: boolean): boolean {
  if (hasRecord) return true
  if (e.clock_exempt) return false
  return employedIn(e, date, date)
}

export function employedIn(e: { hire_date: string; leave_date: string | null; status?: string }, from: string, to: string): boolean {
  if (!e.hire_date || e.hire_date > to) return false
  if (e.leave_date && e.leave_date < from) return false
  if (e.status === '퇴사' && !e.leave_date) return false
  return true
}

// ---------- 정정과 PIN에 쓰는 확인 ----------

/** 출퇴근 PIN: 숫자 4~6자리 */
export function pinProblem(pin: string): string | null {
  return /^\d{4,6}$/.test(pin) ? null : 'PIN은 숫자 4~6자리로 정해 주세요.'
}

/**
 * 누가 누구의 출퇴근 기록을 고칠 수 있는지. DB 함수(medipeople_private.can_fix)와 같은 규칙이다.
 * - 실장·팀장 이상만 고친다.
 * - 자기 기록은 고치지 못한다(수정 요청을 보내면 윗사람이 고친다).
 * - 자기보다 역할이 낮은 사람의 기록만 고친다. 로그인 계정이 없는 직원은 '직원'으로 본다.
 * - 대표원장의 기록은 총괄실장이 고친다(대표원장보다 높은 역할이 없어서).
 */
export function canFixAttendance(actor: { role: string | null; employeeId: string | null }, target: { employeeId: string; role: string | null }): boolean {
  const rank: Record<string, number> = { owner: 4, admin: 3, manager: 2, staff: 1, kiosk: 0 }
  const a = actor.role ? (rank[actor.role] ?? -1) : -1
  if (a < 2) return false
  if (actor.employeeId && actor.employeeId === target.employeeId) return false
  const t = Math.max(1, target.role ? (rank[target.role] ?? 1) : 1)
  if (a > t) return true
  return actor.role === 'admin' && target.role === 'owner'
}

/** 정정으로 넣는 시각을 확인한다. 없으면 null. */
export function fixProblem(v: { clock_in: string; clock_out: string; reason: string }): string | null {
  if (!v.reason.trim()) return '사유를 적어 주세요. 사유가 비면 저장할 수 없어요.'
  if (!v.clock_in && !v.clock_out) return '출근 시각이나 퇴근 시각을 넣어 주세요.'
  if (v.clock_in && hm(v.clock_in) === null) return '출근 시각을 확인해 주세요.'
  if (v.clock_out && hm(v.clock_out) === null) return '퇴근 시각을 확인해 주세요.'
  return null
}

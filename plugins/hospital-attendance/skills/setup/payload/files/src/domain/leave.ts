// ③ 휴가·연차 계산. 연차 발생(입사일 기준·회계연도 기준), 사용 일수, 남은 연차, 대체휴무, 승인 권한을 이 파일 하나에서 정한다.
// 관리용 추정이다. 실제 연차 일수와 수당은 노무사의 계산을 따른다.
// 법 규칙의 출처(근로기준법 제60조, 고용노동부 행정해석)는 docs/devlog/stage-03.md 9장에 적었다.
import { canFixAttendance, planDay, PARTIAL_LEAVES, type PlanAbsence, type PlanEmployee, type PlanLeave } from './attendance'
import { addDays, addMonthsToDate, addYears, daysBetween, diffDays, fullMonths, fullYears, toHM } from './dates'
import type { LeaveRules, Settings } from './settings'

// ---------- 휴가 종류 ----------

export const LEAVE_TYPES = ['연차', '오전반차', '오후반차', '반반차', '대체휴무', '병가', '경조사', '공가', '무급휴가', '생리휴가', '배우자 출산휴가', '가족돌봄휴가'] as const
export type LeaveType = (typeof LEAVE_TYPES)[number]

/** 병원 설정에서 끌 수 없는 종류 */
export const LEAVE_ALWAYS_ON: string[] = ['연차', '대체휴무']
/** 연차에서 빼는 종류 */
export const ANNUAL_TYPES: string[] = ['연차', '오전반차', '오후반차', '반반차']
export const COMP_TYPE = '대체휴무'

/** 신청 상태. '변경제안'은 승인하는 사람이 다른 날을 제안하고 신청한 사람의 답을 기다리는 상태다. */
export const LEAVE_STATUSES = ['신청', '승인', '반려', '취소', '변경제안'] as const
export type LeaveStatus = (typeof LEAVE_STATUSES)[number]
/** 아직 끝나지 않은 신청(남은 연차에서 '승인 대기'로 센다) */
export const OPEN_STATUSES: string[] = ['신청', '변경제안']

/** 연차 조정·대체휴무 표의 종류 */
export const GRANT_KINDS = ['연차 조정', '대체휴무 발생', '대체휴무 조정'] as const
export type GrantKind = (typeof GRANT_KINDS)[number]

/** 종류마다 화면에 보여 주는 한 줄 설명 */
export const LEAVE_NOTE: Record<LeaveType, string> = {
  연차: '연차에서 하루씩 빼요.',
  오전반차: '연차에서 0.5일을 빼요. 오후에만 근무해요.',
  오후반차: '연차에서 0.5일을 빼요. 오전에만 근무해요.',
  반반차: '연차에서 0.25일을 빼요. 병원 규정으로 두는 휴가예요.',
  대체휴무: '쉬는 날 근무해서 받은 대체휴무에서 빼요.',
  병가: '연차에서 빼지 않아요. 유급인지 무급인지는 병원 규정을 따라요.',
  경조사: '연차에서 빼지 않아요.',
  공가: '연차에서 빼지 않아요. 예비군 훈련, 건강검진처럼 공적인 일로 쉬는 날이에요.',
  무급휴가: '연차에서 빼지 않아요. 급여는 ④ 급여에서 다뤄요.',
  생리휴가: '연차에서 빼지 않아요.',
  '배우자 출산휴가': '연차에서 빼지 않아요.',
  가족돌봄휴가: '연차에서 빼지 않아요.',
}

/** 그 종류가 하루에 빼는 일수: 반차 0.5, 반반차 0.25, 나머지 1 */
export function leaveUnit(type: string): number {
  if (type === '오전반차' || type === '오후반차') return 0.5
  if (type === '반반차') return 0.25
  return 1
}

export const isPartialLeave = (type: string) => PARTIAL_LEAVES.includes(type)

/** 병원이 켜 둔 휴가 종류. 연차와 대체휴무는 늘 켜져 있다. */
export function enabledLeaveTypes(rules: Pick<LeaveRules, 'types_off'>): LeaveType[] {
  const off = rules.types_off ?? []
  return LEAVE_TYPES.filter((t) => LEAVE_ALWAYS_ON.includes(t) || !off.includes(t))
}

// ---------- 사용 일수 ----------

type DaySettings = Pick<Settings, 'holidays_extra' | 'holidays_removed'>

/**
 * 휴가로 빼는 일수. 그 직원이 근무하는 날만 세고 주말(근무 요일이 아닌 날), 공휴일, 휴직 중인 날, 재직 기간 밖은 뺀다.
 * 반차와 반반차는 하루만 고를 수 있고 그날이 근무일이면 0.5일, 0.25일이다.
 * DB 함수(medipeople_private.leave_work_days)와 같은 규칙이다.
 */
export function countLeaveDays(type: string, start: string, end: string, emp: PlanEmployee, settings: DaySettings, absences?: PlanAbsence[]): number {
  if (!start || !end || end < start) return 0
  if (isPartialLeave(type) && start !== end) return 0
  let n = 0
  for (const d of daysBetween(start, end)) if (planDay(emp, d, settings, { absences }).work) n += 1
  return n * leaveUnit(type)
}

/** 반차·반반차인 날의 근무 시각을 글로 보여 준다(예: '14:00 출근'). 근무일이 아니면 빈 글자. */
export function partialHint(type: string, date: string, emp: PlanEmployee, settings: DaySettings): string {
  if (!isPartialLeave(type) || !date) return ''
  const base = planDay(emp, date, settings)
  if (!base.work || base.start === null || base.end === null) return ''
  const p = planDay(emp, date, settings, { leaves: [{ leave_type: type, start_date: date, end_date: date }] })
  if (type === '오전반차') return `${toHM(p.start!)}에 출근해요`
  if (type === '오후반차') return `${toHM(p.end!)}에 퇴근해요`
  return `${toHM(base.start + p.flex)}에 출근하거나 ${toHM(base.end - p.flex)}에 퇴근해요`
}

// ---------- 연차 발생 ----------

/** 1년 이상 일한 사람의 한 해 연차: 15일에서 시작해 근속 3년부터 2년마다 1일을 더하고 25일에서 멈춘다(근로기준법 제60조 제4항). */
export function yearlyDays(serviceYears: number): number {
  if (serviceYears < 1) return 0
  return Math.min(25, 15 + Math.floor((serviceYears - 1) / 2))
}

/** 발생한 연차의 한 덩어리. until까지 쓸 수 있다. */
export interface LeavePart {
  label: string
  days: number
  from: string
  until: string
}

export interface Entitlement {
  basis: 'hire' | 'fiscal'
  /** 이 기간에 쓴 연차를 센다 */
  periodStart: string
  periodEnd: string
  /** 발생한 연차(일) */
  days: number
  parts: LeavePart[]
  /** 계산에 실제로 쓴 기준일(퇴사일로 당겨질 수 있다) */
  asOf: string
  /** 출근율이 80%보다 낮아 15일 대신 개근한 달만큼 센 경우 */
  lowAttendance: boolean
}

/** 지난 1년의 출근율(고르는 규칙 '출근율 80% 확인'을 켰을 때만 쓴다) */
export interface PriorAttendance {
  rate: number
  perfectMonths: number
}

export interface EntitlementOptions {
  /** 고르는 규칙 '딱 1년 일하고 퇴사하면 15일 없음': 퇴사일 뒤로는 연차가 새로 생기지 않는다 */
  exactYear?: boolean
  /** 고르는 규칙 '출근율 80% 확인': 지난 1년의 출근율. 80%보다 낮으면 개근한 달마다 1일로 센다 */
  prior?: PriorAttendance | null
  /** 근태관리 스킬: 연차 자동 계산을 끈 병원(병원 설정 leave.accrual = 'manual'). 발생 연차는 0이고, 올해 1월 1일~12월 31일의 '연차 조정'만 센다 */
  manual?: boolean
}

type Tenure = { hire_date: string; leave_date?: string | null }

const round1 = (n: number) => Math.round(n * 10) / 10
const yearOf = (iso: string) => Number(iso.slice(0, 4))

/** 입사 1년이 되기 전에 한 달 개근마다 1일씩 생기는 연차. 최대 11일. */
function monthlyDays(hire: string, until: string): number {
  return Math.min(11, fullMonths(hire, until))
}

/**
 * 기준일에 발생해 있는 연차.
 *
 * 입사일 기준
 * - 입사 1년 전: 한 달을 채울 때마다 1일(최대 11일). 입사 1년이 되는 날 전날까지 쓴다.
 * - 입사 1년부터: 입사한 날짜마다 새 기간이 시작되고 그 기간에 yearlyDays(근속연수)일이 생긴다.
 *
 * 회계연도 기준(해마다 1월 1일에 준다)
 * - 입사한 해: 한 달을 채울 때마다 1일.
 * - 다음 해: 15일 × 입사한 해에 일한 날 ÷ 365(소수 첫째 자리까지) + 입사 1년 전까지 한 달마다 1일.
 * - 그다음 해부터: yearlyDays(다 채운 회계연도 수).
 */
export function annualEntitlement(emp: Tenure, asOf: string, basis: 'hire' | 'fiscal', opts: EntitlementOptions = {}): Entitlement {
  if (opts.manual) {
    const y = asOf.slice(0, 4)
    return { basis, periodStart: `${y}-01-01`, periodEnd: `${y}-12-31`, days: 0, parts: [], asOf, lowAttendance: false }
  }
  const hire = emp.hire_date
  const at = opts.exactYear && emp.leave_date && emp.leave_date < asOf ? emp.leave_date : asOf
  const anniversary = addYears(hire, 1)
  const firstYearEnd = addDays(anniversary, -1)
  const low = opts.prior ? opts.prior.rate < 0.8 : false
  const yearly = (years: number) => (low ? Math.min(12, opts.prior!.perfectMonths) : yearlyDays(years))

  if (!hire || at < hire) return { basis, periodStart: hire || at, periodEnd: hire ? firstYearEnd : at, days: 0, parts: [], asOf: at, lowAttendance: false }

  if (basis === 'hire') {
    const years = fullYears(hire, at)
    if (years < 1) {
      const n = monthlyDays(hire, at)
      const parts = n ? [{ label: '입사 1년 전(한 달 개근마다 1일)', days: n, from: hire, until: firstYearEnd }] : []
      return { basis, periodStart: hire, periodEnd: firstYearEnd, days: n, parts, asOf: at, lowAttendance: false }
    }
    const start = addYears(hire, years)
    const end = addDays(addYears(hire, years + 1), -1)
    const days = yearly(years)
    const label = low ? '출근율 80% 미만(개근한 달마다 1일)' : `근속 ${years}년`
    return { basis, periodStart: start, periodEnd: end, days, parts: days ? [{ label, days, from: start, until: end }] : [], asOf: at, lowAttendance: low }
  }

  const hy = yearOf(hire)
  const y = yearOf(at)
  if (y <= hy) {
    const n = monthlyDays(hire, at)
    const parts = n ? [{ label: '입사 1년 전(한 달 개근마다 1일)', days: n, from: hire, until: firstYearEnd }] : []
    return { basis, periodStart: hire, periodEnd: `${hy}-12-31`, days: n, parts, asOf: at, lowAttendance: false }
  }
  if (y === hy + 1) {
    const worked = diffDays(hire, `${hy}-12-31`) + 1
    const prorated = Math.min(15, round1((15 * worked) / 365))
    const monthly = monthlyDays(hire, at < firstYearEnd ? at : firstYearEnd)
    const parts: LeavePart[] = []
    if (monthly) parts.push({ label: '입사 1년 전(한 달 개근마다 1일)', days: monthly, from: hire, until: firstYearEnd })
    if (prorated) parts.push({ label: `입사한 해에 일한 비율(${worked}일 ÷ 365)`, days: prorated, from: `${y}-01-01`, until: `${y}-12-31` })
    return { basis, periodStart: hire, periodEnd: `${y}-12-31`, days: round1(prorated + monthly), parts, asOf: at, lowAttendance: false }
  }
  const years = y - hy - 1
  const days = yearly(years)
  const label = low ? '출근율 80% 미만(개근한 달마다 1일)' : `회계연도 ${years}년을 채움`
  return {
    basis,
    periodStart: `${y}-01-01`,
    periodEnd: `${y}-12-31`,
    days,
    parts: days ? [{ label, days, from: `${y}-01-01`, until: `${y}-12-31` }] : [],
    asOf: at,
    lowAttendance: low,
  }
}

/**
 * 출근율을 볼 '지난 1년'. 15일이 생기는 기간에만 본다.
 * 입사일 기준은 바로 앞의 근속 1년, 회계연도 기준은 지난해 1월 1일~12월 31일. 볼 기간이 없으면 null.
 */
export function priorPeriod(emp: Tenure, asOf: string, basis: 'hire' | 'fiscal'): { from: string; to: string } | null {
  const hire = emp.hire_date
  if (!hire || asOf < hire) return null
  if (basis === 'hire') {
    const years = fullYears(hire, asOf)
    if (years < 1) return null
    return { from: addYears(hire, years - 1), to: addDays(addYears(hire, years), -1) }
  }
  const y = yearOf(asOf)
  if (y < yearOf(hire) + 2) return null
  return { from: `${y - 1}-01-01`, to: `${y - 1}-12-31` }
}

/**
 * 그 기간의 출근율. 근무해야 하는 날 가운데 실장이 '결근'으로 확인한 날을 뺀 비율이다.
 * 승인된 휴가와 휴직 기간은 결근이 아니다. 개근한 달은 기간의 첫날부터 한 달씩 끊어 결근이 없는 달을 센다.
 */
export function attendanceCheck(emp: PlanEmployee, from: string, to: string, absentDates: string[], settings: DaySettings, absences?: PlanAbsence[]): PriorAttendance & { workDays: number; absent: number } {
  let workDays = 0
  for (const d of daysBetween(from, to)) if (planDay(emp, d, settings, { absences }).work) workDays += 1
  const inRange = absentDates.filter((d) => d >= from && d <= to)
  const absent = new Set(inRange).size
  let perfectMonths = 0
  for (let i = 0; i < 12; i++) {
    const a = addMonthsToDate(from, i)
    const b = addDays(addMonthsToDate(from, i + 1), -1)
    if (a > to) break
    if (b > to) break
    if (!inRange.some((d) => d >= a && d <= b)) perfectMonths += 1
  }
  return { workDays, absent, rate: workDays ? (workDays - absent) / workDays : 1, perfectMonths }
}

// ---------- 남은 연차 ----------

/** 휴가 신청 한 줄에서 계산에 쓰는 칸 */
export interface LeaveUse {
  leave_type: string
  start_date: string
  end_date: string
  days: number
  status: string
}

/** 연차 조정·대체휴무 한 줄에서 계산에 쓰는 칸. 취소한 줄은 넘기지 않는다. */
export interface LeaveGrantRow {
  kind: string
  grant_date: string
  days: number
}

export interface LeaveBalance {
  entitlement: Entitlement
  /** 발생 */
  granted: number
  /** 연차 조정(더하거나 뺀 일수) */
  adjust: number
  /** 승인된 사용 */
  used: number
  /** 승인을 기다리는 신청 */
  pending: number
  /** 쓸 수 있는 날이 지나 사라진 일수(입사 1년 전의 연차를 입사 1년이 될 때까지 쓰지 않은 경우) */
  expired: number
  /** 잔여 = 발생 + 조정 − 승인된 사용 − 사라진 일수 */
  remaining: number
  /** 지금 신청할 수 있는 일수 = 잔여 − 승인 대기 */
  available: number
  /** 가장 먼저 사라지는 남은 연차와 그 날짜. 없으면 null */
  expiring: { days: number; until: string } | null
  comp: {
    /** 대체휴무 발생 */
    earned: number
    adjust: number
    used: number
    pending: number
    /** 대체휴무 잔여 = 발생 + 조정 − 승인된 대체휴무 사용 */
    remaining: number
    available: number
  }
}

const sum = (list: number[]) => list.reduce((a, b) => a + b, 0)
const fix2 = (n: number) => Math.round(n * 100) / 100

/**
 * 남은 연차와 대체휴무.
 * - 연차는 발생 기간(entitlement의 periodStart~periodEnd)에 시작한 휴가만 센다.
 * - 대체휴무는 기간 없이 쌓인 것 전부를 센다.
 * - 쓴 연차는 먼저 사라지는 덩어리부터 뺀다.
 */
export function leaveBalance(emp: Tenure, asOf: string, basis: 'hire' | 'fiscal', uses: LeaveUse[], grants: LeaveGrantRow[], opts: EntitlementOptions = {}): LeaveBalance {
  const ent = annualEntitlement(emp, asOf, basis, opts)
  const inPeriod = (d: string) => d >= ent.periodStart && d <= ent.periodEnd
  const annual = uses.filter((u) => ANNUAL_TYPES.includes(u.leave_type) && inPeriod(u.start_date))
  const approved = annual.filter((u) => u.status === '승인').sort((a, b) => a.start_date.localeCompare(b.start_date))
  const used = sum(approved.map((u) => Number(u.days) || 0))
  const pending = sum(annual.filter((u) => OPEN_STATUSES.includes(u.status)).map((u) => Number(u.days) || 0))
  const adjust = sum(grants.filter((g) => g.kind === '연차 조정' && inPeriod(g.grant_date)).map((g) => Number(g.days) || 0))

  // 쓴 연차를 먼저 사라지는 덩어리부터 뺀다. 그날 이미 기한이 지난 덩어리에서는 빼지 못한다.
  const parts = ent.parts.map((p) => ({ ...p, left: p.days })).sort((a, b) => a.until.localeCompare(b.until))
  for (const u of approved) {
    let need = Number(u.days) || 0
    for (const p of parts) {
      if (need <= 0) break
      if (u.start_date > p.until) continue
      const take = Math.min(p.left, need)
      p.left -= take
      need -= take
    }
  }
  const expired = sum(parts.filter((p) => p.until < ent.asOf).map((p) => p.left))
  const next = parts.find((p) => p.until >= ent.asOf && p.left > 0)

  const compUses = uses.filter((u) => u.leave_type === COMP_TYPE)
  const earned = sum(grants.filter((g) => g.kind === '대체휴무 발생').map((g) => Number(g.days) || 0))
  const compAdjust = sum(grants.filter((g) => g.kind === '대체휴무 조정').map((g) => Number(g.days) || 0))
  const compUsed = sum(compUses.filter((u) => u.status === '승인').map((u) => Number(u.days) || 0))
  const compPending = sum(compUses.filter((u) => OPEN_STATUSES.includes(u.status)).map((u) => Number(u.days) || 0))

  const remaining = fix2(ent.days + adjust - used - expired)
  const compRemaining = fix2(earned + compAdjust - compUsed)
  return {
    entitlement: ent,
    granted: ent.days,
    adjust: fix2(adjust),
    used: fix2(used),
    pending: fix2(pending),
    expired: fix2(expired),
    remaining,
    available: fix2(remaining - pending),
    expiring: next ? { days: fix2(next.left), until: next.until } : null,
    comp: { earned: fix2(earned), adjust: fix2(compAdjust), used: fix2(compUsed), pending: fix2(compPending), remaining: compRemaining, available: fix2(compRemaining - compPending) },
  }
}

// ---------- 신청할 때 확인 ----------

export interface LeaveDraft {
  leave_type: string
  start_date: string
  end_date: string
}

/**
 * 이미 낸 휴가와 날짜가 겹치는지. DB 함수(medipeople.leave_request)와 같은 규칙이다.
 * 하루를 통째로 쉬는 휴가와 겹치면 안 된다. 반차끼리는 같은 날 합쳐 하루를 넘지 않으면 된다.
 */
export function overlapProblem(draft: LeaveDraft, mine: LeaveUse[]): string | null {
  const live = mine.filter((u) => (u.status === '승인' || OPEN_STATUSES.includes(u.status)) && u.start_date <= draft.end_date && draft.start_date <= u.end_date)
  if (!live.length) return null
  if (!isPartialLeave(draft.leave_type) || live.some((u) => !isPartialLeave(u.leave_type))) return '그 날짜에 이미 낸 휴가가 있어요.'
  const total = leaveUnit(draft.leave_type) + sum(live.map((u) => leaveUnit(u.leave_type)))
  return total > 1 ? '그날 쓰는 반차를 합치면 하루를 넘어요. 연차로 신청해 주세요.' : null
}

/** 신청을 보내기 전에 화면이 확인한다. 문제가 없으면 null. */
export function leaveRequestProblem(draft: LeaveDraft, days: number, balance: LeaveBalance, mine: LeaveUse[], rules: Pick<LeaveRules, 'types_off'>): string | null {
  if (!enabledLeaveTypes(rules).includes(draft.leave_type as LeaveType)) return '병원에서 쓰지 않는 휴가 종류예요.'
  if (!draft.start_date || !draft.end_date) return '날짜를 골라 주세요.'
  if (draft.end_date < draft.start_date) return '끝나는 날이 시작하는 날보다 빨라요.'
  if (isPartialLeave(draft.leave_type) && draft.start_date !== draft.end_date) return '반차와 반반차는 하루만 고를 수 있어요.'
  if (days <= 0) return '고른 날이 모두 쉬는 날이에요. 근무하는 날을 골라 주세요.'
  const overlap = overlapProblem(draft, mine)
  if (overlap) return overlap
  if (ANNUAL_TYPES.includes(draft.leave_type) && days > balance.available) return `남은 연차(${balance.available}일)보다 많아요.`
  if (draft.leave_type === COMP_TYPE && days > balance.comp.available) return `남은 대체휴무(${balance.comp.available}일)보다 많아요.`
  return null
}

// ---------- 승인 권한 ----------

/**
 * 누가 누구의 휴가를 승인·반려할 수 있는지. DB 함수(medipeople_private.leave_can_decide)와 같은 규칙이다.
 * - 자기 신청은 누구도 스스로 승인하지 못한다.
 * - 병원 설정이 '총괄실장 이상만'(admin)이면 총괄실장과 대표원장만 한다. 총괄실장의 신청은 대표원장이나 다른 총괄실장이, 대표원장의 신청은 총괄실장이 한다.
 * - '윗사람'(manager)이면 출퇴근 정정과 같은 규칙이다: 실장·팀장 이상이 자기보다 역할이 낮은 사람의 신청을 승인한다.
 */
export function canDecideLeave(actor: { role: string | null; employeeId: string | null }, target: { employeeId: string; role: string | null }, approver: LeaveRules['approver']): boolean {
  if (actor.employeeId && actor.employeeId === target.employeeId) return false
  if (approver === 'manager') return canFixAttendance(actor, target)
  return actor.role === 'owner' || actor.role === 'admin'
}

// ---------- 출퇴근 판정에 넘길 자료 ----------

/** 휴가 신청 목록에서 그 직원의 승인된 휴가만 골라 planDay에 넘길 꼴로 바꾼다. */
export function approvedLeavesOf<T extends PlanLeave & { employee_id: string; status: string }>(rows: T[], employeeId: string): PlanLeave[] {
  return rows.filter((r) => r.employee_id === employeeId && r.status === '승인')
}

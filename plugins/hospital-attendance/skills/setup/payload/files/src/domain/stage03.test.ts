// ③ 휴가·연차의 정답표: 연차 발생(입사일·회계연도), 사용 일수, 남은 연차, 대체휴무, 반차와 출퇴근 판정, 휴직 기간, 승인 권한, 알림
// 정답표의 원본은 docs/curriculum/stage-03-leave.md 이다.
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { attendanceAlerts, badgeCount, leaveAlerts, sortAlerts } from './alerts'
import { evaluateDay, planDay, type PlanEmployee } from './attendance'
import { weekday } from './dates'
import { KR_HOLIDAYS } from './holidays'
import {
  annualEntitlement,
  attendanceCheck,
  canDecideLeave,
  countLeaveDays,
  enabledLeaveTypes,
  leaveBalance,
  leaveRequestProblem,
  leaveUnit,
  overlapProblem,
  partialHint,
  priorPeriod,
  yearlyDays,
  LEAVE_TYPES,
  type LeaveGrantRow,
  type LeaveUse,
} from './leave'
import { DEFAULT_SETTINGS, mergeSettings, type WorkRules } from './settings'

// 기준: 월~금 09:00~18:00, 휴게 60분
const emp: PlanEmployee = { hire_date: '2025-03-02', leave_date: null, status: '재직', work_days: ['월', '화', '수', '목', '금'], work_start: '09:00', work_end: '18:00', break_min: 60 }
const S = DEFAULT_SETTINGS
const W: WorkRules = { ...DEFAULT_SETTINGS.work, late_grace_min: 0 }
const hired = (hire_date: string, leave_date: string | null = null) => ({ hire_date, leave_date })

describe('정답표: 연차 발생(입사일 기준)', () => {
  it('2026-03-02 입사, 2026-09-15 기준 → 6일(한 달 개근마다 1일)', () => {
    const e = annualEntitlement(hired('2026-03-02'), '2026-09-15', 'hire')
    expect(e.days).toBe(6)
    expect(e.periodStart).toBe('2026-03-02')
    expect(e.periodEnd).toBe('2027-03-01')
  })
  it('2025-03-02 입사, 2026-12-01 기준 → 15일', () => {
    const e = annualEntitlement(hired('2025-03-02'), '2026-12-01', 'hire')
    expect(e.days).toBe(15)
    expect(e.periodStart).toBe('2026-03-02')
    expect(e.periodEnd).toBe('2027-03-01')
  })
  it('2024-03-02 입사, 2026-12-01 기준 → 15일(근속 2년)', () => {
    expect(annualEntitlement(hired('2024-03-02'), '2026-12-01', 'hire').days).toBe(15)
  })
  it('2023-03-02 입사, 2026-12-01 기준 → 16일(근속 3년)', () => {
    expect(annualEntitlement(hired('2023-03-02'), '2026-12-01', 'hire').days).toBe(16)
  })
  it('2000-01-01 입사 → 25일(최대)', () => {
    expect(annualEntitlement(hired('2000-01-01'), '2026-12-01', 'hire').days).toBe(25)
  })
  it('근속연수와 연차: 1년 15, 2년 15, 3년 16, 5년 17, 21년 25, 30년 25', () => {
    expect([1, 2, 3, 4, 5, 21, 30].map(yearlyDays)).toEqual([15, 15, 16, 16, 17, 25, 25])
  })
  it('입사 1년 전에는 최대 11일이고, 입사 1년이 되는 날 15일로 바뀐다', () => {
    expect(annualEntitlement(hired('2026-03-02'), '2026-04-01', 'hire').days).toBe(0)
    expect(annualEntitlement(hired('2026-03-02'), '2026-04-02', 'hire').days).toBe(1)
    expect(annualEntitlement(hired('2026-03-02'), '2027-03-01', 'hire').days).toBe(11)
    expect(annualEntitlement(hired('2026-03-02'), '2027-03-02', 'hire').days).toBe(15)
  })
})

describe('정답표: 연차 발생(회계연도 기준)', () => {
  it('2025-07-01 입사, 2026-03-10 기준 → 15.6일(2025년 근무 비율 7.6일 + 월 개근 8일)', () => {
    const e = annualEntitlement(hired('2025-07-01'), '2026-03-10', 'fiscal')
    expect(e.days).toBe(15.6)
    expect(e.parts.map((p) => p.days).sort((a, b) => a - b)).toEqual([7.6, 8])
    expect(e.periodEnd).toBe('2026-12-31')
  })
  it('2024-07-01 입사, 2026-03-10 기준 → 15일', () => {
    const e = annualEntitlement(hired('2024-07-01'), '2026-03-10', 'fiscal')
    expect(e.days).toBe(15)
    expect(e.periodStart).toBe('2026-01-01')
  })
  it('입사한 해에는 한 달 개근마다 1일', () => {
    expect(annualEntitlement(hired('2026-03-02'), '2026-09-15', 'fiscal').days).toBe(6)
  })
  it('회계연도를 3년 채우면 16일', () => {
    expect(annualEntitlement(hired('2024-07-01'), '2028-02-01', 'fiscal').days).toBe(16)
  })
})

describe('정답표: 사용 일수', () => {
  it('날짜가 맞는지: 2026-12-24는 목요일, 12-25는 성탄절, 12-28은 월요일', () => {
    expect(weekday('2026-12-24')).toBe(4)
    expect(KR_HOLIDAYS['2026-12-25']).toBe('성탄절')
    expect(weekday('2026-12-28')).toBe(1)
  })
  it('2026-12-24(목)~12-28(월) 연차 → 2일(성탄절과 주말을 뺀다)', () => {
    expect(countLeaveDays('연차', '2026-12-24', '2026-12-28', emp, S)).toBe(2)
  })
  it('반차 0.5일, 반반차 0.25일, 나머지는 하루 1일', () => {
    expect(leaveUnit('오전반차')).toBe(0.5)
    expect(leaveUnit('오후반차')).toBe(0.5)
    expect(leaveUnit('반반차')).toBe(0.25)
    expect(leaveUnit('병가')).toBe(1)
    expect(countLeaveDays('오전반차', '2026-12-24', '2026-12-24', emp, S)).toBe(0.5)
    expect(countLeaveDays('반반차', '2026-12-24', '2026-12-24', emp, S)).toBe(0.25)
  })
  it('반차는 하루만 고를 수 있고, 쉬는 날만 고르면 0일', () => {
    expect(countLeaveDays('오전반차', '2026-12-24', '2026-12-28', emp, S)).toBe(0)
    expect(countLeaveDays('연차', '2026-12-25', '2026-12-27', emp, S)).toBe(0)
  })
  it('병원이 더한 휴일과 휴직 기간도 뺀다', () => {
    const s2 = { ...S, holidays_extra: [{ date: '2026-12-24', name: '병원 휴진' }] }
    expect(countLeaveDays('연차', '2026-12-24', '2026-12-28', emp, s2)).toBe(1)
    expect(countLeaveDays('연차', '2026-12-21', '2026-12-24', emp, S, [{ start_date: '2026-12-22', end_date: '2026-12-23' }])).toBe(2)
  })
})

describe('정답표: 남은 연차와 대체휴무', () => {
  const uses: LeaveUse[] = [
    { leave_type: '연차', start_date: '2026-05-11', end_date: '2026-05-12', days: 2, status: '승인' },
    { leave_type: '오전반차', start_date: '2026-06-03', end_date: '2026-06-03', days: 0.5, status: '승인' },
    { leave_type: '연차', start_date: '2026-12-21', end_date: '2026-12-21', days: 1, status: '신청' },
    { leave_type: '대체휴무', start_date: '2026-07-06', end_date: '2026-07-06', days: 1, status: '승인' },
    { leave_type: '병가', start_date: '2026-08-03', end_date: '2026-08-04', days: 2, status: '승인' },
    { leave_type: '연차', start_date: '2026-09-01', end_date: '2026-09-01', days: 1, status: '반려' },
  ]
  const grants: LeaveGrantRow[] = [
    { kind: '연차 조정', grant_date: '2026-04-01', days: -1 },
    { kind: '대체휴무 발생', grant_date: '2026-06-06', days: 2 },
  ]
  const b = leaveBalance(hired('2025-03-02'), '2026-12-01', 'hire', uses, grants)

  it('2025-03-02 입사, 연차 2일·오전반차 승인, 연차 1일 신청 중, 연차 조정 −1일 → 사용 2.5일, 승인 대기 1일, 잔여 11.5일', () => {
    expect(b.granted).toBe(15)
    expect(b.adjust).toBe(-1)
    expect(b.used).toBe(2.5)
    expect(b.pending).toBe(1)
    expect(b.remaining).toBe(11.5)
    expect(b.available).toBe(10.5)
  })
  it('대체휴무 발생 2일, 대체휴무 1일 승인 → 대체휴무 잔여 1일', () => {
    expect(b.comp.earned).toBe(2)
    expect(b.comp.used).toBe(1)
    expect(b.comp.remaining).toBe(1)
  })
  it('병가와 반려된 신청은 연차에서 빼지 않는다', () => {
    expect(b.used).toBe(2.5)
  })
  it('지난 기간에 쓴 연차는 이번 기간에서 빼지 않는다', () => {
    const old: LeaveUse[] = [{ leave_type: '연차', start_date: '2026-02-02', end_date: '2026-02-03', days: 2, status: '승인' }]
    expect(leaveBalance(hired('2025-03-02'), '2026-12-01', 'hire', old, []).remaining).toBe(15)
  })
  it('잔여보다 많이 신청하면 막는다', () => {
    const draft = { leave_type: '연차', start_date: '2027-01-04', end_date: '2027-01-19' }
    expect(leaveRequestProblem(draft, 11, b, uses, S.leave)).toContain('남은 연차')
    expect(leaveRequestProblem({ ...draft, end_date: '2027-01-15' }, 10, b, uses, S.leave)).toBeNull()
    expect(leaveRequestProblem({ leave_type: '대체휴무', start_date: '2027-01-04', end_date: '2027-01-05' }, 2, b, uses, S.leave)).toContain('남은 대체휴무')
  })
  it('겹치는 날짜: 하루 휴가와는 겹칠 수 없고, 반차끼리는 합쳐 하루까지', () => {
    expect(overlapProblem({ leave_type: '연차', start_date: '2026-05-12', end_date: '2026-05-13' }, uses)).toContain('이미 낸 휴가')
    expect(overlapProblem({ leave_type: '오후반차', start_date: '2026-06-03', end_date: '2026-06-03' }, uses)).toBeNull()
    expect(overlapProblem({ leave_type: '연차', start_date: '2026-06-03', end_date: '2026-06-03' }, uses)).toContain('이미 낸 휴가')
    const two: LeaveUse[] = [...uses, { leave_type: '오후반차', start_date: '2026-06-03', end_date: '2026-06-03', days: 0.5, status: '신청' }]
    expect(overlapProblem({ leave_type: '반반차', start_date: '2026-06-03', end_date: '2026-06-03' }, two)).toContain('하루를 넘어요')
    expect(overlapProblem({ leave_type: '연차', start_date: '2026-09-01', end_date: '2026-09-01' }, uses)).toBeNull()
  })
  it('회계연도 기준: 입사 1년 전의 연차를 입사 1년이 될 때까지 쓰지 않으면 사라진다', () => {
    // 2025-07-01 입사. 한 달 개근 연차 11일은 2026-06-30까지, 비례 연차 7.6일은 2026-12-31까지 쓴다.
    const used3: LeaveUse[] = [{ leave_type: '연차', start_date: '2026-02-02', end_date: '2026-02-04', days: 3, status: '승인' }]
    const before = leaveBalance(hired('2025-07-01'), '2026-06-30', 'fiscal', used3, [])
    expect(before.granted).toBe(18.6)
    expect(before.remaining).toBe(15.6)
    expect(before.expiring).toEqual({ days: 8, until: '2026-06-30' })
    const after = leaveBalance(hired('2025-07-01'), '2026-07-01', 'fiscal', used3, [])
    expect(after.expired).toBe(8)
    expect(after.remaining).toBe(7.6)
  })
})

describe('고르는 규칙 네 가지(병원 설정에서 켠다)', () => {
  it('딱 1년 일하고 퇴사: 끄면 15일, 켜면 15일이 생기지 않고 11일', () => {
    const left = hired('2025-03-02', '2026-03-01')
    expect(annualEntitlement(left, '2026-03-10', 'hire').days).toBe(15)
    expect(annualEntitlement(left, '2026-03-10', 'hire', { exactYear: true }).days).toBe(11)
    // 하루 더 일하면(366일째 재직) 켜도 15일
    expect(annualEntitlement(hired('2025-03-02', '2026-03-02'), '2026-03-10', 'hire', { exactYear: true }).days).toBe(15)
  })
  it('출근율 80% 확인: 지난 1년의 출근율이 80%보다 낮으면 개근한 달마다 1일', () => {
    const p = priorPeriod(hired('2025-03-02'), '2026-12-01', 'hire')
    expect(p).toEqual({ from: '2025-03-02', to: '2026-03-01' })
    expect(annualEntitlement(hired('2025-03-02'), '2026-12-01', 'hire', { prior: { rate: 0.79, perfectMonths: 7 } }).days).toBe(7)
    expect(annualEntitlement(hired('2025-03-02'), '2026-12-01', 'hire', { prior: { rate: 0.8, perfectMonths: 7 } }).days).toBe(15)
    expect(priorPeriod(hired('2026-03-02'), '2026-12-01', 'hire')).toBeNull()
    expect(priorPeriod(hired('2024-07-01'), '2026-03-10', 'fiscal')).toEqual({ from: '2025-01-01', to: '2025-12-31' })
  })
  it('출근율: 결근으로 확인한 날만 빼고, 결근이 없는 달을 개근한 달로 센다', () => {
    const c = attendanceCheck(emp, '2025-03-02', '2026-03-01', ['2025-04-07', '2025-04-08', '2025-09-01'], S)
    expect(c.absent).toBe(3)
    expect(c.perfectMonths).toBe(10)
    expect(c.rate).toBeGreaterThan(0.98)
    expect(c.workDays).toBeGreaterThan(240)
  })
  it('설정에 칸이 없으면 기본값: 입사일 기준, 총괄실장 이상 승인, 네 규칙 모두 꺼짐', () => {
    const s = mergeSettings({ hospital: { name: '가짜병원' } })
    expect(s.leave).toEqual({ basis: 'hire', types_off: [], approver: 'admin', opt_expiry: false, opt_attendance_rate: false, opt_exact_year: false, opt_reschedule: false, accrual: 'auto', staff_short: 'ask' })
    expect(mergeSettings({ leave: { basis: 'fiscal' } }).leave.approver).toBe('admin')
  })
  it('휴가 종류 12가지 가운데 끈 것은 빠지고, 연차와 대체휴무는 끌 수 없다', () => {
    expect(LEAVE_TYPES).toHaveLength(12)
    const on = enabledLeaveTypes({ types_off: ['연차', '대체휴무', '반반차', '생리휴가'] })
    expect(on).toContain('연차')
    expect(on).toContain('대체휴무')
    expect(on).not.toContain('반반차')
    expect(on).toHaveLength(10)
  })
})

describe('②와 잇기: 승인된 휴가와 휴직 기간이 출퇴근 판정에 들어간다', () => {
  const DAY = '2026-10-06' // 화요일
  const NEXT = '2026-10-12'
  const leave = (leave_type: string, start_date = DAY, end_date = DAY) => ({ leave_type, start_date, end_date })

  it('넘기지 않으면 ②와 똑같다: 기록이 없는 지난 근무일은 결근(확인 전)', () => {
    expect(evaluateDay(planDay(emp, DAY, S), null, W, NEXT).status).toBe('결근(확인 전)')
  })
  it('연차를 승인받은 날은 기록이 없어도 결근이 아니라 휴가', () => {
    const r = evaluateDay(planDay(emp, DAY, S, { leaves: [leave('연차', '2026-10-05', '2026-10-07')] }), null, W, NEXT)
    expect(r.status).toBe('휴가')
    expect(r.plan.leave).toBe('연차')
  })
  it('오늘이 휴가인 날도 출근 전이 아니라 휴가', () => {
    expect(evaluateDay(planDay(emp, DAY, S, { leaves: [leave('병가')] }), null, W, DAY).status).toBe('휴가')
  })
  it('오전반차를 승인한 날 13:55 출근, 18:00 퇴근 → 지각이 아니라 정상', () => {
    const p = planDay(emp, DAY, S, { leaves: [leave('오전반차')] })
    expect(p.start).toBe(14 * 60)
    const r = evaluateDay(p, { clock_in: '13:55', clock_out: '18:00' }, W, NEXT)
    expect(r.status).toBe('정상')
    expect(r.late).toBe(0)
    expect(r.worked).toBe(245)
  })
  it('오전반차인 날 14:10 출근 → 지각 10분', () => {
    const r = evaluateDay(planDay(emp, DAY, S, { leaves: [leave('오전반차')] }), { clock_in: '14:10', clock_out: '18:00' }, W, NEXT)
    expect(r.status).toBe('지각')
    expect(r.late).toBe(10)
  })
  it('오후반차를 승인한 날 09:00 출근, 13:00 퇴근 → 조퇴가 아니라 정상', () => {
    const p = planDay(emp, DAY, S, { leaves: [leave('오후반차')] })
    expect(p.end).toBe(13 * 60)
    const r = evaluateDay(p, { clock_in: '09:00', clock_out: '13:00' }, W, NEXT)
    expect(r.status).toBe('정상')
    expect(r.early).toBe(0)
  })
  it('반반차: 11:00 출근이면 아침에 쓴 것으로, 09:00 출근 16:00 퇴근이면 저녁에 쓴 것으로 보아 둘 다 정상', () => {
    const p = planDay(emp, DAY, S, { leaves: [leave('반반차')] })
    expect(p.flex).toBe(120)
    expect(evaluateDay(p, { clock_in: '11:00', clock_out: '18:00' }, W, NEXT).status).toBe('정상')
    expect(evaluateDay(p, { clock_in: '09:00', clock_out: '16:00' }, W, NEXT).status).toBe('정상')
    expect(evaluateDay(p, { clock_in: '11:20', clock_out: '18:00' }, W, NEXT).late).toBe(20)
  })
  it('하루 휴가인 날에 잠깐 나와 찍어도 휴가이고 지각·조퇴를 매기지 않는다(찍은 시간은 남긴다)', () => {
    const r = evaluateDay(planDay(emp, DAY, S, { leaves: [leave('연차')] }), { clock_in: '11:52', clock_out: '14:35' }, W, NEXT)
    expect(r.status).toBe('휴가')
    expect([r.late, r.early, r.ot]).toEqual([0, 0, 0])
    expect(r.worked).toBe(163)
  })
  it('반차인데 기록이 없으면 그대로 결근(확인 전)', () => {
    expect(evaluateDay(planDay(emp, DAY, S, { leaves: [leave('오전반차')] }), null, W, NEXT).status).toBe('결근(확인 전)')
  })
  it('오전반차와 오후반차를 같은 날 쓰면 하루 휴가와 같다', () => {
    const p = planDay(emp, DAY, S, { leaves: [leave('오전반차'), leave('오후반차')] })
    expect(p.fullLeave).toBe(true)
    expect(evaluateDay(p, null, W, NEXT).status).toBe('휴가')
  })
  it('쉬는 날에 걸친 휴가는 휴무 그대로', () => {
    const r = evaluateDay(planDay(emp, '2026-10-10', S, { leaves: [leave('연차', '2026-10-09', '2026-10-12')] }), null, W, NEXT)
    expect(r.status).toBe('휴무')
    expect(r.plan.leave).toBeNull()
  })
  it('반차 시각 안내: 오전반차는 14:00 출근, 오후반차는 13:00 퇴근', () => {
    expect(partialHint('오전반차', DAY, emp, S)).toContain('14:00')
    expect(partialHint('오후반차', DAY, emp, S)).toContain('13:00')
    expect(partialHint('반반차', DAY, emp, S)).toContain('11:00')
    expect(partialHint('연차', DAY, emp, S)).toBe('')
  })
  it('휴직 기간을 적은 직원은 그 기간만 휴직이고, 기간 밖의 날은 평소처럼 판정한다', () => {
    const onLeave: PlanEmployee = { ...emp, status: '휴직' }
    const absences = [{ start_date: '2026-10-06', end_date: '2026-10-07' }]
    expect(planDay(onLeave, '2026-10-06', S, { absences }).off).toBe('휴직')
    expect(evaluateDay(planDay(onLeave, '2026-10-07', S, { absences }), null, W, NEXT).status).toBe('휴무')
    expect(evaluateDay(planDay(onLeave, '2026-10-08', S, { absences }), null, W, NEXT).status).toBe('결근(확인 전)')
    expect(evaluateDay(planDay(onLeave, '2026-10-09', S, { absences }), null, W, NEXT).status).toBe('휴무') // 한글날
  })
  it('끝나는 날이 빈 휴직 기간은 시작한 날부터 계속 휴직', () => {
    const absences = [{ start_date: '2026-10-06', end_date: null }]
    expect(planDay(emp, '2026-12-01', S, { absences }).off).toBe('휴직')
    expect(planDay(emp, '2026-10-02', S, { absences }).off).toBeNull()
  })
  it('휴직 기간을 적지 않은 직원은 ②처럼 지금 상태로 본다', () => {
    expect(planDay({ ...emp, status: '휴직' }, DAY, S, { absences: [] }).off).toBe('휴직')
    expect(planDay({ ...emp, status: '휴직' }, DAY, S).off).toBe('휴직')
  })
})

describe('승인 권한', () => {
  const staff = { employeeId: 'e-staff', role: 'staff' }
  const manager = { employeeId: 'e-manager', role: 'manager' }
  const admin = { employeeId: 'e-admin', role: 'admin' }
  const owner = { employeeId: 'e-owner', role: 'owner' }

  it('기본(총괄실장 이상만): 실장·팀장은 승인하지 못하고 총괄실장과 대표원장만 한다', () => {
    expect(canDecideLeave(manager, staff, 'admin')).toBe(false)
    expect(canDecideLeave(admin, staff, 'admin')).toBe(true)
    expect(canDecideLeave(owner, manager, 'admin')).toBe(true)
    expect(canDecideLeave(staff, staff, 'admin')).toBe(false)
  })
  it('자기 신청은 누구도 스스로 승인하지 못한다', () => {
    expect(canDecideLeave(admin, admin, 'admin')).toBe(false)
    expect(canDecideLeave(owner, owner, 'admin')).toBe(false)
    expect(canDecideLeave(manager, manager, 'manager')).toBe(false)
  })
  it('총괄실장의 신청은 대표원장이, 대표원장의 신청은 총괄실장이 승인한다', () => {
    expect(canDecideLeave(owner, admin, 'admin')).toBe(true)
    expect(canDecideLeave(admin, owner, 'admin')).toBe(true)
    expect(canDecideLeave(admin, owner, 'manager')).toBe(true)
  })
  it('윗사람 방식: 실장·팀장이 직원의 신청을 승인하고, 같은 역할끼리는 하지 못한다', () => {
    expect(canDecideLeave(manager, staff, 'manager')).toBe(true)
    expect(canDecideLeave(manager, { employeeId: 'e-manager-2', role: 'manager' }, 'manager')).toBe(false)
    expect(canDecideLeave(manager, admin, 'manager')).toBe(false)
    expect(canDecideLeave(staff, { employeeId: 'e-staff-2', role: 'staff' }, 'manager')).toBe(false)
    // 로그인 계정이 없는 직원은 '직원'으로 본다
    expect(canDecideLeave(manager, { employeeId: 'e-none', role: null }, 'manager')).toBe(true)
  })
})

describe('알림 모아 보기', () => {
  const base = { days: 1, decided_at: null, decided_name: null, decide_note: null, proposed_start: null, proposed_end: null, created_at: '2026-12-01T01:00:00Z' }
  const rows = [
    { ...base, id: 'a', employee_id: 'e-staff', leave_type: '연차', start_date: '2026-12-21', end_date: '2026-12-21', status: '신청', employee: { name: '가짜직원' } },
    { ...base, id: 'b', employee_id: 'e-staff', leave_type: '연차', start_date: '2026-12-09', end_date: '2026-12-09', status: '신청', employee: { name: '가짜직원' } },
    { ...base, id: 'c', employee_id: 'e-admin', leave_type: '연차', start_date: '2026-12-22', end_date: '2026-12-22', status: '신청', employee: { name: '가짜총괄' } },
    { ...base, id: 'd', employee_id: 'e-admin', leave_type: '병가', start_date: '2026-11-20', end_date: '2026-11-20', status: '승인', decided_at: '2026-12-02T03:00:00Z', decided_name: '가짜원장', employee: { name: '가짜총괄' } },
    { ...base, id: 'e', employee_id: 'e-admin', leave_type: '연차', start_date: '2026-12-28', end_date: '2026-12-28', status: '변경제안', decided_at: '2026-12-03T03:00:00Z', proposed_start: '2026-12-29', proposed_end: '2026-12-29', decide_note: '그날 진료가 많아요', employee: { name: '가짜총괄' } },
    { ...base, id: 'f', employee_id: 'e-admin', leave_type: '연차', start_date: '2026-10-01', end_date: '2026-10-01', status: '반려', decided_at: '2026-10-01T03:00:00Z', employee: { name: '가짜총괄' } },
    // g: 승인하는 사람이 취소(처리한 때와 고친 때가 같다). h: 승인받은 뒤 내가 스스로 취소(고친 때만 뒤다).
    { ...base, id: 'g', employee_id: 'e-admin', leave_type: '연차', start_date: '2026-12-01', end_date: '2026-12-01', status: '취소', decided_at: '2026-12-04T03:00:00.123Z', updated_at: '2026-12-04T03:00:00.123Z', decide_note: '진료 일정이 바뀌었어요', decided_name: '가짜원장', employee: { name: '가짜총괄' } },
    { ...base, id: 'h', employee_id: 'e-admin', leave_type: '연차', start_date: '2026-12-30', end_date: '2026-12-30', status: '취소', decided_at: '2026-12-04T03:00:00Z', updated_at: '2026-12-05T01:00:00Z', decided_name: '가짜원장', employee: { name: '가짜총괄' } },
  ]
  const alerts = leaveAlerts(rows, 'e-admin', new Set(['e-staff']), '2026-12-08', '2026-11-24T00:00:00Z')

  it('승인할 수 있는 신청은 처리할 일이고, 이틀 안에 시작하면 눈에 띄게 한다', () => {
    const todo = alerts.filter((a) => a.id.startsWith('leave-todo'))
    expect(todo.map((a) => a.id)).toEqual(['leave-todo-a', 'leave-todo-b'])
    expect(todo.find((a) => a.id === 'leave-todo-b')?.tone).toBe('warn')
    expect(todo.find((a) => a.id === 'leave-todo-a')?.tone).toBe('info')
  })
  it('내 신청은 내 할 일에 오르지 않는다(스스로 승인하지 못해서)', () => {
    expect(alerts.some((a) => a.id === 'leave-todo-c')).toBe(false)
  })
  it('내 신청이 처리되면 소식으로, 날짜를 바꾸자는 제안은 할 일로 온다. 오래된 소식은 빠진다', () => {
    expect(alerts.find((a) => a.id === 'leave-news-d-승인')?.group).toBe('news')
    expect(alerts.find((a) => a.id === 'leave-move-e')?.group).toBe('todo')
    expect(alerts.some((a) => a.id.includes('-f-'))).toBe(false)
  })
  it('승인하는 사람이 취소한 내 휴가는 소식으로 오고, 내가 스스로 취소한 휴가는 오지 않는다', () => {
    expect(alerts.find((a) => a.id === 'leave-news-g-취소')?.title).toBe('승인된 휴가가 취소됐어요')
    expect(alerts.some((a) => a.id.includes('-h-'))).toBe(false)
  })
  it('출퇴근: 고칠 수 있는 직원의 수정 요청은 할 일, 내 기록이 고쳐지면 소식. 내 요청을 승인해 고친 것은 한 번만 알린다', () => {
    const reqs = [
      { id: 'r1', employee_id: 'e-staff', work_date: '2026-12-01', status: '신청', decided_at: null, decided_name: null, decide_note: null, created_at: '2026-12-02T00:00:00Z', employee: { name: '가짜직원' } },
      { id: 'r2', employee_id: 'e-admin', work_date: '2026-12-01', status: '승인', decided_at: '2026-12-03T00:00:00Z', decided_name: '가짜원장', decide_note: null, created_at: '2026-12-02T00:00:00Z', employee: { name: '가짜총괄' } },
    ]
    const fixes = [
      { id: 'c1', employee_id: 'e-admin', work_date: '2026-12-01', kind: '요청 승인', reason: '깜빡함', request_id: 'r2', actor_name: '가짜원장', created_at: '2026-12-03T00:00:00Z' },
      { id: 'c2', employee_id: 'e-admin', work_date: '2026-12-04', kind: '정정', reason: '퇴근을 안 찍음', request_id: null, actor_name: '가짜원장', created_at: '2026-12-05T00:00:00Z' },
      { id: 'c3', employee_id: 'e-staff', work_date: '2026-12-04', kind: '정정', reason: '다른 직원', request_id: null, actor_name: '가짜총괄', created_at: '2026-12-05T00:00:00Z' },
    ]
    const out = attendanceAlerts(reqs, fixes, 'e-admin', new Set(['e-staff']), '2026-11-24T00:00:00Z')
    expect(out.map((a) => a.id).sort()).toEqual(['att-fix-c2', 'att-news-r2', 'att-todo-r1'])
  })
  it('처리할 일이 먼저 오고, 메뉴 옆 숫자는 할 일 전부와 새 소식만 센다', () => {
    const sorted = sortAlerts(alerts)
    expect(sorted[0].group).toBe('todo')
    expect(sorted[sorted.length - 1].group).toBe('news')
    expect(badgeCount(alerts, '2026-12-05T00:00:00Z')).toBe(3)
    expect(badgeCount(alerts, '2026-12-01T00:00:00Z')).toBe(5)
  })
})

describe('DB의 공휴일 표가 화면의 표와 같은지', () => {
  it('supabase/migrations/att_03_leave.sql의 공휴일과 KR_HOLIDAYS가 날짜와 이름까지 같다', () => {
    const sql = readFileSync('supabase/migrations/att_03_leave.sql', 'utf8')
    const block = sql.slice(sql.indexOf('insert into medipeople_private.holidays'))
    const seed = [...block.slice(0, block.indexOf(';')).matchAll(/\('(\d{4}-\d{2}-\d{2})', '([^']+)'\)/g)].map((m) => [m[1], m[2]])
    expect(Object.fromEntries(seed)).toEqual(KR_HOLIDAYS)
    expect(seed).toHaveLength(Object.keys(KR_HOLIDAYS).length)
  })
})

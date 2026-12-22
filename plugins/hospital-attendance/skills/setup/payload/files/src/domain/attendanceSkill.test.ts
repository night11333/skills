// 근태관리 스킬에서 더한 것의 정답표: 필수 인원 확인, 연차 자동 계산 끄기.
import { describe, expect, it } from 'vitest'
import { leaveBalance } from './leave'
import { DEFAULT_SETTINGS, mergeSettings } from './settings'
import { staffingGaps } from './schedule'
import { leaveShortage, shortText, staffingNeed, type StaffPerson } from './staffing'

// 2026-12-28은 월요일, 2026-12-26은 토요일이다.
const MON = '2026-12-28'
const SAT = '2026-12-26'
const weekdays = (d: string) => ![0, 6].includes(new Date(`${d}T00:00:00Z`).getUTCDay())
const person = (id: string, leaveOn: string[] = [], dept = '데스크'): StaffPerson => ({ id, dept, works: weekdays, fullLeave: (d) => leaveOn.includes(d) })

describe('필수 인원 확인', () => {
  const staffing = { 데스크: [2, 2, 2, 2, 2, 1, 0] }
  const a = person('A')
  const b = person('B')
  const c = person('C', [MON]) // C는 이미 그날 휴가를 승인받았다
  const people = [a, b, c]

  it('요일별 필수 인원은 월요일부터 일곱 칸이다', () => {
    expect(staffingNeed(staffing, '데스크', MON)).toBe(2)
    expect(staffingNeed(staffing, '데스크', SAT)).toBe(1)
    expect(staffingNeed(staffing, '간호', MON)).toBe(0)
  })

  it('정답표: 데스크 필수 2명, 근무자 3명 가운데 1명은 이미 휴가. B가 신청하면 A 한 명만 남아 걸린다', () => {
    const short = leaveShortage(b, '연차', MON, MON, people, staffing)
    expect(short).toEqual([{ date: MON, dept: '데스크', need: 2, have: 1 }])
    expect(shortText(short)).toBe('12월 28일 데스크 1명(필수 2명)')
  })

  it('반차는 근무로 세니 확인하지 않는다', () => {
    expect(leaveShortage(b, '오전반차', MON, MON, people, staffing)).toEqual([])
  })

  it('C의 휴가가 없으면 두 명이 남아 걸리지 않는다', () => {
    expect(leaveShortage(b, '연차', MON, MON, [a, b, person('C')], staffing)).toEqual([])
  })

  it('신청한 사람이 쉬는 날(토요일)과 필수 인원이 0인 날은 보지 않는다', () => {
    expect(leaveShortage(b, '연차', SAT, '2026-12-27', people, staffing)).toEqual([])
  })

  it('설정에 필수 인원이 없으면 빈 값이고, 기본 승인 방식은 한 번 더 묻고 승인이다', () => {
    expect(mergeSettings({}).staffing).toEqual({})
    expect(DEFAULT_SETTINGS.leave.staff_short).toBe('ask')
  })
})

describe('연차 자동 계산 끄기(manual)', () => {
  const emp = { hire_date: '2020-03-02' }
  const uses = [{ leave_type: '연차', start_date: '2026-05-04', end_date: '2026-05-05', days: 2, status: '승인' }]
  const grants = [{ kind: '연차 조정', grant_date: '2026-03-10', days: 15 }]

  it('켜 두면 입사일 기준으로 계산한 연차에 조정을 더한다', () => {
    const b = leaveBalance(emp, '2026-12-28', 'hire', uses, grants)
    expect(b.granted).toBeGreaterThan(0)
    expect(b.remaining).toBe(b.granted + 15 - 2)
  })

  it('끄면 올해의 연차 조정만 센다: 조정 15일 - 쓴 2일 = 13일', () => {
    const b = leaveBalance(emp, '2026-12-28', 'hire', uses, grants, { manual: true })
    expect(b.granted).toBe(0)
    expect(b.adjust).toBe(15)
    expect(b.remaining).toBe(13)
    expect(b.entitlement.periodStart).toBe('2026-01-01')
    expect(b.entitlement.periodEnd).toBe('2026-12-31')
  })

  it('지난해의 조정은 세지 않는다', () => {
    const b = leaveBalance(emp, '2026-12-28', 'hire', uses, [{ kind: '연차 조정', grant_date: '2025-06-01', days: 15 }], { manual: true })
    expect(b.remaining).toBe(-2)
  })
})

describe('근무표의 모자라는 날', () => {
  // 2027-01-01(금, 신정)과 01-02(토). 데스크 필수 인원은 금 2명, 토 1명
  const staffing = { 데스크: [2, 2, 2, 2, 2, 1, 0] }
  const off = (date: string) => ({ date, work: null, fullLeave: false }) as never
  const people = [{ dept: '데스크', plans: [off('2027-01-01'), off('2027-01-02')] }]
  it('쉬는 사람만 있으면 두 날 모두 모자란다', () => {
    expect(staffingGaps(people, ['2027-01-01', '2027-01-02'], staffing).map((g) => g.date)).toEqual(['2027-01-01', '2027-01-02'])
  })
  it('공휴일(신정)은 병원이 쉬는 날이라 세지 않는다', () => {
    expect(staffingGaps(people, ['2027-01-01', '2027-01-02'], staffing, (d) => d === '2027-01-01').map((g) => g.date)).toEqual(['2027-01-02'])
  })
})

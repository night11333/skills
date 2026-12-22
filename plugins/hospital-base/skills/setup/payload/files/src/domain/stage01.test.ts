// ① 바탕의 정답표: 근속, 비밀번호 규칙, 역할 바꾸기 규칙, 설정 기본값, 공휴일
import { describe, expect, it } from 'vitest'
import { fullYears } from './dates'
import { holidayName, holidaysOfYear } from './holidays'
import { loginIdProblem, toLoginEmail, toLoginId } from './loginId'
import { passwordProblem } from './password'
import { canChangeRole, roleAtLeast } from './roles'
import { cleanList, DEFAULT_SETTINGS, mergeSettings } from './settings'
import { tenureLabel, tenureYears } from './tenure'

describe('근속', () => {
  it('2025-03-10 입사자는 2026-03-09에 0년, 2026-03-10에 1년', () => {
    expect(tenureYears('2025-03-10', '2026-03-09')).toBe(0)
    expect(tenureYears('2025-03-10', '2026-03-10')).toBe(1)
  })
  it('다 채운 해만 센다', () => {
    expect(tenureYears('2020-01-01', '2026-12-31')).toBe(6)
    expect(tenureYears('2020-01-01', '2027-01-01')).toBe(7)
  })
  it('2월 29일 입사자는 평년에 2월 28일에 한 해를 채운다', () => {
    expect(fullYears('2024-02-29', '2025-02-27')).toBe(0)
    expect(fullYears('2024-02-29', '2025-02-28')).toBe(1)
  })
  it('퇴사일이 있으면 퇴사일까지만 센다', () => {
    expect(tenureYears('2020-05-01', '2026-12-07', '2023-04-30')).toBe(2)
    expect(tenureYears('2020-05-01', '2026-12-07', '2023-05-01')).toBe(3)
  })
  it('입사 전이면 0년', () => {
    expect(tenureYears('2027-01-01', '2026-12-07')).toBe(0)
    expect(tenureLabel('2027-01-01', '2026-12-07')).toBe('입사 전')
  })
  it('화면 표시: 1년이 안 되면 달로', () => {
    expect(tenureLabel('2026-09-07', '2026-12-07')).toBe('3개월')
    expect(tenureLabel('2025-03-10', '2026-03-10')).toBe('1년')
    expect(tenureLabel('2025-03-10', '2026-12-07')).toBe('1년 8개월')
  })
})

describe('비밀번호 규칙', () => {
  it('8자 이상, 글자와 숫자를 섞는다', () => {
    expect(passwordProblem('abc1234')).not.toBeNull() // 7자
    expect(passwordProblem('abcdefgh')).not.toBeNull() // 숫자 없음
    expect(passwordProblem('12345678')).not.toBeNull() // 글자 없음
    expect(passwordProblem('abcd 1234')).not.toBeNull() // 빈칸
    expect(passwordProblem('abcd1234')).toBeNull()
    expect(passwordProblem('병원사람들2026')).toBeNull()
  })
})

describe('역할', () => {
  it('역할 높낮이', () => {
    expect(roleAtLeast('owner', 'admin')).toBe(true)
    expect(roleAtLeast('manager', 'admin')).toBe(false)
    expect(roleAtLeast('kiosk', 'staff')).toBe(false)
    expect(roleAtLeast(null, 'kiosk')).toBe(false)
  })
  it('직원과 실장·팀장은 역할을 바꾸지 못한다', () => {
    expect(canChangeRole({ role: 'staff', isSelf: false }, 'staff', 'manager')).toBe(false)
    expect(canChangeRole({ role: 'manager', isSelf: true }, 'manager', 'admin')).toBe(false)
    expect(canChangeRole({ role: 'manager', isSelf: false }, 'staff', 'manager')).toBe(false)
  })
  it('자기 역할은 바꾸지 못한다', () => {
    expect(canChangeRole({ role: 'admin', isSelf: true }, 'admin', 'owner')).toBe(false)
    expect(canChangeRole({ role: 'owner', isSelf: true }, 'owner', 'admin')).toBe(false)
  })
  it('총괄실장은 대표원장 계정을 바꾸지 못하고, 대표원장으로 올리지도 못한다', () => {
    expect(canChangeRole({ role: 'admin', isSelf: false }, 'owner', 'admin')).toBe(false)
    expect(canChangeRole({ role: 'admin', isSelf: false }, 'staff', 'owner')).toBe(false)
    expect(canChangeRole({ role: 'admin', isSelf: false }, 'staff', 'manager')).toBe(true)
    expect(canChangeRole({ role: 'owner', isSelf: false }, 'admin', 'owner')).toBe(true)
  })
})

describe('병원 설정', () => {
  it('빠진 칸은 기본값으로 채운다', () => {
    const s = mergeSettings({ hospital: { name: '가짜의원' }, work: { late_grace_min: 5 } })
    expect(s.hospital.name).toBe('가짜의원')
    expect(s.hospital.phone).toBe('')
    expect(s.work.late_grace_min).toBe(5)
    expect(s.work.weekly_limit_hours).toBe(52)
    expect(s.departments).toEqual(DEFAULT_SETTINGS.departments)
  })
  it('빈 값이 와도 기본값이 나온다', () => {
    expect(mergeSettings(null)).toEqual(DEFAULT_SETTINGS)
  })
  it('목록에서 빈 줄과 겹치는 이름을 뺀다', () => {
    expect(cleanList(['진료', ' 간호 ', '', '진료'])).toEqual(['진료', '간호'])
  })
})

describe('공휴일', () => {
  it('병원이 더한 날은 휴일, 뺀 날은 평일', () => {
    const s = { holidays_extra: [{ date: '2026-12-31', name: '병원 휴진' }], holidays_removed: ['2026-12-25'] }
    expect(holidayName('2026-12-31', s)).toBe('병원 휴진')
    expect(holidayName('2026-12-25', s)).toBeNull()
    expect(holidayName('2026-12-25')).toBe('성탄절')
  })
  it('해마다 목록을 날짜 순서로 준다', () => {
    const list = holidaysOfYear(2026)
    expect(list.length).toBeGreaterThan(10)
    expect(list[0].date).toBe('2026-01-01')
    expect([...list].sort((a, b) => a.date.localeCompare(b.date))).toEqual(list)
  })
})

describe('로그인 아이디', () => {
  it('영문 소문자와 숫자 2~30자만 받는다', () => {
    expect(loginIdProblem('owner')).toBeNull()
    expect(loginIdProblem('desk-01')).toBeNull()
    expect(loginIdProblem('a')).not.toBeNull()
    expect(loginIdProblem('Owner')).not.toBeNull()
    expect(loginIdProblem('원장')).not.toBeNull()
    expect(loginIdProblem('a..b')).not.toBeNull()
    expect(loginIdProblem('owner@x.com')).not.toBeNull()
    expect(loginIdProblem('a'.repeat(31))).not.toBeNull()
  })
  it('아이디는 없는 주소를 붙인 이메일 꼴로 바꾸고, 보여 줄 때는 아이디만 보여 준다', () => {
    expect(toLoginEmail(' Owner ')).toBe('owner@medipeople.test')
    expect(toLoginId('owner@medipeople.test')).toBe('owner')
    expect(toLoginId(toLoginEmail('desk-01'))).toBe('desk-01')
  })
  it('@가 들어 있으면 이메일로 보고 그대로 쓴다(다른 프로그램에서 만든 계정)', () => {
    expect(toLoginEmail('A@Example.com')).toBe('a@example.com')
    expect(toLoginId('a@example.com')).toBe('a@example.com')
    expect(toLoginId(null)).toBe('')
  })
})

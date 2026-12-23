// 근무표 자동 작성의 정답표. 직원은 실습 파일 12h-04-staff.xlsx와 같다.
import { describe, expect, it } from 'vitest'
import { autoSchedule, type AutoEmployee } from './autoSchedule'
import { daysBetween } from './dates'
import { DEFAULT_SETTINGS } from './settings'

const raw: [string, string, string, string, string, string, number][] = [
  ['1001', '한지수', '데스크', '월화수목금', '09:00', '18:00', 60],
  ['1002', '오세린', '데스크', '월화수목금', '09:00', '18:00', 60],
  ['1003', '문하람', '데스크', '월화수목금', '09:00', '18:00', 60],
  ['1004', '서도윤', '데스크', '월화수목금', '09:00', '18:00', 60],
  ['1005', '강민서', '간호', '월화수목금', '09:00', '18:00', 60],
  ['1006', '윤채원', '간호', '월화수목금', '09:00', '18:00', 60],
  ['1007', '장은우', '간호', '월화수목금', '09:00', '18:00', 60],
  ['1008', '임소율', '간호', '월수금', '09:00', '13:00', 0],
  ['1009', '백지안', '상담', '화수목금토', '10:00', '19:00', 60],
  ['1010', '노유나', '상담', '월화수목금', '10:00', '19:00', 60],
  ['1011', '차예린', '피부관리', '월화수목금', '10:00', '19:00', 60],
  ['1012', '남시아', '피부관리', '월화목금토', '10:00', '19:00', 60],
]
const employees: AutoEmployee[] = raw.map(([id, name, dept, days, start, end, brk]) => ({
  id, name, dept, hire_date: '2019-01-01', leave_date: null, status: '재직', work_days: [...days], work_start: start, work_end: end, break_min: brk,
}))
const staffing = { 데스크: [3, 3, 3, 3, 3, 2, 0], 간호: [2, 2, 2, 2, 2, 1, 0], 상담: [1, 1, 1, 1, 1, 1, 0], 피부관리: [1, 1, 1, 1, 1, 1, 0] }
const settings = { ...DEFAULT_SETTINGS, staffing }
const dates = daysBetween('2026-12-01', '2026-12-31')
const leaves = {
  '1003': [{ leave_type: '오후반차', start_date: '2026-12-11', end_date: '2026-12-11' }],
  '1002': [{ leave_type: '연차', start_date: '2026-12-17', end_date: '2026-12-17' }],
  '1006': [{ leave_type: '오전반차', start_date: '2026-12-23', end_date: '2026-12-23' }],
  '1011': [{ leave_type: '연차', start_date: '2026-12-28', end_date: '2026-12-29' }],
}
const SAT = { 5: 'S' }
const at = (cells: { employee_id: string; work_date: string; shift_code: string }[], id: string, d: string) => cells.find((c) => c.employee_id === id && c.work_date === d)?.shift_code

describe('근무표 자동 작성', () => {
  const r = autoSchedule({ employees, dates, settings, leaves, fillShift: SAT })

  it('기본 근무: 데스크는 주간(D), 시간제 임소율은 오전(M), 쉬는 요일과 공휴일은 휴무', () => {
    expect(at(r.cells, '1001', '2026-12-07')).toBe('D')
    expect(at(r.cells, '1008', '2026-12-07')).toBe('M')
    expect(at(r.cells, '1008', '2026-12-08')).toBe('OFF')
    expect(employees.every((e) => at(r.cells, e.id, '2026-12-25') === 'OFF')).toBe(true)
    expect(at(r.cells, '1001', '2026-12-06')).toBe('OFF')
  })

  it('하루 휴가인 날은 칸을 비우고, 반차인 날은 기본 근무 그대로 둔다', () => {
    expect(at(r.cells, '1002', '2026-12-17')).toBeUndefined()
    expect(at(r.cells, '1003', '2026-12-11')).toBe('D')
  })

  it('토요일마다 데스크 2명, 간호 1명을 토요일 근무(S)로 채우고 돌아가며 넣는다', () => {
    const sats = ['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26']
    for (const d of sats) {
      const f = r.filled.filter((c) => c.work_date === d)
      expect(f.map((c) => c.shift_code).every((s) => s === 'S')).toBe(true)
      expect(f.filter((c) => c.employee_id <= '1004')).toHaveLength(2)
      expect(f.filter((c) => c.employee_id >= '1005' && c.employee_id <= '1008')).toHaveLength(1)
    }
    expect(r.filled).toHaveLength(12)
    expect(['1001', '1002', '1003', '1004'].map((id) => r.counts[id].filled).sort()).toEqual([2, 2, 2, 2])
    expect(['1005', '1006', '1007', '1008'].map((id) => r.counts[id].filled).sort()).toEqual([1, 1, 1, 1])
    expect(r.gaps).toEqual([])
  })

  it('손으로 넣은 칸은 바꾸지 않는다', () => {
    const keep = [{ employee_id: '1001', work_date: '2026-12-05', shift_code: 'OFF', off: true, start_time: null, end_time: null, break_min: 0 }]
    const k = autoSchedule({ employees, dates, settings, leaves, fillShift: SAT, keep })
    expect(at(k.cells, '1001', '2026-12-05')).toBe('OFF')
    expect(k.filled.filter((c) => c.work_date === '2026-12-05' && c.employee_id <= '1004').map((c) => c.employee_id)).not.toContain('1001')
  })

  it('채우고도 모자라는 날은 모자라는 날로 돌려준다', () => {
    const s = { ...settings, staffing: { ...staffing, 피부관리: [1, 1, 3, 1, 1, 1, 0] } }
    const g = autoSchedule({ employees, dates, settings: s, leaves, fillShift: SAT })
    const wed = g.gaps.filter((x) => x.dept === '피부관리')
    expect(wed.map((x) => x.date)).toEqual(['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23', '2026-12-30'])
    expect(wed.every((x) => x.need === 3 && x.have === 2)).toBe(true)
  })

  it('한 주에 6일을 넘게 넣지 않는다', () => {
    const s = { ...settings, staffing: { ...staffing, 데스크: [3, 3, 3, 3, 3, 2, 4] } }
    const g = autoSchedule({ employees, dates, settings: s, leaves, fillShift: { 5: 'S', 6: 'S' } })
    // 일요일 12/13: 데스크 4명 모두 월~금 5일에 토요일까지 나온 두 사람은 6일이라 넣지 못한다
    const sun = g.gaps.find((x) => x.date === '2026-12-13' && x.dept === '데스크')
    expect(sun).toEqual({ date: '2026-12-13', dept: '데스크', need: 4, have: 2 })
  })
})

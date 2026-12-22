// ② 출퇴근의 정답표: 판정(지각·조퇴·결근·연장·휴일·야간), 연장 계산 방식, 정정 권한, PIN, 파일 가져오기, 공휴일
// 정답표의 원본은 docs/curriculum/stage-02-attendance.md 이다.
import { describe, expect, it } from 'vitest'
import { canFixAttendance, cutOvertime, employedIn, evaluateDay, listedOn, fixProblem, liveStatus, nightOverlap, pinProblem, planDay, type PlanEmployee } from './attendance'
import { buildImport, guessMapping, looksLikeHeader, parseDate, parseDelimited, parseTime } from './attendanceImport'
import { weekday } from './dates'
import { KR_HOLIDAYS, holidayName } from './holidays'
import { DEFAULT_SETTINGS, mergeSettings, type WorkRules } from './settings'

// 기준: 09:00~18:00, 휴게 60분, 유예 0분, 연장 기준 '정해진 퇴근 뒤', 단위 30분, 최소 30분
const emp: PlanEmployee = { hire_date: '2025-03-10', leave_date: null, status: '재직', work_days: ['월', '화', '수', '목', '금'], work_start: '09:00', work_end: '18:00', break_min: 60 }
const W: WorkRules = { ...DEFAULT_SETTINGS.work, late_grace_min: 0, ot_basis: 'after_end', ot_mode: 'unit', ot_unit_min: 30, ot_min_minutes: 30 }
const S = DEFAULT_SETTINGS

const WEEKDAY = '2026-10-06' // 화요일
const SATURDAY = '2026-10-10'
const NEXT = '2026-10-12' // 판정하는 날(지난 날을 보는 기준)
const day = (date: string, clock_in: string | null, clock_out: string | null, w: WorkRules = W, today = NEXT) => evaluateDay(planDay(emp, date, S), clock_in || clock_out ? { clock_in, clock_out } : null, w, today)

describe('정답표: 출퇴근 판정', () => {
  it('날짜가 맞는지: 2026-10-06은 화요일, 2026-10-10은 토요일', () => {
    expect(weekday(WEEKDAY)).toBe(2)
    expect(weekday(SATURDAY)).toBe(6)
  })
  it('평일 08:55 출근, 18:35 퇴근 → 정상, 근무 520분, 연장 30분(35분을 30분 단위로 끊음)', () => {
    const r = day(WEEKDAY, '08:55', '18:35')
    expect(r.status).toBe('정상')
    expect(r.worked).toBe(520)
    expect(r.otRaw).toBe(35)
    expect(r.ot).toBe(30)
  })
  it('평일 09:30 출근, 18:00 퇴근 → 지각 30분', () => {
    const r = day(WEEKDAY, '09:30', '18:00')
    expect(r.status).toBe('지각')
    expect(r.late).toBe(30)
  })
  it('평일 09:05 출근, 17:40 퇴근 → 지각·조퇴, 지각 5분, 조퇴 20분', () => {
    const r = day(WEEKDAY, '09:05', '17:40')
    expect(r.status).toBe('지각·조퇴')
    expect(r.late).toBe(5)
    expect(r.early).toBe(20)
  })
  it('평일 09:00 출근, 18:20 퇴근 → 정상, 연장 0분(최소 30분 미만)', () => {
    const r = day(WEEKDAY, '09:00', '18:20')
    expect(r.status).toBe('정상')
    expect(r.otRaw).toBe(20)
    expect(r.ot).toBe(0)
  })
  it('평일 09:00 출근, 19:10 퇴근 → 정상, 연장 60분', () => {
    const r = day(WEEKDAY, '09:00', '19:10')
    expect(r.status).toBe('정상')
    expect(r.ot).toBe(60)
  })
  it('지난 평일 09:00 출근만 → 퇴근 누락', () => {
    expect(day(WEEKDAY, '09:00', null).status).toBe('퇴근 누락')
  })
  it('지난 평일 기록 없음 → 결근(확인 전), 실장이 확인하면 결근', () => {
    expect(day(WEEKDAY, null, null).status).toBe('결근(확인 전)')
    const confirmed = evaluateDay(planDay(emp, WEEKDAY, S), { clock_in: null, clock_out: null, absent_confirmed: true }, W, NEXT)
    expect(confirmed.status).toBe('결근')
  })
  it('근무 요일이 아닌 토요일 10:00~14:00 → 휴일근무 210분(4시간 이상이라 휴게 30분 뺌)', () => {
    const r = day(SATURDAY, '10:00', '14:00')
    expect(r.status).toBe('휴일근무')
    expect(r.worked).toBe(210)
    expect(r.holiday).toBe(210)
    expect(r.holidayOver8).toBe(0)
  })
  it('평일 09:00 출근, 23:00 퇴근 → 연장 300분, 야간 60분', () => {
    const r = day(WEEKDAY, '09:00', '23:00')
    expect(r.ot).toBe(300)
    expect(r.night).toBe(60)
  })
  it('유예를 5분으로: 09:05 출근은 정상, 09:06 출근은 지각 6분(시작 시각부터 센다)', () => {
    const w5 = { ...W, late_grace_min: 5 }
    expect(day(WEEKDAY, '09:05', '18:00', w5).status).toBe('정상')
    const r = day(WEEKDAY, '09:06', '18:00', w5)
    expect(r.status).toBe('지각')
    expect(r.late).toBe(6)
  })
})

describe('판정: 정답표 밖의 규칙', () => {
  it('오늘은 결근으로 보지 않는다: 기록이 없으면 출근 전, 출근만 있으면 근무 중', () => {
    expect(day(WEEKDAY, null, null, W, WEEKDAY).status).toBe('출근 전')
    expect(day(WEEKDAY, '08:58', null, W, WEEKDAY).status).toBe('근무 중')
    expect(day(WEEKDAY, '09:10', null, W, WEEKDAY).status).toBe('지각')
    expect(day('2026-10-13', null, null, W, WEEKDAY).status).toBe('예정')
  })
  it("오늘 화면: 시작 시각 + 유예가 지나도 안 왔으면 '미출근', 지난 날은 그대로", () => {
    const today = day(WEEKDAY, null, null, W, WEEKDAY)
    expect(liveStatus(today, WEEKDAY, 9 * 60, W)).toBe('출근 전')
    expect(liveStatus(today, WEEKDAY, 9 * 60 + 1, W)).toBe('미출근')
    expect(liveStatus(today, WEEKDAY, 9 * 60 + 5, { late_grace_min: 5 })).toBe('출근 전')
    expect(liveStatus(day(WEEKDAY, null, null), NEXT, 600, W)).toBe('결근(확인 전)')
  })
  it('공휴일은 쉬는 날이다: 2026-10-09 한글날(금요일)은 휴무, 일하면 휴일근무', () => {
    expect(planDay(emp, '2026-10-09', S).work).toBe(false)
    expect(planDay(emp, '2026-10-09', S).holiday).toBe('한글날')
    expect(day('2026-10-09', null, null).status).toBe('휴무')
    const r = day('2026-10-09', '09:00', '20:00')
    expect(r.status).toBe('휴일근무')
    // 11시간 머묾 − 휴게 60분 = 600분 → 8시간까지 480분, 넘는 120분
    expect(r.holiday).toBe(480)
    expect(r.holidayOver8).toBe(120)
  })
  it('병원 설정에서 공휴일을 빼면 평일로 본다', () => {
    const s = { ...S, holidays_removed: ['2026-10-09'] }
    expect(planDay(emp, '2026-10-09', s).work).toBe(true)
  })
  it('입사 전과 퇴사 뒤, 휴직 중에는 결근으로 세지 않는다', () => {
    expect(evaluateDay(planDay(emp, '2025-03-07', S), null, W, NEXT).status).toBe('휴무')
    const left = { ...emp, leave_date: '2026-09-30', status: '퇴사' }
    expect(evaluateDay(planDay(left, WEEKDAY, S), null, W, NEXT).status).toBe('휴무')
    const onLeave = { ...emp, status: '휴직' }
    expect(planDay(onLeave, WEEKDAY, S).off).toBe('휴직')
    expect(evaluateDay(planDay(onLeave, WEEKDAY, S), null, W, NEXT).status).toBe('휴무')
  })
  it('근무일에 4시간보다 짧게 머물면 휴게를 빼지 않는다', () => {
    const r = day(WEEKDAY, '09:00', '12:30')
    expect(r.worked).toBe(210)
    expect(r.early).toBe(330)
  })
  it('자정을 넘는 근무: 23:00 출근, 07:00 퇴근이 하루 근무로 계산된다', () => {
    const night: PlanEmployee = { ...emp, work_start: '23:00', work_end: '07:00' }
    const plan = planDay(night, WEEKDAY, S)
    expect(plan.end).toBe(31 * 60)
    const r = evaluateDay(plan, { clock_in: '23:00', clock_out: '07:00' }, W, NEXT)
    expect(r.status).toBe('정상')
    expect(r.worked).toBe(420)
    expect(r.night).toBe(420) // 23:00~06:00
  })
  it('야간: 22:00~06:00과 겹친 분', () => {
    expect(nightOverlap(20 * 60, 23 * 60, W)).toBe(60)
    expect(nightOverlap(21 * 60, 26 * 60 + 30, W)).toBe(270)
    expect(nightOverlap(5 * 60, 9 * 60, W)).toBe(60)
  })
  it("연장 기준 '하루 8시간 넘김': 09:30~19:10은 근무 520분이라 연장 30분", () => {
    const r = day(WEEKDAY, '09:30', '19:10', { ...W, ot_basis: 'over_8h' })
    expect(r.worked).toBe(520)
    expect(r.otRaw).toBe(40)
    expect(r.ot).toBe(30)
  })
})

describe('연장 계산 방식을 고른다', () => {
  it("'단위로 끊기': 최소 분보다 짧으면 0, 아니면 단위로 끊고 남는 분은 버린다", () => {
    expect(cutOvertime(35, W)).toBe(30)
    expect(cutOvertime(20, W)).toBe(0)
    expect(cutOvertime(70, W)).toBe(60)
    expect(cutOvertime(25, { ot_mode: 'unit', ot_unit_min: 10, ot_min_minutes: 10 })).toBe(20)
  })
  it("'기록된 분 그대로': 35분은 35분, 20분은 20분", () => {
    const exact = { ...W, ot_mode: 'exact' as const }
    expect(day(WEEKDAY, '08:55', '18:35', exact).ot).toBe(35)
    expect(day(WEEKDAY, '09:00', '18:20', exact).ot).toBe(20)
    expect(day(SATURDAY, '10:00', '14:00', exact).holiday).toBe(210)
  })
  it('기본값은 30분 단위로 끊기이고, 저장된 설정에 칸이 없으면 기본값으로 채운다', () => {
    expect(DEFAULT_SETTINGS.work.ot_mode).toBe('unit')
    const merged = mergeSettings({ work: { late_grace_min: 5 }, clock: { self: false } })
    expect(merged.work.ot_mode).toBe('unit')
    expect(merged.work.late_grace_min).toBe(5)
    expect(merged.clock).toEqual({ kiosk: true, self: false, file: true })
  })
})

describe('정정 권한과 PIN', () => {
  const staff = { employeeId: 'e-staff', role: 'staff' }
  const manager = { employeeId: 'e-manager', role: 'manager' }
  const admin = { employeeId: 'e-admin', role: 'admin' }
  const owner = { employeeId: 'e-owner', role: 'owner' }
  it('직원은 누구의 기록도 고치지 못한다', () => {
    expect(canFixAttendance(staff, staff)).toBe(false)
    expect(canFixAttendance(staff, { employeeId: 'e-other', role: 'staff' })).toBe(false)
  })
  it('자기 기록은 누구도 스스로 고치지 못한다', () => {
    for (const who of [manager, admin, owner]) expect(canFixAttendance(who, who)).toBe(false)
  })
  it('실장·팀장은 직원의 기록만 고친다. 로그인 계정이 없는 직원도 직원으로 본다', () => {
    expect(canFixAttendance(manager, staff)).toBe(true)
    expect(canFixAttendance(manager, { employeeId: 'e-none', role: null })).toBe(true)
    expect(canFixAttendance(manager, { employeeId: 'e-manager2', role: 'manager' })).toBe(false)
    expect(canFixAttendance(manager, admin)).toBe(false)
  })
  it('실장·팀장의 기록은 총괄실장 이상이, 총괄실장의 기록은 대표원장이 고친다', () => {
    expect(canFixAttendance(admin, manager)).toBe(true)
    expect(canFixAttendance(admin, { employeeId: 'e-admin2', role: 'admin' })).toBe(false)
    expect(canFixAttendance(owner, admin)).toBe(true)
  })
  it('대표원장의 기록은 총괄실장이 고친다', () => {
    expect(canFixAttendance(admin, owner)).toBe(true)
    expect(canFixAttendance(manager, owner)).toBe(false)
  })
  it('정정 사유가 비면 저장하지 못한다', () => {
    expect(fixProblem({ clock_in: '09:00', clock_out: '18:30', reason: '  ' })).toContain('사유')
    expect(fixProblem({ clock_in: '', clock_out: '', reason: '퇴근을 안 찍음' })).toContain('시각')
    expect(fixProblem({ clock_in: '09:00', clock_out: '18:30', reason: '퇴근을 안 찍음' })).toBeNull()
  })
  it('퇴근 누락인 날에 퇴근 18:30을 넣으면 연장 30분이 생긴다', () => {
    expect(day(WEEKDAY, '09:00', null).status).toBe('퇴근 누락')
    const fixed = day(WEEKDAY, '09:00', '18:30')
    expect(fixed.status).toBe('정상')
    expect(fixed.ot).toBe(30)
  })
  it('PIN은 숫자 4~6자리', () => {
    expect(pinProblem('1234')).toBeNull()
    expect(pinProblem('123456')).toBeNull()
    expect(pinProblem('123')).not.toBeNull()
    expect(pinProblem('1234567')).not.toBeNull()
    expect(pinProblem('12a4')).not.toBeNull()
  })
  it('그 기간에 재직한 직원만 표에 올린다', () => {
    expect(employedIn(emp, '2026-10-01', '2026-10-31')).toBe(true)
    expect(employedIn(emp, '2025-01-01', '2025-03-09')).toBe(false)
    expect(employedIn({ ...emp, leave_date: '2026-09-30' }, '2026-10-01', '2026-10-31')).toBe(false)
  })
  it('출퇴근을 찍지 않는 직원은 기록이 없는 날에 표에 올리지 않는다. 찍은 날은 올린다', () => {
    const exempt = { ...emp, clock_exempt: true }
    expect(listedOn(emp, '2026-10-06', false)).toBe(true)
    expect(listedOn(exempt, '2026-10-06', false)).toBe(false)
    expect(listedOn(exempt, '2026-10-06', true)).toBe(true)
    // 퇴사한 뒤에도 그날 기록이 있으면 올린다(앞의 규칙 그대로)
    expect(listedOn({ ...emp, leave_date: '2026-09-30', status: '퇴사' }, '2026-10-06', false)).toBe(false)
    expect(listedOn({ ...emp, leave_date: '2026-09-30', status: '퇴사' }, '2026-10-06', true)).toBe(true)
  })
})

describe('정답표: 파일 가져오기', () => {
  const people = [
    { id: 'e1', emp_no: 'A-001', name: '직원A' },
    { id: 'e2', emp_no: 'A-002', name: '직원B' },
  ]
  const map = { empNo: 0, date: 1, time: 2 }

  it('날짜와 시각을 여러 모양으로 읽는다', () => {
    expect(parseDate('2026-10-01')).toBe('2026-10-01')
    expect(parseDate('2026.10.1')).toBe('2026-10-01')
    expect(parseDate('2026/10/01 08:52')).toBe('2026-10-01')
    expect(parseDate('20261001')).toBe('2026-10-01')
    expect(parseDate('2026-02-30')).toBeNull()
    expect(parseDate('10월 1일')).toBeNull()
    expect(parseTime('08:52')).toBe('08:52')
    expect(parseTime('8:52:00')).toBe('08:52')
    expect(parseTime('2026-10-01 18:41:10')).toBe('18:41')
    expect(parseTime('오후 6:41')).toBe('18:41')
    expect(parseTime('오전 12:05')).toBe('00:05')
    expect(parseTime('25:00')).toBeNull()
    expect(parseTime('출근')).toBeNull()
  })
  it('같은 사번의 같은 날 08:52, 12:30, 18:41 → 출근 08:52, 퇴근 18:41', () => {
    const rows = [
      ['사번', '일자', '시각'],
      ['A-001', '2026-10-01', '12:30:00'],
      ['A-001', '2026-10-01', '08:52:00'],
      ['A-001', '2026-10-01', '18:41:00'],
    ]
    const r = buildImport(rows, map, people, { hasHeader: true })
    expect(r.days).toEqual([{ employee_id: 'e1', emp_no: 'A-001', name: '직원A', work_date: '2026-10-01', clock_in: '08:52', clock_out: '18:41', count: 3 }])
    expect(r.errorLines).toBe(0)
  })
  it('그날 기록이 하나뿐이면 출근만 채운다', () => {
    const r = buildImport([['A-002', '2026-10-02', '09:01']], map, people, { hasHeader: false })
    expect(r.days[0]).toMatchObject({ clock_in: '09:01', clock_out: null, count: 1 })
  })
  it('날짜와 시각이 한 칸인 파일도 읽는다', () => {
    const rows = [
      ['A-001', '2026-10-01 08:52'],
      ['A-001', '2026-10-01 18:41'],
    ]
    const r = buildImport(rows, { empNo: 0, date: 1, time: null }, people, { hasHeader: false })
    expect(r.days[0]).toMatchObject({ work_date: '2026-10-01', clock_in: '08:52', clock_out: '18:41' })
  })
  it('오류 연습본: 없는 사번, 읽을 수 없는 시각, 반복 줄은 빨간 줄로 표시하고 반영하지 않는다', () => {
    const rows = [
      ['사번', '일자', '시각'],
      ['A-001', '2026-10-05', '08:50'],
      ['A-001', '2026-10-05', '08:50'],
      ['Z-999', '2026-10-05', '08:55'],
      ['A-002', '2026-10-05', '아침'],
      ['A-002', '10월 5일', '09:00'],
      ['', '', ''],
      ['A-001', '2026-10-05', '18:05'],
    ]
    const r = buildImport(rows, map, people, { hasHeader: true })
    expect(r.lines.map((l) => l.error)).toEqual([null, '같은 기록이 반복된 줄', '없는 사번', '읽을 수 없는 시각', '읽을 수 없는 날짜', null])
    expect(r.okLines).toBe(2)
    expect(r.errorLines).toBe(4)
    expect(r.days).toHaveLength(1)
    expect(r.days[0]).toMatchObject({ employee_id: 'e1', clock_in: '08:50', clock_out: '18:05', count: 2 })
  })
  it('같은 파일을 두 번 읽어도 묶은 결과가 같다(기록 수가 그대로다)', () => {
    const rows = [
      ['A-001', '2026-10-01', '08:52'],
      ['A-001', '2026-10-01', '18:41'],
      ['A-002', '2026-10-01', '09:00'],
    ]
    const a = buildImport(rows, map, people, { hasHeader: false })
    const b = buildImport(rows, map, people, { hasHeader: false })
    expect(b.days).toEqual(a.days)
    expect(a.days).toHaveLength(2)
  })
  it('열 이름으로 열 맞춤을 짐작하고, 첫 줄이 열 이름인지 안다', () => {
    expect(guessMapping(['사번', '일자', '시각'])).toEqual({ empNo: 0, date: 1, time: 2 })
    expect(guessMapping(['이름', '사원번호', '일시'])).toEqual({ empNo: 1, date: 2, time: null })
    expect(looksLikeHeader(['사번', '일자', '시각'], map)).toBe(true)
    expect(looksLikeHeader(['A-001', '2026-10-01', '08:52'], map)).toBe(false)
  })
  it('CSV 글을 줄과 칸으로 나눈다(따옴표 안의 쉼표를 지킨다)', () => {
    expect(parseDelimited('사번,일자,시각\r\nA-001,2026-10-01,08:52\r\n')).toEqual([
      ['사번', '일자', '시각'],
      ['A-001', '2026-10-01', '08:52'],
    ])
    expect(parseDelimited('"A-001","2026-10-01","08:52, 정문"')).toEqual([['A-001', '2026-10-01', '08:52, 정문']])
    expect(parseDelimited('A-001\t2026-10-01\t08:52')).toEqual([['A-001', '2026-10-01', '08:52']])
  })
})

describe('공휴일 표(2026-12-08에 공식 발표와 맞춤)', () => {
  it('2026년: 노동절과 제헌절이 공휴일이다', () => {
    expect(holidayName('2026-05-01')).toBe('노동절')
    expect(holidayName('2026-07-17')).toBe('제헌절')
  })
  it('2027년: 공휴일 24일, 대체공휴일 7일', () => {
    const y2027 = Object.entries(KR_HOLIDAYS).filter(([d]) => d.startsWith('2027-'))
    expect(y2027).toHaveLength(24)
    const substitutes = y2027.filter(([, n]) => n.startsWith('대체공휴일')).map(([d]) => d)
    expect(substitutes).toEqual(['2027-02-09', '2027-05-03', '2027-07-19', '2027-08-16', '2027-10-04', '2027-10-11', '2027-12-27'])
  })
  it('2027년 현충일(일요일)에는 대체공휴일이 없다', () => {
    expect(holidayName('2027-06-06')).toBe('현충일')
    expect(holidayName('2027-06-07')).toBeNull()
  })
})

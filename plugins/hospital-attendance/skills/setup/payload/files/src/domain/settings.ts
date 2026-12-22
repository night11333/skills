// 병원 설정의 모양과 기본값. DB의 hospital_settings 표에 한 줄로 저장한다.
// 뒤 단계가 쓰는 설정(급여 요율, 원가 기준 등)은 그 단계에서 이 파일에 더한다.

export interface HospitalInfo {
  name: string
  ceo: string
  biz_no: string
  address: string
  phone: string
}

export interface WorkRules {
  /** 이 분까지 늦게 와도 지각으로 보지 않는다 */
  late_grace_min: number
  /** after_end: 정해진 퇴근 시각 뒤 근무 / over_8h: 하루 8시간을 넘은 근무 */
  ot_basis: 'after_end' | 'over_8h'
  /** unit: 아래 단위와 최소 분으로 끊는다 / exact: 기록된 분을 그대로 인정한다(② 출퇴근에서 더함) */
  ot_mode: 'unit' | 'exact'
  /** 연장근무를 이 분 단위로 끊는다(남는 분은 버림) */
  ot_unit_min: number
  /** 이 분보다 짧은 연장근무는 인정하지 않는다 */
  ot_min_minutes: number
  night_start: string
  night_end: string
  /** 상시 5인 이상 사업장: 연장·야간·휴일 가산수당 적용 */
  five_plus: boolean
  weekly_limit_hours: number
  /** 주 40시간을 넘은 근무도 연장으로 센다(월 근태). 끄면 하루 기준으로만 센다 */
  weekly_ot: boolean
}

/** 출퇴근을 찍는 방법. 병원이 쓰는 방법만 켠다(② 출퇴근에서 더함). DB 함수가 같은 값을 읽어 꺼진 방법을 막는다. */
export interface ClockMethods {
  /** 데스크 태블릿(출퇴근 단말기 계정)에서 사번과 PIN으로 찍기 */
  kiosk: boolean
  /** 직원이 자기 계정의 '내 화면'에서 찍기 */
  self: boolean
  /** 지문기에서 내려받은 파일 가져오기 */
  file: boolean
}

/** 휴가·연차 규칙(③ 휴가·연차에서 더함). DB 함수가 같은 값을 읽는다(supabase/migrations/att_03_leave.sql). */
export interface LeaveRules {
  /** 연차를 세는 기준. hire: 입사일 기준 / fiscal: 회계연도(1월 1일) 기준 */
  basis: 'hire' | 'fiscal'
  /** 병원이 쓰지 않아서 끈 휴가 종류. 연차와 대체휴무는 끌 수 없다 */
  types_off: string[]
  /** 휴가를 승인하는 사람. admin: 총괄실장 이상만 / manager: 출퇴근 정정과 같은 윗사람(실장·팀장도 직원의 신청을 승인) */
  approver: 'admin' | 'manager'
  /** 고르는 규칙 네 가지. 켠 것만 적용한다 */
  opt_expiry: boolean
  opt_attendance_rate: boolean
  opt_exact_year: boolean
  opt_reschedule: boolean
  /** 연차를 세는 방법(근태관리 스킬에서 더함). auto: 입사일·회계연도 기준으로 자동 계산 / manual: 자동 계산을 끄고 관리자가 직원마다 '연차 조정'으로 올해 연차 일수를 적는다 */
  accrual: 'auto' | 'manual'
  /** 휴가를 승인하면 부서의 필수 인원보다 적어질 때(근태관리 스킬에서 더함). ask: 모자라는 부서와 인원을 보여 주고 한 번 더 묻고 승인 / block: 승인하지 못한다 */
  staff_short: 'ask' | 'block'
}

/** 근무 종류(완성본 ④ 근무표). 근무표의 칸에 넣는 코드와 그 시각이다 */
export interface ShiftType {
  /** 근무표 칸에 보이는 짧은 코드(D, M, OFF) */
  code: string
  name: string
  start: string
  end: string
  break_min: number
  /** 쉬는 날인가. 쉬는 날은 시각을 쓰지 않는다 */
  off: boolean
  /** 칸의 바탕색 */
  color: string
}

export interface Settings {
  hospital: HospitalInfo
  departments: string[]
  jobs: string[]
  work: WorkRules
  clock: ClockMethods
  leave: LeaveRules
  /** 근무 종류(근무표 자동 작성에서 더함, 완성본 ④). 근무표 칸에 넣는 코드와 그 시각이다 */
  shifts: ShiftType[]
  /** 부서마다 요일별 필수 인원(근태관리 스킬에서 더함). 월요일부터 일요일까지 일곱 칸이고 0이면 확인하지 않는다. 근무표 스킬도 같은 값을 쓴다 */
  staffing: Record<string, number[]>
  /** 병원이 더한 휴일(임시공휴일, 병원 휴진일) */
  holidays_extra: { date: string; name: string }[]
  /** 관공서 공휴일 가운데 병원이 뺀 날 */
  holidays_removed: string[]
}

export const DEFAULT_SETTINGS: Settings = {
  hospital: { name: '우리병원', ceo: '', biz_no: '', address: '', phone: '' },
  departments: ['진료', '간호', '피부관리', '상담', '데스크', '경영지원'],
  jobs: ['의사', '간호사', '간호조무사', '피부관리사', '코디네이터', '상담실장', '사무·행정'],
  work: {
    late_grace_min: 0,
    ot_basis: 'after_end',
    ot_mode: 'unit',
    ot_unit_min: 30,
    ot_min_minutes: 30,
    night_start: '22:00',
    night_end: '06:00',
    five_plus: true,
    weekly_limit_hours: 52,
    weekly_ot: true,
  },
  clock: { kiosk: true, self: true, file: true },
  leave: {
    basis: 'hire',
    types_off: [],
    approver: 'admin',
    opt_expiry: false,
    opt_attendance_rate: false,
    opt_exact_year: false,
    opt_reschedule: false,
    accrual: 'auto',
    staff_short: 'ask',
  },
  shifts: [
    { code: 'D', name: '주간', start: '09:00', end: '18:00', break_min: 60, off: false, color: '#e6f0ef' },
    { code: 'M', name: '오전', start: '09:00', end: '13:00', break_min: 0, off: false, color: '#fef3c7' },
    { code: 'A', name: '오후', start: '13:00', end: '21:00', break_min: 60, off: false, color: '#ffe4e6' },
    { code: 'L', name: '야간진료', start: '12:00', end: '21:00', break_min: 60, off: false, color: '#ede9fe' },
    { code: 'S', name: '토요일', start: '09:00', end: '15:00', break_min: 30, off: false, color: '#e0f2fe' },
    { code: 'OFF', name: '휴무', start: '', end: '', break_min: 0, off: true, color: '#f1f5f9' },
  ],
  staffing: {},
  holidays_extra: [],
  holidays_removed: [],
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** DB에서 읽은 값에 빠진 칸이 있으면 기본값으로 채운다. 모르는 칸은 그대로 둔다. */
export function mergeSettings(raw: unknown): Settings {
  const r = isObj(raw) ? raw : {}
  return {
    ...r,
    hospital: { ...DEFAULT_SETTINGS.hospital, ...(isObj(r.hospital) ? r.hospital : {}) },
    departments: Array.isArray(r.departments) ? (r.departments as string[]) : DEFAULT_SETTINGS.departments,
    jobs: Array.isArray(r.jobs) ? (r.jobs as string[]) : DEFAULT_SETTINGS.jobs,
    work: { ...DEFAULT_SETTINGS.work, ...(isObj(r.work) ? r.work : {}) },
    clock: { ...DEFAULT_SETTINGS.clock, ...(isObj(r.clock) ? r.clock : {}) },
    leave: { ...DEFAULT_SETTINGS.leave, ...(isObj(r.leave) ? r.leave : {}) },
    shifts: Array.isArray(r.shifts) ? (r.shifts as ShiftType[]) : DEFAULT_SETTINGS.shifts,
    staffing: isObj(r.staffing) ? (r.staffing as Settings['staffing']) : {},
    holidays_extra: Array.isArray(r.holidays_extra) ? (r.holidays_extra as Settings['holidays_extra']) : [],
    holidays_removed: Array.isArray(r.holidays_removed) ? (r.holidays_removed as string[]) : [],
  } as Settings
}

/** 목록에서 빈 줄과 겹치는 이름을 뺀다(부서, 직종). */
export function cleanList(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) {
    const v = line.trim()
    if (v && !out.includes(v)) out.push(v)
  }
  return out
}

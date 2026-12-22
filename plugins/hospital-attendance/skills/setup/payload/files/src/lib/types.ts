// DB 표의 줄 모양. 칸 이름은 supabase/migrations 와 같다.
import type { PermTag, Role } from '@/domain/roles'

export type EmployeeStatus = '재직' | '휴직' | '퇴사'

export interface Employee {
  id: string
  name: string
  emp_no: string | null
  dept: string | null
  position: string | null
  job: string | null
  hire_date: string
  leave_date: string | null
  status: EmployeeStatus
  work_days: string[]
  work_start: string | null
  work_end: string | null
  break_min: number
  /** 출퇴근을 찍지 않는 직원. 기록이 없는 날을 미출근·결근으로 보지 않는다. */
  clock_exempt: boolean
  memo: string | null
  created_at: string
  updated_at: string
}

export interface Account {
  user_id: string
  employee_id: string | null
  role: Role
  perms: PermTag[]
  active: boolean
  email: string | null
  display_name: string | null
  created_at: string
  updated_at: string
}

/** 계정과 이어진 직원을 함께 읽은 모양 */
export interface AccountWithEmployee extends Account {
  employee: Pick<Employee, 'id' | 'name' | 'dept' | 'position' | 'status' | 'hire_date' | 'leave_date'> | null
}

/** 지금 로그인한 사람 */
export interface Me {
  userId: string
  email: string
  role: Role
  perms: PermTag[]
  employeeId: string | null
  name: string
  employee: AccountWithEmployee['employee']
}

// ---------- ② 출퇴근 ----------

export type AttendanceSource = '단말기' | '본인' | '직접입력' | '파일' | '정정'

/** 출퇴근 기록: 직원 한 명의 하루가 한 줄 */
export interface Attendance {
  id: string
  employee_id: string
  work_date: string
  clock_in: string | null
  clock_out: string | null
  source: AttendanceSource
  note: string | null
  absent_confirmed: boolean
  created_at: string
  updated_at: string
}

type EmployeeName = Pick<Employee, 'name' | 'dept'> | null

/** 출퇴근 수정 요청 */
export interface AttendanceRequest {
  id: string
  employee_id: string
  work_date: string
  req_in: string | null
  req_out: string | null
  reason: string
  status: '신청' | '승인' | '반려' | '취소'
  decided_name: string | null
  decided_at: string | null
  decide_note: string | null
  created_at: string
  employee: EmployeeName
}

/** 출퇴근 정정 이력 */
export interface AttendanceCorrection {
  id: string
  attendance_id: string
  employee_id: string
  work_date: string
  kind: '정정' | '직접입력' | '결근 확인' | '결근 확인 취소' | '요청 승인' | '파일(본인)'
  before_in: string | null
  before_out: string | null
  after_in: string | null
  after_out: string | null
  reason: string
  request_id: string | null
  actor_name: string | null
  created_at: string
  employee: EmployeeName
}

// ---------- ③ 휴가·연차 ----------

/** 휴가 신청 */
export interface LeaveRequest {
  id: string
  employee_id: string
  leave_type: string
  start_date: string
  end_date: string
  days: number
  reason: string | null
  status: '신청' | '승인' | '반려' | '취소' | '변경제안'
  /** 승인할 수 있는 사람이 대신 넣은 휴가 */
  proxy: boolean
  entered_name: string | null
  decided_name: string | null
  decided_at: string | null
  decide_note: string | null
  proposed_start: string | null
  proposed_end: string | null
  /** 근태관리 스킬: 필수 인원 부족을 알고 승인한 날들. 없으면 null */
  staff_short: { date: string; dept: string; need: number; have: number }[] | null
  created_at: string
  /** 마지막으로 바뀐 때. 승인하는 사람이 취소했는지 가릴 때 쓴다(처리한 때와 같으면 승인하는 사람이 취소한 것). */
  updated_at: string
  employee: EmployeeName
}

/** 연차 조정·대체휴무 한 줄 */
export interface LeaveGrant {
  id: string
  employee_id: string
  grant_date: string
  kind: '연차 조정' | '대체휴무 발생' | '대체휴무 조정'
  days: number
  reason: string
  actor_name: string | null
  created_at: string
  canceled_at: string | null
  canceled_name: string | null
  cancel_note: string | null
  employee: EmployeeName
}

/** 휴직 기간 한 줄 */
export interface EmployeeAbsence {
  id: string
  employee_id: string
  start_date: string
  end_date: string | null
  kind: string
  memo: string | null
  actor_name: string | null
  created_at: string
}

/** 근무표 한 칸. 근무 종류가 적힌 줄만 읽는다(비운 칸은 읽지 않는다). */
export interface ScheduleRow {
  id: string
  employee_id: string
  work_date: string
  shift_code: string
  off: boolean
  start_time: string | null
  end_time: string | null
  break_min: number
  memo: string | null
  updated_name: string | null
  updated_at: string
}

/** 근무표를 직원에게 공개한 달 */
export interface ScheduleMonth {
  month: string
  published: boolean
  published_at: string | null
  published_name: string | null
}


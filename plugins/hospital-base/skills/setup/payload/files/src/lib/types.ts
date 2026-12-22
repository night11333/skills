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

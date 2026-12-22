// 근태관리 스킬: 휴가로 부서의 필수 인원보다 적어지는 날을 찾는다.
// DB(supabase/migrations/att_05_staffing.sql의 leave_staff_short)가 같은 규칙으로 막는다. 화면은 DB가 돌려준 결과를 보여 주고,
// 이 파일은 그 규칙을 글로 적고 정답표 테스트로 확인하는 곳이다.
// - 부서마다 요일별 필수 인원(병원 설정 staffing). 월요일부터 일요일까지 일곱 칸이고 0이면 확인하지 않는다.
// - 그날 근무하는 사람: 근무 요일이고 공휴일이 아니고 휴직이 아니고 재직 중인 사람(근무표 스킬을 설치하면 근무표를 따른다).
// - 승인된 하루 휴가는 빼고, 반차(오전반차, 오후반차, 반반차)는 근무로 센다. 신청한 사람이 반차면 확인하지 않는다.
import { PARTIAL_LEAVES } from './attendance'
import { daysBetween, weekday } from './dates'
import type { Settings } from './settings'

/** 모자라는 날 하나. have는 이 사람이 쉬면 남는 인원이다 */
export interface StaffShort {
  date: string
  dept: string
  need: number
  have: number
}

/** 그 부서의 그날 필수 인원. 요일은 월요일부터 일곱 칸이다 */
export function staffingNeed(staffing: Settings['staffing'], dept: string, date: string): number {
  const row = staffing[dept]
  if (!Array.isArray(row)) return 0
  return Math.max(0, Number(row[(weekday(date) + 6) % 7]) || 0)
}

/** 필수 인원을 셀 때 쓰는 직원 한 사람 */
export interface StaffPerson {
  id: string
  dept: string | null
  /** 그날 근무하는 날인가(근무 요일, 공휴일, 휴직, 재직 기간을 이미 본 값) */
  works: (date: string) => boolean
  /** 그날 승인된 하루 휴가가 있는가(반차는 넣지 않는다) */
  fullLeave: (date: string) => boolean
}

/**
 * 한 사람이 그 기간에 휴가를 쓰면 필수 인원보다 적어지는 날.
 * 신청한 사람이 쉬는 날(근무하지 않는 날)은 확인하지 않는다. 신청한 사람이 반차면 빈 목록이다.
 */
export function leaveShortage(person: StaffPerson, type: string, start: string, end: string, people: StaffPerson[], staffing: Settings['staffing']): StaffShort[] {
  if (!person.dept || PARTIAL_LEAVES.includes(type) || !start || !end || end < start) return []
  const out: StaffShort[] = []
  for (const date of daysBetween(start, end)) {
    if (!person.works(date)) continue
    const need = staffingNeed(staffing, person.dept, date)
    if (need <= 0) continue
    const have = people.filter((p) => p.id !== person.id && p.dept === person.dept && p.works(date) && !p.fullLeave(date)).length
    if (have < need) out.push({ date, dept: person.dept, need, have })
  }
  return out
}

/** "12월 26일 데스크 1명(필수 2명)" 처럼 한 줄로 */
export function shortText(list: StaffShort[]): string {
  return list.map((s) => `${Number(s.date.slice(5, 7))}월 ${Number(s.date.slice(8, 10))}일 ${s.dept} ${s.have}명(필수 ${s.need}명)`).join(', ')
}

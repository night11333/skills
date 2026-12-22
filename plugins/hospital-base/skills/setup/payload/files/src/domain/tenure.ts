// 근속 계산. 입사일부터 다 채운 해만 센다.
import { fullMonths, fullYears } from './dates'

/** 근속(년). 퇴사일이 있으면 퇴사일까지만 센다. */
export function tenureYears(hireDate: string, today: string, leaveDate?: string | null): number {
  const end = leaveDate && leaveDate < today ? leaveDate : today
  return fullYears(hireDate, end)
}

/** 화면에 보여 주는 근속. 1년이 안 되면 달로 보여 준다. */
export function tenureLabel(hireDate: string, today: string, leaveDate?: string | null): string {
  if (!hireDate) return ''
  const end = leaveDate && leaveDate < today ? leaveDate : today
  if (end < hireDate) return '입사 전'
  const months = fullMonths(hireDate, end)
  const years = Math.floor(months / 12)
  if (years === 0) return `${months}개월`
  const rest = months % 12
  return rest === 0 ? `${years}년` : `${years}년 ${rest}개월`
}

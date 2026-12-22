// 월 근태의 엑셀 시트. 월 근태 화면과 마감·내려받기 화면이 같이 쓴다.
// 급여 금액은 넣지 않는다(실장·팀장도 받는 자료다).
import { monthRange } from '@/domain/dates'
import { planLabel } from '@/features/attendance/shared'
import { clock, hoursNum } from '@/lib/format'
import type { MonthPerson } from '@/lib/monthAttendance'
import type { Sheet } from '@/lib/readTable'

/** 직원마다 한 줄: 그 달의 근태 합계 */
export function summarySheet(people: MonthPerson[]): Sheet {
  return {
    name: '월 근태 요약',
    header: ['이름', '사번', '부서', '근무일', '출근일', '지각(번)', '지각(분)', '조퇴(번)', '조퇴(분)', '결근(일)', '확인 전 결근(일)', '퇴근 누락(일)', '소정근로(시간)', '실근무(시간)', '연장_하루 기준(시간)', '연장_주 40시간 초과(시간)', '휴일근무_8시간까지(시간)', '휴일근무_8시간 초과(시간)', '야간(시간)', '휴가(일)', '휴가 내역', '주 한도 초과(주)'],
    rows: people.map(({ emp, summary: s }) => [
      emp.name,
      emp.emp_no ?? '',
      emp.dept ?? '',
      s.workDays,
      s.attendDays,
      s.lateCount,
      s.lateMin,
      s.earlyCount,
      s.earlyMin,
      s.absentDays,
      s.absentOpenDays,
      s.missingOut,
      hoursNum(s.scheduledMin),
      hoursNum(s.workedMin),
      hoursNum(s.otMin),
      hoursNum(s.weeklyOtMin),
      hoursNum(s.holidayMin),
      hoursNum(s.holidayOver8Min),
      hoursNum(s.nightMin),
      s.leaveTotal,
      Object.entries(s.leaveDays)
        .map(([t, d]) => `${t} ${d}일`)
        .join(', '),
      s.overWeeks,
    ]),
  }
}

/** 직원과 날짜마다 한 줄: 그 달의 날만 */
export function dailySheet(people: MonthPerson[], month: string): Sheet {
  const { from, to } = monthRange(month)
  const rows: (string | number)[][] = []
  for (const { emp, days } of people) {
    for (const r of days) {
      if (r.date < from || r.date > to) continue
      if (!r.plan.work && r.clockIn === null) continue
      rows.push([r.date, emp.name, emp.emp_no ?? '', emp.dept ?? '', planLabel(r), r.plan.shift ?? '', r.clockIn === null ? '' : clock(r.clockIn), r.clockOut === null ? '' : clock(r.clockOut), r.status, r.plan.leave ?? '', r.scheduled, r.worked, r.late, r.early, r.plan.work ? r.ot : 0, r.holiday, r.holidayOver8, r.night])
    }
  }
  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])) || String(a[1]).localeCompare(String(b[1])))
  return {
    name: '일별 근태',
    header: ['날짜', '이름', '사번', '부서', '정해진 근무', '근무표', '출근', '퇴근', '상태', '휴가', '소정근로(분)', '근무(분)', '지각(분)', '조퇴(분)', '인정 연장(분)', '휴일근무_8시간까지(분)', '휴일근무_8시간 초과(분)', '야간(분)'],
    rows,
  }
}

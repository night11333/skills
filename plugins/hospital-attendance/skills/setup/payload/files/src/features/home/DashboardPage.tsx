// 통합 대시보드(실장·팀장 이상). 단계마다 카드를 붙인다. 지금은 직원 현황, 오늘 출퇴근, 휴가, 다가오는 휴일이 있다.
import { Link } from 'react-router-dom'
import { Card, CardHeader, Empty, ErrorNote, Loading, PageHeader, Stat } from '@/components/ui'
import { holidaysOfYear } from '@/domain/holidays'
import { TodayAttendanceCard } from '@/features/attendance/TodayAttendanceCard'
import { LeaveSummaryCard } from '@/features/leave/LeaveSummaryCard'
import { useEmployees, useSettings } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { useToday } from '@/lib/today'

export default function DashboardPage() {
  const today = useToday()
  const employees = useEmployees()
  const settings = useSettings()

  const list = employees.data ?? []
  const working = list.filter((e) => e.status === '재직').length
  const onLeave = list.filter((e) => e.status === '휴직').length
  const joined = list.filter((e) => e.status !== '퇴사' && e.hire_date.slice(0, 7) === today.slice(0, 7)).length

  const year = Number(today.slice(0, 4))
  const upcoming = [...holidaysOfYear(year, settings.data), ...holidaysOfYear(year + 1, settings.data)].filter((h) => h.date >= today).slice(0, 5)

  return (
    <>
      <PageHeader title="통합 대시보드" sub={`${dateKo(today, true)} 기준이에요. 기능을 만들 때마다 카드가 늘어나요.`} />
      <ErrorNote error={employees.error} />
      {employees.isLoading ? (
        <Loading />
      ) : (
        <div className="grid gap-3 sm:grid-cols-3">
          <Stat label="재직 직원" value={`${working}명`} sub={<Link to="/hr/employees" className="underline">직원 명부 보기</Link>} />
          <Stat label="휴직 중" value={`${onLeave}명`} />
          <Stat label="이번 달 입사" value={`${joined}명`} />
        </div>
      )}
      <TodayAttendanceCard />
      <LeaveSummaryCard />
      <Card className="mt-4">
        <CardHeader title="다가오는 휴일" sub="관공서 공휴일에 병원이 더하거나 뺀 날을 반영했어요." />
        {upcoming.length === 0 ? (
          <Empty>다가오는 휴일이 없어요.</Empty>
        ) : (
          <ul className="divide-y divide-sand-100 text-sm">
            {upcoming.map((h) => (
              <li key={h.date} className="flex items-center justify-between px-4 py-2.5">
                <span className="text-slate-900">{h.name}</span>
                <span className="tabular text-slate-500">{dateKo(h.date, true)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </>
  )
}

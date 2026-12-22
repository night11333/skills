// 통합 대시보드의 '오늘 출퇴근' 카드(실장·팀장 이상)
import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader, Stat } from '@/components/ui'
import { useAttendance, useOpenRequestCount } from '@/lib/attendance'
import { useEmployees, useSettings } from '@/lib/data'
import { usePlanExtras } from '@/lib/leave'
import { useNow } from '@/lib/today'
import { buildRows, isAlarm, nowMinutes } from './shared'

export function TodayAttendanceCard() {
  const now = useNow()
  const today = now.date
  const employees = useEmployees()
  const settings = useSettings()
  const records = useAttendance(today, today, null, { refetchMs: 60_000 })
  const openRequests = useOpenRequestCount()
  const extras = usePlanExtras()

  const rows = useMemo(() => {
    if (!employees.data || !settings.data || !records.data || extras.isLoading) return []
    return buildRows(
      employees.data.filter((e) => e.status !== '퇴사'),
      records.data,
      settings.data,
      [today],
      today,
      nowMinutes(now.time),
      extras.extraOf,
    )
  }, [employees.data, settings.data, records.data, today, now.time, extras.isLoading, extras.extraOf])

  // 하루 휴가를 승인받은 직원은 '근무하는 날인 직원'에서 뺀다(③).
  const onLeave = rows.filter((r) => r.status === '휴가').length
  const due = rows.filter((r) => r.r.plan.work && r.status !== '휴가').length
  const came = rows.filter((r) => r.r.clockIn !== null).length
  const missing = rows.filter((r) => isAlarm(r.status))
  const late = rows.filter((r) => r.r.late > 0).length
  const waiting = openRequests.data ?? 0

  return (
    <Card className="mt-4">
      <CardHeader
        title="오늘 출퇴근"
        sub={`${now.time} 기준이에요.`}
        actions={
          <Link to="/hr/today" className="text-sm font-medium text-brand-700 underline">
            오늘 출퇴근 보기
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        <Stat label="출근" value={`${came}명`} sub={`근무하는 날인 직원 ${due}명${onLeave ? ` · 휴가 ${onLeave}명` : ''}`} tone={came > 0 ? 'good' : 'neutral'} />
        <Stat label="미출근" value={`${missing.length}명`} sub={missing.slice(0, 3).map((r) => r.emp.name).join(', ') || '없어요'} tone={missing.length ? 'bad' : 'neutral'} />
        <Stat label="지각" value={`${late}명`} tone={late ? 'warn' : 'neutral'} />
        <Stat
          label="기다리는 수정 요청"
          value={`${waiting}건`}
          tone={waiting ? 'warn' : 'neutral'}
          sub={
            <Link to="/hr/attendance?tab=requests" className="underline">
              수정 요청 보기
            </Link>
          }
        />
      </div>
    </Card>
  )
}

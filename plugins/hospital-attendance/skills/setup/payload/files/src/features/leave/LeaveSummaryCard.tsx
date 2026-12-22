// 통합 대시보드의 '휴가' 카드(실장·팀장 이상): 기다리는 신청, 오늘 휴가인 직원, 이번 주에 시작하는 휴가
import { Link } from 'react-router-dom'
import { Card, CardHeader, Stat } from '@/components/ui'
import { addDays } from '@/domain/dates'
import { useLeaveDecidable, useLeaves } from '@/lib/leave'
import { useToday } from '@/lib/today'

export function LeaveSummaryCard() {
  const today = useToday()
  const leaves = useLeaves()
  const decidable = useLeaveDecidable()
  const all = leaves.data ?? []
  const open = all.filter((l) => l.status === '신청')
  const mineToDecide = open.filter((l) => decidable.data?.has(l.employee_id))
  const offToday = all.filter((l) => l.status === '승인' && l.start_date <= today && today <= l.end_date)
  const weekEnd = addDays(today, 7)
  const soon = all.filter((l) => l.status === '승인' && l.start_date > today && l.start_date <= weekEnd)
  const names = (rows: typeof all) => [...new Set(rows.map((l) => l.employee?.name ?? ''))].filter(Boolean).slice(0, 4).join(', ')

  return (
    <Card className="mt-4">
      <CardHeader
        title="휴가"
        sub="승인된 휴가인 날은 출퇴근 기록이 없어도 결근으로 세지 않아요."
        actions={
          <Link to="/hr/leave?tab=requests" className="text-sm font-medium text-brand-700 underline">
            휴가 신청 보기
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-3">
        <Stat
          label="기다리는 휴가 신청"
          value={`${open.length}건`}
          tone={open.length ? 'warn' : 'neutral'}
          sub={open.length ? (mineToDecide.length ? `내가 승인할 것 ${mineToDecide.length}건` : '승인하는 사람이 처리해요') : '없어요'}
        />
        <Stat label="오늘 휴가" value={`${new Set(offToday.map((l) => l.employee_id)).size}명`} sub={names(offToday) || '없어요'} />
        <Stat label="7일 안에 시작하는 휴가" value={`${soon.length}건`} sub={names(soon) || '없어요'} />
      </div>
    </Card>
  )
}

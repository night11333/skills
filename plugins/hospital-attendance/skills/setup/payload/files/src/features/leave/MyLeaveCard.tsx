// 내 화면의 '내 연차' 카드: 남은 연차, 기다리는 신청, 다가오는 휴가, 휴가 신청 버튼
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, CardHeader, ErrorNote, Loading, Note } from '@/components/ui'
import { useMe } from '@/lib/auth'
import { useEmployees, useSettings } from '@/lib/data'
import { useLeaveBalances } from '@/lib/leave'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'
import { ESTIMATE_NOTE, LeaveStatus, RequestLeaveModal, daysLabel, spanKo, type RequestLeaveTarget } from './shared'

export function MyLeaveCard() {
  const me = useMe()
  const today = useToday()
  const employees = useEmployees()
  const settings = useSettings()
  const balances = useLeaveBalances(employees.data, settings.data, today, Boolean(me.employeeId))
  const [request, setRequest] = useState<RequestLeaveTarget | null>(null)

  if (!me.employeeId) return null
  const emp = employees.data?.find((e) => e.id === me.employeeId) ?? null
  const b = balances.data?.get(me.employeeId)
  const leaves = balances.leaves.data ?? []
  const mine = leaves.filter((l) => l.employee_id === me.employeeId)
  const moves = mine.filter((l) => l.status === '변경제안')
  const coming = mine
    .filter((l) => (l.status === '승인' || l.status === '신청') && l.end_date >= today)
    .sort((a, b2) => a.start_date.localeCompare(b2.start_date))
    .slice(0, 3)

  return (
    <Card>
      <CardHeader
        title="내 연차"
        actions={
          <Link to="/hr/leave" className="text-sm font-medium text-brand-700 underline">
            내 휴가 모두 보기
          </Link>
        }
      />
      <div className="space-y-3 px-4 py-3">
        <ErrorNote error={balances.error ? explain(balances.error) : null} />
        {!b || !emp ? (
          <Loading />
        ) : (
          <>
            <div className="grid grid-cols-3 gap-3">
              <div>
                <p className="text-xs text-slate-500">남은 연차</p>
                <p className="tabular text-2xl font-bold text-slate-900">{daysLabel(b.remaining)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">승인 대기</p>
                <p className="tabular text-2xl font-bold text-slate-900">{daysLabel(b.pending)}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">남은 대체휴무</p>
                <p className="tabular text-2xl font-bold text-slate-900">{daysLabel(b.comp.remaining)}</p>
              </div>
            </div>
            <p className="text-xs text-slate-500">
              발생 {daysLabel(b.granted)}
              {b.adjust ? `, 조정 ${b.adjust > 0 ? '+' : ''}${daysLabel(b.adjust)}` : ''}, 사용 {daysLabel(b.used)} · {b.entitlement.periodStart} ~ {b.entitlement.periodEnd}
            </p>
            {moves.length > 0 && (
              <Note tone="warn">
                휴가를 다른 날로 바꾸자는 제안이 {moves.length}건 왔어요.{' '}
                <Link to="/hr/leave" className="font-medium underline">
                  답하러 가기
                </Link>
              </Note>
            )}
            {coming.length > 0 && (
              <ul className="divide-y divide-sand-100 text-sm">
                {coming.map((l) => (
                  <li key={l.id} className="flex flex-wrap items-center gap-2 py-1.5">
                    <span className="tabular text-slate-900">{spanKo(l.start_date, l.end_date)}</span>
                    <span className="text-slate-600">
                      {l.leave_type} {daysLabel(l.days)}
                    </span>
                    <span className="ml-auto">
                      <LeaveStatus value={l.status} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="primary" onClick={() => setRequest({ employeeId: me.employeeId })}>
              휴가 신청
            </Button>
            <p className="text-xs leading-relaxed text-slate-500">{ESTIMATE_NOTE}</p>
          </>
        )}
      </div>
      {settings.data && emp && (
        <RequestLeaveModal
          target={request}
          onClose={() => setRequest(null)}
          employees={[emp]}
          settings={settings.data}
          today={today}
          balanceOf={(id) => balances.data?.get(id)}
          leaves={leaves}
          absences={balances.absences.data ?? []}
        />
      )}
    </Card>
  )
}

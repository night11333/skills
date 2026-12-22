// 인사·근태 > 오늘 출퇴근: 그날 누가 나왔고 누가 안 나왔는지 한눈에 본다(실장·팀장 이상).
// 판정은 src/domain/attendance.ts가 하고, 고치는 일은 DB 함수가 한다.
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button, Card, DayNav, Empty, ErrorNote, Loading, Note, PageHeader, Select, Stat, Toolbar } from '@/components/ui'
import { useAttendance, useFixable, useOpenRequestCount, hhmm } from '@/lib/attendance'
import { useEmployees, useSettings } from '@/lib/data'
import { dateKo, hoursLabel } from '@/lib/format'
import { usePlanExtras } from '@/lib/leave'
import { explain } from '@/lib/supabase'
import { useNow } from '@/lib/today'
import { AttStatus, FixModal, buildRows, isAlarm, minLabel, nowMinutes, otLabel, planLabel, type AttRow, type FixTarget } from './shared'

type Filter = 'all' | 'work' | 'alarm' | 'late' | 'open'

export default function TodayPage() {
  const now = useNow()
  const today = now.date
  const [date, setDate] = useState(today)
  const [dept, setDept] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [fix, setFix] = useState<FixTarget | null>(null)

  const employees = useEmployees()
  const settings = useSettings()
  const records = useAttendance(date, date, null, { refetchMs: date === today ? 60_000 : undefined })
  const fixable = useFixable()
  const openRequests = useOpenRequestCount()
  const extras = usePlanExtras()

  const isToday = date === today
  const rows = useMemo(() => {
    if (!employees.data || !settings.data || !records.data || extras.isLoading) return []
    const people = employees.data.filter((e) => e.status !== '퇴사' || (e.leave_date ?? '') >= date)
    return buildRows(people, records.data, settings.data, [date], today, nowMinutes(now.time), extras.extraOf).sort(
      (a, b) => (a.emp.dept ?? '').localeCompare(b.emp.dept ?? '') || a.emp.name.localeCompare(b.emp.name),
    )
  }, [employees.data, settings.data, records.data, date, today, now.time, extras.isLoading, extras.extraOf])

  const depts = [...new Set(rows.map((r) => r.emp.dept).filter(Boolean))] as string[]
  const inDept = rows.filter((r) => !dept || r.emp.dept === dept)
  // 하루 휴가를 승인받은 직원은 근무하는 날인 직원에서 뺀다(③).
  const due = inDept.filter((r) => r.r.plan.work && r.status !== '휴가')
  const came = inDept.filter((r) => r.r.clockIn !== null)
  const alarm = inDept.filter((r) => isAlarm(r.status))
  const late = inDept.filter((r) => r.r.late > 0)
  const open = inDept.filter((r) => r.status === '근무 중' || r.status === '퇴근 누락' || (r.status === '지각' && r.r.clockOut === null))
  const otTotal = inDept.reduce((n, r) => n + r.r.ot, 0)

  const shown = inDept.filter((r) => {
    if (filter === 'work') return r.r.plan.work || r.rec
    if (filter === 'alarm') return isAlarm(r.status)
    if (filter === 'late') return r.r.late > 0 || r.r.early > 0
    if (filter === 'open') return open.includes(r)
    return true
  })

  const canFix = (r: AttRow) => fixable.data?.has(r.emp.id) ?? false
  const fixableEmployees = (employees.data ?? []).filter((e) => fixable.data?.has(e.id))
  const loading = employees.isLoading || settings.isLoading || records.isLoading
  const error = employees.error || settings.error || records.error

  return (
    <>
      <PageHeader
        title="오늘 출퇴근"
        sub={isToday ? `${dateKo(today, true)} ${now.time} 기준이에요. 1분마다 새로 읽어요.` : `${dateKo(date, true)}의 출퇴근이에요.`}
        actions={<DayNav value={date} onChange={setDate} max={today} />}
      />
      <ErrorNote error={error ? explain(error) : null} />
      {(openRequests.data ?? 0) > 0 && (
        <Note tone="warn" className="mb-4">
          기다리는 출퇴근 수정 요청이 {openRequests.data}건 있어요.{' '}
          <Link to="/hr/attendance?tab=requests" className="font-medium underline">
            수정 요청 보기
          </Link>
        </Note>
      )}
      {loading ? (
        <Loading />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="근무하는 날인 직원" value={`${due.length}명`} onClick={() => setFilter('work')} />
            <Stat label="출근" value={`${came.length}명`} tone={came.length > 0 ? 'good' : 'neutral'} onClick={() => setFilter('all')} />
            <Stat label={isToday ? '미출근' : '결근'} value={`${alarm.length}명`} tone={alarm.length > 0 ? 'bad' : 'neutral'} onClick={() => setFilter('alarm')} />
            <Stat label="지각" value={`${late.length}명`} tone={late.length > 0 ? 'warn' : 'neutral'} onClick={() => setFilter('late')} />
            <Stat label={isToday ? '근무 중' : '퇴근 누락'} value={`${open.length}명`} tone={!isToday && open.length > 0 ? 'warn' : 'neutral'} onClick={() => setFilter('open')} />
            <Stat label="인정 연장" value={otTotal > 0 ? hoursLabel(otTotal) : '0분'} sub={settings.data?.work.ot_mode === 'exact' ? '기록된 분 그대로' : `${settings.data?.work.ot_unit_min}분 단위로 끊음`} />
          </div>

          <Toolbar className="mt-4">
            <Select className="w-40!" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="부서">
              <option value="">모든 부서</option>
              {depts.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </Select>
            <Select className="w-44!" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="보기">
              <option value="all">모두 보기</option>
              <option value="work">근무하는 날인 직원</option>
              <option value="alarm">{isToday ? '미출근만' : '결근만'}</option>
              <option value="late">지각·조퇴만</option>
              <option value="open">{isToday ? '근무 중만' : '퇴근 누락만'}</option>
            </Select>
            <span className="ml-auto text-sm text-slate-500">{shown.length}명</span>
          </Toolbar>

          <Card className="overflow-x-auto">
            {shown.length === 0 ? (
              <Empty>{rows.length === 0 ? '등록한 직원이 아직 없어요.' : '여기에 해당하는 직원이 없어요.'}</Empty>
            ) : (
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    {['이름', '부서', '정해진 근무', '출근', '퇴근', '상태', '지각', '조퇴', '연장', '기록 방법', ''].map((h, i) => (
                      <th key={i} className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {shown.map((row) => {
                    const { r } = row
                    const mine = canFix(row)
                    return (
                      <tr key={row.key} className={isAlarm(row.status) ? 'bg-red-50/60' : undefined}>
                        <td className="px-3 py-2.5 font-medium whitespace-nowrap text-slate-900">{row.emp.name}</td>
                        <td className="px-3 py-2.5 text-slate-600">{row.emp.dept}</td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{planLabel(r)}</td>
                        <td className="tabular px-3 py-2.5 text-slate-900">{hhmm(row.rec?.clock_in)}</td>
                        <td className="tabular px-3 py-2.5 text-slate-900">{hhmm(row.rec?.clock_out)}</td>
                        <td className="px-3 py-2.5">
                          <AttStatus value={row.status} />
                        </td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-amber-800">{minLabel(r.late)}</td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-amber-800">{minLabel(r.early)}</td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{r.plan.work ? otLabel(r) : minLabel(r.holiday + r.holidayOver8)}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{row.rec?.source}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {mine ? (
                            <Button size="sm" onClick={() => setFix({ employeeId: row.emp.id, date })}>
                              {row.status === '결근(확인 전)' ? '확인·정정' : '정정'}
                            </Button>
                          ) : (
                            <span className="text-xs text-slate-400" title="자기 기록과 윗사람의 기록은 고칠 수 없어요.">
                              고칠 수 없음
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </Card>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            {isToday ? "정해진 출근 시각과 지각 유예가 지나도 기록이 없으면 '미출근'으로 보여요. " : "지난 근무일에 기록이 없으면 '결근(확인 전)'으로 보이고, 실장이 확인해야 '결근'이 돼요. "}
            자기 기록은 스스로 고칠 수 없어요. [출퇴근 기록]에서 수정 요청을 보내 주세요.
          </p>
        </>
      )}

      {settings.data && <FixModal target={fix} onClose={() => setFix(null)} employees={fixableEmployees} settings={settings.data} today={today} />}
    </>
  )
}

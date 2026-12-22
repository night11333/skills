// 내 화면의 출퇴근 카드: 출근·퇴근 버튼, 오늘 기록, 최근 기록, 수정 요청, 출퇴근 PIN
import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, CardHeader, Note, StatusBadge, useToast } from '@/components/ui'
import { addDays, daysBetween } from '@/domain/dates'
import { hhmm, useAttendance, useAttendanceRequests, useClockSelf, usePinHolders } from '@/lib/attendance'
import { useMe } from '@/lib/auth'
import { useEmployees, useSettings } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { usePlanExtras } from '@/lib/leave'
import { explain } from '@/lib/supabase'
import { useNow } from '@/lib/today'
import { AttStatus, PinModal, RequestModal, buildRows, nowMinutes, planLabel, resultLine, type RequestTarget } from './shared'

export function MyClockCard() {
  const me = useMe()
  const now = useNow()
  const today = now.date
  const toast = useToast()
  const from = addDays(today, -6)
  const employees = useEmployees()
  const settings = useSettings()
  const records = useAttendance(from, today, me.employeeId, { enabled: Boolean(me.employeeId) })
  const requests = useAttendanceRequests(from, today)
  const pins = usePinHolders(Boolean(me.employeeId))
  const extras = usePlanExtras(Boolean(me.employeeId))
  const clockSelf = useClockSelf()
  const [request, setRequest] = useState<RequestTarget | null>(null)
  const [pinOpen, setPinOpen] = useState(false)

  const emp = employees.data?.find((e) => e.id === me.employeeId) ?? null
  const rows = useMemo(() => {
    if (!emp || !settings.data || !records.data || extras.isLoading) return []
    return buildRows([emp], records.data, settings.data, daysBetween(from, today), today, nowMinutes(now.time), extras.extraOf).reverse()
  }, [emp, settings.data, records.data, from, today, now.time, extras.isLoading, extras.extraOf])

  if (!me.employeeId) return null
  const todayRow = rows.find((r) => r.date === today)
  const rec = todayRow?.rec ?? null
  const selfOn = settings.data?.clock.self ?? true
  const kioskOn = settings.data?.clock.kiosk ?? true
  const hasPin = pins.data?.has(me.employeeId) ?? false
  const myOpen = (requests.data ?? []).filter((q) => q.employee_id === me.employeeId && q.status === '신청')
  const recent = (requests.data ?? []).filter((q) => q.employee_id === me.employeeId && q.status !== '신청' && q.status !== '취소').slice(0, 3)

  async function punch(action: 'in' | 'out') {
    try {
      const res = await clockSelf.mutateAsync(action)
      toast.ok(`${res.time}에 ${action === 'in' ? '출근' : '퇴근'}을 찍었어요.`)
    } catch (e) {
      toast.err(explain(e))
    }
  }

  return (
    <Card className="lg:col-span-2">
      <CardHeader
        title="내 출퇴근"
        sub={`${dateKo(today, true)} ${now.time}`}
        actions={
          <Link to="/hr/attendance" className="text-sm font-medium text-brand-700 underline">
            내 출퇴근 기록 모두 보기
          </Link>
        }
      />
      <div className="grid gap-4 p-4 lg:grid-cols-2">
        <div>
          <div className="rounded-xl bg-sand-50 p-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-slate-600">오늘</span>
              {todayRow && <AttStatus value={todayRow.status} />}
              {todayRow && <span className="tabular text-sm text-slate-500">정해진 근무 {planLabel(todayRow.r)}</span>}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <p className="text-xs text-slate-500">출근</p>
                <p className="tabular text-2xl font-bold text-slate-900">{hhmm(rec?.clock_in) || '없음'}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">퇴근</p>
                <p className="tabular text-2xl font-bold text-slate-900">{hhmm(rec?.clock_out) || '없음'}</p>
              </div>
            </div>
            {selfOn ? (
              <div className="mt-4 grid grid-cols-2 gap-3">
                <Button variant="primary" size="lg" onClick={() => void punch('in')} disabled={Boolean(rec?.clock_in) || clockSelf.isPending}>
                  출근
                </Button>
                <Button size="lg" onClick={() => void punch('out')} disabled={clockSelf.isPending}>
                  퇴근
                </Button>
              </div>
            ) : (
              <p className="mt-4 text-sm text-slate-500">이 병원은 내 화면의 출퇴근 버튼을 쓰지 않아요. {kioskOn ? '데스크의 출퇴근 단말기에서 찍어 주세요.' : '지문기 기록을 실장이 올려요.'}</p>
            )}
          </div>

          {kioskOn && (
            <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-sand-200 px-4 py-3 text-sm">
              <span className="text-slate-600">출퇴근 단말기</span>
              <span className="text-slate-900">사번 {emp?.emp_no || '없음'}</span>
              <Badge tone={hasPin ? 'green' : 'amber'}>{hasPin ? 'PIN 정함' : 'PIN 없음'}</Badge>
              <Button size="sm" className="ml-auto" onClick={() => setPinOpen(true)}>
                {hasPin ? 'PIN 바꾸기' : 'PIN 정하기'}
              </Button>
              {!emp?.emp_no && <p className="w-full text-xs text-amber-800">사번이 없으면 단말기에서 찍을 수 없어요. 총괄실장에게 사번을 넣어 달라고 해 주세요.</p>}
            </div>
          )}
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <p className="text-[13px] font-medium text-slate-700">지난 7일</p>
            <Button size="sm" onClick={() => setRequest({})}>
              수정 요청
            </Button>
          </div>
          {rows.length === 0 ? (
            <p className="text-sm text-slate-500">{emp?.clock_exempt ? '출퇴근을 찍지 않는 직원으로 돼 있어서, 기록이 없는 날은 결근으로 보지 않아요.' : '기록이 없어요.'}</p>
          ) : (
            <ul className="divide-y divide-sand-100 text-sm">
              {rows.map((row) => (
                <li key={row.key} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2">
                  <span className="tabular w-24 text-slate-600">{dateKo(row.date)}</span>
                  <span className="tabular w-28 text-slate-900">{row.rec ? `${hhmm(row.rec.clock_in) || '없음'} ~ ${hhmm(row.rec.clock_out) || '없음'}` : ''}</span>
                  <AttStatus value={row.status} />
                  <span className="text-xs text-slate-500">{resultLine(row.r).split(' · ').slice(1).join(' · ')}</span>
                </li>
              ))}
            </ul>
          )}
          {myOpen.length > 0 && (
            <Note tone="warn" className="mt-3">
              기다리는 수정 요청이 {myOpen.length}건 있어요.{' '}
              <Link to="/hr/attendance?tab=requests" className="font-medium underline">
                보기
              </Link>
            </Note>
          )}
          {recent.length > 0 && (
            <ul className="mt-3 space-y-1 text-sm">
              {recent.map((q) => (
                <li key={q.id} className="flex flex-wrap items-center gap-2 text-slate-600">
                  <StatusBadge value={q.status} />
                  <span className="tabular">{dateKo(q.work_date)} 수정 요청</span>
                  {q.decide_note && <span className="text-xs text-slate-500">{q.decide_note}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <RequestModal target={request} onClose={() => setRequest(null)} today={today} />
      <PinModal target={pinOpen ? { id: me.employeeId, name: me.name } : null} onClose={() => setPinOpen(false)} self />
    </Card>
  )
}

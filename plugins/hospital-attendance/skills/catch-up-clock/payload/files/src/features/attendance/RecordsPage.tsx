// 인사·근태 > 출퇴근 기록: 달마다 기록을 보고, 고치고, 수정 요청을 처리하고, 정정 이력을 본다.
// 실장·팀장 이상은 모든 직원을, 직원은 자기 기록만 본다(RLS가 같은 규칙으로 막는다).
import { Download, PenLine, Upload } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Badge, Button, Card, Empty, ErrorNote, Field, Loading, Modal, MonthNav, Note, PageHeader, Select, Stat, StatusBadge, Tabs, Textarea, Toolbar, useConfirm, useToast } from '@/components/ui'
import { monthRange } from '@/domain/dates'
import { roleAtLeast } from '@/domain/roles'
import { hhmm, useAttendance, useAttendanceRequests, useCancelRequest, useCorrections, useDecideRequest, useFixable } from '@/lib/attendance'
import { useMe } from '@/lib/auth'
import { useEmployees, useSettings } from '@/lib/data'
import { dateKo, hoursLabel, monthKo } from '@/lib/format'
import { usePlanExtras } from '@/lib/leave'
import { downloadExcel } from '@/lib/readTable'
import { explain } from '@/lib/supabase'
import { useNow } from '@/lib/today'
import type { AttendanceRequest } from '@/lib/types'
import { ImportModal } from './ImportModal'
import { AttStatus, CorrectionList, FixModal, RequestModal, buildRows, isAlarm, minLabel, nowMinutes, otLabel, planLabel, stamp, type AttRow, type FixTarget, type RequestTarget } from './shared'

type Tab = 'records' | 'requests' | 'history'
type Filter = 'all' | 'late' | 'absent' | 'open' | 'ot' | 'holiday'

export default function RecordsPage() {
  const me = useMe()
  const now = useNow()
  const today = now.date
  const toast = useToast()
  const confirm = useConfirm()
  const isManager = roleAtLeast(me.role, 'manager')
  const [params, setParams] = useSearchParams()
  const tab = (['records', 'requests', 'history'].includes(params.get('tab') ?? '') ? params.get('tab') : 'records') as Tab
  const setTab = (t: Tab) => setParams(t === 'records' ? {} : { tab: t }, { replace: true })

  const [ym, setYm] = useState(today.slice(0, 7))
  const [who, setWho] = useState('')
  const [filter, setFilter] = useState<Filter>('all')
  const [fix, setFix] = useState<FixTarget | null>(null)
  const [request, setRequest] = useState<RequestTarget | null>(null)
  const [importing, setImporting] = useState(false)
  const [rejecting, setRejecting] = useState<AttendanceRequest | null>(null)
  const [rejectNote, setRejectNote] = useState('')
  const [rejectError, setRejectError] = useState<string | null>(null)

  const { from, to, days } = monthRange(ym)
  const employees = useEmployees()
  const settings = useSettings()
  const records = useAttendance(from, to)
  const requests = useAttendanceRequests(from, to)
  const history = useCorrections(from, to, null, tab === 'history')
  const fixable = useFixable(isManager)
  const extras = usePlanExtras()
  const decide = useDecideRequest()
  const cancel = useCancelRequest()

  const rows = useMemo(() => {
    if (!employees.data || !settings.data || !records.data || extras.isLoading) return []
    // 이 달이 시작되기 전에 퇴사한 직원은 기본 목록에서 뺀다. 직원을 골라서 보면 나온다.
    const people = employees.data.filter((e) => (who ? e.id === who : e.status !== '퇴사' || (e.leave_date ?? '') >= from))
    const dates = days.filter((d) => d <= today)
    return buildRows(people, records.data, settings.data, dates, today, nowMinutes(now.time), extras.extraOf)
      .filter((r) => r.rec || r.r.plan.work)
      .sort((a, b) => b.date.localeCompare(a.date) || a.emp.name.localeCompare(b.emp.name))
  }, [employees.data, settings.data, records.data, who, from, days, today, now.time, extras.isLoading, extras.extraOf])

  const shown = rows.filter((r) => {
    if (filter === 'late') return r.r.late > 0 || r.r.early > 0
    if (filter === 'absent') return isAlarm(r.status)
    if (filter === 'open') return r.status === '퇴근 누락'
    if (filter === 'ot') return r.r.ot > 0 || r.r.otRaw > 0
    if (filter === 'holiday') return r.status === '휴일근무'
    return true
  })

  const sum = {
    came: rows.filter((r) => r.r.clockIn !== null).length,
    late: rows.filter((r) => r.r.late > 0).length,
    early: rows.filter((r) => r.r.early > 0).length,
    absent: rows.filter((r) => r.status === '결근' || r.status === '결근(확인 전)').length,
    open: rows.filter((r) => r.status === '퇴근 누락').length,
    ot: rows.reduce((n, r) => n + r.r.ot, 0),
  }

  const canFix = (employeeId: string) => fixable.data?.has(employeeId) ?? false
  const fixableEmployees = (employees.data ?? []).filter((e) => canFix(e.id))
  const openRequests = (requests.data ?? []).filter((r) => r.status === '신청')
  const fileOn = settings.data?.clock.file ?? true
  const recordOf = (employeeId: string, date: string) => records.data?.find((r) => r.employee_id === employeeId && r.work_date === date) ?? null

  async function download() {
    try {
      await downloadExcel(
        `출퇴근기록_${ym}.xlsx`,
        monthKo(ym),
        ['날짜', '이름', '사번', '부서', '정해진 근무', '출근', '퇴근', '상태', '근무(분)', '지각(분)', '조퇴(분)', '인정 연장(분)', '기록상 초과(분)', '휴일근무(분)', '야간(분)', '기록 방법', '메모'],
        shown.map(({ date, emp, rec, r, status }) => [
          date,
          emp.name,
          emp.emp_no ?? '',
          emp.dept ?? '',
          planLabel(r),
          hhmm(rec?.clock_in),
          hhmm(rec?.clock_out),
          status,
          r.worked,
          r.late,
          r.early,
          r.plan.work ? r.ot : 0,
          r.plan.work ? r.otRaw : 0,
          r.holiday + r.holidayOver8,
          r.night,
          rec?.source ?? '',
          rec?.note ?? '',
        ]),
      )
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function approve(r: AttendanceRequest) {
    const ok = await confirm({
      title: `${r.employee?.name ?? ''} 님의 수정 요청을 승인할까요?`,
      message: `${dateKo(r.work_date, true)}의 기록을 출근 ${hhmm(r.req_in) || '그대로'}, 퇴근 ${hhmm(r.req_out) || '그대로'}로 고치고 정정 이력에 남겨요.`,
      ok: '승인',
    })
    if (!ok) return
    try {
      await decide.mutateAsync({ id: r.id, approve: true })
      toast.ok('승인하고 기록을 고쳤어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function reject() {
    if (!rejecting) return
    if (!rejectNote.trim()) return setRejectError('반려하는 까닭을 적어 주세요.')
    try {
      await decide.mutateAsync({ id: rejecting.id, approve: false, note: rejectNote })
      toast.ok('반려했어요.')
      setRejecting(null)
    } catch (e) {
      setRejectError(explain(e))
    }
  }

  async function cancelMine(r: AttendanceRequest) {
    const ok = await confirm({ title: '이 수정 요청을 취소할까요?', message: `${dateKo(r.work_date, true)}에 보낸 요청이에요.`, ok: '요청 취소' })
    if (!ok) return
    try {
      await cancel.mutateAsync(r.id)
      toast.ok('요청을 취소했어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  const rowAction = (row: AttRow) => {
    if (canFix(row.emp.id))
      return (
        <Button size="sm" onClick={() => setFix({ employeeId: row.emp.id, date: row.date })}>
          {row.status === '결근(확인 전)' ? '확인·정정' : '정정'}
        </Button>
      )
    if (row.emp.id === me.employeeId) {
      const waiting = openRequests.some((q) => q.employee_id === row.emp.id && q.work_date === row.date)
      return waiting ? (
        <Badge tone="amber">요청 보냄</Badge>
      ) : (
        <Button size="sm" onClick={() => setRequest({ date: row.date, rec: row.rec })}>
          수정 요청
        </Button>
      )
    }
    return null
  }

  const loading = employees.isLoading || settings.isLoading || records.isLoading
  const error = employees.error || settings.error || records.error || requests.error || history.error

  return (
    <>
      <PageHeader
        title="출퇴근 기록"
        sub={isManager ? '달마다 출퇴근 기록을 보고 고쳐요. 고친 내용은 정정 이력에 남아요.' : '내 출퇴근 기록이에요. 틀린 곳이 있으면 수정 요청을 보내 주세요.'}
        actions={
          <>
            {isManager && fileOn && (
              <Button icon={<Upload className="h-4 w-4" />} onClick={() => setImporting(true)}>
                파일 가져오기
              </Button>
            )}
            {isManager && (
              <Button icon={<PenLine className="h-4 w-4" />} onClick={() => setFix({})}>
                직접 입력
              </Button>
            )}
            {me.employeeId && (
              <Button variant={isManager ? 'secondary' : 'primary'} onClick={() => setRequest({})}>
                내 기록 수정 요청
              </Button>
            )}
          </>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-4"
        items={[
          { value: 'records', label: '기록' },
          { value: 'requests', label: isManager ? '수정 요청' : '내 수정 요청', count: openRequests.length || undefined },
          { value: 'history', label: isManager ? '정정 이력' : '내 정정 이력' },
        ]}
      />
      <ErrorNote error={error ? explain(error) : null} />

      <Toolbar>
        <MonthNav value={ym} onChange={setYm} max={today.slice(0, 7)} />
        {tab === 'records' && isManager && (
          <Select className="w-44!" value={who} onChange={(e) => setWho(e.target.value)} aria-label="직원">
            <option value="">모든 직원</option>
            {(employees.data ?? []).map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.status === '퇴사' ? ' (퇴사)' : ''}
              </option>
            ))}
          </Select>
        )}
        {tab === 'records' && (
          <>
            <Select className="w-40!" value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="보기">
              <option value="all">모두 보기</option>
              <option value="late">지각·조퇴</option>
              <option value="absent">결근</option>
              <option value="open">퇴근 누락</option>
              <option value="ot">연장</option>
              <option value="holiday">휴일근무</option>
            </Select>
            <span className="ml-auto text-sm text-slate-500">{shown.length}줄</span>
            <Button size="sm" icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={shown.length === 0}>
              엑셀로 내려받기
            </Button>
          </>
        )}
      </Toolbar>

      {tab === 'records' &&
        (loading ? (
          <Loading />
        ) : (
          <>
            <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
              <Stat label="출근한 날" value={`${sum.came}일`} />
              <Stat label="지각" value={`${sum.late}번`} tone={sum.late ? 'warn' : 'neutral'} />
              <Stat label="조퇴" value={`${sum.early}번`} tone={sum.early ? 'warn' : 'neutral'} />
              <Stat label="결근" value={`${sum.absent}일`} tone={sum.absent ? 'bad' : 'neutral'} sub="확인 전인 날도 세요" />
              <Stat label="퇴근 누락" value={`${sum.open}일`} tone={sum.open ? 'warn' : 'neutral'} />
              <Stat label="인정 연장" value={sum.ot > 0 ? hoursLabel(sum.ot) : '0분'} />
            </div>
            <Card className="overflow-x-auto">
              {shown.length === 0 ? (
                <Empty>{rows.length === 0 ? `${monthKo(ym)}에는 기록이 없어요.` : '여기에 해당하는 기록이 없어요.'}</Empty>
              ) : (
                <table className="w-full min-w-[1040px] text-sm">
                  <thead>
                    <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                      {['날짜', '이름', '정해진 근무', '출근', '퇴근', '상태', '근무', '지각', '조퇴', '연장', '휴일근무', '야간', '기록 방법', ''].map((h, i) => (
                        <th key={i} className="px-3 py-2.5 font-medium whitespace-nowrap">
                          {h}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sand-100">
                    {shown.map((row) => {
                      const { r } = row
                      return (
                        <tr key={row.key} className={isAlarm(row.status) ? 'bg-red-50/60' : undefined}>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{dateKo(row.date)}</td>
                          <td className="px-3 py-2.5 font-medium whitespace-nowrap text-slate-900">{row.emp.name}</td>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{planLabel(r)}</td>
                          <td className="tabular px-3 py-2.5 text-slate-900">{hhmm(row.rec?.clock_in)}</td>
                          <td className="tabular px-3 py-2.5 text-slate-900">{hhmm(row.rec?.clock_out)}</td>
                          <td className="px-3 py-2.5">
                            <AttStatus value={row.status} />
                          </td>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{minLabel(r.worked)}</td>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-amber-800">{minLabel(r.late)}</td>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-amber-800">{minLabel(r.early)}</td>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{otLabel(r)}</td>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{minLabel(r.holiday + r.holidayOver8)}</td>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{minLabel(r.night)}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap text-slate-600" title={row.rec?.note ?? undefined}>
                            {row.rec?.source}
                            {row.rec?.note ? ' *' : ''}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">{rowAction(row)}</td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              )}
            </Card>
            <p className="mt-3 text-xs leading-relaxed text-slate-500">
              근무하는 날과 기록이 있는 날만 보여요. 연장은 병원 설정의 방식으로 인정한 분이고, 괄호 안은 끊기 전의 기록상 분이에요. 기록 방법 옆의 *는 메모가 있다는 표시예요.
            </p>
          </>
        ))}

      {tab === 'requests' &&
        (requests.isLoading ? (
          <Loading />
        ) : (
          <Card className="overflow-x-auto">
            {(requests.data ?? []).length === 0 ? (
              <Empty>기다리는 요청과 {monthKo(ym)}의 요청이 없어요.</Empty>
            ) : (
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    {['보낸 때', '이름', '날짜', '지금 기록', '요청한 시각', '사유', '상태', ''].map((h, i) => (
                      <th key={i} className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {(requests.data ?? []).map((q) => {
                    const cur = recordOf(q.employee_id, q.work_date)
                    const inMonth = q.work_date >= from && q.work_date <= to
                    return (
                      <tr key={q.id} className="align-top">
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{stamp(q.created_at)}</td>
                        <td className="px-3 py-2.5 font-medium whitespace-nowrap text-slate-900">{q.employee?.name}</td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{dateKo(q.work_date, true)}</td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{inMonth ? `${hhmm(cur?.clock_in) || '없음'} ~ ${hhmm(cur?.clock_out) || '없음'}` : '다른 달'}</td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-900">
                          {hhmm(q.req_in) || '그대로'} ~ {hhmm(q.req_out) || '그대로'}
                        </td>
                        <td className="px-3 py-2.5 text-slate-700">
                          {q.reason}
                          {q.status !== '신청' && q.status !== '취소' && (
                            <p className="mt-1 text-xs text-slate-500">
                              {q.decided_name} · {stamp(q.decided_at)}
                              {q.decide_note ? ` · ${q.decide_note}` : ''}
                            </p>
                          )}
                        </td>
                        <td className="px-3 py-2.5">
                          <StatusBadge value={q.status} />
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {q.status === '신청' && canFix(q.employee_id) && (
                            <span className="inline-flex gap-1.5">
                              <Button size="sm" variant="primary" onClick={() => void approve(q)} disabled={decide.isPending}>
                                승인
                              </Button>
                              <Button
                                size="sm"
                                onClick={() => {
                                  setRejectNote('')
                                  setRejectError(null)
                                  setRejecting(q)
                                }}
                                disabled={decide.isPending}
                              >
                                반려
                              </Button>
                            </span>
                          )}
                          {q.status === '신청' && q.employee_id === me.employeeId && (
                            <Button size="sm" onClick={() => void cancelMine(q)} disabled={cancel.isPending}>
                              요청 취소
                            </Button>
                          )}
                          {q.status === '신청' && !canFix(q.employee_id) && q.employee_id !== me.employeeId && <span className="text-xs text-slate-400">윗사람이 처리해요</span>}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            )}
          </Card>
        ))}

      {tab === 'history' &&
        (history.isLoading ? (
          <Loading />
        ) : (
          <Card>
            <div className="px-4 py-3">
              {(history.data ?? []).length === 0 ? <p className="text-sm text-slate-500">{monthKo(ym)}의 정정 이력이 없어요.</p> : <CorrectionList items={history.data ?? []} showWho />}
            </div>
          </Card>
        ))}
      {tab !== 'records' && (
        <Note className="mt-4">
          {tab === 'requests' ? '자기 기록은 스스로 고칠 수 없어요. 요청은 보낸 사람보다 역할이 높은 사람이 승인하거나 반려해요. 대표원장의 요청은 총괄실장이 처리해요.' : '정정 이력은 누구도 고치거나 지울 수 없어요. 실장이 넣거나 고친 기록, 결근 확인, 승인한 수정 요청이 여기에 남아요.'}
        </Note>
      )}

      {settings.data && <FixModal target={fix} onClose={() => setFix(null)} employees={fixableEmployees} settings={settings.data} today={today} />}
      <RequestModal target={request} onClose={() => setRequest(null)} today={today} />
      <ImportModal open={importing} onClose={() => setImporting(false)} employees={employees.data ?? []} />
      <Modal
        open={rejecting !== null}
        onClose={() => !decide.isPending && setRejecting(null)}
        title="수정 요청 반려"
        sub={rejecting ? `${rejecting.employee?.name ?? ''} 님, ${dateKo(rejecting.work_date, true)}` : undefined}
        size="sm"
        footer={
          <>
            <Button onClick={() => setRejecting(null)} disabled={decide.isPending}>
              닫기
            </Button>
            <Button variant="danger" onClick={() => void reject()} loading={decide.isPending}>
              반려
            </Button>
          </>
        }
      >
        <div className="space-y-3">
          {rejectError && <Note tone="error">{rejectError}</Note>}
          <Field label="반려하는 까닭" required help="요청을 보낸 직원이 이 글을 봐요.">
            <Textarea rows={3} value={rejectNote} onChange={(e) => setRejectNote(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </>
  )
}

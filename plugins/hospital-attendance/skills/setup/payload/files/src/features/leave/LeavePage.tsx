// 인사·근태 > 휴가·연차: 내 연차와 신청, 승인·반려, 직원별 연차 현황, 연차 조정·대체휴무
// 계산은 src/domain/leave.ts가 하고, 쓰는 일은 DB 함수(supabase/migrations/att_03_leave.sql)가 한다.
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CalendarPlus, PenLine } from 'lucide-react'
import { Badge, Button, Card, CardHeader, Empty, ErrorNote, Field, Input, Loading, Modal, Note, PageHeader, Select, Stat, Tabs, Textarea, Toolbar, useConfirm, useToast } from '@/components/ui'
import { ANNUAL_TYPES, GRANT_KINDS, type LeaveBalance } from '@/domain/leave'
import { roleAtLeast } from '@/domain/roles'
import { useMe } from '@/lib/auth'
import { useEmployees, useSettings } from '@/lib/data'
import { dateKo, pct } from '@/lib/format'
import { isStaffShortError, useGrantAdd, useGrantCancel, useLeaveAnswer, useLeaveBalances, useLeaveCancel, useLeaveDecidable, useLeaveDecide, useLeavePropose } from '@/lib/leave'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'
import type { LeaveGrant, LeaveRequest } from '@/lib/types'
import { ESTIMATE_NOTE, LeaveStatus, NoteModal, RequestLeaveModal, daysLabel, spanKo, stamp, type RequestLeaveTarget } from './shared'

type Tab = 'mine' | 'requests' | 'status' | 'grants'
type StatusFilter = 'open' | 'all' | '승인' | '반려' | '취소'

const TH = ({ cols }: { cols: string[] }) => (
  <thead>
    <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
      {cols.map((h, i) => (
        <th key={i} className="px-3 py-2.5 font-medium whitespace-nowrap">
          {h}
        </th>
      ))}
    </tr>
  </thead>
)

export default function LeavePage() {
  const me = useMe()
  const today = useToday()
  const toast = useToast()
  const confirm = useConfirm()
  const isManager = roleAtLeast(me.role, 'manager')
  const isAdmin = roleAtLeast(me.role, 'admin')
  const [params, setParams] = useSearchParams()
  const tabs: Tab[] = isManager ? ['mine', 'requests', 'status', 'grants'] : ['mine']
  const wanted = params.get('tab') as Tab | null
  const tab: Tab = wanted && tabs.includes(wanted) ? wanted : me.employeeId || !isManager ? 'mine' : 'requests'
  const setTab = (t: Tab) => setParams(t === 'mine' ? {} : { tab: t }, { replace: true })

  const employees = useEmployees()
  const settings = useSettings()
  const balances = useLeaveBalances(employees.data, settings.data, today)
  const decidable = useLeaveDecidable(isManager)
  const decide = useLeaveDecide()
  const cancel = useLeaveCancel()
  const answer = useLeaveAnswer()
  const propose = useLeavePropose()
  const grantCancel = useGrantCancel()

  const [request, setRequest] = useState<RequestLeaveTarget | null>(null)
  const [rejecting, setRejecting] = useState<LeaveRequest | null>(null)
  const [revoking, setRevoking] = useState<LeaveRequest | null>(null)
  const [moving, setMoving] = useState<LeaveRequest | null>(null)
  const [grantOpen, setGrantOpen] = useState(false)
  const [grantCanceling, setGrantCanceling] = useState<LeaveGrant | null>(null)
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('open')
  const [who, setWho] = useState('')

  const rules = settings.data?.leave
  const leaves = balances.leaves.data ?? []
  const grants = balances.grants.data ?? []
  const absences = balances.absences.data ?? []
  const people = employees.data ?? []
  const myEmp = people.find((e) => e.id === me.employeeId) ?? null
  const myBalance = me.employeeId ? balances.data?.get(me.employeeId) : undefined
  const myLeaves = leaves.filter((l) => l.employee_id === me.employeeId)
  const canDecide = (employeeId: string) => decidable.data?.has(employeeId) ?? false
  const decidablePeople = people.filter((e) => e.status !== '퇴사' && canDecide(e.id))
  const waiting = leaves.filter((l) => l.status === '신청' && canDecide(l.employee_id))
  const balanceOf = (id: string) => balances.data?.get(id)

  const shownRequests = leaves.filter((l) => {
    if (who && l.employee_id !== who) return false
    if (statusFilter === 'open') return l.status === '신청' || l.status === '변경제안'
    if (statusFilter === 'all') return true
    return l.status === statusFilter
  })

  const statusRows = useMemo(
    () =>
      people
        .filter((e) => e.status !== '퇴사')
        .sort((a, b) => (a.dept ?? '').localeCompare(b.dept ?? '') || a.name.localeCompare(b.name))
        .map((e) => ({ emp: e, b: balances.data?.get(e.id) })),
    [people, balances.data],
  )

  const loading = employees.isLoading || settings.isLoading || balances.isLoading || !balances.data
  const error = employees.error || settings.error || balances.error

  async function approve(l: LeaveRequest) {
    const b = balanceOf(l.employee_id)
    // 남은 연차는 이 신청을 뺀 숫자(available)라서 0보다 작으면 이 신청까지 쓰면 모자란다는 뜻이다.
    if (b && ANNUAL_TYPES.includes(l.leave_type) && b.available < 0) {
      const ok = await confirm({ title: '남은 연차보다 많아요', message: `${l.employee?.name ?? ''} 님의 남은 연차는 ${daysLabel(b.remaining)}이고 기다리는 신청은 ${daysLabel(b.pending)}이에요. 그래도 승인할까요?`, ok: '승인' })
      if (!ok) return
    }
    try {
      try {
        await decide.mutateAsync({ id: l.id, approve: true })
      } catch (e) {
        // 근태관리 스킬: 필수 인원보다 적어지면 DB가 알려 온다. 병원 설정이 '한 번 더 묻고 승인'이면 확인받고 다시 보낸다.
        if (!isStaffShortError(e)) throw e
        const ok = await confirm({ title: '필수 인원보다 적어져요', message: `${(e as Error).message} 그래도 승인하면 '필수 인원 부족을 알고 승인함'이 남아요.`, ok: '알고 승인' })
        if (!ok) return
        await decide.mutateAsync({ id: l.id, approve: true, staffAck: true })
      }
      toast.ok('승인했어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function cancelMine(l: LeaveRequest) {
    const ok = await confirm({ title: '휴가를 취소할까요?', message: `${l.leave_type} ${spanKo(l.start_date, l.end_date)}`, ok: '휴가 취소', cancel: '그대로 두기', danger: true })
    if (!ok) return
    try {
      await cancel.mutateAsync({ id: l.id })
      toast.ok('취소했어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function reply(l: LeaveRequest, accept: boolean) {
    try {
      await answer.mutateAsync({ id: l.id, accept })
      toast.ok(accept ? '제안받은 날짜로 승인됐어요.' : '제안을 거절했어요. 처음 신청이 다시 승인을 기다려요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  return (
    <>
      <PageHeader
        title="휴가·연차"
        sub={ESTIMATE_NOTE}
        actions={
          <>
            {isManager && decidablePeople.length > 0 && (
              <Button icon={<PenLine className="h-4 w-4" />} onClick={() => setRequest({ proxy: true })}>
                직원 대신 넣기
              </Button>
            )}
            {me.employeeId && (
              <Button variant="primary" icon={<CalendarPlus className="h-4 w-4" />} onClick={() => setRequest({ employeeId: me.employeeId })}>
                휴가 신청
              </Button>
            )}
          </>
        }
      />
      {tabs.length > 1 && (
        <Tabs
          value={tab}
          onChange={setTab}
          className="mb-4"
          items={[
            { value: 'mine', label: '내 연차' },
            { value: 'requests', label: '휴가 신청', count: waiting.length || undefined },
            { value: 'status', label: '직원별 연차' },
            { value: 'grants', label: '연차 조정·대체휴무' },
          ]}
        />
      )}
      <ErrorNote error={error ? explain(error) : null} />
      {settings.data && !settings.data.work.five_plus && (
        <Note tone="warn" className="mb-4">
          병원 설정에 상시 근로자가 5명 미만으로 적혀 있어요. 5명 미만 사업장에는 근로기준법의 연차 규정이 적용되지 않아요. 여기 숫자는 병원 규정으로 연차를 줄 때 참고하는 값이에요.
        </Note>
      )}

      {loading ? (
        <Loading />
      ) : (
        <>
          {tab === 'mine' &&
            (myEmp && myBalance && rules ? (
              <>
                <BalanceStats b={myBalance} />
                <div className="mt-4 grid gap-4 lg:grid-cols-2">
                  <EntitlementCard b={myBalance} basis={rules.basis} showExpiry={rules.opt_expiry} today={today} />
                  <Card>
                    <CardHeader title="휴가 승인" />
                    <div className="space-y-2 px-4 py-3 text-sm leading-relaxed text-slate-600">
                      <p>{rules.approver === 'admin' ? '휴가는 총괄실장과 대표원장이 승인해요. 실장·팀장은 신청을 볼 수만 있어요.' : '휴가는 나보다 역할이 높은 사람이 승인해요. 직원의 휴가는 실장·팀장도 승인해요.'}</p>
                      <p>자기 휴가는 누구도 스스로 승인하지 못해요. 아직 시작하지 않은 휴가는 내가 취소할 수 있어요.</p>
                      {rules.opt_reschedule && <p>승인하는 사람이 반려하는 대신 다른 날을 제안할 수 있어요. 제안을 받으면 여기에서 받아들이거나 거절해요.</p>}
                    </div>
                  </Card>
                </div>
                <Card className="mt-4 overflow-x-auto">
                  <CardHeader title="내 휴가" sub="신청한 휴가와 처리 결과예요." />
                  {myLeaves.length === 0 ? (
                    <Empty>신청한 휴가가 없어요.</Empty>
                  ) : (
                    <table className="w-full min-w-[760px] text-sm">
                      <TH cols={['기간', '종류', '일수', '사유와 처리', '상태', '']} />
                      <tbody className="divide-y divide-sand-100">
                        {myLeaves.map((l) => (
                          <tr key={l.id} className="align-top">
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-900">{spanKo(l.start_date, l.end_date)}</td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{l.leave_type}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{daysLabel(l.days)}</td>
                            <td className="px-3 py-2.5 text-slate-700">
                              <RequestNote l={l} />
                            </td>
                            <td className="px-3 py-2.5">
                              <LeaveStatus value={l.status} />
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {l.status === '변경제안' && (
                                <span className="inline-flex gap-1.5">
                                  <Button size="sm" variant="primary" onClick={() => void reply(l, true)} disabled={answer.isPending}>
                                    그날로 바꾸기
                                  </Button>
                                  <Button size="sm" onClick={() => void reply(l, false)} disabled={answer.isPending}>
                                    거절
                                  </Button>
                                </span>
                              )}
                              {(l.status === '신청' || (l.status === '승인' && l.start_date > today)) && (
                                <Button size="sm" onClick={() => void cancelMine(l)} disabled={cancel.isPending}>
                                  휴가 취소
                                </Button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </Card>
              </>
            ) : (
              <Note tone="warn">이 계정은 직원 명부와 이어지지 않아서 내 연차가 없어요. 직원 명부와 이으면 여기에 남은 연차가 나와요.</Note>
            ))}

          {tab === 'requests' && (
            <>
              <Toolbar>
                <Select className="w-44!" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value as StatusFilter)} aria-label="상태">
                  <option value="open">기다리는 신청</option>
                  <option value="all">모두 보기</option>
                  <option value="승인">승인</option>
                  <option value="반려">반려</option>
                  <option value="취소">취소</option>
                </Select>
                <Select className="w-44!" value={who} onChange={(e) => setWho(e.target.value)} aria-label="직원">
                  <option value="">모든 직원</option>
                  {people.map((e) => (
                    <option key={e.id} value={e.id}>
                      {e.name}
                      {e.status === '퇴사' ? ' (퇴사)' : ''}
                    </option>
                  ))}
                </Select>
                <span className="ml-auto text-sm text-slate-500">{shownRequests.length}건</span>
              </Toolbar>
              <Card className="overflow-x-auto">
                {shownRequests.length === 0 ? (
                  <Empty>{statusFilter === 'open' ? '기다리는 휴가 신청이 없어요.' : '여기에 해당하는 휴가가 없어요.'}</Empty>
                ) : (
                  <table className="w-full min-w-[980px] text-sm">
                    <TH cols={['신청한 때', '이름', '종류', '기간', '일수', '남은 연차', '사유와 처리', '상태', '']} />
                    <tbody className="divide-y divide-sand-100">
                      {shownRequests.map((l) => {
                        const b = balanceOf(l.employee_id)
                        const short = l.status === '신청' && ANNUAL_TYPES.includes(l.leave_type) && b !== undefined && b.available < 0
                        const mine = l.employee_id === me.employeeId
                        return (
                          <tr key={l.id} className="align-top">
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{stamp(l.created_at)}</td>
                            <td className="px-3 py-2.5 font-medium whitespace-nowrap text-slate-900">{l.employee?.name}</td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-700">{l.leave_type}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-900">{spanKo(l.start_date, l.end_date)}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{daysLabel(l.days)}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">
                              {b ? daysLabel(b.remaining) : ''}
                              {short && <p className="text-xs text-red-600">신청이 더 많아요</p>}
                            </td>
                            <td className="px-3 py-2.5 text-slate-700">
                              <RequestNote l={l} />
                            </td>
                            <td className="px-3 py-2.5">
                              <LeaveStatus value={l.status} />
                            </td>
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              {(l.status === '신청' || l.status === '변경제안') && canDecide(l.employee_id) && (
                                <span className="inline-flex gap-1.5">
                                  <Button size="sm" variant="primary" onClick={() => void approve(l)} disabled={decide.isPending}>
                                    승인
                                  </Button>
                                  {rules?.opt_reschedule && l.status === '신청' && (
                                    <Button size="sm" onClick={() => setMoving(l)} disabled={decide.isPending}>
                                      다른 날 제안
                                    </Button>
                                  )}
                                  <Button size="sm" onClick={() => setRejecting(l)} disabled={decide.isPending}>
                                    반려
                                  </Button>
                                </span>
                              )}
                              {l.status === '승인' && canDecide(l.employee_id) && (
                                <Button size="sm" onClick={() => setRevoking(l)}>
                                  승인 취소
                                </Button>
                              )}
                              {(l.status === '신청' || l.status === '변경제안') && !canDecide(l.employee_id) && (
                                <span className="text-xs text-slate-400">{mine ? '다른 사람이 승인해요' : rules?.approver === 'admin' ? '총괄실장 이상이 승인해요' : '윗사람이 승인해요'}</span>
                              )}
                            </td>
                          </tr>
                        )
                      })}
                    </tbody>
                  </table>
                )}
              </Card>
              <Note className="mt-4">
                {rules?.approver === 'admin'
                  ? '휴가는 총괄실장과 대표원장이 승인해요. 자기 휴가는 스스로 승인하지 못해요. 승인하는 사람은 병원 설정의 휴가·연차에서 바꿔요.'
                  : '휴가는 신청한 사람보다 역할이 높은 사람이 승인해요. 대표원장의 휴가는 총괄실장이 승인해요. 승인하는 사람은 병원 설정의 휴가·연차에서 바꿔요.'}{' '}
                승인된 휴가인 날은 출퇴근 기록이 없어도 결근으로 세지 않아요.
              </Note>
            </>
          )}

          {tab === 'status' && rules && (
            <>
              <Card className="overflow-x-auto">
                {statusRows.length === 0 ? (
                  <Empty>직원이 없어요.</Empty>
                ) : (
                  <table className="w-full min-w-[1040px] text-sm">
                    <TH
                      cols={[
                        '이름',
                        '부서',
                        '입사일',
                        '연차를 세는 기간',
                        '발생',
                        '조정',
                        '사용',
                        '승인 대기',
                        '남은 연차',
                        '대체휴무',
                        ...(rules.opt_expiry ? ['쓸 수 있는 날'] : []),
                        ...(rules.opt_attendance_rate ? ['지난 1년 출근율'] : []),
                      ]}
                    />
                    <tbody className="divide-y divide-sand-100">
                      {statusRows.map(({ emp, b }) =>
                        b ? (
                          <tr key={emp.id}>
                            <td className="px-3 py-2.5 font-medium whitespace-nowrap text-slate-900">
                              {emp.name}
                              {emp.status === '휴직' && (
                                <Badge tone="amber" className="ml-1.5">
                                  휴직
                                </Badge>
                              )}
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{emp.dept}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{emp.hire_date}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">
                              {b.entitlement.periodStart} ~ {b.entitlement.periodEnd}
                            </td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{daysLabel(b.granted)}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{b.adjust ? daysLabel(b.adjust) : ''}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{daysLabel(b.used)}</td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{b.pending ? daysLabel(b.pending) : ''}</td>
                            <td className={`tabular px-3 py-2.5 font-semibold whitespace-nowrap ${b.remaining < 0 ? 'text-red-600' : 'text-slate-900'}`}>
                              {daysLabel(b.remaining)}
                              {b.expired > 0 && <span className="ml-1 text-xs font-normal text-slate-500">({daysLabel(b.expired)} 사라짐)</span>}
                            </td>
                            <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{b.comp.earned || b.comp.adjust || b.comp.used ? daysLabel(b.comp.remaining) : ''}</td>
                            {rules.opt_expiry && (
                              <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{b.expiring ? `${b.expiring.until}까지 ${daysLabel(Math.min(b.expiring.days, Math.max(0, b.remaining)))}` : ''}</td>
                            )}
                            {rules.opt_attendance_rate && (
                              <td className={`tabular px-3 py-2.5 whitespace-nowrap ${b.prior && b.prior.rate < 0.8 ? 'font-semibold text-red-600' : 'text-slate-600'}`}>
                                {b.prior ? `${pct(b.prior.rate, 0)} (결근 ${b.prior.absent}일)` : '아직 볼 기간이 없어요'}
                              </td>
                            )}
                          </tr>
                        ) : null,
                      )}
                    </tbody>
                  </table>
                )}
              </Card>
              <Note className="mt-4">
                {rules.basis === 'hire' ? '입사일 기준으로 세요. 입사한 날짜마다 새 기간이 시작돼요.' : '회계연도 기준으로 세요. 해마다 1월 1일에 새 기간이 시작돼요. 퇴직할 때는 입사일 기준으로 센 일수와 견주어 모자란 만큼 정산해야 해요.'} 남은 연차 = 발생 + 조정 − 승인된 사용이에요. 기준과 고르는
                규칙은 병원 설정의 휴가·연차에서 바꿔요. {ESTIMATE_NOTE}
              </Note>
            </>
          )}

          {tab === 'grants' && (
            <>
              <Toolbar>
                <p className="text-sm text-slate-600">연차를 더하거나 뺀 내역과, 쉬는 날 근무해서 생긴 대체휴무를 적어요.</p>
                {isAdmin && (
                  <Button className="ml-auto" variant="primary" size="sm" onClick={() => setGrantOpen(true)}>
                    새로 적기
                  </Button>
                )}
              </Toolbar>
              <Card className="overflow-x-auto">
                {grants.length === 0 ? (
                  <Empty>적은 내역이 없어요.</Empty>
                ) : (
                  <table className="w-full min-w-[820px] text-sm">
                    <TH cols={['날짜', '이름', '종류', '일수', '사유', '적은 사람', '']} />
                    <tbody className="divide-y divide-sand-100">
                      {grants.map((g) => (
                        <tr key={g.id} className={g.canceled_at ? 'align-top text-slate-400' : 'align-top'}>
                          <td className="tabular px-3 py-2.5 whitespace-nowrap">{dateKo(g.grant_date, true)}</td>
                          <td className="px-3 py-2.5 font-medium whitespace-nowrap">{g.employee?.name}</td>
                          <td className="px-3 py-2.5 whitespace-nowrap">{g.kind}</td>
                          <td className={`tabular px-3 py-2.5 whitespace-nowrap ${g.canceled_at ? 'line-through' : ''}`}>
                            {g.days > 0 ? '+' : ''}
                            {daysLabel(g.days)}
                          </td>
                          <td className="px-3 py-2.5">
                            {g.reason}
                            {g.canceled_at && (
                              <p className="mt-1 text-xs">
                                취소함 · {g.canceled_name} · {stamp(g.canceled_at)} · {g.cancel_note}
                              </p>
                            )}
                          </td>
                          <td className="px-3 py-2.5 whitespace-nowrap">
                            {g.actor_name}
                            <span className="ml-1 text-xs text-slate-400">{stamp(g.created_at)}</span>
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            {isAdmin && !g.canceled_at && g.employee_id !== me.employeeId && (
                              <Button size="sm" onClick={() => setGrantCanceling(g)}>
                                취소
                              </Button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
              <Note className="mt-4">
                총괄실장 이상만 적어요. 자기 연차와 대체휴무는 스스로 적지 못해요. 잘못 적은 줄은 지우지 않고 취소 표시를 남겨요. 대체휴무는 자동으로 생기지 않아요. 쉬는 날 근무한 것을 대체휴무로 줄지 수당으로 줄지는 병원이 정하고, 주기로 한 만큼 여기에
                적어요.
              </Note>
            </>
          )}
        </>
      )}

      {settings.data && (
        <RequestLeaveModal
          target={request}
          onClose={() => setRequest(null)}
          employees={request?.proxy ? decidablePeople : myEmp ? [myEmp] : []}
          settings={settings.data}
          today={today}
          balanceOf={balanceOf}
          leaves={leaves}
          absences={absences}
        />
      )}
      <NoteModal
        open={rejecting !== null}
        onClose={() => setRejecting(null)}
        title="휴가 반려"
        sub={rejecting ? `${rejecting.employee?.name ?? ''} 님, ${rejecting.leave_type} ${spanKo(rejecting.start_date, rejecting.end_date)}` : undefined}
        label="반려하는 까닭"
        help="신청한 직원이 이 글을 봐요."
        action="반려"
        danger
        run={async (note) => {
          await decide.mutateAsync({ id: rejecting!.id, approve: false, note })
          toast.ok('반려했어요.')
        }}
      />
      <NoteModal
        open={revoking !== null}
        onClose={() => setRevoking(null)}
        title="승인한 휴가 취소"
        sub={revoking ? `${revoking.employee?.name ?? ''} 님, ${revoking.leave_type} ${spanKo(revoking.start_date, revoking.end_date)}` : undefined}
        label="취소하는 까닭"
        help="취소하면 쓴 일수가 돌아가요. 그날 출퇴근 기록이 없으면 다시 결근(확인 전)으로 보여요."
        action="승인 취소"
        danger
        run={async (note) => {
          await cancel.mutateAsync({ id: revoking!.id, note })
          toast.ok('승인을 취소했어요.')
        }}
      />
      <NoteModal
        open={grantCanceling !== null}
        onClose={() => setGrantCanceling(null)}
        title="적은 내역 취소"
        sub={grantCanceling ? `${grantCanceling.employee?.name ?? ''} 님, ${grantCanceling.kind} ${daysLabel(grantCanceling.days)}` : undefined}
        label="취소하는 까닭"
        action="내역 취소"
        danger
        run={async (note) => {
          await grantCancel.mutateAsync({ id: grantCanceling!.id, note })
          toast.ok('취소 표시를 남겼어요.')
        }}
      />
      <ProposeModal
        target={moving}
        onClose={() => setMoving(null)}
        run={async (start, end, note) => {
          try {
            await propose.mutateAsync({ id: moving!.id, start, end, note })
          } catch (e) {
            // 받아들이면 바로 승인되니, 제안할 때 필수 인원을 확인한다.
            if (!isStaffShortError(e)) throw e
            const ok = await confirm({ title: '필수 인원보다 적어져요', message: `${(e as Error).message} 그래도 이 날을 제안할까요?`, ok: '알고 제안' })
            if (!ok) return
            await propose.mutateAsync({ id: moving!.id, start, end, note, staffAck: true })
          }
          toast.ok('다른 날을 제안했어요. 신청한 사람이 답하면 알림이 와요.')
        }}
      />
      <GrantModal open={grantOpen} onClose={() => setGrantOpen(false)} employees={people.filter((e) => e.status !== '퇴사' && e.id !== me.employeeId)} today={today} />
    </>
  )
}

/** 사유와 처리 결과를 한 칸에 */
function RequestNote({ l }: { l: LeaveRequest }) {
  return (
    <>
      {l.reason || <span className="text-slate-400">사유 없음</span>}
      {l.proxy && <p className="mt-1 text-xs text-slate-500">{l.entered_name} 님이 대신 넣었어요.</p>}
      {l.status === '승인' && (l.staff_short?.length ?? 0) > 0 && <p className="mt-1 text-xs font-medium text-amber-700">필수 인원 부족을 알고 승인함</p>}
      {l.status === '변경제안' && l.proposed_start && l.proposed_end && (
        <p className="mt-1 text-xs font-medium text-violet-700">
          {l.decided_name} 님의 제안: {spanKo(l.proposed_start, l.proposed_end)}
          {l.decide_note ? ` · ${l.decide_note}` : ''}
        </p>
      )}
      {l.status !== '변경제안' && !l.proxy && (l.decided_name || l.decide_note) && (
        <p className="mt-1 text-xs text-slate-500">
          {[l.status === '신청' ? null : l.decided_name, l.status === '신청' ? null : stamp(l.decided_at), l.decide_note].filter(Boolean).join(' · ')}
        </p>
      )}
    </>
  )
}

function BalanceStats({ b }: { b: LeaveBalance }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      <Stat label="남은 연차" value={daysLabel(b.remaining)} tone={b.remaining < 0 ? 'bad' : 'good'} sub={`지금 신청할 수 있는 날 ${daysLabel(b.available)}`} />
      <Stat label="발생" value={daysLabel(b.granted)} sub={b.adjust ? `조정 ${b.adjust > 0 ? '+' : ''}${daysLabel(b.adjust)}` : undefined} />
      <Stat label="사용" value={daysLabel(b.used)} sub="승인된 휴가만 세요" />
      <Stat label="승인 대기" value={daysLabel(b.pending)} tone={b.pending ? 'warn' : 'neutral'} />
      <Stat label="남은 대체휴무" value={daysLabel(b.comp.remaining)} sub={b.comp.pending ? `승인 대기 ${daysLabel(b.comp.pending)}` : undefined} />
    </div>
  )
}

function EntitlementCard({ b, basis, showExpiry, today }: { b: LeaveBalance; basis: 'hire' | 'fiscal'; showExpiry: boolean; today: string }) {
  const e = b.entitlement
  const soon = b.expiring && Math.min(b.expiring.days, Math.max(0, b.remaining))
  return (
    <Card>
      <CardHeader title="연차가 생긴 내역" sub={`${basis === 'hire' ? '입사일 기준' : '회계연도 기준'} · ${e.periodStart} ~ ${e.periodEnd}에 쓴 휴가를 세요.`} />
      <div className="space-y-2 px-4 py-3 text-sm">
        {e.parts.length === 0 ? (
          <p className="text-slate-500">아직 생긴 연차가 없어요. 입사하고 한 달을 채우면 1일이 생겨요.</p>
        ) : (
          <ul className="divide-y divide-sand-100">
            {e.parts.map((p) => (
              <li key={p.label} className="flex items-center justify-between gap-3 py-2">
                <span className="text-slate-700">
                  {p.label}
                  {showExpiry && <span className="ml-2 text-xs text-slate-500">{p.until}까지 써요</span>}
                </span>
                <span className="tabular font-semibold text-slate-900">{daysLabel(p.days)}</span>
              </li>
            ))}
          </ul>
        )}
        {b.expired > 0 && <Note tone="warn">쓸 수 있는 날이 지나 {daysLabel(b.expired)}이 사라졌어요. 입사 1년 전에 생긴 연차는 입사 1년이 되는 날 전날까지 써요.</Note>}
        {showExpiry && b.expiring && soon !== null && soon > 0 && (
          <Note tone={b.expiring.until <= `${today.slice(0, 4)}-12-31` ? 'warn' : 'info'}>
            남은 연차 가운데 {daysLabel(soon)}은 {dateKo(b.expiring.until, true)}까지 써야 해요. 그 뒤에는 사라져요.
          </Note>
        )}
        {e.lowAttendance && <Note tone="warn">지난 1년의 출근율이 80%보다 낮아서 15일 대신 개근한 달마다 1일로 셌어요. 실제 일수는 노무사에게 확인해 주세요.</Note>}
        {basis === 'fiscal' && <p className="text-xs leading-relaxed text-slate-500">소수점 아래는 첫째 자리까지 보여 줘요. 올리거나 버리는 방법은 병원 규정을 따라요.</p>}
        <p className="text-xs leading-relaxed text-slate-500">{ESTIMATE_NOTE}</p>
      </div>
    </Card>
  )
}

/** 반려하는 대신 다른 날을 제안하는 창 */
function ProposeModal({ target, onClose, run }: { target: LeaveRequest | null; onClose: () => void; run: (start: string, end: string, note: string) => Promise<void> }) {
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const oneDay = target ? target.start_date === target.end_date : false
  useEffect(() => {
    if (!target) return
    setStart(target.start_date)
    setEnd(target.end_date)
    setNote('')
    setError(null)
  }, [target])

  async function submit() {
    const to = oneDay ? start : end
    if (!start || !to || to < start) return setError('제안할 날짜를 확인해 주세요.')
    if (!note.trim()) return setError('날짜를 바꾸자는 까닭을 적어 주세요.')
    setBusy(true)
    setError(null)
    try {
      await run(start, to, note.trim())
      onClose()
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={target !== null}
      onClose={() => !busy && onClose()}
      title="다른 날 제안"
      sub={target ? `${target.employee?.name ?? ''} 님, ${target.leave_type} ${spanKo(target.start_date, target.end_date)}` : undefined}
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            닫기
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={busy}>
            제안 보내기
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Note tone="error">{error}</Note>}
        <Note>신청한 사람이 받아들이면 제안한 날짜로 승인돼요. 거절하면 처음 신청이 다시 승인을 기다려요.</Note>
        <div className="grid grid-cols-2 gap-3">
          <Field label={oneDay ? '제안하는 날' : '시작하는 날'} required>
            <Input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          {!oneDay && (
            <Field label="끝나는 날" required>
              <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          )}
        </div>
        <Field label="날짜를 바꾸자는 까닭" required help="신청한 직원이 이 글을 봐요.">
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

/** 연차 조정·대체휴무를 한 줄 적는 창 */
function GrantModal({ open, onClose, employees, today }: { open: boolean; onClose: () => void; employees: { id: string; name: string; dept: string | null }[]; today: string }) {
  const toast = useToast()
  const add = useGrantAdd()
  const [employeeId, setEmployeeId] = useState('')
  const [kind, setKind] = useState<string>(GRANT_KINDS[0])
  const [date, setDate] = useState(today)
  const [days, setDays] = useState('1')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!open) return
    setEmployeeId('')
    setKind(GRANT_KINDS[0])
    setDate(today)
    setDays('1')
    setReason('')
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  async function submit() {
    const n = Number(days)
    if (!employeeId) return setError('직원을 골라 주세요.')
    if (!date) return setError('날짜를 넣어 주세요.')
    if (!Number.isFinite(n) || n === 0 || (n * 4) % 1 !== 0) return setError('일수는 0.25일 단위로 넣어 주세요. 0은 넣을 수 없어요.')
    if (kind === '대체휴무 발생' && n < 0) return setError("대체휴무 발생은 0보다 커야 해요. 줄이려면 '대체휴무 조정'으로 적어 주세요.")
    if (!reason.trim()) return setError('사유를 적어 주세요. 사유가 비면 저장할 수 없어요.')
    setError(null)
    try {
      await add.mutateAsync({ employeeId, date, kind, days: n, reason: reason.trim() })
      toast.ok('적었어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !add.isPending && onClose()}
      title="연차 조정·대체휴무 적기"
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={add.isPending}>
            닫기
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={add.isPending}>
            저장
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Note tone="error">{error}</Note>}
        <Field label="직원" required>
          <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">직원을 골라 주세요</option>
            {employees.map((e) => (
              <option key={e.id} value={e.id}>
                {e.name}
                {e.dept ? ` (${e.dept})` : ''}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="종류" required help={kind === '연차 조정' ? '연차를 더하거나 빼요. 뺄 때는 −1처럼 적어요.' : kind === '대체휴무 발생' ? '쉬는 날 근무해서 주기로 한 대체휴무예요.' : '대체휴무를 더하거나 빼요.'}>
          <Select value={kind} onChange={(e) => setKind(e.target.value)}>
            {GRANT_KINDS.map((k) => (
              <option key={k} value={k}>
                {k}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="날짜" required help={kind === '대체휴무 발생' ? '쉬는 날 근무한 날짜' : '조정한 날짜'}>
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="일수" required>
            <Input type="number" step="0.25" value={days} onChange={(e) => setDays(e.target.value)} />
          </Field>
        </div>
        <Field label="사유" required>
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

// 휴가·연차 화면들이 같이 쓰는 것: 상태 배지, 날짜 글자, 휴가 신청 창, 까닭을 적는 창
import { useEffect, useMemo, useState } from 'react'
import { Badge, Button, Field, Input, Modal, Note, Select, Textarea, useConfirm, useToast, type Tone } from '@/components/ui'
import type { PlanAbsence } from '@/domain/attendance'
import { ANNUAL_TYPES, COMP_TYPE, LEAVE_NOTE, countLeaveDays, enabledLeaveTypes, isPartialLeave, leaveRequestProblem, partialHint, type LeaveBalance, type LeaveType } from '@/domain/leave'
import type { Settings } from '@/domain/settings'
import { shortText } from '@/domain/staffing'
import { dateKo } from '@/lib/format'
import { isStaffShortError, useLeaveRequest, useStaffCheck } from '@/lib/leave'
import { explain } from '@/lib/supabase'
import type { Employee, LeaveRequest } from '@/lib/types'

/** 화면마다 적는 안내. 연차 숫자는 추정이라는 것을 알린다. */
export const ESTIMATE_NOTE = '관리용 추정이에요. 실제는 노무사의 계산을 따라요.'

const STATUS_TONE: Record<string, Tone> = { 신청: 'amber', 승인: 'green', 반려: 'red', 취소: 'neutral', 변경제안: 'violet' }
const STATUS_LABEL: Record<string, string> = { 변경제안: '날짜 변경 제안' }

export const LeaveStatus = ({ value }: { value: string }) => <Badge tone={STATUS_TONE[value] ?? 'neutral'}>{STATUS_LABEL[value] ?? value}</Badge>

/** 기간을 글자로: 12월 24일(목), 12월 24일(목) ~ 12월 28일(월) */
export const spanKo = (a: string, b: string) => (a === b ? dateKo(a, true) : `${dateKo(a, true)} ~ ${dateKo(b, true)}`)

/** 일수를 글자로: 1일, 0.5일 */
export const daysLabel = (n: number) => `${Number.isFinite(n) ? Number(n.toFixed(2)) : 0}일`

/** DB의 시각을 '12/08 14:05'로 */
export function stamp(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

export interface RequestLeaveTarget {
  /** 휴가를 쓰는 직원. 대신 넣을 때는 고를 수 있는 직원 목록(choices)에서 고른다 */
  employeeId?: string | null
  /** 승인할 수 있는 사람이 직원 대신 넣는 창인가 */
  proxy?: boolean
}

/**
 * 휴가 신청 창. 며칠을 빼는지와 남은 연차를 미리 보여 주고, 남은 일수보다 많으면 막는다.
 * 같은 확인을 DB 함수(leave_request)가 한 번 더 한다.
 */
export function RequestLeaveModal({
  target,
  onClose,
  employees,
  settings,
  today,
  balanceOf,
  leaves,
  absences,
}: {
  target: RequestLeaveTarget | null
  onClose: () => void
  /** 고를 수 있는 직원. 내 휴가면 나 한 명, 대신 넣을 때는 내가 승인할 수 있는 직원들 */
  employees: Employee[]
  settings: Settings
  today: string
  balanceOf: (employeeId: string) => LeaveBalance | undefined
  leaves: LeaveRequest[]
  absences: (PlanAbsence & { employee_id: string })[]
}) {
  const toast = useToast()
  const confirm = useConfirm()
  const send = useLeaveRequest()
  const open = target !== null
  const proxy = Boolean(target?.proxy)
  const types = enabledLeaveTypes(settings.leave)
  const [employeeId, setEmployeeId] = useState('')
  const [type, setType] = useState<string>('연차')
  const [start, setStart] = useState(today)
  const [end, setEnd] = useState(today)
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!open) return
    setEmployeeId(target?.employeeId ?? (employees.length === 1 ? employees[0].id : ''))
    setType('연차')
    setStart(today)
    setEnd(today)
    setReason('')
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const emp = employees.find((e) => e.id === employeeId) ?? null
  const partial = isPartialLeave(type)
  const endDate = partial ? start : end
  const balance = emp ? balanceOf(emp.id) : undefined
  const mine = useMemo(() => leaves.filter((l) => l.employee_id === employeeId), [leaves, employeeId])
  const myAbsences = useMemo(() => absences.filter((a) => a.employee_id === employeeId), [absences, employeeId])
  const days = emp && start && endDate ? countLeaveDays(type, start, endDate, emp, settings, myAbsences) : 0
  const problem = emp && balance ? leaveRequestProblem({ leave_type: type, start_date: start, end_date: endDate }, days, balance, mine, settings.leave) : null
  const hint = emp && partial ? partialHint(type, start, emp, settings) : ''
  const usesAnnual = ANNUAL_TYPES.includes(type)
  const usesComp = type === COMP_TYPE
  // 근태관리 스킬: 이 휴가로 부서의 필수 인원보다 적어지는 날(DB가 센다). 신청은 할 수 있고, 승인할 때 다시 확인한다.
  const staff = useStaffCheck(open && emp && days > 0 ? { type, start, end: endDate, employeeId: proxy ? emp.id : null } : null)
  const short = staff.data ?? []

  async function submit() {
    if (!emp) return setError('직원을 골라 주세요.')
    if (problem) return setError(problem)
    setError(null)
    const payload = { type, start, end: endDate, reason: reason.trim(), employeeId: proxy ? emp.id : null }
    try {
      try {
        await send.mutateAsync(payload)
      } catch (e) {
        // 대신 넣는 휴가는 바로 승인되니, 필수 인원이 모자라면 한 번 더 묻는다.
        if (!isStaffShortError(e)) throw e
        const ok = await confirm({ title: '필수 인원보다 적어져요', message: `${shortText(short)}. 그래도 넣을까요?`, ok: '알고 넣기' })
        if (!ok) return
        await send.mutateAsync({ ...payload, staffAck: true })
      }
      toast.ok(proxy ? '휴가를 넣었어요. 대신 넣은 휴가는 바로 승인돼요.' : '휴가를 신청했어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !send.isPending && onClose()}
      title={proxy ? '직원 대신 휴가 넣기' : '휴가 신청'}
      sub={proxy ? '로그인 계정이 없는 직원이나 전화로 알려 온 휴가를 대신 넣어요. 바로 승인돼요.' : '보내면 승인하는 사람에게 알림이 가요.'}
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={send.isPending}>
            닫기
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={send.isPending} disabled={!emp || days <= 0}>
            {proxy ? '넣기' : '신청하기'}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Note tone="error">{error}</Note>}
        {proxy && (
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
        )}
        <Field label="휴가 종류" required help={LEAVE_NOTE[type as LeaveType]}>
          <Select value={type} onChange={(e) => setType(e.target.value)}>
            {types.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </Select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label={partial ? '날짜' : '시작하는 날'} required>
            <Input
              type="date"
              value={start}
              onChange={(e) => {
                setStart(e.target.value)
                if (e.target.value > end) setEnd(e.target.value)
              }}
            />
          </Field>
          {!partial && (
            <Field label="끝나는 날" required>
              <Input type="date" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          )}
        </div>
        {emp && (
          <Note tone={problem ? 'warn' : 'info'}>
            {days > 0 ? (
              <>
                {spanKo(start, endDate)}, <b>{daysLabel(days)}</b>을 빼요. 주말과 공휴일은 세지 않아요.
                {hint && <> 이날은 {hint}.</>}
              </>
            ) : (
              '고른 날에 근무하는 날이 없어요.'
            )}
            {balance && usesAnnual && (
              <>
                {' '}
                지금 신청할 수 있는 연차는 {daysLabel(balance.available)}이에요.
              </>
            )}
            {balance && usesComp && (
              <>
                {' '}
                지금 신청할 수 있는 대체휴무는 {daysLabel(balance.comp.available)}이에요.
              </>
            )}
            {problem && days > 0 && <p className="mt-1 font-medium">{problem}</p>}
          </Note>
        )}
        {short.length > 0 && (
          <Note tone="warn">
            이날은 필수 인원보다 적어져요: {shortText(short)}. {proxy ? '넣을 때 한 번 더 확인해요.' : '신청은 할 수 있고, 승인하는 사람이 다시 확인해요.'}
          </Note>
        )}
        <Field label="사유" help="적지 않아도 돼요. 병가나 경조사처럼 확인이 필요한 휴가는 적어 두면 승인이 빨라요.">
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

/** 까닭 한 줄을 받아 실행하는 작은 창(반려, 승인 취소, 조정 취소) */
export function NoteModal({
  open,
  onClose,
  title,
  sub,
  label,
  help,
  action,
  danger,
  run,
}: {
  open: boolean
  onClose: () => void
  title: string
  sub?: string
  label: string
  help?: string
  action: string
  danger?: boolean
  run: (note: string) => Promise<void>
}) {
  const [note, setNote] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (open) {
      setNote('')
      setError(null)
    }
  }, [open])

  async function submit() {
    if (!note.trim()) return setError(`${label}을 적어 주세요.`)
    setBusy(true)
    setError(null)
    try {
      await run(note.trim())
      onClose()
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={title}
      sub={sub}
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={busy}>
            닫기
          </Button>
          <Button variant={danger ? 'danger' : 'primary'} onClick={() => void submit()} loading={busy}>
            {action}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Note tone="error">{error}</Note>}
        <Field label={label} required help={help}>
          <Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

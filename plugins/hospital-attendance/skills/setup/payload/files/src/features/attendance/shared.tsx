// 출퇴근 화면들이 같이 쓰는 것: 표의 줄 만들기, 상태 배지, 정정 창, 수정 요청 창, PIN 창
import { useEffect, useMemo, useState } from 'react'
import { Badge, Button, Field, Input, Modal, Note, Select, Textarea, useToast, type Tone } from '@/components/ui'
import { evaluateDay, fixProblem, listedOn, liveStatus, pinProblem, planDay, type DayResult, type DayStatus, type PlanExtra } from '@/domain/attendance'
import { hm } from '@/domain/dates'
import type { Settings } from '@/domain/settings'
import { hhmm, useAttendance, useConfirmAbsence, useCorrections, useRequestFix, useSaveAttendance, useSetPin } from '@/lib/attendance'
import { clock, dateKo, hoursLabel } from '@/lib/format'
import { usePlanExtras } from '@/lib/leave'
import { explain } from '@/lib/supabase'
import type { Attendance, AttendanceCorrection, Employee } from '@/lib/types'

export type ShownStatus = DayStatus | '미출근'

export interface AttRow {
  key: string
  date: string
  emp: Employee
  rec: Attendance | null
  r: DayResult
  status: ShownStatus
}

/** 직원마다 승인된 휴가와 휴직 기간을 돌려주는 함수(③에서 더함). usePlanExtras가 만든다. */
export type ExtraOf = (employeeId: string) => PlanExtra | undefined

/**
 * 직원과 날짜마다 판정한 줄을 만든다. 재직 기간 밖이고 기록도 없는 날은 뺀다.
 * extraOf를 넘기면 승인된 휴가인 날을 결근으로 세지 않고, 반차인 날은 바뀐 시각으로 판정한다.
 */
export function buildRows(employees: Employee[], records: Attendance[], settings: Settings, dates: string[], today: string, nowMin: number, extraOf?: ExtraOf): AttRow[] {
  const byKey = new Map(records.map((r) => [`${r.employee_id}|${r.work_date}`, r]))
  const rows: AttRow[] = []
  for (const date of dates) {
    for (const emp of employees) {
      const rec = byKey.get(`${emp.id}|${date}`) ?? null
      if (!listedOn(emp, date, rec !== null)) continue
      const r = evaluateDay(planDay(emp, date, settings, extraOf?.(emp.id)), rec, settings.work, today)
      rows.push({ key: `${emp.id}|${date}`, date, emp, rec, r, status: liveStatus(r, today, nowMin, settings.work) })
    }
  }
  return rows
}

const STATUS_TONE: Record<ShownStatus, Tone> = {
  정상: 'green',
  지각: 'amber',
  조퇴: 'amber',
  '지각·조퇴': 'amber',
  '퇴근 누락': 'amber',
  '결근(확인 전)': 'red',
  결근: 'red',
  미출근: 'red',
  휴무: 'sand',
  휴가: 'blue',
  휴일근무: 'blue',
  '근무 중': 'brand',
  '출근 전': 'neutral',
  예정: 'neutral',
}

export const AttStatus = ({ value }: { value: ShownStatus }) => <Badge tone={STATUS_TONE[value]}>{value}</Badge>

/** 눈에 띄어야 하는 줄인가(미출근, 결근) */
export const isAlarm = (s: ShownStatus) => s === '미출근' || s === '결근(확인 전)' || s === '결근'

/** 정해진 근무를 글자로: 09:00~18:00, 14:00~18:00(오전반차), 휴가(연차), 휴무(한글날), 휴직 */
export function planLabel(r: DayResult): string {
  const p = r.plan
  if (p.work && p.fullLeave) return `휴가(${p.leave})`
  if (p.work && p.start !== null && p.end !== null) return `${clock(p.start)}~${clock(p.end)}${p.leave ? `(${p.leave})` : ''}`
  if (p.off === '휴직') return '휴직'
  if (p.off) return '재직 기간 밖'
  return p.holiday ? `휴무(${p.holiday})` : '휴무'
}

/** 분을 글자로. 0이면 빈칸 */
export const minLabel = (m: number) => (m > 0 ? hoursLabel(m) : '')

/** 연장: 인정한 분과, 끊기 전의 기록상 분이 다르면 함께 보여 준다 */
export function otLabel(r: DayResult): string {
  if (!r.plan.work) return ''
  if (r.ot === r.otRaw) return minLabel(r.ot)
  return `${r.ot > 0 ? hoursLabel(r.ot) : '0분'} (기록상 ${hoursLabel(r.otRaw)})`
}

/** 판정 결과를 한 줄로: 정상 · 연장 30분 */
export function resultLine(r: DayResult): string {
  const parts: string[] = [r.status]
  if (r.late) parts.push(`지각 ${hoursLabel(r.late)}`)
  if (r.early) parts.push(`조퇴 ${hoursLabel(r.early)}`)
  if (r.plan.work && (r.ot || r.otRaw)) parts.push(`연장 ${otLabel(r)}`)
  if (r.holiday) parts.push(`휴일근무 ${hoursLabel(r.holiday + r.holidayOver8)}`)
  if (r.night) parts.push(`야간 ${hoursLabel(r.night)}`)
  return parts.join(' · ')
}

const timeRange = (a: string | null, b: string | null) => `${hhmm(a) || '없음'} ~ ${hhmm(b) || '없음'}`

/** 정정 이력 목록(창 안과 내 화면에서 쓴다) */
export function CorrectionList({ items, showWho = false }: { items: AttendanceCorrection[]; showWho?: boolean }) {
  if (items.length === 0) return <p className="text-sm text-slate-500">정정 이력이 없어요.</p>
  return (
    <ul className="divide-y divide-sand-100 text-sm">
      {items.map((c) => (
        <li key={c.id} className="py-2">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Badge tone="sand">{c.kind}</Badge>
            {showWho && <span className="font-medium text-slate-900">{c.employee?.name}</span>}
            <span className="tabular text-slate-600">{dateKo(c.work_date)}</span>
            {c.kind !== '결근 확인' && c.kind !== '결근 확인 취소' && (
              <span className="tabular text-slate-900">
                {timeRange(c.before_in, c.before_out)} → {timeRange(c.after_in, c.after_out)}
              </span>
            )}
          </div>
          <p className="mt-1 text-slate-600">사유: {c.reason}</p>
          <p className="mt-0.5 text-xs text-slate-500">
            {c.actor_name} · {stamp(c.created_at)}
          </p>
        </li>
      ))}
    </ul>
  )
}

/** 저장된 때(UTC)를 한국 시간 '12월 8일 14:05'로 */
export function stamp(iso: string | null): string {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일 ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

// ---------------------------------------------------------------------------
// 정정 창: 실장이 기록을 넣거나 고친다
// ---------------------------------------------------------------------------

export interface FixTarget {
  /** 정해 주면 그 직원으로 고정한다. 없으면 창에서 고른다. */
  employeeId?: string
  date?: string
}

export function FixModal({
  target,
  onClose,
  employees,
  settings,
  today,
}: {
  target: FixTarget | null
  onClose: () => void
  /** 내가 고칠 수 있는 직원 */
  employees: Employee[]
  settings: Settings
  today: string
}) {
  const toast = useToast()
  const save = useSaveAttendance()
  const absence = useConfirmAbsence()
  const [employeeId, setEmployeeId] = useState('')
  const [date, setDate] = useState(today)
  const [clockIn, setClockIn] = useState('')
  const [clockOut, setClockOut] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  const open = target !== null
  useEffect(() => {
    if (!target) return
    setEmployeeId(target.employeeId ?? '')
    setDate(target.date ?? today)
    setReason('')
    setError(null)
  }, [target, today])

  const ready = open && Boolean(employeeId) && Boolean(date)
  const current = useAttendance(date, date, employeeId, { enabled: ready })
  const history = useCorrections(date, date, employeeId, ready)
  const rec = current.data?.[0] ?? null

  // 지금 기록을 입력칸에 채운다(직원이나 날짜를 바꾸거나, 기록이 바뀌었을 때).
  const recKey = `${employeeId}|${date}|${rec?.updated_at ?? ''}|${current.isSuccess}`
  useEffect(() => {
    setClockIn(hhmm(rec?.clock_in))
    setClockOut(hhmm(rec?.clock_out))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recKey])

  const emp = employees.find((e) => e.id === employeeId) ?? null
  // 승인된 휴가와 휴직 기간도 함께 본다(③). 반차인 날은 바뀐 시각으로 판정한다.
  const { extraOf } = usePlanExtras(ready)
  const before = useMemo(() => (emp && date ? evaluateDay(planDay(emp, date, settings, extraOf(emp.id)), rec, settings.work, today) : null), [emp, date, rec, settings, today, extraOf])
  const after = useMemo(
    () => (emp && date && (clockIn || clockOut) ? evaluateDay(planDay(emp, date, settings, extraOf(emp.id)), { clock_in: clockIn || null, clock_out: clockOut || null }, settings.work, today) : null),
    [emp, date, clockIn, clockOut, settings, today, extraOf],
  )
  const busy = save.isPending || absence.isPending

  async function submit() {
    if (!emp) return setError('직원을 골라 주세요.')
    if (!date || date > today) return setError('오늘까지의 날짜를 골라 주세요.')
    const problem = fixProblem({ clock_in: clockIn, clock_out: clockOut, reason })
    if (problem) return setError(problem)
    setError(null)
    try {
      await save.mutateAsync({ employeeId: emp.id, date, clockIn, clockOut, reason })
      toast.ok('저장하고 이력을 남겼어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  async function setAbsent(confirm: boolean) {
    if (!emp) return
    setError(null)
    try {
      await absence.mutateAsync({ employeeId: emp.id, date, confirm, reason })
      toast.ok(confirm ? '결근으로 확인했어요.' : '결근 확인을 풀었어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open={open}
      onClose={() => !busy && onClose()}
      title={target?.employeeId ? `${emp?.name ?? ''} 님 출퇴근 정정` : '출퇴근 직접 입력'}
      sub="고친 내용은 사유와 함께 정정 이력에 남아요. 이력은 지울 수 없어요."
      footer={
        <div className="flex w-full flex-wrap items-center gap-2">
          {before?.status === '결근(확인 전)' && (
            <Button onClick={() => void setAbsent(true)} disabled={busy}>
              결근으로 확인
            </Button>
          )}
          {before?.status === '결근' && (
            <Button onClick={() => void setAbsent(false)} disabled={busy}>
              결근 확인 풀기
            </Button>
          )}
          <div className="flex-1" />
          <Button onClick={onClose} disabled={busy}>
            닫기
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            저장
          </Button>
        </div>
      }
    >
      <div className="space-y-4">
        {error && <Note tone="error">{error}</Note>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="직원" required>
            {target?.employeeId ? (
              <Input value={emp ? `${emp.name}${emp.dept ? ` (${emp.dept})` : ''}` : ''} disabled />
            ) : (
              <Select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
                <option value="">직원을 골라 주세요</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                    {e.dept ? ` (${e.dept})` : ''}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label="날짜" required>
            <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} disabled={Boolean(target?.date)} />
          </Field>
          <Field label="출근 시각">
            <Input type="time" value={clockIn} onChange={(e) => setClockIn(e.target.value)} />
          </Field>
          <Field label="퇴근 시각" help="출근보다 이른 시각을 넣으면 다음 날 새벽 퇴근으로 봐요.">
            <Input type="time" value={clockOut} onChange={(e) => setClockOut(e.target.value)} />
          </Field>
          <Field label="사유" required className="sm:col-span-2" help="사유가 비면 저장할 수 없어요.">
            <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 퇴근을 찍지 않고 나감. 본인 확인함." />
          </Field>
        </div>

        {emp && before && (
          <div className="rounded-xl bg-sand-50 p-3 text-sm">
            <p className="text-slate-600">
              정해진 근무: <span className="text-slate-900">{planLabel(before)}</span>
            </p>
            <p className="mt-1 text-slate-600">
              지금 판정: <span className="text-slate-900">{resultLine(before)}</span>
              {rec ? ` (기록 방법: ${rec.source})` : ' (기록 없음)'}
            </p>
            {after && (
              <p className="mt-1 text-slate-600">
                저장하면: <span className="font-medium text-slate-900">{resultLine(after)}</span>
              </p>
            )}
          </div>
        )}

        {ready && (
          <div>
            <p className="mb-1 text-[13px] font-medium text-slate-700">이 날의 정정 이력</p>
            <CorrectionList items={history.data ?? []} />
          </div>
        )}
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// 수정 요청 창: 자기 기록을 고쳐 달라고 윗사람에게 보낸다
// ---------------------------------------------------------------------------

export interface RequestTarget {
  date?: string
  rec?: Attendance | null
}

export function RequestModal({ target, onClose, today }: { target: RequestTarget | null; onClose: () => void; today: string }) {
  const toast = useToast()
  const send = useRequestFix()
  const [date, setDate] = useState(today)
  const [clockIn, setClockIn] = useState('')
  const [clockOut, setClockOut] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!target) return
    setDate(target.date ?? today)
    setClockIn(hhmm(target.rec?.clock_in))
    setClockOut(hhmm(target.rec?.clock_out))
    setReason('')
    setError(null)
  }, [target, today])

  async function submit() {
    if (!date || date > today) return setError('오늘까지의 날짜를 골라 주세요.')
    const problem = fixProblem({ clock_in: clockIn, clock_out: clockOut, reason })
    if (problem) return setError(problem.replace('저장할', '보낼'))
    setError(null)
    try {
      await send.mutateAsync({ date, clockIn, clockOut, reason })
      toast.ok('수정 요청을 보냈어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open={target !== null}
      onClose={() => !send.isPending && onClose()}
      title="출퇴근 수정 요청"
      sub="자기 기록은 스스로 고칠 수 없어요. 요청을 보내면 윗사람이 확인하고 고쳐요."
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={send.isPending}>
            닫기
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={send.isPending}>
            요청 보내기
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Note tone="error">{error}</Note>}
        <Field label="날짜" required>
          <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} disabled={Boolean(target?.date)} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="맞는 출근 시각">
            <Input type="time" value={clockIn} onChange={(e) => setClockIn(e.target.value)} />
          </Field>
          <Field label="맞는 퇴근 시각">
            <Input type="time" value={clockOut} onChange={(e) => setClockOut(e.target.value)} />
          </Field>
        </div>
        <p className="text-xs text-slate-500">비워 둔 시각은 지금 기록을 그대로 둬요.</p>
        <Field label="사유" required>
          <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="예: 퇴근을 찍지 않고 나갔어요. 18시 30분에 나갔어요." />
        </Field>
      </div>
    </Modal>
  )
}

// ---------------------------------------------------------------------------
// PIN 창: 단말기에서 쓰는 출퇴근 PIN을 정한다
// ---------------------------------------------------------------------------

export function PinModal({ target, onClose, self }: { target: { id: string; name: string } | null; onClose: () => void; self: boolean }) {
  const toast = useToast()
  const save = useSetPin()
  const [pin, setPin] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setPin('')
    setAgain('')
    setError(null)
    // 직원이 바뀔 때만 비운다(화면이 다시 그려질 때마다 비우지 않게).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.id])

  async function submit() {
    if (!target) return
    const problem = pinProblem(pin)
    if (problem) return setError(problem)
    if (pin !== again) return setError('두 번 넣은 PIN이 서로 달라요.')
    setError(null)
    try {
      await save.mutateAsync({ employeeId: target.id, pin })
      toast.ok('출퇴근 PIN을 정했어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  const digits = (v: string) => v.replace(/\D/g, '').slice(0, 6)
  return (
    <Modal
      open={target !== null}
      onClose={() => !save.isPending && onClose()}
      title={self ? '내 출퇴근 PIN 정하기' : `${target?.name ?? ''} 님 출퇴근 PIN 정하기`}
      sub="데스크의 출퇴근 단말기에서 사번과 함께 넣는 숫자예요. 저장한 PIN은 누구도 다시 볼 수 없어요."
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={save.isPending}>
            닫기
          </Button>
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            저장
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Note tone="error">{error}</Note>}
        <Field label="새 PIN" required help="숫자 4~6자리">
          <Input type="password" inputMode="numeric" autoComplete="off" value={pin} onChange={(e) => setPin(digits(e.target.value))} />
        </Field>
        <Field label="한 번 더" required>
          <Input type="password" inputMode="numeric" autoComplete="off" value={again} onChange={(e) => setAgain(digits(e.target.value))} />
        </Field>
        {!self && <Note>다른 직원의 PIN을 대신 정하면 그 직원에게만 알려 주세요. 로그인 계정이 있는 직원은 내 화면에서 스스로 바꿀 수 있어요.</Note>}
      </div>
    </Modal>
  )
}

/** 지금 시각(HH:MM)을 분으로 */
export const nowMinutes = (time: string) => hm(time) ?? 0

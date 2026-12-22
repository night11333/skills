// 인사·근태 > 직원 명부: 목록, 등록, 수정, 퇴사 처리, 근속, 로그인 계정 만들기, 출퇴근 PIN 정하기
// 실장·팀장은 보기만 하고, 쓰기는 총괄실장 이상이 한다(RLS가 같은 규칙으로 막는다).
import { FileSpreadsheet, Plus, Search } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Button, Card, Checkbox, Empty, ErrorNote, Field, Input, Loading, Modal, Note, PageHeader, Select, StatusBadge, Textarea, Toolbar, useConfirm, useToast } from '@/components/ui'
import { loginIdProblem, toLoginEmail } from '@/domain/loginId'
import { passwordProblem } from '@/domain/password'
import { StaffImportModal } from './StaffImportModal'
import { ROLE_LABEL, ROLES, roleAtLeast, type Role } from '@/domain/roles'
import { tenureLabel } from '@/domain/tenure'
import { PinModal } from '@/features/attendance/shared'
import { AbsencePeriods } from '@/features/leave/AbsencePeriods'
import { usePinHolders } from '@/lib/attendance'
import { useMe } from '@/lib/auth'
import { callAdminUsers, useAccounts, useEmployees, useSaveEmployee, useSettings, type EmployeeInput } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'
import type { Employee, EmployeeStatus } from '@/lib/types'
import { useQueryClient } from '@tanstack/react-query'

const DAYS = ['월', '화', '수', '목', '금', '토', '일']
const hhmm = (t: string | null) => (t ? t.slice(0, 5) : '')

interface Draft {
  name: string
  emp_no: string
  dept: string
  position: string
  job: string
  hire_date: string
  leave_date: string
  status: EmployeeStatus
  work_days: string[]
  work_start: string
  work_end: string
  break_min: string
  clock_exempt: boolean
  memo: string
  // 로그인 계정 만들기
  makeAccount: boolean
  loginId: string
  password: string
  role: Role
}

const emptyDraft = (today: string): Draft => ({
  name: '',
  emp_no: '',
  dept: '',
  position: '',
  job: '',
  hire_date: today,
  leave_date: '',
  status: '재직',
  work_days: ['월', '화', '수', '목', '금'],
  work_start: '09:00',
  work_end: '18:00',
  break_min: '60',
  clock_exempt: false,
  memo: '',
  makeAccount: false,
  loginId: '',
  password: '',
  role: 'staff',
})

const toDraft = (e: Employee): Draft => ({
  name: e.name,
  emp_no: e.emp_no ?? '',
  dept: e.dept ?? '',
  position: e.position ?? '',
  job: e.job ?? '',
  hire_date: e.hire_date,
  leave_date: e.leave_date ?? '',
  status: e.status,
  work_days: e.work_days ?? [],
  work_start: hhmm(e.work_start),
  work_end: hhmm(e.work_end),
  break_min: String(e.break_min ?? 0),
  clock_exempt: e.clock_exempt ?? false,
  memo: e.memo ?? '',
  makeAccount: false,
  loginId: '',
  password: '',
  role: 'staff',
})

/** 입력한 값에서 고칠 곳을 찾는다. 없으면 null. */
function draftProblem(d: Draft): string | null {
  if (!d.name.trim()) return '이름을 넣어 주세요.'
  if (!d.hire_date) return '입사일을 넣어 주세요.'
  if (d.status === '퇴사' && !d.leave_date) return '퇴사 상태로 바꾸려면 퇴사일을 넣어 주세요.'
  if (d.leave_date && d.leave_date < d.hire_date) return '퇴사일은 입사일보다 빠를 수 없어요.'
  if (d.work_start && d.work_end && d.work_end <= d.work_start) return '퇴근 시각은 출근 시각보다 늦어야 해요.'
  const brk = Number(d.break_min)
  if (!Number.isInteger(brk) || brk < 0 || brk > 600) return '휴게 시간은 0분에서 600분 사이로 넣어 주세요.'
  if (d.makeAccount) {
    const id = loginIdProblem(d.loginId)
    if (id) return id
    const pw = passwordProblem(d.password)
    if (pw) return pw
  }
  return null
}

const toValues = (d: Draft): EmployeeInput => ({
  name: d.name.trim(),
  emp_no: d.emp_no.trim() || null,
  dept: d.dept || null,
  position: d.position.trim() || null,
  job: d.job || null,
  hire_date: d.hire_date,
  leave_date: d.leave_date || null,
  status: d.status,
  work_days: DAYS.filter((x) => d.work_days.includes(x)),
  work_start: d.work_start || null,
  work_end: d.work_end || null,
  break_min: Number(d.break_min),
  clock_exempt: d.clock_exempt,
  memo: d.memo.trim() || null,
})

export default function EmployeesPage() {
  const me = useMe()
  const canWrite = roleAtLeast(me.role, 'admin')
  const today = useToday()
  const employees = useEmployees()
  const accounts = useAccounts(canWrite)
  const pins = usePinHolders()
  const [pinTarget, setPinTarget] = useState<{ id: string; name: string } | null>(null)
  const settings = useSettings()
  const save = useSaveEmployee()
  const qc = useQueryClient()
  const toast = useToast()
  const confirm = useConfirm()

  const [importing, setImporting] = useState(false)
  const [query, setQuery] = useState('')
  const [showLeft, setShowLeft] = useState(false)
  const [editing, setEditing] = useState<Employee | 'new' | null>(null)
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(today))
  const [formError, setFormError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const accountByEmployee = useMemo(() => {
    const m = new Map<string, { role: Role; active: boolean }>()
    for (const a of accounts.data ?? []) if (a.employee_id) m.set(a.employee_id, { role: a.role, active: a.active })
    return m
  }, [accounts.data])

  const rows = useMemo(() => {
    const q = query.trim()
    return (employees.data ?? []).filter((e) => {
      if (!showLeft && e.status === '퇴사') return false
      if (!q) return true
      return [e.name, e.emp_no, e.dept, e.position, e.job].some((v) => (v ?? '').includes(q))
    })
  }, [employees.data, query, showLeft])

  const leftCount = (employees.data ?? []).filter((e) => e.status === '퇴사').length
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setDraft((d) => ({ ...d, [key]: value }))

  function open(target: Employee | 'new') {
    setDraft(target === 'new' ? emptyDraft(today) : toDraft(target))
    setFormError(null)
    setEditing(target)
  }

  async function submit() {
    const problem = draftProblem(draft)
    if (problem) {
      setFormError(problem)
      return
    }
    setBusy(true)
    setFormError(null)
    try {
      const saved = await save.mutateAsync({ id: editing && editing !== 'new' ? editing.id : undefined, values: toValues(draft) })
      if (draft.makeAccount) {
        try {
          await callAdminUsers({ action: 'create', email: toLoginEmail(draft.loginId), password: draft.password, role: draft.role, employee_id: saved.id, display_name: saved.name })
          await qc.invalidateQueries({ queryKey: ['accounts'] })
          toast.ok('직원 정보를 저장하고 로그인 계정을 만들었어요.')
        } catch (e) {
          // 직원 정보는 저장됐다. 계정만 다시 만들면 된다.
          setEditing(saved)
          setFormError(`직원 정보는 저장했어요. 로그인 계정은 만들지 못했어요: ${explain(e)}`)
          return
        }
      } else {
        toast.ok('저장했어요.')
      }
      setEditing(null)
    } catch (e) {
      setFormError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  async function retire(e: Employee) {
    const ok = await confirm({
      title: `${e.name} 님을 퇴사 처리할까요?`,
      message: `퇴사일을 오늘(${dateKo(today, true)})로 적고 상태를 '퇴사'로 바꿔요. 이 직원의 계정은 바로 들어올 수 없게 돼요. 기록은 지우지 않아요.`,
      ok: '퇴사 처리',
      danger: true,
    })
    if (!ok) return
    try {
      await save.mutateAsync({ id: e.id, values: { status: '퇴사', leave_date: today } })
      toast.ok('퇴사 처리했어요.')
      setEditing(null)
    } catch (err) {
      toast.err(explain(err))
    }
  }

  const current = editing && editing !== 'new' ? editing : null
  const hasAccount = current ? accountByEmployee.has(current.id) : false
  const departments = settings.data?.departments ?? []
  const jobs = settings.data?.jobs ?? []

  return (
    <>
      <PageHeader
        title="직원 명부"
        sub={canWrite ? '직원을 등록하고 고쳐요. 그만둔 직원은 지우지 않고 퇴사 처리해요.' : '직원 정보를 볼 수 있어요. 고치는 일은 총괄실장이 해요.'}
        actions={
          canWrite && (
            <>
              <Button icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => setImporting(true)}>
                엑셀로 한꺼번에 넣기
              </Button>
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => open('new')}>
                직원 등록
              </Button>
            </>
          )
        }
      />
      <Toolbar>
        <div className="relative w-64 max-w-full">
          <Search className="pointer-events-none absolute top-2.5 left-2.5 h-4 w-4 text-slate-400" />
          <Input className="pl-8" placeholder="이름, 사번, 부서로 찾기" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <Checkbox checked={showLeft} onChange={setShowLeft} label={`퇴사한 직원도 보기(${leftCount}명)`} />
        <span className="ml-auto text-sm text-slate-500">{rows.length}명</span>
      </Toolbar>
      <ErrorNote error={employees.error ? explain(employees.error) : null} />
      <Card className="overflow-x-auto">
        {employees.isLoading ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>{(employees.data ?? []).length === 0 ? '등록한 직원이 아직 없어요.' : '찾는 직원이 없어요.'}</Empty>
        ) : (
          <table className="w-full min-w-[760px] text-sm">
            <thead>
              <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                {['이름', '사번', '부서', '직책', '직종', '입사일', '근속', '상태', '출퇴근 PIN', ...(canWrite ? ['로그인 계정'] : [])].map((h) => (
                  <th key={h} className="px-3 py-2.5 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-100">
              {rows.map((e) => {
                const acc = accountByEmployee.get(e.id)
                return (
                  <tr key={e.id} className={canWrite ? 'cursor-pointer hover:bg-sand-50' : undefined} onClick={canWrite ? () => open(e) : undefined}>
                    <td className="px-3 py-2.5 font-medium whitespace-nowrap text-slate-900">{e.name}</td>
                    <td className="tabular px-3 py-2.5 text-slate-600">{e.emp_no}</td>
                    <td className="px-3 py-2.5 text-slate-600">{e.dept}</td>
                    <td className="px-3 py-2.5 text-slate-600">{e.position}</td>
                    <td className="px-3 py-2.5 text-slate-600">{e.job}</td>
                    <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{e.hire_date}</td>
                    <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{tenureLabel(e.hire_date, today, e.leave_date)}</td>
                    <td className="px-3 py-2.5">
                      <StatusBadge value={e.status} />
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{pins.data?.has(e.id) ? <Badge tone="green">정함</Badge> : <span className="text-slate-400">없음</span>}</td>
                    {canWrite && <td className="px-3 py-2.5 whitespace-nowrap">{acc ? <Badge tone={acc.active ? 'brand' : 'red'}>{acc.active ? ROLE_LABEL[acc.role] : '로그인 막힘'}</Badge> : <span className="text-slate-400">없음</span>}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>

      <Modal
        open={editing !== null}
        onClose={() => !busy && setEditing(null)}
        title={current ? `${current.name} 님 정보` : '직원 등록'}
        sub={current ? `근속 ${tenureLabel(current.hire_date, today, current.leave_date)}` : '이름과 입사일은 꼭 넣어요.'}
        size="lg"
        footer={
          <div className="flex w-full flex-wrap items-center gap-2">
            {current && current.status !== '퇴사' && (
              <Button variant="ghost" className="text-red-700" onClick={() => void retire(current)} disabled={busy}>
                퇴사 처리
              </Button>
            )}
            <div className="flex-1" />
            <Button onClick={() => setEditing(null)} disabled={busy}>
              닫기
            </Button>
            <Button variant="primary" onClick={() => void submit()} loading={busy}>
              저장
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          {formError && <Note tone="error">{formError}</Note>}
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="이름" required>
              <Input value={draft.name} onChange={(e) => set('name', e.target.value)} />
            </Field>
            <Field label="사번" help="비워 둘 수 있어요. 다른 직원과 겹치면 저장되지 않아요.">
              <Input value={draft.emp_no} onChange={(e) => set('emp_no', e.target.value)} />
            </Field>
            <Field label="부서">
              <Select value={draft.dept} onChange={(e) => set('dept', e.target.value)}>
                <option value="">고르지 않음</option>
                {[...new Set([...departments, ...(draft.dept ? [draft.dept] : [])])].map((d) => (
                  <option key={d}>{d}</option>
                ))}
              </Select>
            </Field>
            <Field label="직책" help="이름표예요. 권한은 역할로만 정해요.">
              <Input value={draft.position} onChange={(e) => set('position', e.target.value)} placeholder="예: 팀장" />
            </Field>
            <Field label="직종">
              <Select value={draft.job} onChange={(e) => set('job', e.target.value)}>
                <option value="">고르지 않음</option>
                {[...new Set([...jobs, ...(draft.job ? [draft.job] : [])])].map((j) => (
                  <option key={j}>{j}</option>
                ))}
              </Select>
            </Field>
            <Field label="상태">
              <Select value={draft.status} onChange={(e) => set('status', e.target.value as EmployeeStatus)}>
                <option>재직</option>
                <option>휴직</option>
                <option>퇴사</option>
              </Select>
            </Field>
            <Field label="입사일" required>
              <Input type="date" value={draft.hire_date} onChange={(e) => set('hire_date', e.target.value)} />
            </Field>
            <Field label="퇴사일" help="퇴사 상태일 때 꼭 넣어요.">
              <Input type="date" value={draft.leave_date} onChange={(e) => set('leave_date', e.target.value)} />
            </Field>
          </div>

          <div className="rounded-xl bg-sand-50 p-3">
            <p className="mb-2 text-[13px] font-medium text-slate-700">기본 근무</p>
            <div className="mb-3 flex flex-wrap gap-x-4 gap-y-2">
              {DAYS.map((d) => (
                <Checkbox key={d} checked={draft.work_days.includes(d)} onChange={(on) => set('work_days', on ? [...draft.work_days, d] : draft.work_days.filter((x) => x !== d))} label={d} />
              ))}
            </div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="출근 시각">
                <Input type="time" value={draft.work_start} onChange={(e) => set('work_start', e.target.value)} />
              </Field>
              <Field label="퇴근 시각">
                <Input type="time" value={draft.work_end} onChange={(e) => set('work_end', e.target.value)} />
              </Field>
              <Field label="휴게(분)">
                <Input type="number" min={0} max={600} value={draft.break_min} onChange={(e) => set('break_min', e.target.value)} />
              </Field>
            </div>
            <div className="mt-3 border-t border-sand-200 pt-3">
              <Checkbox checked={draft.clock_exempt} onChange={(on) => set('clock_exempt', on)} label="출퇴근을 찍지 않는 직원이에요" />
              <p className="mt-1 text-xs text-slate-500">켜면 기록이 없는 날을 '미출근'이나 '결근(확인 전)'으로 보지 않아요. 찍은 날의 기록은 그대로 보여요.</p>
            </div>
          </div>

          <Field label="메모">
            <Textarea value={draft.memo} onChange={(e) => set('memo', e.target.value)} />
          </Field>

          {current && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-sand-200 p-3 text-sm">
              <span className="text-slate-600">출퇴근 PIN</span>
              {pins.data?.has(current.id) ? <Badge tone="green">정함</Badge> : <Badge tone="amber">없음</Badge>}
              <span className="text-xs text-slate-500">단말기에서 사번과 함께 넣는 숫자예요. 로그인 계정이 없는 직원은 여기서 정해 줘요.</span>
              <Button size="sm" className="ml-auto" onClick={() => setPinTarget({ id: current.id, name: current.name })}>
                {pins.data?.has(current.id) ? 'PIN 다시 정하기' : 'PIN 정하기'}
              </Button>
            </div>
          )}

          {current && <AbsencePeriods employeeId={current.id} canWrite={canWrite} status={draft.status} />}

          <div className="rounded-xl border border-sand-200 p-3">
            {hasAccount ? (
              <p className="text-sm text-slate-600">이 직원에게는 로그인 계정이 있어요. 역할과 비밀번호는 [설정 &gt; 계정·권한]에서 바꿔요.</p>
            ) : (
              <>
                <Checkbox checked={draft.makeAccount} onChange={(on) => set('makeAccount', on)} label="로그인 계정 만들기" />
                {draft.makeAccount && (
                  <div className="mt-3 grid gap-3 sm:grid-cols-3">
                    <Field label="아이디" required help="영문 소문자와 숫자로 2~30자">
                      <Input type="text" autoComplete="off" autoCapitalize="none" spellCheck={false} value={draft.loginId} onChange={(e) => set('loginId', e.target.value.toLowerCase())} />
                    </Field>
                    <Field label="임시 비밀번호" required help="8자 이상, 글자와 숫자를 섞어요. 직원이 처음 들어온 뒤 바꾸게 알려 주세요.">
                      <Input type="text" autoComplete="off" value={draft.password} onChange={(e) => set('password', e.target.value)} />
                    </Field>
                    <Field label="역할">
                      <Select value={draft.role} onChange={(e) => set('role', e.target.value as Role)}>
                        {ROLES.filter((r) => r !== 'owner' || me.role === 'owner').map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </Modal>
      <PinModal target={pinTarget} onClose={() => setPinTarget(null)} self={pinTarget?.id === me.employeeId} />
      {importing && <StaffImportModal target="직원 명부" onClose={() => setImporting(false)} />}
    </>
  )
}

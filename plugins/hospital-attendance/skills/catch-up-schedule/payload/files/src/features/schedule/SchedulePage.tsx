// 인사·근태 > 근무표·휴무표: 달마다 직원과 날짜의 격자에 근무 종류를 넣는다.
// 실장·팀장 이상이 짜고, 직원은 공개한 달을 보기만 한다(DB의 RLS와 함수가 같은 규칙으로 막는다).
// 근무표에 넣은 칸은 출퇴근 판정과 휴가 일수 계산이 그대로 쓴다. 비운 칸은 직원의 기본 근무로 본다.
import { Eraser, Eye, EyeOff, Printer, Save, Sparkles, Undo2, Wand2 } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge, Button, Card, Empty, ErrorNote, Loading, MonthNav, Note, PageHeader, Select, Toolbar, cn, useConfirm, useToast } from '@/components/ui'
import { autoSchedule } from '@/domain/autoSchedule'
import { employedIn, planDay, type DayPlan, type PlanEmployee, type PlanShift } from '@/domain/attendance'
import { WEEKDAY_KO, monthRange, weekday } from '@/domain/dates'
import { holidayName } from '@/domain/holidays'
import { roleAtLeast } from '@/domain/roles'
import { cellOf, defaultShiftFor, scheduleStats, shiftLabel, shiftOf, staffingGaps } from '@/domain/schedule'
import { useMe } from '@/lib/auth'
import { useEmployees, useSettings } from '@/lib/data'
import { clock, hoursNum, monthKo } from '@/lib/format'
import { usePlanExtras } from '@/lib/leave'
import { useScheduleBoard, useScheduleMonths, useSchedulePublish, useScheduleSave, useSchedules } from '@/lib/schedule'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'

interface Person {
  id: string
  name: string
  dept: string | null
  /** 근무 요일과 시각을 아는 직원만 넣는다. 직원이 보는 화면에서 다른 사람은 비어 있다 */
  emp?: PlanEmployee
}

const keyOf = (id: string, date: string) => `${id}|${date}`

export default function SchedulePage() {
  const me = useMe()
  const today = useToday()
  const toast = useToast()
  const confirm = useConfirm()
  const isManager = roleAtLeast(me.role, 'manager')

  const [ym, setYm] = useState(today.slice(0, 7))
  const [dept, setDept] = useState('')
  /** 고른 붓. 근무 종류의 코드, ''는 지우기, null은 고르지 않음 */
  const [brush, setBrush] = useState<string | null>(null)
  /** 저장하지 않은 칸. 값이 null이면 그 칸을 비운다 */
  const [pending, setPending] = useState<Map<string, string | null>>(new Map())
  /** 끌어서 칠하는 동안 넣는 값 */
  const drag = useRef<{ value: string | null } | null>(null)

  const { from, to, days } = monthRange(ym)
  const employees = useEmployees()
  const settings = useSettings()
  const cells = useSchedules(from, to)
  const extras = usePlanExtras(true, { from, to })
  const board = useScheduleBoard(ym, !isManager)
  const months = useScheduleMonths()

  const save = useScheduleSave()
  const publish = useSchedulePublish()

  const published = months.data?.some((m) => m.month === ym && m.published) ?? false
  const canEdit = isManager
  const shifts = useMemo(() => settings.data?.shifts ?? [], [settings.data])

  const saved = useMemo(() => new Map((cells.data ?? []).map((c) => [keyOf(c.employee_id, c.work_date), c])), [cells.data])
  const codeAt = (k: string): string | null => (pending.has(k) ? (pending.get(k) ?? null) : (saved.get(k)?.shift_code ?? null))

  const people = useMemo<Person[]>(() => {
    const mine = employees.data ?? []
    if (isManager) return mine.filter((e) => employedIn(e, from, to)).map((e) => ({ id: e.id, name: e.name, dept: e.dept, emp: e }))
    const own = mine.find((e) => e.id === me.employeeId)
    const list: Person[] = (board.data?.published ? board.data.people : own ? [{ id: own.id, name: own.name, dept: own.dept }] : []).map((p) => (own && p.id === own.id ? { ...p, emp: own } : p))
    // 내 줄을 맨 위에 둔다.
    return list.sort((a, b) => Number(b.id === me.employeeId) - Number(a.id === me.employeeId))
  }, [employees.data, board.data, isManager, me.employeeId, from, to])

  const rows = useMemo(() => {
    const s = settings.data
    return people.map((p) => {
      let plans: DayPlan[] | null = null
      if (p.emp && s) {
        const ex = extras.extraOf(p.id)
        const list: PlanShift[] = []
        for (const d of days) {
          const k = keyOf(p.id, d)
          if (pending.has(k)) {
            const sh = shiftOf(s.shifts, pending.get(k))
            if (sh) list.push(cellOf(sh, p.id, d))
          } else {
            const row = saved.get(k)
            if (row) list.push(row)
          }
        }
        const emp = p.emp
        plans = days.map((d) => planDay(emp, d, s, { leaves: ex?.leaves, absences: ex?.absences, shifts: list }))
      }
      return { ...p, plans, stats: plans ? scheduleStats(plans) : null }
    })
  }, [people, settings.data, extras.extraOf, days, pending, saved])

  const shown = rows.filter((r) => !dept || r.dept === dept)
  const depts = [...new Set(rows.map((r) => r.dept).filter((d): d is string => Boolean(d)))].sort()

  // 최소 인원은 부서를 골라 보고 있어도 모든 직원으로 센다.
  const gaps = useMemo(() => {
    const s = settings.data
    if (!isManager || !s) return []
    // 공휴일·병원 휴진일은 쉬는 날이라 모자라는 날로 세지 않는다
    return staffingGaps(
      rows.filter((r) => r.plans).map((r) => ({ dept: r.dept, plans: r.plans! })),
      days,
      s.staffing,
      (d) => holidayName(d, s) !== null,
    )
  }, [isManager, rows, days, settings.data])
  const gapsOf = (d: string) => gaps.filter((g) => g.date === d && (!dept || g.dept === dept))

  /** 다른 직원의 하루 휴가(직원이 보는 화면). 날짜만 알고 종류는 모른다 */
  const boardLeave = (id: string, d: string) => (board.data?.leaves ?? []).some((l) => l.employee_id === id && !l.partial && l.start_date <= d && l.end_date >= d)

  function apply(k: string, value: string | null) {
    setPending((prev) => {
      const next = new Map(prev)
      if ((saved.get(k)?.shift_code ?? null) === value) next.delete(k)
      else next.set(k, value)
      return next
    })
  }

  function down(k: string) {
    if (!canEdit || brush === null) return
    const target = brush === '' ? null : brush
    // 같은 근무 종류가 든 칸을 다시 누르면 비운다.
    const value = target !== null && codeAt(k) === target ? null : target
    drag.current = { value }
    apply(k, value)
  }

  function enter(k: string, buttons: number) {
    if (!canEdit || !drag.current || buttons !== 1) return
    apply(k, drag.current.value)
  }

  function fillDefaults() {
    const s = settings.data
    if (!s) return
    const next = new Map(pending)
    let n = 0
    for (const r of shown) {
      if (!r.emp) continue
      for (const d of days) {
        const k = keyOf(r.id, d)
        if (codeAt(k)) continue
        const sh = defaultShiftFor(r.emp, d, s, extras.extraOf(r.id))
        if (!sh) continue
        next.set(k, sh.code)
        n += 1
      }
    }
    setPending(next)
    if (n) toast.ok(`빈칸 ${n}칸을 채웠어요. [저장]을 눌러야 남아요.`)
    else toast.err('채울 빈칸이 없어요. 직원의 기본 근무와 시각이 같은 근무 종류가 있어야 채워요.')
  }

  /**
   * 근무표 자동 작성(src/domain/autoSchedule.ts). 손으로 넣은 칸은 그대로 두고, 빈칸을 기본 근무로 채운 뒤
   * 필수 인원보다 모자라는 날을 같은 부서에서 쉬는 사람으로 채운다. 토요일에 채울 때는 '토요일' 근무 종류(S)를 쓴다.
   */
  async function autoFill() {
    const s = settings.data
    if (!s) return
    const ok = await confirm({
      title: `${monthKo(ym)} 근무표를 자동으로 짤까요?`,
      message: '이미 넣은 칸은 그대로 두고, 빈칸을 채운 뒤 필수 인원이 모자라는 날을 같은 부서에서 쉬는 사람으로 채워요. [저장]을 누르기 전에는 남지 않아요.',
      ok: '자동 작성',
    })
    if (!ok) return
    const list = rows.filter((r) => r.emp)
    const keep = []
    for (const r of list)
      for (const d of days) {
        const code = codeAt(keyOf(r.id, d))
        const sh = code ? shiftOf(s.shifts, code) : null
        if (sh) keep.push(cellOf(sh, r.id, d))
      }
    const sat = s.shifts.find((x) => x.code === 'S' && !x.off)
    const result = autoSchedule({
      employees: list.map((r) => ({ ...r.emp!, id: r.id, name: r.name, dept: r.dept })),
      dates: days,
      settings: s,
      leaves: Object.fromEntries(list.map((r) => [r.id, extras.extraOf(r.id)?.leaves ?? []])),
      absences: Object.fromEntries(list.map((r) => [r.id, extras.extraOf(r.id)?.absences ?? []])),
      keep,
      fillShift: sat ? { 5: sat.code } : undefined,
    })
    const next = new Map(pending)
    let n = 0
    for (const c of result.cells) {
      const k = keyOf(c.employee_id, c.work_date)
      if (codeAt(k) || c.shift_code === '기본') continue
      next.set(k, c.shift_code)
      n += 1
    }
    setPending(next)
    const gapText = result.gaps.length ? ` 그래도 모자라는 날이 ${result.gaps.length}곳이라 빨갛게 표시했어요. 손으로 고쳐 주세요.` : ''
    toast.ok(`${n}칸을 채웠어요(필수 인원을 채우려고 더 넣은 칸 ${result.filled.length}칸).${gapText} [저장]을 눌러야 남아요.`)
  }

  async function submit() {
    const list = [...pending].map(([k, code]) => {
      const [employee_id, work_date] = k.split('|')
      return { employee_id, work_date, shift_code: code }
    })
    if (list.length === 0) return
    try {
      await save.mutateAsync(list)
      setPending(new Map())
      toast.ok(`${list.length}칸을 저장했어요.`)
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function togglePublish() {
    const ok = await confirm(
      published
        ? { title: `${monthKo(ym)} 근무표를 다시 감출까요?`, message: '직원은 이 달의 근무표를 보지 못해요. 지난 날의 자기 근무는 계속 보여요.', ok: '공개 취소' }
        : { title: `${monthKo(ym)} 근무표를 직원에게 공개할까요?`, message: '직원이 이 달의 근무표를 볼 수 있어요. 공개한 뒤에 고친 칸도 바로 보여요.', ok: '공개' },
    )
    if (!ok) return
    try {
      await publish.mutateAsync({ month: ym, on: !published })
      toast.ok(published ? '공개를 취소했어요.' : '직원에게 공개했어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function changeMonth(next: string) {
    if (pending.size > 0) {
      const ok = await confirm({ title: '저장하지 않은 칸이 있어요', message: `${pending.size}칸을 저장하지 않고 다른 달로 갈까요?`, ok: '저장하지 않고 이동', cancel: '머물기' })
      if (!ok) return
      setPending(new Map())
    }
    setYm(next)
  }

  const loading = employees.isLoading || settings.isLoading || cells.isLoading || extras.isLoading || (!isManager && board.isLoading)
  const error = employees.error || settings.error || cells.error || extras.error || board.error || months.error

  return (
    <div onMouseUp={() => (drag.current = null)} onMouseLeave={() => (drag.current = null)}>
      <PageHeader
        title="근무표·휴무표"
        sub={isManager ? '근무 종류를 고른 뒤 칸을 누르거나 끌어서 넣어요. 비운 칸은 직원의 기본 근무로 봐요.' : '공개한 달의 근무표예요.'}
        actions={
          <>
            {isManager && (
              <Button icon={published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />} onClick={() => void togglePublish()} loading={publish.isPending} disabled={pending.size > 0}>
                {published ? '공개 취소' : '직원에게 공개'}
              </Button>
            )}
            <Button icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
              인쇄
            </Button>
          </>
        }
      />
      <ErrorNote error={error ? explain(error) : null} />

      <Toolbar>
        <MonthNav value={ym} onChange={(v) => void changeMonth(v)} />
        {isManager && (
          <Select className="w-40!" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="부서">
            <option value="">모든 부서</option>
            {depts.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </Select>
        )}
        {isManager && <Badge tone={published ? 'green' : 'neutral'}>{published ? '직원에게 공개함' : '공개 전'}</Badge>}

        {canEdit && (
          <span className="ml-auto inline-flex flex-wrap gap-2">
            <Button size="sm" variant="primary" icon={<Sparkles className="h-4 w-4" />} onClick={() => void autoFill()}>
              근무표 자동 작성
            </Button>
            <Button size="sm" icon={<Wand2 className="h-4 w-4" />} onClick={fillDefaults}>
              빈칸을 기본 근무로 채우기
            </Button>
            <Button size="sm" icon={<Undo2 className="h-4 w-4" />} onClick={() => setPending(new Map())} disabled={pending.size === 0}>
              되돌리기
            </Button>
            <Button size="sm" variant="primary" icon={<Save className="h-4 w-4" />} onClick={() => void submit()} loading={save.isPending} disabled={pending.size === 0}>
              {pending.size > 0 ? `${pending.size}칸 저장` : '저장'}
            </Button>
          </span>
        )}
      </Toolbar>

      {!isManager && !loading && !board.data?.published && (
        <Note className="mb-3">{monthKo(ym)} 근무표는 아직 공개하지 않았어요. 공개하면 여기에서 볼 수 있어요. 지난 날의 내 근무는 아래에 보여요.</Note>
      )}

      {/* 근무 종류: 실장에게는 붓, 직원에게는 풀이 */}
      <div className="mb-3 flex flex-wrap items-center gap-1.5">
        {shifts.map((s) => {
          const on = brush === s.code
          return (
            <button
              key={s.code}
              type="button"
              disabled={!canEdit}
              onClick={() => setBrush(on ? null : s.code)}
              title={`${s.name} ${shiftLabel(s)}`}
              className={cn('inline-flex h-8 items-center gap-1.5 rounded-lg border px-2 text-[13px]', on ? 'border-brand-900 ring-2 ring-brand-900/30' : 'border-sand-300', canEdit ? 'cursor-pointer' : 'cursor-default')}
              style={{ backgroundColor: s.color }}
            >
              <b className="tabular">{s.code}</b>
              <span className="text-slate-700">{s.name}</span>
              <span className="tabular text-xs text-slate-500">{s.off ? '' : `${s.start}~${s.end}`}</span>
            </button>
          )
        })}
        {canEdit && (
          <button
            type="button"
            onClick={() => setBrush(brush === '' ? null : '')}
            className={cn('no-print inline-flex h-8 items-center gap-1.5 rounded-lg border bg-white px-2 text-[13px] text-slate-700', brush === '' ? 'border-brand-900 ring-2 ring-brand-900/30' : 'border-sand-300')}
          >
            <Eraser className="h-3.5 w-3.5" />
            지우기
          </button>
        )}
        {canEdit && brush === null && <span className="no-print text-xs text-slate-500">근무 종류를 먼저 골라 주세요.</span>}
      </div>

      {loading ? (
        <Loading />
      ) : shown.length === 0 ? (
        <Card>
          <Empty>{isManager ? '이 달에 재직한 직원이 없어요.' : '보여 줄 근무표가 없어요.'}</Empty>
        </Card>
      ) : (
        <Card className="overflow-x-auto">
          <table className="w-max min-w-full border-separate border-spacing-0 text-xs select-none">
            <thead>
              <tr className="text-slate-500">
                <th className="sticky left-0 z-10 border-b border-sand-200 bg-white px-3 py-2 text-left font-medium whitespace-nowrap">직원</th>
                {days.map((d) => {
                  const wd = weekday(d)
                  const hol = holidayName(d, settings.data)
                  return (
                    <th key={d} title={hol ?? undefined} className={cn('w-8 min-w-8 border-b border-sand-200 px-0 py-1 text-center font-medium', d === today && 'bg-brand-50', (wd === 0 || hol) && 'text-red-600', wd === 6 && !hol && 'text-blue-600')}>
                      <div className="tabular">{Number(d.slice(8))}</div>
                      <div className="text-[10px]">{WEEKDAY_KO[wd]}</div>
                    </th>
                  )
                })}
                {isManager && (
                  <>
                    <th className="border-b border-sand-200 px-2 py-2 font-medium whitespace-nowrap">근무</th>
                    <th className="border-b border-sand-200 px-2 py-2 font-medium whitespace-nowrap">휴무</th>
                    <th className="border-b border-sand-200 px-2 py-2 font-medium whitespace-nowrap">시간</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id}>
                  <td className="sticky left-0 z-10 border-b border-sand-100 bg-white px-3 py-1 whitespace-nowrap">
                    <span className="text-sm font-medium text-slate-900">{r.name}</span>
                    {r.dept && <span className="ml-1.5 text-slate-500">{r.dept}</span>}
                  </td>
                  {days.map((d, i) => {
                    const k = keyOf(r.id, d)
                    const code = codeAt(k)
                    const sh = shiftOf(shifts, code)
                    const plan = r.plans?.[i]
                    const leave = plan ? plan.fullLeave : boardLeave(r.id, d)
                    const dirty = pending.has(k)
                    let text = code ?? ''
                    let bg: string | undefined = sh?.color
                    let title = sh ? `${sh.name} ${shiftLabel(sh)}` : code ? `${code}(병원 설정에서 지운 근무 종류)` : ''
                    let tone = 'text-slate-900'
                    if (plan?.off) {
                      text = ''
                      bg = '#e2e8f0'
                      title = plan.off
                    } else if (leave) {
                      text = '휴'
                      bg = '#bae6fd'
                      title = `${plan?.leave ?? '휴가'}${code ? `, 근무표는 ${code}` : ''}`
                      tone = 'text-sky-900'
                    } else if (!code && plan) {
                      if (plan.work) {
                        text = '·'
                        title = `기본 근무 ${clock(plan.start)}~${clock(plan.end)}`
                        tone = 'text-slate-400'
                      } else {
                        bg = '#f8fafc'
                        title = plan.holiday ?? '쉬는 날'
                      }
                    } else if (plan?.leave) title = `${title}, ${plan.leave}`
                    return (
                      <td
                        key={d}
                        title={title || undefined}
                        onMouseDown={() => down(k)}
                        onMouseEnter={(e) => enter(k, e.buttons)}
                        className={cn('h-8 border-b border-l border-sand-100 p-0 text-center font-semibold tabular', tone, canEdit && brush !== null && 'cursor-pointer', dirty && 'outline-2 -outline-offset-2 outline-amber-500')}
                        style={{ backgroundColor: bg }}
                      >
                        {text}
                        {plan?.leave && !leave && <span className="ml-px align-super text-[8px] text-sky-700">반</span>}
                      </td>
                    )
                  })}
                  {isManager && (
                    <>
                      <td className="border-b border-l border-sand-100 px-2 text-center tabular text-slate-700">{r.stats?.work ?? ''}</td>
                      <td className="border-b border-sand-100 px-2 text-center tabular text-slate-700">{r.stats?.off ?? ''}</td>
                      <td className="border-b border-sand-100 px-2 text-center tabular text-slate-700">{r.stats ? hoursNum(r.stats.minutes) : ''}</td>
                    </>
                  )}
                </tr>
              ))}
            </tbody>
            {isManager && (
              <tfoot>
                <tr className="text-slate-600">
                  <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-medium whitespace-nowrap">근무 인원</td>
                  {days.map((d, i) => {
                    const n = shown.filter((r) => r.plans?.[i]?.work && !r.plans[i].fullLeave).length
                    const g = gapsOf(d)
                    return (
                      <td key={d} title={g.map((x) => `${x.dept} ${x.have}명(최소 ${x.need}명)`).join(', ') || undefined} className={cn('border-l border-sand-100 text-center tabular', g.length > 0 && 'bg-red-100 font-bold text-red-700')}>
                        {n}
                      </td>
                    )
                  })}
                  <td colSpan={3} />
                </tr>
              </tfoot>
            )}
          </table>
        </Card>
      )}

      {isManager && gaps.length > 0 && (
        <Note tone="warn" className="mt-3">
          최소 인원보다 적은 날이 {gaps.length}곳 있어요. 아래 '근무 인원' 줄의 빨간 칸에 마우스를 올리면 부서와 인원이 보여요.
          <span className="mt-1 block text-xs">
            {gaps
              .slice(0, 6)
              .map((g) => `${Number(g.date.slice(5, 7))}/${Number(g.date.slice(8))} ${g.dept} ${g.have}명(최소 ${g.need}명)`)
              .join(', ')}
            {gaps.length > 6 ? ` 외 ${gaps.length - 6}곳` : ''}
          </span>
        </Note>
      )}
      <p className="mt-3 text-xs leading-relaxed text-slate-500">
        '·'는 근무표에 넣지 않아 직원의 기본 근무로 보는 날이에요. 하늘색 '휴'는 승인된 하루 휴가이고, 작은 '반'은 반차나 반반차예요. 회색 칸은 휴직 중이거나 재직 기간 밖인 날이에요.
        {isManager ? ' 근무표에 넣은 칸은 출퇴근 판정과 휴가 일수 계산이 그대로 써요. 최소 인원과 근무 종류는 병원 설정에서 고쳐요.' : ''}
      </p>
    </div>
  )
}

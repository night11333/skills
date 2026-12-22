// 직원 명부의 고치는 창에 넣는 '휴직 기간' 칸(③에서 더함).
// 여기에 적은 기간의 근무일은 결근으로 세지 않고, 휴가 일수에서도 뺀다. 쓰는 일은 DB 함수(absence_save, absence_remove)가 한다.
import { useState } from 'react'
import { Button, Input, Note, useConfirm, useToast } from '@/components/ui'
import { dateKo } from '@/lib/format'
import { useAbsenceRemove, useAbsenceSave, useAbsences } from '@/lib/leave'
import { explain } from '@/lib/supabase'

export function AbsencePeriods({ employeeId, canWrite, status }: { employeeId: string; canWrite: boolean; status: string }) {
  const toast = useToast()
  const confirm = useConfirm()
  const absences = useAbsences()
  const save = useAbsenceSave()
  const remove = useAbsenceRemove()
  const [start, setStart] = useState('')
  const [end, setEnd] = useState('')
  const [kind, setKind] = useState('')
  const [error, setError] = useState<string | null>(null)
  const mine = (absences.data ?? []).filter((a) => a.employee_id === employeeId)

  async function add() {
    if (!start) return setError('휴직을 시작하는 날을 넣어 주세요.')
    if (end && end < start) return setError('끝나는 날이 시작하는 날보다 빨라요.')
    setError(null)
    try {
      await save.mutateAsync({ employeeId, start, end: end || null, kind: kind.trim() })
      toast.ok('휴직 기간을 적었어요.')
      setStart('')
      setEnd('')
      setKind('')
    } catch (e) {
      setError(explain(e))
    }
  }

  async function drop(id: string, label: string) {
    const ok = await confirm({ title: '휴직 기간을 뺄까요?', message: `${label}. 빼면 이 기간의 근무일이 다시 근무하는 날로 판정돼요.`, ok: '빼기', danger: true })
    if (!ok) return
    try {
      await remove.mutateAsync(id)
      toast.ok('뺐어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  return (
    <div className="rounded-xl border border-sand-200 p-3">
      <p className="text-sm font-medium text-slate-900">휴직 기간</p>
      <p className="mt-0.5 text-xs leading-relaxed text-slate-500">
        이 기간의 근무일은 결근으로 세지 않아요. 끝나는 날을 비우면 아직 휴직 중이라는 뜻이에요. 기간을 적지 않으면 상태가 '휴직'인 동안의 모든 날을 휴직으로 봐요.
      </p>
      {error && (
        <Note tone="error" className="mt-2">
          {error}
        </Note>
      )}
      {mine.length === 0 ? (
        <p className="mt-2 text-sm text-slate-500">{status === '휴직' ? "적은 기간이 없어요. 지금은 상태가 '휴직'이라 모든 날을 휴직으로 보고 있어요." : '적은 기간이 없어요.'}</p>
      ) : (
        <ul className="mt-2 divide-y divide-sand-100 text-sm">
          {mine.map((a) => {
            const label = `${dateKo(a.start_date, true)} ~ ${a.end_date ? dateKo(a.end_date, true) : '아직 휴직 중'}`
            return (
              <li key={a.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <span className="tabular text-slate-900">{label}</span>
                <span className="text-slate-500">{a.kind}</span>
                {canWrite && (
                  <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void drop(a.id, label)} disabled={remove.isPending}>
                    빼기
                  </Button>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {canWrite && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <label className="text-xs text-slate-600">
            시작하는 날
            <Input type="date" className="mt-1 w-40!" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="text-xs text-slate-600">
            끝나는 날
            <Input type="date" className="mt-1 w-40!" value={end} min={start} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label className="text-xs text-slate-600">
            종류
            <Input className="mt-1 w-36!" value={kind} onChange={(e) => setKind(e.target.value)} placeholder="육아휴직, 병가 등" />
          </label>
          <Button size="sm" onClick={() => void add()} loading={save.isPending}>
            기간 더하기
          </Button>
        </div>
      )}
    </div>
  )
}

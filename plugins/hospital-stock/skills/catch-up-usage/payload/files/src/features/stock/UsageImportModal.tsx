// 입고·출고 기록 > 진료 목록으로 빼기: 전자차트에서 내려받은 진료 목록 파일로 그날 시술에 쓴 재료를 뺀다.
// 파일은 이 브라우저에서만 읽고, 진료일과 진료 항목 두 열만 떼어 쓴다. 차트번호, 이름 같은 다른 열은 읽지도 보이지도 않는다.
// 계산은 src/domain/usageImport.ts. 넣기는 useAddUsage('시술 사용', 메모 '진료 목록 (날짜)').
import { Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge, Button, Field, Loading, Modal, Note, Select, useConfirm, useToast } from '@/components/ui'
import { countVisits, findVisitColumns, pickVisits, usageMemo, usagePlan, visitDates, type Visit } from '@/domain/usageImport'
import { readTableFile } from '@/lib/readTable'
import { useAddUsage, useStockBoard, useStockTx, useTreatmentMaterials } from '@/lib/stock'
import { explain } from '@/lib/supabase'
import { qty } from './shared'

export function UsageImportModal({ onClose }: { onClose: () => void }) {
  const board = useStockBoard()
  const { today } = board
  const treatments = useTreatmentMaterials()
  const add = useAddUsage()
  const confirm = useConfirm()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [visits, setVisits] = useState<Visit[] | null>(null)
  const [skipped, setSkipped] = useState(0)
  const [date, setDate] = useState('')
  const [reading, setReading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const dates = useMemo(() => (visits ? visitDates(visits) : []), [visits])
  const counts = useMemo(() => (visits && date ? countVisits(visits, date) : []), [visits, date])
  const items = useMemo(() => board.rows.map((r) => ({ id: r.item.id, name: r.item.name, unit: r.item.unit, qty: r.qty })), [board.rows])
  const plan = useMemo(() => (treatments.data && counts.length ? usagePlan(counts, treatments.data, items) : null), [treatments.data, counts, items])
  // 같은 날짜로 이미 뺐는지 본다(취소한 줄은 세지 않는다).
  const sameDay = useStockTx(date || today, date || today, Boolean(date))
  const usedBefore = (sameDay.data ?? []).some((t) => t.kind === '시술 사용' && t.source === '진료 목록' && t.status === '정상')
  const future = Boolean(date) && date > today

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setReading(true)
    try {
      const table = await readTableFile(file)
      const cols = findVisitColumns(table)
      if (!cols) throw new Error("진료일 열과 진료 항목 열을 찾지 못했어요. 파일 첫 줄의 열 이름이 '진료일', '진료 항목'인지 확인해 주세요.")
      // 두 열만 떼어 두고 표는 버린다.
      const picked = pickVisits(table, cols)
      if (picked.visits.length === 0) throw new Error('읽을 진료 줄이 없어요.')
      const ds = visitDates(picked.visits)
      setFileName(file.name)
      setVisits(picked.visits)
      setSkipped(picked.skipped)
      setDate(ds.length === 1 ? ds[0] : (ds.filter((d) => d <= today).at(-1) ?? ''))
    } catch (e) {
      setVisits(null)
      setFileName('')
      setError(e instanceof Error ? e.message : explain(e))
    } finally {
      setReading(false)
      if (input.current) input.current.value = ''
    }
  }

  async function apply() {
    if (!plan || plan.lines.length === 0 || future) return
    setError(null)
    if (usedBefore) {
      const ok = await confirm({
        title: '이미 뺀 날짜예요',
        message: `${date}의 진료 목록으로 이미 재료를 뺐어요. 한 번 더 빼면 같은 재료가 두 번 빠져요.\n오후 진료처럼 앞에서 빼지 않은 진료만 담긴 파일일 때만 넣어 주세요.`,
        ok: '한 번 더 빼기',
        danger: true,
      })
      if (!ok) return
    }
    try {
      const n = await add.mutateAsync({ date, rows: plan.lines.map((l) => ({ item_id: l.item_id, qty: l.minus })), memo: usageMemo(date), again: usedBefore })
      toast.ok(`${date}에 쓴 재료 ${n}개 품목을 뺐어요.`)
      setDone(`${date}에 쓴 재료 ${n}개 품목을 '시술 사용'으로 뺐어요. [재고 현황]에서 확인해 주세요.`)
    } catch (e) {
      setError(explain(e))
    }
  }

  const close = () => !add.isPending && onClose()
  const loading = board.isLoading || treatments.isLoading

  return (
    <Modal
      open
      onClose={close}
      title="진료 목록으로 빼기"
      sub="전자차트에서 내려받은 진료 목록(엑셀·CSV)을 올려요. 진료일과 진료 항목만 읽어요."
      size="lg"
      footer={
        done ? (
          <Button variant="primary" onClick={close}>
            닫기
          </Button>
        ) : (
          <>
            <Button onClick={close} disabled={add.isPending}>
              닫기
            </Button>
            <Button variant="primary" onClick={() => void apply()} loading={add.isPending} disabled={!plan || plan.lines.length === 0 || future || sameDay.isLoading}>
              빼기
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {error && <Note tone="error">{error}</Note>}
        {done ? (
          <Note tone="ok">{done}</Note>
        ) : loading ? (
          <Loading />
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="hidden" aria-label="진료 목록 파일" onChange={(e) => void pick(e.target.files?.[0])} />
              <Button icon={<Upload className="h-4 w-4" />} onClick={() => input.current?.click()} loading={reading}>
                파일 고르기
              </Button>
              <span className="text-sm text-slate-600">{fileName || '고른 파일이 없어요.'}</span>
            </div>
            {!visits && <Note>차트번호, 이름 같은 다른 열은 읽지 않고 화면에도 보이지 않아요. 파일은 이 브라우저 밖으로 나가지 않아요.</Note>}
            {(treatments.data ?? []).filter((t) => t.active).length === 0 && <Note tone="warn">시술별 재료가 없어요. [재고·발주 &gt; 시술별 재료]에서 먼저 넣어 주세요.</Note>}

            {visits && (
              <>
                <div className="flex flex-wrap items-end gap-4">
                  <Field label="뺄 날짜" required help={dates.length > 1 ? `파일에 ${dates.length}일치가 있어요. 그날 줄만 써요.` : undefined}>
                    <Select value={date} onChange={(e) => setDate(e.target.value)} className="w-44!">
                      <option value="">골라 주세요</option>
                      {dates.map((d) => (
                        <option key={d} value={d}>
                          {d}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <span className="pb-2 text-sm text-slate-600">
                    그날 진료 <b className="tabular">{counts.reduce((s, c) => s + c.count, 0)}</b>건
                    {skipped > 0 && <span className="ml-2 text-slate-500">날짜나 진료 항목이 비어 건너뛴 줄 {skipped}개</span>}
                  </span>
                </div>
                {future && <Note tone="warn">오늘보다 뒤의 날짜는 뺄 수 없어요.</Note>}
                {usedBefore && <Note tone="warn">{date}의 진료 목록으로 이미 뺀 기록이 있어요. [빼기]를 누르면 한 번 더 물어요.</Note>}

                {plan && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-xl border border-sand-200 p-3">
                        <p className="mb-2 text-[13px] font-medium text-slate-700">재료표에 있는 진료</p>
                        {plan.matched.length === 0 ? (
                          <p className="text-sm text-slate-500">없어요.</p>
                        ) : (
                          <ul className="space-y-1 text-sm">
                            {plan.matched.map((m) => (
                              <li key={m.name} className="flex justify-between">
                                <span>{m.name}</span>
                                <span className="tabular">{m.count}건</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                      <div className="rounded-xl border border-sand-200 p-3">
                        <p className="mb-2 text-[13px] font-medium text-slate-700">재료표에 없는 진료(빼지 않아요)</p>
                        {plan.unknown.length === 0 ? (
                          <p className="text-sm text-slate-500">없어요.</p>
                        ) : (
                          <ul className="space-y-1 text-sm text-slate-600">
                            {plan.unknown.map((m) => (
                              <li key={m.name} className="flex justify-between">
                                <span>{m.name}</span>
                                <span className="tabular">{m.count}건</span>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>

                    {plan.lines.length === 0 ? (
                      <Note tone="warn">뺄 재료가 없어요.</Note>
                    ) : (
                      <div className="max-h-80 overflow-auto rounded-xl border border-sand-200">
                        <table className="w-full text-sm">
                          <thead className="sticky top-0 bg-white">
                            <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                              {['품목', '지금 수량', '뺄 수량', '뺀 뒤 수량'].map((h) => (
                                <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-sand-100">
                            {plan.lines.map((l) => (
                              <tr key={l.item_id} className={l.after < 0 ? 'bg-red-50 text-red-800' : undefined}>
                                <td className="px-3 py-1.5 whitespace-nowrap">{l.name}</td>
                                <td className="tabular px-3 py-1.5">
                                  {qty(l.now)}
                                  {l.unit}
                                </td>
                                <td className="tabular px-3 py-1.5">
                                  {qty(l.minus)}
                                  {l.unit}
                                </td>
                                <td className="tabular px-3 py-1.5">
                                  {qty(l.after)}
                                  {l.unit}
                                  {l.after < 0 && <Badge tone="red" className="ml-1.5">모자람</Badge>}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {plan.lines.some((l) => l.after < 0) && <Note tone="warn">뺀 뒤 수량이 0보다 작은 품목이 있어요. 빼기 전에 들어온 것을 넣지 않았는지 확인해 주세요. 그대로 빼도 돼요.</Note>}
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

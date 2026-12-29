// 재고·발주 > 재고 실사: 실제로 센 수량을 적고, 장부와의 차이를 사유와 함께 확정한다.
// 담당이 세어 적고(재고 입출고 권한), 실장·팀장 이상이 확정한다. 확정하면 차이만큼 '실사조정' 기록이 생기고 그 실사는 고칠 수 없다(DB가 잠근다).
// 마약류·향정 품목에 차이가 있으면 총괄실장 이상이 다시 세어 확인해야 확정할 수 있다.
import { Download, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Button, Card, CardHeader, Checkbox, Empty, ErrorNote, Field, Input, Loading, Modal, Note, PageHeader, Select, Stat, Toolbar, useConfirm, useToast } from '@/components/ui'
import { CONTROLLED_NOTE, countDiff, countProblem } from '@/domain/stock'
import { dateKo } from '@/lib/format'
import { downloadExcelSheets } from '@/lib/readTable'
import { useCountCancel, useCountConfirm, useCountRecheck, useCountSave, useCountStart, useStockBoard, useStockCountLines, useStockCounts, type CountLineInput } from '@/lib/stock'
import type { StockCountLineRow, StockCountRow, StockItemRow } from '@/lib/stockTypes'
import { explain } from '@/lib/supabase'
import { NO_PATIENT_STOCK_NOTE, QtyInput, parseQty, qty, stamp, useErrorNote } from './shared'

const STATUS_TONE = { 작성중: 'amber', 확정: 'green', 취소: 'neutral' } as const

export default function CountPage() {
  const board = useStockBoard()
  const { rights, today } = board
  const counts = useStockCounts()
  const start = useCountStart()
  const toast = useToast()
  const [openId, setOpenId] = useState<string | null>(null)
  const [starting, setStarting] = useState(false)
  const [memo, setMemo] = useState('')
  const [error, setError] = useState<string | null>(null)

  const list = counts.data ?? []
  const draft = list.find((c) => c.status === '작성중') ?? null
  // 고른 실사가 없으면 작성 중인 실사를 연다.
  const open = list.find((c) => c.id === openId) ?? draft
  const items = useMemo(() => new Map(board.rows.map((r) => [r.item.id, r.item])), [board.rows])
  const activeCount = board.rows.filter((r) => r.item.active).length

  async function begin() {
    setError(null)
    try {
      const id = await start.mutateAsync({ memo: memo.trim() })
      toast.ok('실사를 시작했어요. 센 수량을 적어 주세요.')
      setStarting(false)
      setMemo('')
      setOpenId(id)
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <>
      <PageHeader
        title="재고 실사"
        sub="실제로 센 수량을 적고 장부와 맞춰요. 담당이 세어 적고, 실장·팀장 이상이 확정해요."
        actions={
          rights.write &&
          !draft && (
            <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setStarting(true)} disabled={!board.ready || activeCount === 0}>
              실사 시작
            </Button>
          )
        }
      />
      <ErrorNote error={counts.error || board.error ? explain(counts.error ?? board.error) : null} />
      {counts.isLoading || board.isLoading ? (
        <Loading />
      ) : (
        <>
          {open && <CountEditor key={open.id} count={open} items={items} today={today} rights={rights} onClosed={() => setOpenId(null)} />}
          <Card className="mt-4 overflow-x-auto">
            <CardHeader title="실사 기록" sub="줄을 누르면 그 실사를 열어요." />
            {list.length === 0 ? (
              <Empty>{rights.write ? "아직 실사를 한 적이 없어요. '실사 시작'을 누르면 지금 쓰는 품목이 모두 올라와요." : '아직 실사를 한 적이 없어요.'}</Empty>
            ) : (
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    {['실사한 날', '상태', '메모', '시작한 사람', '확정'].map((h) => (
                      <th key={h} className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {list.map((c) => (
                    <tr key={c.id} className={`cursor-pointer hover:bg-sand-50 ${open?.id === c.id ? 'bg-sand-50' : ''}`} onClick={() => setOpenId(c.id)}>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap">{c.count_date}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <Badge tone={STATUS_TONE[c.status]}>{c.status}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-slate-600">{c.status === '취소' ? [c.memo, c.cancel_reason && `취소: ${c.cancel_reason}`].filter(Boolean).join(' · ') : c.memo}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{c.created_name}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">{c.confirmed_at ? `${c.confirmed_on} ${c.confirmed_name ?? ''}` : ''}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <Note className="mt-4">
            실사를 확정하면 차이만큼 '실사조정' 기록이 오늘 날짜로 생기고, 그 품목에는 그날보다 앞 날짜의 기록을 넣거나 취소할 수 없어요. 세는 동안 입출고가 있었다면 저장할 때 장부 수량이 새로 맞춰져요.
          </Note>
        </>
      )}
      {starting && (
        <Modal
          open
          onClose={() => !start.isPending && setStarting(false)}
          title="실사 시작"
          size="sm"
          footer={
            <>
              <Button onClick={() => setStarting(false)} disabled={start.isPending}>
                닫기
              </Button>
              <Button variant="primary" onClick={() => void begin()} loading={start.isPending}>
                시작
              </Button>
            </>
          }
        >
          <div className="space-y-3">
            {error && <Note tone="error">{error}</Note>}
            <p className="text-sm leading-relaxed text-slate-700">지금 쓰는 품목 {activeCount}개가 실사표에 올라와요. 다 세지 않아도 돼요. 센 품목만 확정할 때 맞춰요.</p>

            <Field label="메모" help="비워도 돼요. 예: 12월 정기 실사">
              <Input value={memo} onChange={(e) => setMemo(e.target.value)} maxLength={100} autoFocus />
            </Field>
          </div>
        </Modal>
      )}
    </>
  )
}

interface LineDraft {
  actual: string
  reason: string
}

const toDraft = (l: StockCountLineRow): LineDraft => ({ actual: l.actual_qty === null ? '' : String(Number(l.actual_qty)), reason: l.reason ?? '' })

function CountEditor({ count, items, today, rights, onClosed }: { count: StockCountRow; items: Map<string, StockItemRow>; today: string; rights: ReturnType<typeof useStockBoard>['rights']; onClosed: () => void }) {
  const q = useStockCountLines(count.id)
  const save = useCountSave()
  const confirmCount = useCountConfirm()
  const cancel = useCountCancel()
  const recheck = useCountRecheck()
  const toast = useToast()
  const confirm = useConfirm()
  // 고친 줄만 여기에 담는다. 담기지 않은 줄은 저장된 값을 그대로 보여 준다.
  const [edits, setEdits] = useState<Record<string, LineDraft>>({})
  const [category, setCategory] = useState('')
  const [onlyDiff, setOnlyDiff] = useState(false)
  const [search, setSearch] = useState('')
  const { setError, errorNote } = useErrorNote('mb-3')

  const editable = count.status === '작성중' && rights.write
  const lines = useMemo(() => {
    const rows = q.data ?? []
    const name = (id: string) => items.get(id)?.name ?? ''
    const cat = (id: string) => items.get(id)?.category ?? ''
    return [...rows].sort((a, b) => cat(a.item_id).localeCompare(cat(b.item_id), 'ko') || name(a.item_id).localeCompare(name(b.item_id), 'ko'))
  }, [q.data, items])
  const draftOf = (l: StockCountLineRow) => edits[l.item_id] ?? toDraft(l)
  const actualOf = (l: StockCountLineRow) => parseQty(draftOf(l).actual)
  const dirty = lines.some((l) => {
    const e = edits[l.item_id]
    if (!e) return false
    const saved = toDraft(l)
    return e.actual.trim() !== saved.actual || e.reason.trim() !== saved.reason
  })
  const counted = lines.filter((l) => actualOf(l) !== null)
  const differs = counted.filter((l) => {
    const a = actualOf(l)
    return a !== null && Number.isFinite(a) && countDiff(Number(l.book_qty), a) !== 0
  })
  const categories = [...new Set(lines.map((l) => items.get(l.item_id)?.category ?? ''))].filter(Boolean)
  const key = search.trim().toLowerCase()
  const shown = lines.filter((l) => {
    const item = items.get(l.item_id)
    if (category && item?.category !== category) return false
    if (key && !(item?.name ?? '').toLowerCase().includes(key)) return false
    return !onlyDiff || differs.includes(l)
  })

  const set = (l: StockCountLineRow, patch: Partial<LineDraft>) => setEdits((prev) => ({ ...prev, [l.item_id]: { ...draftOf(l), ...patch } }))

  /** 화면의 값을 DB에 보낼 줄로. 숫자가 아닌 칸이 있으면 안내 글을 돌려준다. */
  function payload(): CountLineInput[] | string {
    const out: CountLineInput[] = []
    for (const l of lines) {
      const d = draftOf(l)
      const n = parseQty(d.actual)
      const name = items.get(l.item_id)?.name ?? '품목'
      if (n !== null && (!Number.isFinite(n) || n < 0)) return `${name}의 실제 수량을 0 이상의 숫자로 넣어 주세요.`
      out.push({ item_id: l.item_id, actual_qty: n, reason: d.reason.trim() })
    }
    return out
  }

  async function doSave(silent = false): Promise<boolean> {
    const p = payload()
    if (typeof p === 'string') {
      setError(p)
      return false
    }
    setError(null)
    try {
      await save.mutateAsync({ id: count.id, lines: p })
      setEdits({})
      if (!silent) toast.ok('저장했어요. 장부 수량도 지금 재고로 새로 맞췄어요.')
      return true
    } catch (e) {
      setError(explain(e))
      return false
    }
  }

  async function doConfirm() {
    const p = payload()
    if (typeof p === 'string') return setError(p)
    const problem = countProblem(
      lines.map((l, i) => ({ item_id: l.item_id, book_qty: Number(l.book_qty), actual_qty: p[i].actual_qty, reason: p[i].reason, rechecked_at: edits[l.item_id] && dirtyLine(l) ? null : l.rechecked_at })),
      (id) => items.get(id),
    )
    if (problem) return setError(problem)
    setError(null)
    const ok = await confirm({
      title: '실사 확정',
      message: `센 품목 ${counted.length}개 가운데 차이가 있는 ${differs.length}개를 오늘(${today}) 날짜의 '실사조정'으로 맞춰요. 확정한 실사는 고칠 수 없어요.`,
      ok: '확정',
    })
    if (!ok) return
    if (dirty && !(await doSave(true))) return
    try {
      const n = await confirmCount.mutateAsync(count.id)
      toast.ok(n > 0 ? `실사를 확정했어요. ${n}개 품목의 재고를 맞췄어요.` : '실사를 확정했어요. 차이가 없어요.')
    } catch (e) {
      setError(explain(e))
    }
  }

  const dirtyLine = (l: StockCountLineRow) => {
    const e = edits[l.item_id]
    const saved = toDraft(l)
    return Boolean(e) && (e.actual.trim() !== saved.actual || e.reason.trim() !== saved.reason)
  }

  async function doCancel() {
    const ok = await confirm({ title: '실사 취소', message: '이 실사를 취소해요. 적어 둔 수량은 재고에 반영되지 않아요.', ok: '실사 취소', danger: true })
    if (!ok) return
    try {
      await cancel.mutateAsync({ id: count.id, reason: '' })
      toast.ok('실사를 취소했어요.')
      onClosed()
    } catch (e) {
      setError(explain(e))
    }
  }

  async function doRecheck(l: StockCountLineRow, on: boolean) {
    try {
      await recheck.mutateAsync({ lineId: l.id, on })
      toast.ok(on ? '다시 세어 확인했다고 표시했어요.' : '확인 표시를 지웠어요.')
    } catch (e) {
      setError(explain(e))
    }
  }

  async function download() {
    const header = ['분류', '품목명', '규격', '단위', '보관 위치', '장부 수량', '실제 수량', '차이', '차이 사유', '다시 세어 확인']
    const rows = lines.map((l) => {
      const item = items.get(l.item_id)
      const a = actualOf(l)
      const n = a !== null && Number.isFinite(a) ? a : null
      return [item?.category ?? '', item?.name ?? '', item?.spec ?? '', item?.unit ?? '', item?.location ?? '', Number(l.book_qty), n ?? '', n === null ? '' : (countDiff(Number(l.book_qty), n) ?? ''), draftOf(l).reason, l.rechecked_at ? (l.rechecked_name ?? '확인') : '']
    })
    await downloadExcelSheets(`재고실사_${count.count_date}.xlsx`, [{ name: `실사 ${count.count_date}`, header, rows }])
  }

  const busy = save.isPending || confirmCount.isPending || cancel.isPending
  const controlledDiffs = differs.filter((l) => items.get(l.item_id)?.controlled)
  const hasControlledDiff = controlledDiffs.length > 0
  // 다시 세어 확인을 아직 받지 못한 줄이 있을 때만 '확인해야 확정할 수 있어요'라고 알린다(P-062).
  const needsRecheck = editable && controlledDiffs.some((l) => !l.rechecked_at || dirtyLine(l))

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex flex-wrap items-center gap-2">
            {dateKo(count.count_date, true)} 실사 <Badge tone={STATUS_TONE[count.status]}>{count.status}</Badge>
          </span>
        }
        sub={[count.memo, `시작 ${count.created_name ?? ''} ${stamp(count.created_at)}`, count.confirmed_at && `확정 ${count.confirmed_name ?? ''} ${stamp(count.confirmed_at)}`, count.canceled_at && `취소 ${count.canceled_name ?? ''} ${stamp(count.canceled_at)}`].filter(Boolean).join(' · ')}
        actions={
          <>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={lines.length === 0}>
              실사표 엑셀
            </Button>
            {editable && (
              <>
                <Button onClick={() => void doCancel()} disabled={busy}>
                  실사 취소
                </Button>
                <Button variant={rights.manage ? 'secondary' : 'primary'} onClick={() => void doSave()} loading={save.isPending} disabled={busy}>
                  저장
                </Button>
                {rights.manage && (
                  <Button variant="primary" onClick={() => void doConfirm()} loading={confirmCount.isPending} disabled={busy}>
                    확정
                  </Button>
                )}
              </>
            )}
          </>
        }
      />
      {q.isLoading ? (
        <Loading />
      ) : (
        <div className="p-4">
          <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Stat label="품목" value={`${lines.length}개`} />
            <Stat label="센 품목" value={`${counted.length}개`} sub={lines.length > counted.length ? `남은 ${lines.length - counted.length}개` : '모두 셌어요'} />
            <Stat label="차이 있는 품목" value={`${differs.length}개`} tone={differs.length ? 'warn' : 'neutral'} />
            <Stat label="저장" value={dirty ? '저장 전' : '저장함'} tone={dirty ? 'bad' : 'neutral'} sub={dirty ? '고친 내용이 있어요' : undefined} />
          </div>
          {errorNote}
          {editable && !rights.manage && <Note className="mb-3">센 수량을 적고 저장해 주세요. 확정은 실장·팀장 이상이 해요.</Note>}
          {hasControlledDiff && (
            <Note tone="warn" className="mb-3">
              마약류·향정 품목에 차이가 있어요. {needsRecheck ? '총괄실장 이상이 다시 세어 확인해야 확정할 수 있어요. ' : ''}
              {CONTROLLED_NOTE}
            </Note>
          )}
          <Toolbar>
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="품목명으로 찾기" className="w-48!" />
            <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-36!">
              <option value="">모든 분류</option>
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
            <Checkbox checked={onlyDiff} onChange={setOnlyDiff} label="차이 있는 줄만" />
            <span className="ml-auto text-sm text-slate-500">{shown.length}줄</span>
          </Toolbar>
          {shown.length === 0 ? (
            <Empty>조건에 맞는 줄이 없어요.</Empty>
          ) : (
            <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm">
              <thead>
                <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                  {['분류', '품목명', '보관 위치', '장부 수량', '실제 수량', '차이', '차이 사유', '다시 세어 확인'].map((h) => (
                    <th key={h} className={`px-3 py-2.5 font-medium whitespace-nowrap ${['장부 수량', '실제 수량', '차이'].includes(h) ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {shown.map((l) => {
                  const item = items.get(l.item_id)
                  const d = draftOf(l)
                  const a = actualOf(l)
                  const diff = a !== null && Number.isFinite(a) ? countDiff(Number(l.book_qty), a) : null
                  const canRecheck = editable && rights.admin && item?.controlled && Boolean(diff) && !dirtyLine(l)
                  return (
                    <tr key={l.id}>
                      <td className="px-3 py-2 whitespace-nowrap text-slate-600">{item?.category}</td>
                      <td className="min-w-[11rem] px-3 py-2">
                        <span className="font-medium text-slate-900">{item?.name ?? '알 수 없는 품목'}</span>
                        {item?.spec && <span className="ml-1 text-xs text-slate-500">{item.spec}</span>}
                        {item?.controlled && (
                          <Badge tone="violet" className="ml-1.5">
                            마약류·향정
                          </Badge>
                        )}
                      </td>
                      <td className="px-3 py-2 text-xs whitespace-nowrap text-slate-500">{item?.location}</td>
                      <td className="tabular px-3 py-2 text-right whitespace-nowrap text-slate-600">
                        {qty(Number(l.book_qty))}
                        <span className="ml-0.5 text-xs">{item?.unit}</span>
                      </td>
                      <td className="px-3 py-1.5 text-right">
                        {editable ? (
                          <QtyInput className="ml-auto w-28" value={d.actual} onChange={(v) => set(l, { actual: v })} unit={item?.unit} aria-label={`${item?.name ?? '품목'} 실제 수량`} />
                        ) : (
                          <span className="tabular font-medium">{a === null ? <span className="font-normal text-slate-400">세지 않음</span> : qty(a)}</span>
                        )}
                      </td>
                      <td className={`tabular px-3 py-2 text-right font-semibold whitespace-nowrap ${diff ? (diff < 0 ? 'text-red-600' : 'text-blue-700') : 'text-slate-400'}`}>{diff === null ? '' : diff === 0 ? '0' : `${diff > 0 ? '+' : ''}${qty(diff)}`}</td>
                      <td className="min-w-[12rem] px-3 py-1.5">
                        {editable ? (
                          <Input value={d.reason} onChange={(e) => set(l, { reason: e.target.value })} placeholder={diff ? '차이 사유(꼭 적어요)' : ''} maxLength={200} disabled={!diff && !d.reason} title={NO_PATIENT_STOCK_NOTE} aria-label={`${item?.name ?? '품목'} 차이 사유`} />
                        ) : (
                          <span className="text-slate-600">{l.reason}</span>
                        )}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {l.rechecked_at && !dirtyLine(l) ? (
                          <span className="inline-flex items-center gap-1.5">
                            <Badge tone="green">{l.rechecked_name ?? '확인'}</Badge>
                            {canRecheck && (
                              <button type="button" className="text-xs text-slate-500 underline" onClick={() => void doRecheck(l, false)}>
                                지우기
                              </button>
                            )}
                          </span>
                        ) : canRecheck ? (
                          <Button size="sm" onClick={() => void doRecheck(l, true)} disabled={recheck.isPending}>
                            다시 세어 확인
                          </Button>
                        ) : item?.controlled && diff && editable ? (
                          <span className="text-xs text-amber-700">{dirtyLine(l) ? '저장한 뒤 확인' : '총괄실장 이상 확인 필요'}</span>
                        ) : null}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
            </div>
          )}
          <p className="mt-3 text-xs leading-relaxed text-slate-500">차이 = 실제 수량 − 장부 수량이에요. 실제 수량을 비워 둔 품목은 세지 않은 것으로 보고 맞추지 않아요. 차이 사유에는 {NO_PATIENT_STOCK_NOTE}</p>
        </div>
      )}
    </Card>
  )
}

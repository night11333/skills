// 재고·발주 > 발주 필요 품목: 쓸 수 있는 재고가 최소 재고 이하인 품목과 제안 수량을 보여 준다.
// 발주함 표시를 하면 '입고 대기'로 옮겨 두 번 주문하지 않게 하고, 그 품목의 입고를 넣으면 표시가 닫힌다.
// 발주서(엑셀)와 메신저로 보낼 글에는 금액을 싣지 않는다. 품목은 거래처별로 묶어 보여 준다.
import { ClipboardCopy, Download, FileUp } from 'lucide-react'
import { Fragment, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, CardHeader, Checkbox, Empty, ErrorNote, Loading, Modal, Note, PageHeader, Stat, Textarea, useConfirm, useToast } from '@/components/ui'
import { NO_VENDOR, groupByVendor, orderText, round3, type ReorderRow } from '@/domain/stock'
import { useSettings } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { downloadExcelSheets, type Sheet } from '@/lib/readTable'
import { useCloseOrder, useOrderMark, useStockBoard, type BoardRow } from '@/lib/stock'
import { explain } from '@/lib/supabase'
import { InvoiceImportModal } from './InvoiceImportModal'
import { QtyInput, parseQty, qty, qtyUnit } from './shared'

/** 발주 수량 칸은 표를 옆으로 밀어도 오른쪽에 붙어 있게 한다. 좁은 화면에서 이 칸이 표 밖으로 밀려 보이지 않았다(P-061). */
const STICKY = 'sticky right-0 bg-white shadow-[-8px_0_8px_-8px_rgba(15,23,42,0.12)]'

export default function ReorderPage() {
  const board = useStockBoard()
  const { rights, today } = board
  const settings = useSettings()
  const toast = useToast()
  const confirm = useConfirm()
  const mark = useOrderMark()
  const close = useCloseOrder()
  const { need, waiting } = board.reorder
  const by = useMemo(() => new Map(board.rows.map((r) => [r.item.id, r])), [board.rows])
  // 화면의 표는 거래처별로 묶는다. 묶음 안에서는 모자란 정도가 큰 품목부터다.
  const needGroups = useMemo(() => groupByVendor(need.map((r) => ({ vendor: r.item.vendor_name ?? '', r }))), [need])
  // 발주 필요에 뜬 품목은 처음에 모두 고른 것으로 둔다. 뺀 품목만 기억한다.
  const [skipped, setSkipped] = useState<Set<string>>(new Set())
  const [amounts, setAmounts] = useState<Record<string, string>>({})
  const [text, setText] = useState<string | null>(null)
  const [invoice, setInvoice] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const amountOf = (r: ReorderRow) => {
    const typed = amounts[r.item.id]
    if (typed === undefined) return r.suggest
    const n = parseQty(typed)
    return n !== null && Number.isFinite(n) && n > 0 ? round3(n) : 0
  }
  const chosen = need.filter((r) => !skipped.has(r.item.id))
  const lines = chosen
    .filter((r) => amountOf(r) > 0)
    .map((r) => {
      const b = by.get(r.item.id)!
      return { vendor: b.item.vendor_name ?? '', name: b.item.name + (b.item.spec ? ` (${b.item.spec})` : ''), qty: amountOf(r), unit: b.item.unit, row: b }
    })
  const hospital = settings.data?.hospital.name || '병원'
  const noMin = board.rows.filter((r) => r.item.active && r.item.min_qty === null && r.use90 === 0).length

  function toggle(id: string, on: boolean) {
    setSkipped((prev) => {
      const next = new Set(prev)
      if (on) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function problem(): string | null {
    if (chosen.length === 0) return '발주할 품목을 골라 주세요.'
    const bad = chosen.find((r) => amountOf(r) <= 0)
    return bad ? `${bad.item.name}의 발주 수량을 0보다 큰 숫자로 넣어 주세요.` : null
  }

  async function download() {
    const p = problem()
    if (p) return setError(p)
    setError(null)
    const header = ['품목명', '규격', '발주 수량', '단위', '보관 위치', '비고']
    const sheets: Sheet[] = groupByVendor(lines).map((g) => ({
      // 엑셀 시트 이름에는 쓸 수 없는 글자가 있고 31자까지만 된다.
      name: g.vendor.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31),
      top: [`${hospital} 발주서`, `발주일 ${today}`, g.vendor === NO_VENDOR ? '거래처를 정하지 않은 품목' : `거래처 ${g.vendor}${g.lines[0].row.item.vendor_contact ? ` (${g.lines[0].row.item.vendor_contact})` : ''}`],
      header,
      rows: g.lines.map((l) => [l.row.item.name, l.row.item.spec ?? '', l.qty, l.unit, l.row.item.location ?? '', '']),
    }))
    await downloadExcelSheets(`발주서_${today}.xlsx`, sheets)
  }

  function showText() {
    const p = problem()
    if (p) return setError(p)
    setError(null)
    setText(orderText(lines, hospital, today))
  }

  async function markOrdered() {
    const p = problem()
    if (p) return setError(p)
    setError(null)
    const ok = await confirm({ title: '발주함 표시', message: `고른 ${lines.length}개 품목을 '발주함'으로 표시해요. 표시한 품목은 '입고 대기'로 옮겨지고, 그 품목의 입고를 넣으면 표시가 닫혀요.`, ok: '발주함 표시' })
    if (!ok) return
    try {
      const n = await mark.mutateAsync(lines.map((l) => ({ item_id: l.row.item.id, qty: l.qty })))
      toast.ok(`${n}개 품목을 발주함으로 표시했어요.`)
      setAmounts({})
      setSkipped(new Set())
    } catch (e) {
      setError(explain(e))
    }
  }


  async function closeOrder(b: BoardRow, status: '입고' | '취소') {
    if (!b.order) return
    const ok = await confirm({
      title: status === '취소' ? '발주함 표시 지우기' : '표시 닫기',
      message: status === '취소' ? `${b.item.name}의 발주함 표시를 지워요. 아직 모자라면 '발주 필요'에 다시 떠요.` : `${b.item.name}의 발주함 표시를 닫아요. 재고는 바뀌지 않으니 들어온 수량은 '입출고 넣기'에서 입고로 적어 주세요.`,
      ok: status === '취소' ? '표시 지우기' : '표시 닫기',
    })
    if (!ok) return
    try {
      await close.mutateAsync({ id: b.order.id, status })
      toast.ok('발주함 표시를 닫았어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  return (
    <>
      <PageHeader title="발주 필요 품목" sub={`${dateKo(today, true)} 기준이에요. 쓸 수 있는 재고가 최소 재고 이하인 품목이에요.`} />
      <ErrorNote error={board.error ? explain(board.error) : null} />
      {board.isLoading ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="발주 필요" value={`${need.length}개`} tone={need.length ? 'warn' : 'neutral'} />
            <Stat label="입고 대기" value={`${waiting.length}개`} sub="발주함으로 표시한 품목" />
            <Stat label="고른 품목" value={`${chosen.length}개`} sub={`거래처 ${groupByVendor(lines).length}곳`} />
            <Stat label="최소 재고가 없는 품목" value={`${noMin}개`} sub={noMin ? '쓴 기록도 없어 발주를 알리지 못해요' : '없어요'} tone={noMin ? 'warn' : 'neutral'} />
          </div>
          {error && (
            <Note tone="error" className="mb-3">
              {error}
            </Note>
          )}
          <Card>
            <CardHeader
              title="발주 필요"
              sub="제안 수량은 적정 재고까지 채우는 양을 발주 단위로 올린 값이에요. 고쳐서 쓸 수 있어요."
              actions={
                <>
                  <Button icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={need.length === 0}>
                    거래처별 발주서 엑셀
                  </Button>
                  <Button icon={<ClipboardCopy className="h-4 w-4" />} onClick={showText} disabled={need.length === 0}>
                    거래처별 글 복사
                  </Button>

                  {rights.write && (
                    <Button variant="primary" onClick={() => void markOrdered()} loading={mark.isPending} disabled={need.length === 0}>
                      발주함 표시
                    </Button>
                  )}
                </>
              }
            />
            {need.length === 0 ? (
              <Empty>발주가 필요한 품목이 없어요.</Empty>
            ) : (
              <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-sm">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    <th className="w-10 px-3 py-2.5">
                      <Checkbox checked={chosen.length === need.length} onChange={(v) => setSkipped(v ? new Set() : new Set(need.map((r) => r.item.id)))} label="" />
                    </th>
                    {['품목명', '거래처', '쓸 수 있는 재고', '최소 재고', '적정 재고', '90일 사용량', '발주 수량'].map((h) => (
                      <th key={h} className={`px-3 py-2.5 font-medium whitespace-nowrap ${['품목명', '거래처'].includes(h) ? '' : 'text-right'} ${h === '발주 수량' ? STICKY : ''}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {needGroups.map((g) => (
                    <Fragment key={g.vendor}>
                      <tr className="bg-sand-50">
                        <td colSpan={8} className="px-3 py-2 text-xs font-semibold text-slate-700">
                          {g.vendor} · {g.lines.length}개 품목
                        </td>
                      </tr>
                  {g.lines.map(({ r }) => {
                    const b = by.get(r.item.id)!
                    return (
                      <tr key={r.item.id}>
                        <td className="px-3 py-2.5">
                          <Checkbox checked={!skipped.has(r.item.id)} onChange={(v) => toggle(r.item.id, v)} label="" />
                        </td>
                        <td className="min-w-[11rem] px-3 py-2.5">
                          <span className="font-medium text-slate-900">{b.item.name}</span>
                          {b.item.spec && <span className="ml-1 text-xs text-slate-500">{b.item.spec}</span>}
                          {b.item.controlled && (
                            <Badge tone="violet" className="ml-1.5">
                              마약류·향정
                            </Badge>
                          )}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{b.item.vendor_name ?? <span className="text-slate-400">{NO_VENDOR}</span>}</td>
                        <td className={`tabular px-3 py-2.5 text-right font-semibold whitespace-nowrap ${r.usable <= 0 ? 'text-red-600' : 'text-amber-700'}`}>
                          {qtyUnit(r.usable, b.item.unit)}
                          {b.expired > 0 && <div className="text-xs font-normal text-slate-500">유효기간 지난 {qty(b.expired)} 뺌</div>}
                        </td>
                        <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">
                          {qty(r.min)}
                          {r.minSuggested && <div className="text-xs text-amber-700">사용량으로 제안</div>}
                        </td>
                        <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">{qty(r.target)}</td>
                        <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">{b.use90 ? qty(b.use90) : ''}</td>
                        <td className={`px-3 py-2 text-right ${STICKY}`}>
                          <QtyInput className="ml-auto w-28" value={amounts[r.item.id] ?? String(r.suggest)} onChange={(v) => setAmounts((prev) => ({ ...prev, [r.item.id]: v }))} unit={b.item.unit} aria-label={`${b.item.name} 발주 수량`} />
                        </td>
                      </tr>
                    )
                  })}
                    </Fragment>
                  ))}
                </tbody>
              </table>
              </div>
            )}
          </Card>

          <Card className="mt-4 overflow-x-auto">
            <CardHeader
              title="입고 대기"
              sub="발주함으로 표시한 품목이에요. 입고를 넣으면 여기서 사라져요."
              actions={
                <Button size="sm" icon={<FileUp className="h-4 w-4" />} onClick={() => setInvoice(true)} disabled={!board.ready}>
                  거래명세서로 입고
                </Button>
              }
            />
            {waiting.length === 0 ? (
              <Empty>입고를 기다리는 품목이 없어요.</Empty>
            ) : (
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    {['품목명', '거래처', '쓸 수 있는 재고', '발주한 수량', '발주한 날', ''].map((h, i) => (
                      <th key={i} className={`px-3 py-2.5 font-medium whitespace-nowrap ${['쓸 수 있는 재고', '발주한 수량'].includes(h) ? 'text-right' : ''}`}>
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {waiting.map((r) => {
                    const b = by.get(r.item.id)!
                    return (
                      <tr key={r.item.id}>
                        <td className="min-w-[11rem] px-3 py-2.5 font-medium text-slate-900">{b.item.name}</td>
                        <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{b.item.vendor_name ?? NO_VENDOR}</td>
                        <td className="tabular px-3 py-2.5 text-right whitespace-nowrap">{qtyUnit(r.usable, b.item.unit)}</td>
                        <td className="tabular px-3 py-2.5 text-right font-semibold whitespace-nowrap">{qtyUnit(r.onOrder, b.item.unit)}</td>
                        <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-600">
                          {b.order?.ordered_on} <span className="text-xs text-slate-400">{b.order?.created_name}</span>
                        </td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {rights.write && (
                            <Button size="sm" onClick={() => void closeOrder(b, '취소')}>
                              표시 지우기
                            </Button>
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
            최소 재고를 적지 않은 품목은 최근 90일 사용량의 한 달 평균의 절반을 최소 재고로 보고 알려요. 품목마다 맞는 값은 <Link to="/stock/items" className="font-medium underline">품목 관리</Link>에서 실장·팀장 이상이 적어요. 적정 재고가 비어 있으면 최소 재고의 2배까지 채우는 양을 제안해요. 발주서와 복사하는 글에는 금액을 싣지 않아요.
          </Note>
        </>
      )}
      {text !== null && <TextModal text={text} onClose={() => setText(null)} />}
      {invoice && <InvoiceImportModal onClose={() => setInvoice(false)} />}
    </>
  )
}

function TextModal({ text, onClose }: { text: string; onClose: () => void }) {
  const toast = useToast()
  const [value, setValue] = useState(text)
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      toast.ok('복사했어요. 메신저에 붙여 넣어 주세요.')
    } catch {
      toast.err('복사하지 못했어요. 글을 직접 골라서 복사해 주세요.')
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="거래처별 발주 글"
      sub="거래처마다 한 묶음이에요. 고친 뒤 복사해도 돼요."
      footer={
        <>
          <Button onClick={onClose}>닫기</Button>
          <Button variant="primary" icon={<ClipboardCopy className="h-4 w-4" />} onClick={() => void copy()}>
            복사
          </Button>
        </>
      }
    >
      <Textarea rows={14} value={value} onChange={(e) => setValue(e.target.value)} className="font-mono text-sm" />
    </Modal>
  )
}

// 발주 필요 품목 > 거래명세서로 입고: 거래처가 보낸 거래명세서 파일로 오늘 날짜의 입고를 한꺼번에 넣는다.
// 파일은 이 브라우저에서만 읽는다. 이름 맞추기와 줄 거르기는 src/domain/invoiceImport.ts.
// 사람이 고른 품목 이름은 그 품목의 '다른 이름'으로 더해, 다음 거래명세서부터 저절로 맞게 한다.
// 입고를 넣으면 그 품목의 발주함 표시를 닫는다(useCloseOrder).
import { Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge, Button, Field, Loading, Modal, Note, Select, useToast } from '@/components/ui'
import { findInvoiceColumns, inboundMemo, planInbound, readInvoice, type InvoiceChoice, type InvoiceLine } from '@/domain/invoiceImport'
import { aliasProblem, NO_VENDOR } from '@/domain/stock'
import { won } from '@/lib/format'
import { readTableFile } from '@/lib/readTable'
import { useAddItemAlias, useAddStockTx, useCloseOrder, useStockBoard } from '@/lib/stock'
import { explain } from '@/lib/supabase'
import { qty } from './shared'

export function InvoiceImportModal({ onClose }: { onClose: () => void }) {
  const board = useStockBoard()
  const { today, rights } = board
  const addTx = useAddStockTx()
  const addAlias = useAddItemAlias()
  const closeOrder = useCloseOrder()
  const toast = useToast()
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [lines, setLines] = useState<InvoiceLine[] | null>(null)
  const [vendor, setVendor] = useState('')
  const [choices, setChoices] = useState<Record<number, InvoiceChoice | undefined>>({})
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const active = useMemo(() => board.rows.filter((r) => r.item.active), [board.rows])
  const items = useMemo(() => active.map((r) => ({ id: r.item.id, name: r.item.name, aliases: r.item.aliases, active: r.item.active, unit: r.item.unit, qty: r.qty })), [active])
  const vendors = useMemo(() => [...new Set(active.map((r) => r.item.vendor_name?.trim()).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, 'ko')), [active])
  const waiting = active.filter((r) => r.order && (r.item.vendor_name ?? '') === vendor)
  // 품목 고르기 목록: 고른 거래처의 품목을 먼저 보여 준다.
  const options = useMemo(() => [...active].sort((a, b) => Number((b.item.vendor_name ?? '') === vendor) - Number((a.item.vendor_name ?? '') === vendor) || a.item.name.localeCompare(b.item.name, 'ko')), [active, vendor])
  const plan = useMemo(() => (lines ? planInbound(lines, items, choices) : null), [lines, items, choices])
  const unitOf = (id: string) => items.find((i) => i.id === id)?.unit ?? ''

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setReading(true)
    try {
      const table = await readTableFile(file)
      const cols = findInvoiceColumns(table)
      if (!cols) throw new Error("품목 열과 수량 열을 찾지 못했어요. 파일 첫 줄의 열 이름이 '품목', '수량'인지 확인해 주세요.")
      const read = readInvoice(table, cols, today)
      if (read.length === 0) throw new Error('읽을 줄이 없어요.')
      setFileName(file.name)
      setLines(read)
      setChoices({})
    } catch (e) {
      setLines(null)
      setFileName('')
      setError(e instanceof Error ? e.message : explain(e))
    } finally {
      setReading(false)
      if (input.current) input.current.value = ''
    }
  }

  async function apply() {
    if (!plan || plan.pending > 0 || plan.inserts.length === 0) return
    if (!vendor) return setError('거래처를 골라 주세요.')
    for (const a of plan.aliases) {
      const p = aliasProblem(a.alias, a.itemId, items)
      if (p) return setError(`'${a.alias}': ${p}`)
    }
    setError(null)
    setBusy(true)
    try {
      // 고른 이름을 먼저 '다른 이름'으로 기억한다. 다른 품목이 쓰는 이름이면 DB가 거절하고 입고는 넣지 않는다.
      for (const a of plan.aliases) await addAlias.mutateAsync(a)
      const memo = inboundMemo(vendor)
      const n = await addTx.mutateAsync(
        plan.inserts.map((r) => ({ tx_date: today, item_id: r.item!.id, kind: '입고' as const, qty: r.qty!, unit_cost: r.cost, lot_no: r.lot, expiry_date: r.expiry ?? '', dept: '', memo })),
      )
      // 입고를 넣으면 DB가 발주함 표시를 닫는다. 화면에서도 한 번 더 닫아 둔다(이미 닫혔으면 아무 일도 없다).
      const ids = new Set(plan.inserts.map((r) => r.item!.id))
      for (const r of active) if (r.order && ids.has(r.item.id)) await closeOrder.mutateAsync({ id: r.order.id, status: '입고' })
      toast.ok(`입고 ${n}줄을 넣었어요.`)
      setDone(`입고 ${n}줄을 넣었어요.${plan.aliases.length ? ` 다른 이름 ${plan.aliases.length}개를 기억해서 다음부터 저절로 맞아요.` : ''}${plan.red ? ` 빨간 줄 ${plan.red}개는 넣지 않았어요.` : ''}`)
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  const close = () => !busy && onClose()

  return (
    <Modal
      open
      onClose={close}
      title="거래명세서로 입고"
      sub="거래처가 보낸 거래명세서(엑셀·CSV)를 올려요. 오늘 날짜의 입고로 넣어요."
      size="lg"
      footer={
        done ? (
          <Button variant="primary" onClick={close}>
            닫기
          </Button>
        ) : (
          <>
            <Button onClick={close} disabled={busy}>
              닫기
            </Button>
            <Button variant="primary" onClick={() => void apply()} loading={busy} disabled={!plan || !vendor || plan.pending > 0 || plan.inserts.length === 0}>
              입고
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {error && <Note tone="error">{error}</Note>}
        {done ? (
          <Note tone="ok">{done}</Note>
        ) : board.isLoading ? (
          <Loading />
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-4">
              <Field label="거래처" required>
                <Select value={vendor} onChange={(e) => setVendor(e.target.value)} className="w-48!">
                  <option value="">골라 주세요</option>
                  {vendors.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </Select>
              </Field>
              <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="hidden" aria-label="거래명세서 파일" onChange={(e) => void pick(e.target.files?.[0])} />
              <Button icon={<Upload className="h-4 w-4" />} onClick={() => input.current?.click()} loading={reading}>
                파일 고르기
              </Button>
              <span className="pb-2 text-sm text-slate-600">{fileName || '고른 파일이 없어요.'}</span>
            </div>
            {vendor && waiting.length > 0 && (
              <p className="text-sm text-slate-600">
                {vendor} 입고 대기: {waiting.map((r) => r.item.name).join(', ')}
              </p>
            )}

            {plan && (
              <>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  <span>
                    넣을 줄 <b className="tabular">{plan.inserts.length}</b>
                  </span>
                  <span className={plan.pending ? 'text-amber-800' : 'text-slate-500'}>
                    품목을 골라야 하는 줄 <b className="tabular">{plan.pending}</b>
                  </span>
                  <span className={plan.red ? 'text-red-700' : 'text-slate-500'}>
                    빨간 줄(넣지 않음) <b className="tabular">{plan.red}</b>
                  </span>
                </div>
                {plan.pending > 0 && <Note tone="warn">이름이 맞지 않은 줄은 품목을 골라 주세요. 고른 이름은 그 품목의 '다른 이름'으로 기억해요. 배송비처럼 품목이 아니면 '넣지 않음'을 골라요.</Note>}
                <div className="max-h-96 overflow-auto rounded-xl border border-sand-200">
                  <table className="w-full min-w-[760px] text-sm">
                    <thead className="sticky top-0 bg-white">
                      <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                        {['거래명세서의 품목', '우리 병원 품목', '지금 수량', '들어올 수량', '들어온 뒤 수량', ...(rights.cost ? ['단가'] : []), '유효기간·로트'].map((h) => (
                          <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-sand-100">
                      {plan.rows.map((r) => (
                        <tr key={r.line} className={r.red ? 'bg-red-50 text-red-800' : r.skip ? 'text-slate-400' : undefined}>
                          <td className="px-3 py-1.5 whitespace-nowrap">
                            {r.text}
                            {r.red && <div className="text-xs">{r.red}</div>}
                          </td>
                          <td className="min-w-52 px-3 py-1.5">
                            {r.auto ? (
                              <span>
                                {r.item!.name} <Badge tone="green">저절로 맞음</Badge>
                              </span>
                            ) : r.red ? (
                              <span className="text-xs">넣지 않아요</span>
                            ) : (
                              <Select value={choices[r.line] ?? ''} onChange={(e) => setChoices({ ...choices, [r.line]: e.target.value || undefined })} aria-label={`${r.text}의 품목`}>
                                <option value="">품목을 골라 주세요</option>
                                <option value="skip">넣지 않음(품목이 아님)</option>
                                {options.map((o) => (
                                  <option key={o.item.id} value={o.item.id}>
                                    {o.item.name}
                                    {o.item.vendor_name ? ` · ${o.item.vendor_name}` : ` · ${NO_VENDOR}`}
                                  </option>
                                ))}
                              </Select>
                            )}
                          </td>
                          <td className="tabular px-3 py-1.5">{r.now === null ? '' : `${qty(r.now)}${unitOf(r.item!.id)}`}</td>
                          <td className="tabular px-3 py-1.5">{r.qty === null ? '' : qty(r.qty)}</td>
                          <td className="tabular px-3 py-1.5 font-medium">{r.after === null ? '' : `${qty(r.after)}${unitOf(r.item!.id)}`}</td>
                          {rights.cost && <td className="tabular px-3 py-1.5">{r.cost === null ? '' : won(r.cost)}</td>}
                          <td className="tabular px-3 py-1.5 text-xs whitespace-nowrap">
                            {r.expiry ?? ''}
                            {r.lot ? ` · ${r.lot}` : ''}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <Note>단가는 부가세를 포함해 실제로 낸 금액으로 적어요. 넣은 입고는 [입고·출고 기록]에서 사유를 적고 취소할 수 있어요.</Note>
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

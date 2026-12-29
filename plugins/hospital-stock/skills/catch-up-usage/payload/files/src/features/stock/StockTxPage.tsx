// 재고·발주 > 입고·출고 기록: 달마다 재고 기록을 보고, 넣고, 취소한다.
// 기록은 고치지 않는다. 잘못 넣은 줄은 사유를 적어 취소하고 다시 넣는다(DB가 같은 규칙으로 막는다).
// 실사로 맞춘 줄은 여기서 취소하지 못한다. 진료 목록으로 뺀 줄(시술 사용)은 손으로 넣은 줄처럼 취소한다.
import { Download, FileUp, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Button, Card, Checkbox, Empty, ErrorNote, Field, Input, Loading, Modal, MonthNav, Note, PageHeader, Select, Toolbar, useToast } from '@/components/ui'
import { monthOf, monthRange } from '@/domain/dates'
import { KIND_HELP, type StockKind } from '@/domain/stock'
import { useMe } from '@/lib/auth'
import { monthKo, shortDate, won } from '@/lib/format'
import { downloadExcelSheets } from '@/lib/readTable'
import { useStockBoard, useStockTx, useStockTxCancel } from '@/lib/stock'
import type { StockTxRow } from '@/lib/stockTypes'
import { explain } from '@/lib/supabase'
import { KIND_TONE, NO_PATIENT_STOCK_NOTE, TxModal, qty, stamp } from './shared'
import { UsageImportModal } from './UsageImportModal'

const KINDS: StockKind[] = ['입고', '사용', '출고', '폐기', '반품', '실사조정', '시술 사용']

/** 입고 단가(단가를 보는 사람에게만 온다). 한 줄에 하나라서 묶음으로 와도 첫 값만 쓴다. */
const costOf = (t: StockTxRow): number | null => {
  const c = Array.isArray(t.cost) ? t.cost[0] : t.cost
  return c ? Number(c.unit_cost) : null
}

export default function StockTxPage() {
  const me = useMe()
  const board = useStockBoard()
  const { rights, today } = board
  const [month, setMonth] = useState(monthOf(today))
  const { from, to } = monthRange(month)
  const q = useStockTx(from, to)
  const [kind, setKind] = useState('')
  const [search, setSearch] = useState('')
  const [withCanceled, setWithCanceled] = useState(false)
  const [adding, setAdding] = useState(false)
  const [usage, setUsage] = useState(false)
  const [canceling, setCanceling] = useState<StockTxRow | null>(null)

  const itemOf = useMemo(() => new Map(board.rows.map((r) => [r.item.id, r.item])), [board.rows])
  const all = useMemo(() => q.data ?? [], [q.data])
  const key = search.trim().toLowerCase()
  const list = all.filter((t) => (withCanceled || t.status === '정상') && (!kind || t.kind === kind) && (!key || (itemOf.get(t.item_id)?.name ?? '').toLowerCase().includes(key)))
  const live = all.filter((t) => t.status === '정상')
  const canCancel = (t: StockTxRow) => rights.write && t.status === '정상' && t.source !== '실사' && (rights.manage || t.created_by === me.userId)

  async function download() {
    const header = ['날짜', '구분', '품목', '단위', '수량', '재고 변화', ...(rights.cost ? ['입고 단가'] : []), '제조번호', '유효기간', '쓴 부서', '메모', '생긴 곳', '넣은 사람', '상태', '취소 사유']
    const rows = list.map((t) => {
      const item = itemOf.get(t.item_id)
      return [t.tx_date, t.kind, item?.name ?? '', item?.unit ?? '', Number(t.qty), Number(t.delta), ...(rights.cost ? [costOf(t) ?? ''] : []), t.lot_no ?? '', t.expiry_date ?? '', t.dept ?? '', t.memo ?? '', t.source, t.created_name ?? '', t.status, t.cancel_reason ?? '']
    })
    await downloadExcelSheets(`재고기록_${month}.xlsx`, [{ name: `${month} 재고 기록`, header, rows }])
  }

  return (
    <>
      <PageHeader
        title="입고·출고 기록"
        sub="재고를 바꾼 모든 기록이에요. 진료 목록으로 뺀 재료와 실사로 맞춘 줄도 여기에 보여요."
        actions={
          <>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={list.length === 0}>
              엑셀로 내려받기
            </Button>
            {rights.write && (
              <Button icon={<FileUp className="h-4 w-4" />} onClick={() => setUsage(true)} disabled={!board.ready}>
                진료 목록으로 빼기
              </Button>
            )}
            {rights.write && (
              <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setAdding(true)} disabled={!board.ready}>
                입출고 넣기
              </Button>
            )}
          </>
        }
      />
      <ErrorNote error={q.error || board.error ? explain(q.error ?? board.error) : null} />
      <Toolbar>
        <MonthNav value={month} onChange={setMonth} max={monthOf(today)} />
        <Select value={kind} onChange={(e) => setKind(e.target.value)} className="w-36!">
          <option value="">모든 구분</option>
          {KINDS.map((k) => (
            <option key={k} value={k}>
              {k}
            </option>
          ))}
        </Select>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="품목명으로 찾기" className="w-48!" />
        <Checkbox checked={withCanceled} onChange={setWithCanceled} label="취소한 줄도 보기" />
        <span className="ml-auto text-sm text-slate-500">
          {monthKo(month)} · 입고 {live.filter((t) => t.kind === '입고').length}줄 · 그 밖 {live.filter((t) => t.kind !== '입고').length}줄
        </span>
      </Toolbar>
      {q.isLoading || board.isLoading ? (
        <Loading />
      ) : (
        <Card className="overflow-x-auto">
          {list.length === 0 ? (
            <Empty>{all.length === 0 ? '이 달에는 기록이 없어요.' : '조건에 맞는 기록이 없어요.'}</Empty>
          ) : (
            <table className="w-full min-w-[960px] text-sm">
              <thead>
                <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                  {['날짜', '구분', '품목', '수량', ...(rights.cost ? ['입고 단가'] : []), '제조번호 · 유효기간', '메모', '넣은 사람', ''].map((h, i) => (
                    <th key={i} className={`px-3 py-2.5 font-medium whitespace-nowrap ${h === '수량' || h === '입고 단가' ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {list.map((t) => {
                  const item = itemOf.get(t.item_id)
                  const off = t.status === '취소'
                  const cost = costOf(t)
                  return (
                    <tr key={t.id} className={off ? 'text-slate-400' : undefined}>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap">{shortDate(t.tx_date)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span title={KIND_HELP[t.kind]}>
                          <Badge tone={off ? 'neutral' : KIND_TONE[t.kind]}>{t.kind}</Badge>
                        </span>
                        {off && (
                          <Badge tone="red" className="ml-1">
                            취소
                          </Badge>
                        )}
                      </td>
                      <td className="min-w-[10rem] px-3 py-2.5">
                        <span className={off ? 'line-through' : 'font-medium text-slate-900'}>{item?.name ?? '알 수 없는 품목'}</span>
                        {item?.controlled && (
                          <Badge tone="violet" className="ml-1.5">
                            마약류·향정
                          </Badge>
                        )}
                      </td>
                      <td className={`tabular px-3 py-2.5 text-right font-semibold whitespace-nowrap ${off ? 'line-through' : Number(t.delta) > 0 ? 'text-emerald-700' : 'text-slate-900'}`}>
                        {Number(t.delta) > 0 ? '+' : ''}
                        {qty(Number(t.delta))}
                        <span className="ml-0.5 text-xs font-normal text-slate-500">{item?.unit}</span>
                      </td>
                      {rights.cost && <td className="tabular px-3 py-2.5 text-right whitespace-nowrap text-slate-600">{cost === null ? '' : won(cost)}</td>}
                      <td className="tabular px-3 py-2.5 text-xs whitespace-nowrap text-slate-600">{[t.lot_no, t.expiry_date].filter(Boolean).join(' · ')}</td>
                      <td className="max-w-[18rem] px-3 py-2.5 text-xs text-slate-600">
                        {[t.dept, t.memo].filter(Boolean).join(' · ')}

                        {t.source === '실사' && <span className="text-slate-500">{t.memo ? ' (실사 차이 사유)' : '실사로 맞춤'}</span>}
                        {off && (
                          <div className="text-red-600/80">
                            취소: {t.cancel_reason ?? ''} {t.canceled_name ? `· ${t.canceled_name}` : ''}
                          </div>
                        )}
                      </td>
                      <td className="tabular px-3 py-2.5 text-xs whitespace-nowrap text-slate-500">
                        {t.created_name}
                        <div>{stamp(t.created_at)}</div>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {canCancel(t) && (
                          <Button size="sm" onClick={() => setCanceling(t)}>
                            취소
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
      )}
      <Note className="mt-4">
        '시술 사용'은 시술별 재료 × 건수로 뺀 줄이에요. 양이 틀렸다면 그 줄을 취소하고 다시 넣어 주세요. '실사조정'은 재고 실사를 확정할 때 생기고 취소할 수 없어요. 실사를 확정한 날보다 앞 날짜의 기록은 그 품목에 넣거나 취소할 수 없어요.
      </Note>
      {adding && <TxModal rows={board.rows} today={today} onClose={() => setAdding(false)} />}
      {usage && <UsageImportModal onClose={() => setUsage(false)} />}
      {canceling && <CancelModal tx={canceling} name={itemOf.get(canceling.item_id)?.name ?? '품목'} unit={itemOf.get(canceling.item_id)?.unit ?? ''} onClose={() => setCanceling(null)} />}
    </>
  )
}

function CancelModal({ tx, name, unit, onClose }: { tx: StockTxRow; name: string; unit: string; onClose: () => void }) {
  const cancel = useStockTxCancel()
  const toast = useToast()
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)

  async function submit() {
    if (!reason.trim()) return setError('취소하는 사유를 적어 주세요.')
    setError(null)
    try {
      await cancel.mutateAsync({ id: tx.id, reason: reason.trim() })
      toast.ok('기록을 취소했어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open
      onClose={() => !cancel.isPending && onClose()}
      title="기록 취소"
      size="sm"
      footer={
        <>
          <Button onClick={onClose} disabled={cancel.isPending}>
            닫기
          </Button>
          <Button variant="danger" onClick={() => void submit()} loading={cancel.isPending}>
            이 기록 취소
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        {error && <Note tone="error">{error}</Note>}
        <p className="text-sm leading-relaxed text-slate-700">
          <b>{tx.tx_date}</b> {name} <b>{tx.kind}</b> {qty(Number(tx.qty))}
          {unit} 기록을 취소해요. 지우지 않고 '취소'로 남기고, 재고는 이 기록을 넣기 전으로 돌아가요.
        </p>
        <Field label="취소 사유" required help={NO_PATIENT_STOCK_NOTE}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="수량을 잘못 넣음" autoFocus />
        </Field>
      </div>
    </Modal>
  )
}

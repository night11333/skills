// 재고 화면들이 같이 쓰는 것: 수량 글자, 수량 입력칸, 품목 고르기, 상태·유효기간 배지, 입출고 넣기 창.
import { useCallback, useMemo, useRef, useState, type InputHTMLAttributes } from 'react'
import { Badge, Button, Field, Input, Modal, MoneyInput, Note, Select, Textarea, cn, useToast } from '@/components/ui'
import { CONTROLLED_NOTE, KIND_HELP, MANUAL_KINDS, round3, txProblem, type ExpiryLevel, type ManualKind, type RemainingLot, type StockKind, type StockStatus } from '@/domain/stock'
import { useSettings } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { useAddStockTx, type BoardRow } from '@/lib/stock'
import type { StockItemRow } from '@/lib/stockTypes'
import { explain } from '@/lib/supabase'

/** 기록한 때를 한국 시각 'MM/DD HH:MM'으로 */
export function stamp(iso: string | null | undefined): string {
  if (!iso) return ''
  const d = new Date(new Date(iso).getTime() + 9 * 3_600_000)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${p(d.getUTCMonth() + 1)}/${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`
}

/**
 * 창의 거절 문구. 문구를 띄울 때마다 화면을 그 자리로 올린다.
 * 긴 창을 아래로 내린 채 [저장]을 누르면 맨 위의 문구가 보이지 않아서(P-054, P-060) 둔 것이다.
 */
export function useErrorNote(className?: string) {
  const [error, set] = useState<string | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const setError = useCallback((message: string | null) => {
    set(message)
    if (message) requestAnimationFrame(() => ref.current?.scrollIntoView({ block: 'nearest' }))
  }, [])
  const errorNote = error ? (
    <div ref={ref} className={className}>
      <Note tone="error">{error}</Note>
    </div>
  ) : null
  return { error, setError, errorNote }
}

export const STOCK_VALUE_NOTE = '재고 금액은 관리용 어림 금액이에요. 수량에 가장 최근 입고 단가(부가세를 포함해 실제로 낸 금액)를 곱했어요. 결산과 세금 신고는 세무사 자료를 따라요.'
export const NO_PATIENT_STOCK_NOTE = '환자의 이름과 연락처는 적지 않아요.'
export const EXPIRY_NOTE = '유효기간별 수량은 어림이에요. 유효기간이 짧은 것부터 썼다고 보고 계산해요. 실제로 남은 것은 실사로 확인해 주세요.'

/** 수량 글자: 쉼표를 넣고 소수는 셋째 자리까지만 보여 준다 */
export const qty = (v: number | null | undefined) => (v === null || v === undefined ? '' : Number(v).toLocaleString('ko-KR', { maximumFractionDigits: 3 }))
export const qtyUnit = (v: number | null | undefined, unit: string) => (v === null || v === undefined ? '' : `${qty(v)}${unit}`)

/** 입력칸의 글자를 수량으로. 비었으면 null, 숫자가 아니면 NaN(저장 전 확인에서 걸린다) */
export function parseQty(s: string): number | null {
  const t = s.replace(/,/g, '').trim()
  if (!t) return null
  const n = Number(t)
  return Number.isFinite(n) ? n : Number.NaN
}

/** 소수를 넣을 수 있는 수량 입력칸. 값은 글자로 들고 저장할 때 parseQty로 바꾼다 */
export function QtyInput({ value, onChange, unit, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & { value: string; onChange: (v: string) => void; unit?: string }) {
  return (
    <div className={cn('relative', className)}>
      <Input {...rest} inputMode="decimal" value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.-]/g, ''))} className={cn('tabular text-right', unit ? 'pr-10' : undefined)} />
      {unit && <span className="pointer-events-none absolute top-1/2 right-2.5 max-w-8 -translate-y-1/2 truncate text-xs text-slate-400">{unit}</span>}
    </div>
  )
}

const STATUS_TONE: Record<StockStatus, 'red' | 'amber' | 'green' | 'sand'> = { 없음: 'red', 부족: 'amber', 주의: 'sand', 정상: 'green' }
export const StockStatusBadge = ({ status }: { status: StockStatus }) => <Badge tone={STATUS_TONE[status]}>{status === '없음' ? '재고 없음' : status}</Badge>

export function ExpiryBadge({ level, lot }: { level: ExpiryLevel; lot: RemainingLot | null }) {
  if (!level || !lot || lot.daysLeft === null) return null
  if (level === '지남') return <Badge tone="red">유효기간 지남</Badge>
  return <Badge tone={level === '임박' ? 'amber' : 'sand'}>{lot.daysLeft === 0 ? '오늘까지' : `${lot.daysLeft}일 남음`}</Badge>
}

export const KIND_TONE: Record<StockKind, 'green' | 'neutral' | 'blue' | 'red' | 'amber' | 'violet' | 'brand'> = {
  입고: 'green',
  출고: 'neutral',
  사용: 'blue',
  폐기: 'red',
  반품: 'amber',
  실사조정: 'violet',
  '시술 사용': 'brand',
}

/** 분류로 묶은 품목 고르기 */
export function ItemSelect({ items, value, onChange, placeholder = '품목 고르기', disabled, className }: { items: StockItemRow[]; value: string; onChange: (id: string) => void; placeholder?: string; disabled?: boolean; className?: string }) {
  const categories = useMemo(() => [...new Set(items.map((i) => i.category))], [items])
  return (
    <Select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={className}>
      <option value="">{placeholder}</option>
      {categories.map((c) => (
        <optgroup key={c} label={c}>
          {items
            .filter((i) => i.category === c)
            .map((i) => (
              <option key={i.id} value={i.id}>
                {i.name}
                {i.spec ? ` (${i.spec})` : ''}
              </option>
            ))}
        </optgroup>
      ))}
    </Select>
  )
}

/**
 * 입출고를 넣는 창. 재고 현황과 입고·출고 기록 화면이 같이 쓴다.
 * 단가, 제조번호, 유효기간은 입고에만 나오고 적지 않아도 된다.
 */
export function TxModal({ rows, today, initial, onClose }: { rows: BoardRow[]; today: string; initial?: { itemId?: string; kind?: ManualKind }; onClose: () => void }) {
  const toast = useToast()
  const add = useAddStockTx()
  const settings = useSettings()
  const [date, setDate] = useState(today)
  const [kind, setKind] = useState<ManualKind>(initial?.kind ?? '입고')
  const [itemId, setItemId] = useState(initial?.itemId ?? '')
  const [amount, setAmount] = useState('')
  const [cost, setCost] = useState<number | ''>('')
  const [lot, setLot] = useState('')
  const [expiry, setExpiry] = useState('')
  const [dept, setDept] = useState('')
  const [memo, setMemo] = useState('')
  const { setError, errorNote } = useErrorNote()

  const items = useMemo(() => rows.filter((r) => r.item.active || r.item.id === itemId).map((r) => r.item), [rows, itemId])
  const row = rows.find((r) => r.item.id === itemId) ?? null
  const n = parseQty(amount)
  const after = row && n !== null && Number.isFinite(n) ? round3(row.qty + (kind === '입고' ? n : -n)) : null
  const inbound = kind === '입고'

  async function submit(again: boolean) {
    const draft = {
      tx_date: date,
      item_id: itemId,
      kind,
      qty: n ?? 0,
      unit_cost: inbound && cost !== '' ? cost : null,
      lot_no: inbound ? lot.trim() : '',
      expiry_date: inbound ? expiry : '',
      dept: dept.trim(),
      memo: memo.trim(),
    }
    const problem = txProblem(draft, today)
    if (problem) return setError(problem)
    setError(null)
    try {
      await add.mutateAsync([draft])
      toast.ok(`기록을 넣었어요. ${row?.item.name ?? '품목'} ${kind} ${qtyUnit(draft.qty, row?.item.unit ?? '')}`)
      if (!again) return onClose()
      setAmount('')
      setCost('')
      setLot('')
      setExpiry('')
      setMemo('')
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open
      onClose={() => !add.isPending && onClose()}
      title="입출고 넣기"
      sub="잘못 넣은 줄은 고치지 않고 '입고·출고 기록'에서 취소한 뒤 다시 넣어요."
      footer={
        <>
          <Button onClick={onClose} disabled={add.isPending}>
            닫기
          </Button>
          <Button onClick={() => void submit(true)} disabled={add.isPending}>
            저장하고 계속 넣기
          </Button>
          <Button variant="primary" onClick={() => void submit(false)} loading={add.isPending}>
            저장
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {errorNote}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="날짜" required>
            <Input type="date" value={date} max={today} onChange={(e) => setDate(e.target.value)} />
          </Field>
          <Field label="구분" required help={KIND_HELP[kind]}>
            <Select value={kind} onChange={(e) => setKind(e.target.value as ManualKind)}>
              {MANUAL_KINDS.map((k) => (
                <option key={k} value={k}>
                  {k}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="품목" required className="sm:col-span-2" help={row ? `지금 장부 재고 ${qtyUnit(row.qty, row.item.unit)}${after !== null ? ` → 저장한 뒤 ${qtyUnit(after, row.item.unit)}` : ''}` : undefined}>
            <ItemSelect items={items} value={itemId} onChange={setItemId} />
          </Field>
          <Field label="수량" required help="소수 셋째 자리까지 넣을 수 있어요(0.5병).">
            <QtyInput value={amount} onChange={setAmount} unit={row?.item.unit} placeholder="0" />
          </Field>
          {inbound ? (
            <Field label="단가(1개)" help="부가세를 포함해 실제로 낸 금액이에요. 덤으로 받았으면 0원으로 적어요. 저장한 뒤에는 총괄실장 이상만 봐요.">
              <MoneyInput value={cost} onChange={(v) => setCost(v === '' ? '' : Math.max(0, v))} />
            </Field>
          ) : (
            <Field label="쓴 부서" help="비워도 돼요.">
              <Select value={dept} onChange={(e) => setDept(e.target.value)}>
                <option value="">고르지 않음</option>
                {(settings.data?.departments ?? []).map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          {inbound && (
            <>
              <Field label="제조번호" help="비워도 돼요.">
                <Input value={lot} onChange={(e) => setLot(e.target.value)} maxLength={40} />
              </Field>
              <Field label="유효기간" help="비워도 돼요. 적어 두면 가까워질 때 알려 줘요.">
                <Input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} />
              </Field>
            </>
          )}
          <Field label="메모" className="sm:col-span-2" help={NO_PATIENT_STOCK_NOTE}>
            <Textarea rows={2} value={memo} onChange={(e) => setMemo(e.target.value)} />
          </Field>
        </div>
        {after !== null && after < 0 && <Note tone="warn">저장하면 장부 재고가 0보다 작아져요({qtyUnit(after, row?.item.unit ?? '')}). 빠뜨린 입고가 없는지 확인해 주세요. 저장은 할 수 있어요.</Note>}
        {inbound && expiry && expiry < today && <Note tone="warn">유효기간이 {dateKo(expiry, true)}로 이미 지난 날짜예요. 날짜를 확인해 주세요.</Note>}
        {row?.item.controlled && (
          <Note tone="warn">
            마약류·향정으로 표시한 품목이에요. {CONTROLLED_NOTE}
            {kind === '폐기' && ' 유효기간이 지났거나 못 쓰게 된 마약류는 관할 허가관청에 폐기를 신청한 뒤에 버려요.'}
          </Note>
        )}
      </div>
    </Modal>
  )
}

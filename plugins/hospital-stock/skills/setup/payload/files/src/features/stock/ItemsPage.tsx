// 재고·발주 > 품목 관리: 재고로 세는 품목을 넣고 고친다(실장·팀장 이상).
// 품목은 지우지 않고 '쓰지 않음'으로 돌린다. 기준 단가와 마약류·향정 표시는 총괄실장 이상만 고친다(DB가 같은 규칙으로 막는다).
// 재고 대장 엑셀이 있으면 [엑셀로 한꺼번에 넣기]로 품목과 지금 있는 수량을 한 번에 넣는다(ItemImportModal).
import { Download, FileUp, Plus } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Badge, Button, Card, Checkbox, Empty, ErrorNote, Field, Input, Loading, Modal, MoneyInput, Note, PageHeader, Select, Textarea, Toolbar, useToast } from '@/components/ui'
import { CONTROLLED_NOTE, aliasProblem, itemProblem, suggestMin, type ItemDraft } from '@/domain/stock'
import { won } from '@/lib/format'
import { downloadExcelSheets } from '@/lib/readTable'
import { useStockBoard, useStockCosts, useStockItemSave, type BoardRow } from '@/lib/stock'
import type { StockItemRow } from '@/lib/stockTypes'
import { explain } from '@/lib/supabase'
import { ItemImportModal } from './ItemImportModal'
import { QtyInput, parseQty, qty, stamp, useErrorNote } from './shared'

export default function ItemsPage() {
  const board = useStockBoard()
  const { rights, today } = board
  const costs = useStockCosts(rights.cost)
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [withInactive, setWithInactive] = useState(false)
  const [editing, setEditing] = useState<BoardRow | 'new' | null>(null)
  const [importing, setImporting] = useState(false)

  const baseCost = useMemo(() => new Map((costs.data ?? []).map((c) => [c.item_id, Number(c.base_cost)])), [costs.data])
  const key = search.trim().toLowerCase()
  const list = board.rows.filter((r) => (withInactive || r.item.active) && (!category || r.item.category === category) && (!key || `${r.item.name} ${r.item.aliases.join(' ')} ${r.item.code ?? ''} ${r.item.vendor_name ?? ''}`.toLowerCase().includes(key)))
  const categories = rights.rules.categories
  const names = useMemo(() => board.rows.map((r) => r.item.name), [board.rows])

  async function download() {
    const header = ['분류', '품목명', '다른 이름', '코드', '규격', '단위', '최소 재고', '적정 재고', '발주 단위', '거래처', '거래처 연락처', '보관 위치', '마약류·향정', '쓰는 품목', '메모', ...(rights.cost ? ['기준 단가'] : [])]
    const rows = list.map(({ item: i }) => [
      i.category,
      i.name,
      i.aliases.join(', '),
      i.code ?? '',
      i.spec ?? '',
      i.unit,
      i.min_qty ?? '',
      i.target_qty ?? '',
      i.order_unit ?? '',
      i.vendor_name ?? '',
      i.vendor_contact ?? '',
      i.location ?? '',
      i.controlled ? '예' : '',
      i.active ? '예' : '아니오',
      i.memo ?? '',
      ...(rights.cost ? [baseCost.get(i.id) || ''] : []),
    ])
    await downloadExcelSheets(`품목_${today}.xlsx`, [{ name: '품목', header, rows }])
  }

  return (
    <>
      <PageHeader
        title="품목 관리"
        sub="재고로 세는 품목이에요. 품목은 지우지 않고 '쓰지 않음'으로 돌려요."
        actions={
          <>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={list.length === 0}>
              엑셀로 내려받기
            </Button>
            {rights.manage && (
              <>
                <Button icon={<FileUp className="h-4 w-4" />} onClick={() => setImporting(true)} disabled={!board.ready}>
                  엑셀로 한꺼번에 넣기
                </Button>
                <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')} disabled={!board.ready}>
                  품목 넣기
                </Button>
              </>
            )}
          </>
        }
      />
      <ErrorNote error={board.error ? explain(board.error) : null} />
      <Toolbar>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="품목명, 코드, 거래처로 찾기" className="w-56!" />
        <Select value={category} onChange={(e) => setCategory(e.target.value)} className="w-36!">
          <option value="">모든 분류</option>
          {[...new Set([...categories, ...board.rows.map((r) => r.item.category)])].map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </Select>
        <Checkbox checked={withInactive} onChange={setWithInactive} label="쓰지 않는 품목도 보기" />
        <span className="ml-auto text-sm text-slate-500">{list.length}개</span>
      </Toolbar>
      {board.isLoading ? (
        <Loading />
      ) : (
        <Card className="overflow-x-auto">
          {list.length === 0 ? (
            <Empty>{board.rows.length === 0 ? "품목이 없어요. '품목 넣기'나 '엑셀로 한꺼번에 넣기'로 품목을 넣어 주세요." : '조건에 맞는 품목이 없어요.'}</Empty>
          ) : (
            <table className="w-full min-w-[1000px] text-sm">
              <thead>
                <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                  {['분류', '품목명', '단위', '최소 재고', '적정 재고', '발주 단위', '거래처', '보관 위치', ...(rights.cost ? ['기준 단가'] : []), '고친 때', ''].map((h, i) => (
                    <th key={i} className={`px-3 py-2.5 font-medium whitespace-nowrap ${['최소 재고', '적정 재고', '발주 단위', '기준 단가'].includes(h) ? 'text-right' : ''}`}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {list.map((r) => {
                  const i = r.item
                  return (
                    <tr key={i.id} className={i.active ? undefined : 'text-slate-400'}>
                      <td className="px-3 py-2.5 whitespace-nowrap">{i.category}</td>
                      <td className="min-w-[11rem] px-3 py-2.5">
                        <span className={i.active ? 'font-medium text-slate-900' : 'font-medium'}>{i.name}</span>
                        {i.spec && <span className="ml-1 text-xs text-slate-500">{i.spec}</span>}
                        <span className="ml-1.5 inline-flex flex-wrap gap-1 align-middle">
                          {i.controlled && <Badge tone="violet">마약류·향정</Badge>}
                          {!i.active && <Badge>쓰지 않음</Badge>}
                        </span>
                        {i.aliases.length > 0 && <div className="text-xs text-slate-500">다른 이름: {i.aliases.join(', ')}</div>}
                        {i.code && <div className="text-xs text-slate-400">{i.code}</div>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{i.unit}</td>
                      <td className="tabular px-3 py-2.5 text-right whitespace-nowrap">{i.min_qty === null ? <span className="text-amber-700">없음</span> : qty(i.min_qty)}</td>
                      <td className="tabular px-3 py-2.5 text-right whitespace-nowrap">{qty(i.target_qty)}</td>
                      <td className="tabular px-3 py-2.5 text-right whitespace-nowrap">{qty(i.order_unit)}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{i.vendor_name}</td>
                      <td className="px-3 py-2.5 text-xs whitespace-nowrap text-slate-500">{i.location}</td>
                      {rights.cost && <td className="tabular px-3 py-2.5 text-right whitespace-nowrap">{baseCost.get(i.id) ? won(baseCost.get(i.id)!) : ''}</td>}

                      <td className="tabular px-3 py-2.5 text-xs whitespace-nowrap text-slate-500">
                        {stamp(i.updated_at)} {i.updated_name}
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {rights.manage && (
                          <Button size="sm" onClick={() => setEditing(r)}>
                            고치기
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
        최소 재고는 '이 수량 이하이면 발주를 알려요'의 기준이에요. 비워 두면 최근 90일 사용량으로 어림한 값으로 알려요. 다른 이름은 거래명세서처럼 다른 곳에 다르게 적힌 이름이에요. 이름을 맞출 때 품목명과 함께 봐요. 분류 목록은 병원 설정의 '재고' 탭에서 고쳐요.{rights.cost ? ' 기준 단가는 입고 단가를 적은 적이 없는 품목의 재고 금액을 어림하는 데 써요.' : ''}
      </Note>
      {importing && <ItemImportModal rows={board.rows} categories={categories} today={today} onClose={() => setImporting(false)} />}
      {editing && (
        <EditModal
          row={editing === 'new' ? null : editing}
          categories={categories}
          names={names}
          baseCost={editing === 'new' ? null : (baseCost.get(editing.item.id) ?? 0)}
          canCost={rights.cost}
          canAdmin={rights.admin}
          others={board.rows.map((r) => r.item)}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  )
}

/** 화면의 초안. 수량 칸은 소수를 넣을 수 있게 글자로 든다. */
interface Draft {
  name: string
  category: string
  code: string
  spec: string
  unit: string
  min_qty: string
  target_qty: string
  order_unit: string
  vendor_name: string
  vendor_contact: string
  location: string
  controlled: boolean
  active: boolean
  memo: string
  /** 다른 이름. 한 줄에 하나 */
  aliases: string
  base_cost: number | ''
}

const str = (v: number | null) => (v === null ? '' : String(Number(v)))

function toDraft(i: StockItemRow | null, categories: string[], baseCost: number | null): Draft {
  return {
    name: i?.name ?? '',
    category: i?.category ?? categories[0] ?? '기타',
    code: i?.code ?? '',
    spec: i?.spec ?? '',
    unit: i?.unit ?? '개',
    min_qty: str(i?.min_qty ?? null),
    target_qty: str(i?.target_qty ?? null),
    order_unit: str(i?.order_unit ?? null),
    vendor_name: i?.vendor_name ?? '',
    vendor_contact: i?.vendor_contact ?? '',
    location: i?.location ?? '',
    controlled: i?.controlled ?? false,
    active: i?.active ?? true,
    memo: i?.memo ?? '',
    aliases: (i?.aliases ?? []).join('\n'),
    base_cost: baseCost ? baseCost : '',
  }
}

function EditModal({
  row,
  categories,
  names,
  baseCost,
  canCost,
  canAdmin,
  others,
  onClose,
}: {
  row: BoardRow | null
  categories: string[]
  names: string[]
  baseCost: number | null
  canCost: boolean
  canAdmin: boolean
  others: StockItemRow[]
  onClose: () => void
}) {
  const item = row?.item ?? null
  const isNew = !item
  const save = useStockItemSave()
  // 거래처 칸에는 다른 품목에 적은 거래처 이름을 고를 수 있게 보여 준다.
  const vendorNames = useMemo(() => [...new Set(others.map((o) => o.vendor_name).filter((v): v is string => Boolean(v)))].sort((a, b) => a.localeCompare(b, 'ko')), [others])
  const toast = useToast()
  const [d, setD] = useState<Draft>(() => toDraft(item, categories, baseCost))
  const { setError, errorNote } = useErrorNote()
  const set = <K extends keyof Draft>(key: K, value: Draft[K]) => setD((prev) => ({ ...prev, [key]: value }))
  const options = [...new Set([...categories, d.category])].filter(Boolean)
  const suggested = row ? suggestMin(row.use90) : null
  // 새 품목의 기준 단가는 넣는 사람이 적는다. 고칠 때는 총괄실장 이상만 고친다.
  const costEditable = isNew || canCost

  async function submit() {
    const nums = { min_qty: parseQty(d.min_qty), target_qty: parseQty(d.target_qty), order_unit: parseQty(d.order_unit) }
    if (Object.values(nums).some((n) => n !== null && !Number.isFinite(n))) return setError('수량 칸은 숫자로 넣어 주세요.')
    const draft: ItemDraft = {
      name: d.name.trim(),
      category: d.category,
      code: d.code.trim(),
      spec: d.spec.trim(),
      unit: d.unit.trim(),
      ...nums,
      vendor_name: d.vendor_name.trim(),
      vendor_contact: d.vendor_contact.trim(),
      location: d.location.trim(),
      controlled: d.controlled,
      active: d.active,
      memo: d.memo.trim(),
      aliases: [...new Set(d.aliases.split(/[\n,]/).map((a) => a.trim()).filter(Boolean))],
      base_cost: costEditable ? (d.base_cost === '' ? 0 : d.base_cost) : null,
    }
    const problem =
      itemProblem(draft, categories, item?.category) ??
      (names.some((n) => n === draft.name && n !== item?.name) ? '같은 이름의 품목이 이미 있어요.' : null) ??
      draft.aliases.map((a) => aliasProblem(a, item?.id ?? '', others)).find(Boolean) ??
      null
    if (problem) return setError(problem)
    setError(null)
    try {
      await save.mutateAsync({ id: item?.id ?? null, data: draft, sendCost: costEditable })
      toast.ok(isNew ? '품목을 넣었어요.' : '품목을 고쳤어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title={isNew ? '품목 넣기' : '품목 고치기'}
      sub={isNew ? undefined : `지금 장부 재고 ${qty(row!.qty)}${item!.unit}`}
      size="lg"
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
      <div className="space-y-4">
        {errorNote}
        <div className="grid gap-3 sm:grid-cols-6">
          <Field label="품목명" required className="sm:col-span-4">
            <Input value={d.name} onChange={(e) => set('name', e.target.value)} maxLength={80} autoFocus={isNew} />
          </Field>
          <Field label="분류" required className="sm:col-span-2">
            <Select value={d.category} onChange={(e) => set('category', e.target.value)}>
              {options.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="규격" className="sm:col-span-2" help="예: 100단위, 1cc">
            <Input value={d.spec} onChange={(e) => set('spec', e.target.value)} maxLength={60} />
          </Field>
          <Field label="단위" required className="sm:col-span-2" help="재고를 세는 단위예요(병, 개, 박스).">
            <Input value={d.unit} onChange={(e) => set('unit', e.target.value)} maxLength={10} />
          </Field>
          <Field label="코드" className="sm:col-span-2" help="비워도 돼요.">
            <Input value={d.code} onChange={(e) => set('code', e.target.value)} maxLength={40} />
          </Field>
          <Field label="최소 재고" className="sm:col-span-2" help={suggested !== null ? `최근 사용량으로 본 제안은 ${qty(suggested)}예요.` : '이 수량 이하이면 발주를 알려요.'}>
            <QtyInput value={d.min_qty} onChange={(v) => set('min_qty', v)} unit={d.unit} />
          </Field>
          <Field label="적정 재고" className="sm:col-span-2" help="발주할 때 이 수량까지 채워요.">
            <QtyInput value={d.target_qty} onChange={(v) => set('target_qty', v)} unit={d.unit} />
          </Field>
          <Field label="발주 단위" className="sm:col-span-2" help="한 번에 주문하는 묶음이에요. 비우면 1이에요.">
            <QtyInput value={d.order_unit} onChange={(v) => set('order_unit', v)} unit={d.unit} />
          </Field>
          <Field label="거래처" className="sm:col-span-2" help="다른 품목에 적은 거래처를 고르거나 새 이름을 적어요.">
            <Input value={d.vendor_name} onChange={(e) => set('vendor_name', e.target.value)} maxLength={60} list="stock-item-vendors" />
            <datalist id="stock-item-vendors">
              {vendorNames.map((v) => (
                <option key={v} value={v} />
              ))}
            </datalist>
          </Field>
          <Field label="거래처 연락처" className="sm:col-span-2">
            <Input value={d.vendor_contact} onChange={(e) => set('vendor_contact', e.target.value)} maxLength={60} />
          </Field>
          <Field label="보관 위치" className="sm:col-span-2" help="예: 시술실 냉장고">
            <Input value={d.location} onChange={(e) => set('location', e.target.value)} maxLength={60} />
          </Field>
          {costEditable && (
            <Field label="기준 단가(1개)" className="sm:col-span-3" help={`부가세를 포함해 실제로 낸 금액이에요. 입고 단가를 적으면 그 값을 먼저 써요.${isNew && !canCost ? ' 저장한 뒤에는 총괄실장 이상만 보고 고쳐요.' : ''}`}>
              <MoneyInput value={d.base_cost} onChange={(v) => set('base_cost', v === '' ? '' : Math.max(0, v))} />
            </Field>
          )}
        </div>

        <Field label="다른 이름" help="거래명세서나 진료 목록에 다르게 적힌 이름이에요. 한 줄에 하나씩 적어요. 띄어쓰기와 대소문자는 가리지 않고 맞춰요.">
          <Textarea rows={2} value={d.aliases} onChange={(e) => set('aliases', e.target.value)} placeholder="예: 보툴리눔톡신 100단위" />
        </Field>

        <div className="space-y-3 rounded-xl border border-sand-200 p-4">
          <div className="flex flex-col items-start gap-1">
            <Checkbox checked={d.controlled} onChange={(v) => set('controlled', v)} label="마약류·향정신성의약품이에요" disabled={!canAdmin} />
            <p className="pl-6 text-xs leading-relaxed text-slate-500">
              {canAdmin ? '켜면 품목에 표시가 붙고, 실사에서 차이가 나면 총괄실장 이상이 다시 세어 확인해야 확정할 수 있어요.' : '이 표시는 총괄실장 이상만 바꿔요.'}
            </p>
          </div>
          {d.controlled && <Note tone="warn">{CONTROLLED_NOTE}</Note>}
          {!isNew && (
            <div className="flex flex-col items-start gap-1">
              <Checkbox checked={d.active} onChange={(v) => set('active', v)} label="쓰는 품목이에요" />
              <p className="pl-6 text-xs leading-relaxed text-slate-500">끄면 재고 현황과 입출고 넣기에서 빠져요. 지난 기록은 그대로 남아요.</p>
            </div>
          )}
          {!isNew && !d.active && row!.qty !== 0 && <Note tone="warn">장부 재고가 {qty(row!.qty)}{item!.unit} 남아 있어요. 남은 것을 폐기나 반품으로 적은 뒤에 끄면 장부가 맞아요.</Note>}
        </div>

        <Field label="메모" help="환자의 이름과 연락처는 적지 않아요.">
          <Textarea rows={2} value={d.memo} onChange={(e) => set('memo', e.target.value)} />
        </Field>
      </div>
    </Modal>
  )
}

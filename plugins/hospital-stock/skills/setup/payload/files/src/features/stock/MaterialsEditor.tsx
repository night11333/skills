// 시술별 재료 줄을 고치는 칸. [시술별 재료] 화면의 시술 고치기 창이 쓴다.
// 값은 글자로 들고(소수를 넣는 동안 0.이 지워지지 않게) 저장할 때 toMaterialLines로 숫자로 바꾼다.
import { Plus, X } from 'lucide-react'
import { Button } from '@/components/ui'
import { round3, usageProblem, type MaterialLine } from '@/domain/stock'
import type { StockItemRow } from '@/lib/stockTypes'
import { ItemSelect, QtyInput, parseQty } from './shared'

export interface MaterialDraft {
  item_id: string
  qty: string
}

export const toMaterialDrafts = (lines: { item_id: string; qty: number }[]): MaterialDraft[] => lines.map((l) => ({ item_id: l.item_id, qty: String(round3(Number(l.qty))) }))

/**
 * 화면의 줄을 저장할 줄로 바꾼다. 품목을 고르지 않은 빈 줄은 뺀다.
 * 문제가 있으면 안내 글을 돌려준다.
 */
export function toMaterialLines(drafts: MaterialDraft[]): MaterialLine[] | string {
  const lines: MaterialLine[] = []
  for (const d of drafts) {
    if (!d.item_id && !d.qty.trim()) continue
    if (!d.item_id) return '재료 줄에 품목을 골라 주세요.'
    const n = parseQty(d.qty)
    lines.push({ item_id: d.item_id, qty: n === null ? 0 : n })
  }
  return usageProblem(lines) ?? lines
}

export const sameMaterials = (a: MaterialLine[], b: MaterialLine[]) => {
  const key = (ls: MaterialLine[]) =>
    ls
      .map((l) => `${l.item_id}:${round3(Number(l.qty))}`)
      .sort()
      .join('|')
  return key(a) === key(b)
}

export function MaterialsEditor({ value, onChange, items, disabled, addLabel = '재료 더하기', empty }: { value: MaterialDraft[]; onChange: (next: MaterialDraft[]) => void; items: StockItemRow[]; disabled?: boolean; addLabel?: string; empty?: string }) {
  const unitOf = (id: string) => items.find((i) => i.id === id)?.unit
  // 이미 고른 품목과 쓰지 않는 품목은 다른 줄의 목록에서 뺀다.
  const choices = (current: string) => items.filter((i) => i.id === current || (i.active && !value.some((v) => v.item_id === i.id)))
  const set = (index: number, patch: Partial<MaterialDraft>) => onChange(value.map((v, i) => (i === index ? { ...v, ...patch } : v)))

  return (
    <div className="space-y-2">
      {value.length === 0 && empty && <p className="text-sm text-slate-500">{empty}</p>}
      {value.map((v, i) => (
        <div key={i} className="flex items-center gap-2">
          <ItemSelect className="min-w-0 flex-1" items={choices(v.item_id)} value={v.item_id} onChange={(id) => set(i, { item_id: id })} disabled={disabled} />
          <QtyInput className="w-28 shrink-0" value={v.qty} onChange={(q) => set(i, { qty: q })} unit={unitOf(v.item_id)} disabled={disabled} placeholder="0" aria-label="수량" />
          {!disabled && (
            <Button size="icon" variant="ghost" onClick={() => onChange(value.filter((_, j) => j !== i))} aria-label="이 줄 빼기">
              <X className="h-4 w-4" />
            </Button>
          )}
        </div>
      ))}
      {!disabled && (
        <Button size="sm" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => onChange([...value, { item_id: '', qty: '' }])}>
          {addLabel}
        </Button>
      )}
    </div>
  )
}

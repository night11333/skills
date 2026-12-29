// 재고·발주 > 시술별 재료: 시술 1건에 쓰는 재료와 수량을 적어 둔다(실장·팀장 이상).
// 진료 목록으로 재료를 뺄 때 이 표를 쓴다. 매출의 시술·가격표와는 따로 둔 목록이라 매출 기능이 없어도 쓴다.
// 시술은 지우지 않고 '쓰지 않음'으로 돌린다. 재료를 고쳐도 이미 뺀 재고 기록은 바뀌지 않는다.
import { Download, FileUp, Plus } from 'lucide-react'
import { useCallback, useMemo, useState } from 'react'
import { Badge, Button, Card, Checkbox, Empty, ErrorNote, Field, Input, Loading, Modal, Note, PageHeader, Toolbar, useToast } from '@/components/ui'
import { treatmentProblem } from '@/domain/stock'
import { MATERIAL_FIELDS, checkMaterialRows, groupTreatments, type ColumnMap, type ImportCheck, type MaterialImportLine } from '@/domain/stockImport'
import { downloadExcelSheets } from '@/lib/readTable'
import { useImportTreatments, useSaveTreatment, useStockBoard, useTreatmentMaterials, type TreatmentWithMaterials } from '@/lib/stock'
import type { StockItemRow } from '@/lib/stockTypes'
import { explain } from '@/lib/supabase'
import { MaterialsEditor, toMaterialDrafts, toMaterialLines, type MaterialDraft } from './MaterialsEditor'
import { TableImportModal } from './TableImportModal'
import { qty, stamp, useErrorNote } from './shared'

export default function MaterialsPage() {
  const board = useStockBoard()
  const { rights, today } = board
  const treatments = useTreatmentMaterials(rights.view)
  const [search, setSearch] = useState('')
  const [withInactive, setWithInactive] = useState(false)
  const [editing, setEditing] = useState<TreatmentWithMaterials | 'new' | null>(null)
  const [importing, setImporting] = useState(false)

  const items = useMemo(() => board.rows.map((r) => r.item), [board.rows])
  const itemOf = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const all = treatments.data ?? []
  const key = search.trim().toLowerCase()
  const list = all.filter((t) => (withInactive || t.active) && (!key || t.name.toLowerCase().includes(key) || t.lines.some((l) => (itemOf.get(l.item_id)?.name ?? '').toLowerCase().includes(key))))

  async function download() {
    const header = ['시술명', '품목명', '1건당 수량', '단위', '쓰는 시술']
    const rows = list.flatMap((t) => t.lines.map((l) => [t.name, itemOf.get(l.item_id)?.name ?? '', l.qty, itemOf.get(l.item_id)?.unit ?? '', t.active ? '예' : '아니오']))
    await downloadExcelSheets(`시술별재료_${today}.xlsx`, [{ name: '시술별 재료', header, rows }])
  }

  return (
    <>
      <PageHeader
        title="시술별 재료"
        sub="시술 1건에 쓰는 재료와 수량이에요. 진료 목록으로 재료를 뺄 때 이 표로 계산해요."
        actions={
          <>
            <Button icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={list.length === 0}>
              엑셀로 내려받기
            </Button>
            {rights.manage && (
              <>
                <Button icon={<FileUp className="h-4 w-4" />} onClick={() => setImporting(true)} disabled={!board.ready || !treatments.data}>
                  엑셀로 넣기
                </Button>
                <Button variant="primary" icon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')} disabled={!board.ready || !treatments.data}>
                  시술 더하기
                </Button>
              </>
            )}
          </>
        }
      />
      <ErrorNote error={board.error || treatments.error ? explain(board.error ?? treatments.error) : null} />
      <Toolbar>
        <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="시술명, 품목명으로 찾기" className="w-56!" />
        <Checkbox checked={withInactive} onChange={setWithInactive} label="쓰지 않는 시술도 보기" />
        <span className="ml-auto text-sm text-slate-500">{list.length}개</span>
      </Toolbar>
      {board.isLoading || treatments.isLoading ? (
        <Loading />
      ) : (
        <Card className="overflow-x-auto">
          {list.length === 0 ? (
            <Empty>{all.length === 0 ? (rights.manage ? "시술이 없어요. '엑셀로 넣기'나 '시술 더하기'로 넣어 주세요." : '시술이 없어요.') : '조건에 맞는 시술이 없어요.'}</Empty>
          ) : (
            <table className="w-full min-w-[720px] text-sm">
              <thead>
                <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                  {['시술명', '재료와 1건당 수량', '고친 때', ''].map((h, i) => (
                    <th key={i} className="px-3 py-2.5 font-medium whitespace-nowrap">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {list.map((t) => (
                  <tr key={t.id} className={t.active ? undefined : 'text-slate-400'}>
                    <td className="min-w-[10rem] px-3 py-2.5 font-medium whitespace-nowrap text-slate-900">
                      {t.name}
                      {!t.active && <Badge className="ml-1.5">쓰지 않음</Badge>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700">
                      {t.lines.length === 0 ? (
                        <span className="text-amber-700">재료가 없어요</span>
                      ) : (
                        t.lines.map((l) => `${itemOf.get(l.item_id)?.name ?? '알 수 없는 품목'} ${qty(l.qty)}${itemOf.get(l.item_id)?.unit ?? ''}`).join(', ')
                      )}
                    </td>
                    <td className="tabular px-3 py-2.5 text-xs whitespace-nowrap text-slate-500">
                      {stamp(t.updated_at)} {t.updated_name}
                    </td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {rights.manage && (
                        <Button size="sm" onClick={() => setEditing(t)}>
                          고치기
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </Card>
      )}
      <Note className="mt-4">상담처럼 재료를 쓰지 않는 진료는 넣지 않아요. 시술 이름은 진료 목록에 적히는 이름과 같게 적어요. 띄어쓰기와 대소문자는 가리지 않아요.</Note>
      {editing && <EditModal treatment={editing === 'new' ? null : editing} others={all.filter((t) => editing === 'new' || t.id !== editing.id).map((t) => t.name)} items={items} onClose={() => setEditing(null)} />}
      {importing && <MaterialsImportModal items={items} treatments={all.map((t) => t.name)} onClose={() => setImporting(false)} />}
    </>
  )
}

function EditModal({ treatment, others, items, onClose }: { treatment: TreatmentWithMaterials | null; others: string[]; items: StockItemRow[]; onClose: () => void }) {
  const save = useSaveTreatment()
  const toast = useToast()
  const [name, setName] = useState(treatment?.name ?? '')
  const [active, setActive] = useState(treatment?.active ?? true)
  const [lines, setLines] = useState<MaterialDraft[]>(() => (treatment ? toMaterialDrafts(treatment.lines) : [{ item_id: '', qty: '' }]))
  const { setError, errorNote } = useErrorNote()

  async function submit() {
    const problem = treatmentProblem(name, others)
    if (problem) return setError(problem)
    const parsed = toMaterialLines(lines)
    if (typeof parsed === 'string') return setError(parsed)
    setError(null)
    try {
      await save.mutateAsync({ id: treatment?.id ?? null, name: name.trim(), active, lines: parsed })
      toast.ok(treatment ? '시술을 고쳤어요.' : '시술을 더했어요.')
      onClose()
    } catch (e) {
      setError(explain(e))
    }
  }

  return (
    <Modal
      open
      onClose={() => !save.isPending && onClose()}
      title={treatment ? '시술 고치기' : '시술 더하기'}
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
        <Field label="시술명" required help="진료 목록에 적히는 이름과 같게 적어요.">
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoFocus={!treatment} />
        </Field>
        <Field label="1건에 쓰는 재료">
          <MaterialsEditor value={lines} onChange={setLines} items={items} empty="재료가 없어요. 재료를 더해 주세요." />
        </Field>
        {treatment && <Checkbox checked={active} onChange={setActive} label="쓰는 시술이에요(끄면 진료 목록으로 뺄 때 쓰지 않아요)" />}
        <Note>재료를 고쳐도 이미 뺀 재고 기록은 그대로예요. 다음에 뺄 때부터 고친 표를 써요.</Note>
      </div>
    </Modal>
  )
}

function MaterialsImportModal({ items, treatments, onClose }: { items: StockItemRow[]; treatments: string[]; onClose: () => void }) {
  const run = useImportTreatments()
  const check = useCallback((t: string[][], h: number, map: ColumnMap) => checkMaterialRows(t, h, map, { items, treatments }), [items, treatments])

  async function onImport(c: ImportCheck<MaterialImportLine>) {
    const groups = groupTreatments(
      c.lines.map((l) => l.row),
      treatments,
    )
    const n = await run.mutateAsync(groups)
    return `시술 ${n}개의 재료를 넣었어요(재료 줄 ${groups.reduce((s, g) => s + g.lines.length, 0)}개).`
  }

  return (
    <TableImportModal
      title="시술별 재료 엑셀로 넣기"
      sub="시술명, 품목명, 1건당 수량 열이 있는 엑셀(.xlsx)이나 CSV를 올려요. 파일에 있는 시술은 재료를 파일 내용으로 바꿔요."
      fields={MATERIAL_FIELDS}
      templateName="시술별 재료"
      check={check}
      onImport={onImport}
      onClose={onClose}
    />
  )
}

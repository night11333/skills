// 품목 관리 > 엑셀로 한꺼번에 넣기: 재고 대장 파일로 품목과 지금 있는 수량을 한 번에 넣는다(실장·팀장 이상).
// '지금 있는 수량'은 오늘 날짜의 입고 한 줄로 들어간다(메모 '처음 재고'). 유효기간도 그 입고에 적는다.
import { useCallback, useMemo } from 'react'
import { ITEM_FIELDS, checkItemRows, type ColumnMap, type ImportCheck, type ItemImportRow } from '@/domain/stockImport'
import { useImportItems, type BoardRow } from '@/lib/stock'
import { TableImportModal } from './TableImportModal'

export function ItemImportModal({ rows, categories, today, onClose }: { rows: BoardRow[]; categories: string[]; today: string; onClose: () => void }) {
  const run = useImportItems()
  const items = useMemo(() => rows.map((r) => ({ name: r.item.name, aliases: r.item.aliases })), [rows])
  const check = useCallback((t: string[][], h: number, map: ColumnMap) => checkItemRows(t, h, map, { today, items, categories }), [items, today, categories])

  async function onImport(c: ImportCheck<ItemImportRow>) {
    const n = await run.mutateAsync(c.lines.map((l) => ({ ...l.row })))
    const stocked = c.lines.filter((l) => l.row.now_qty).length
    return `품목 ${n}개를 넣었어요. 그 가운데 ${stocked}개는 지금 있는 수량을 오늘 날짜의 입고로 넣었어요. [재고 현황]에서 확인해 주세요.`
  }

  return (
    <TableImportModal
      title="품목 엑셀로 한꺼번에 넣기"
      sub="재고 대장 엑셀(.xlsx)이나 CSV를 올려요. 파일은 이 브라우저에서만 읽어요."
      fields={ITEM_FIELDS}
      templateName="품목 목록"
      check={check}
      onImport={onImport}
      onClose={onClose}
    />
  )
}

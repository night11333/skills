// 재고관리 스킬의 정답표: 실습 파일(12h-07-items.xlsx, 12h-08-materials.xlsx)의 줄을 그대로 옮겨 품목 넣기, 시술별 재료 넣기,
// 넣은 직후의 상태와 발주 제안을 확인한다. 숫자는 docs/curriculum/12h-07-09-stock.md의 정답표와 같다.
import { describe, expect, it } from 'vitest'
import { mergeSettings, DEFAULT_SETTINGS } from './settings'
import { aliasProblem, findItemByName, itemProblem, materialsFor, nameKey, remainingLots, reorderRow, stockRights, stockStatus, stockTotals, treatmentProblem, usableQty, type StockTxLike } from './stock'
import { ITEM_FIELDS, MATERIAL_FIELDS, canImport, checkItemRows, checkMaterialRows, findHeaderRow, groupTreatments, guessColumns, unusedColumns } from './stockImport'

const TODAY = '2027-01-15'
const CATS = DEFAULT_SETTINGS.stock.categories

/** 12h-07-items.xlsx 첫 시트(맨 위 줄이 열 이름) */
const ITEMS: string[][] = [
  ['품목명', '분류', '단위', '최소 재고', '적정 재고', '발주 단위', '거래처', '기준 단가', '지금 있는 수량', '유효기간'],
  ['보툴리눔 톡신 100U', '약품', '병', '5', '20', '5', '거래처A', '52000', '4', '2028-03-31'],
  ['히알루론산 필러 1mL', '약품', '개', '10', '30', '10', '거래처A', '45000', '8', '2028-06-30'],
  ['리도카인 크림', '약품', '개', '3', '10', '1', '거래처A', '8000', '12', '2028-01-31'],
  ['주사기 1mL', '소모품', '개', '50', '', '', '거래처B', '100', '50', ''],
  ['주사바늘 30G', '소모품', '개', '100', '300', '100', '거래처B', '50', '140', ''],
  ['알코올 솜', '소모품', '박스', '2', '6', '1', '거래처B', '3000', '', ''],
  ['멸균 거즈', '소모품', '팩', '10', '40', '10', '거래처B', '1500', '35', ''],
  ['마스크팩', '부자재', '장', '30', '100', '50', '거래처C', '1200', '25', '2028-02-29'],
  ['진정 크림 50mL', '판매제품', '개', '5', '15', '5', '거래처C', '18000', '6', '2026-10-31'],
  ['선크림 50mL', '판매제품', '개', '5', '15', '5', '거래처C', '15000', '9', '2028-05-31'],
  ['복사 용지 A4', '사무용품', '박스', '1', '3', '1', '거래처D', '25000', '2', ''],
  ['영수증 용지', '사무용품', '롤', '', '', '', '거래처D', '2000', '8', ''],
]

/** 12h-08-materials.xlsx 첫 시트 */
const MATERIALS: string[][] = [
  ['시술명', '품목명', '1건당 수량', '단위'],
  ['보톡스 사각턱', '보툴리눔 톡신 100U', '1', '병'],
  ['보톡스 사각턱', '주사기 1mL', '1', '개'],
  ['보톡스 사각턱', '주사바늘 30G', '2', '개'],
  ['필러 팔자', '히알루론산 필러 1mL', '2', '개'],
  ['필러 팔자', '주사바늘 30G', '2', '개'],
  ['필러 팔자', '멸균 거즈', '1', '팩'],
  ['수분 관리', '마스크팩', '1', '장'],
  ['수분 관리', '멸균 거즈', '1', '팩'],
  ['레이저 토닝', '마스크팩', '1', '장'],
]

const GLOVE = { name: '일회용 장갑 M', aliases: [] as string[] }

function readItems(rows = ITEMS, items = [GLOVE]) {
  const h = findHeaderRow(ITEM_FIELDS, rows)
  const map = guessColumns(ITEM_FIELDS, rows[h])
  return { map, check: checkItemRows(rows, h, map, { today: TODAY, items, categories: CATS }) }
}

/** 품목 파일을 넣은 뒤의 작은 장부. 장갑은 손으로 먼저 넣었다(최소 2, 적정 6, 3개 입고). */
function afterSetup() {
  const { check } = readItems()
  const items = [
    ...check.lines.map((l) => ({ id: `i${l.line}`, ...l.row, active: true })),
    { id: 'glove', name: '일회용 장갑 M', aliases: [], min_qty: 2, target_qty: 6, order_unit: 1, vendor_name: '거래처B', now_qty: 3, expiry_date: null, active: true },
  ]
  const tx: (StockTxLike & { expiry_date: string | null })[] = items.filter((i) => i.now_qty).map((i) => ({ item_id: i.id, tx_date: TODAY, kind: '입고', qty: i.now_qty!, status: '정상', expiry_date: i.expiry_date }))
  const totals = stockTotals(tx)
  return items.map((it) => {
    const qty = totals.get(it.id)?.qty ?? 0
    const lots = remainingLots(
      qty,
      tx.filter((t) => t.item_id === it.id).map((t) => ({ tx_date: t.tx_date, qty: t.qty, lot_no: null, expiry_date: t.expiry_date })),
      TODAY,
    )
    const usable = usableQty(qty, lots)
    const row = reorderRow(it, { usable, use90: 0, onOrder: 0 })
    return [it.name, qty, usable, stockStatus(usable, it.min_qty), row?.suggest ?? '-'] as const
  })
}

describe('품목 엑셀로 한꺼번에 넣기', () => {
  it('실습 파일 12줄을 빨간 줄 없이 읽고, 열 이름을 모두 맞춘다', () => {
    const { map, check } = readItems()
    for (const key of ['name', 'category', 'unit', 'min_qty', 'target_qty', 'order_unit', 'vendor_name', 'base_cost', 'now_qty', 'expiry_date']) expect(map[key], key).toBeGreaterThanOrEqual(0)
    expect(map.aliases).toBe(-1)
    expect([check.lines.length, check.errorLines, check.problem, canImport(check)]).toEqual([12, 0, null, true])
  })

  it('확인하면 좋은 줄: 유효기간이 지난 진정 크림, 최소 재고가 빈 영수증 용지', () => {
    const { check } = readItems()
    const notes = Object.fromEntries(check.lines.filter((l) => l.notes.length).map((l) => [l.row.name, l.notes]))
    expect(notes['진정 크림 50mL']).toContain('유효기간이 지났어요')
    expect(notes['영수증 용지']).toEqual(['최소 재고가 비어 있어요. 쓴 기록이 쌓이면 사용량으로 어림해 알려요'])
    expect(Object.keys(notes)).toHaveLength(2)
  })

  it('DB로 보내는 값: 빈 칸은 null, 지금 있는 수량이 없으면 null, 분류가 비면 기타', () => {
    const { check } = readItems()
    const alcohol = check.lines.find((l) => l.row.name === '알코올 솜')!.row
    expect([alcohol.now_qty, alcohol.expiry_date, alcohol.base_cost, alcohol.unit]).toEqual([null, null, 3000, '박스'])
    const syringe = check.lines.find((l) => l.row.name === '주사기 1mL')!.row
    expect([syringe.target_qty, syringe.order_unit, syringe.now_qty]).toEqual([null, null, 50])
    const { check: c2 } = readItems([ITEMS[0], ['거즈 2', '', '팩', '', '', '', '', '', '', '']])
    expect(c2.lines[0].row.category).toBe('기타')
  })

  it('빨간 줄: 이미 있는 이름(띄어쓰기 무시), 파일 안에서 겹친 이름, 설정에 없는 분류, 틀린 숫자, 연락처', () => {
    const rows = [
      [...ITEMS[0], '다른 이름'],
      ['일회용장갑 M', '소모품', '개', '', '', '', '', '', '', '', ''],
      ['솜 A', '소모품', '개', '', '', '', '', '', '', '', '알코올솜'],
      ['솜 B', '소모품', '개', '', '', '', '', '', '', '', '알코올 솜'],
      ['수건', '청소', '장', '', '', '', '', '', '', '', ''],
      ['붕대', '소모품', '개', '-1', '', '0', '', '', '', '', ''],
      ['종이컵', '사무용품', '개', '', '', '', '010-1234-5678', '', '', '', ''],
      ['밴드', '소모품', '개', '', '', '', '', '', '', '2027-02-30', ''],
    ]
    const { map, check } = readItems(rows)
    expect(map.aliases).toBe(10)
    const err = (name: string) => check.lines.find((l) => l.row.name === name)!.errors
    expect(err('일회용장갑 M')).toEqual(["'일회용장갑 M'은 이미 있는 품목 '일회용 장갑 M'의 이름이에요"])
    expect(err('솜 A')).toEqual([])
    expect(err('솜 B')[0]).toMatch(/3번째 줄과 같아요/)
    expect(err('수건')).toEqual(['병원 설정에 없는 분류예요'])
    expect(err('붕대')).toEqual(['최소 재고 값을 확인해 주세요', '발주 단위는 0보다 크게 적거나 비워 주세요'])
    expect(err('종이컵')).toEqual(['거래처에 전화번호 모양의 글자가 있어요'])
    expect(err('밴드')).toEqual(['유효기간을 읽을 수 없어요'])
    expect(canImport(check)).toBe(false)
  })

  it('환자·연락처 열은 읽지 않고 개인정보 열로 알린다', () => {
    const rows = [['품목명', '단위', '환자 이름', '연락처'], ['거즈', '팩', '홍길동', '010-0000-0000']]
    const h = findHeaderRow(ITEM_FIELDS, rows)
    const map = guessColumns(ITEM_FIELDS, rows[h])
    expect(unusedColumns(rows[h], map)).toEqual([
      { name: '환자 이름', blocked: true },
      { name: '연락처', blocked: true },
    ])
  })

  it('맨 위에 제목 줄이 있어도 열 이름 줄을 찾는다', () => {
    const rows = [['우리 병원 재고 대장'], ...ITEMS]
    expect(findHeaderRow(ITEM_FIELDS, rows)).toBe(1)
  })
})

describe('넣은 직후의 재고 현황과 발주 제안(정답표)', () => {
  it('지금 있는 수량, 쓸 수 있는 재고, 상태, 제안 수량', () => {
    expect(afterSetup()).toEqual([
      ['보툴리눔 톡신 100U', 4, 4, '부족', 20],
      ['히알루론산 필러 1mL', 8, 8, '부족', 30],
      ['리도카인 크림', 12, 12, '정상', '-'],
      ['주사기 1mL', 50, 50, '부족', 50],
      ['주사바늘 30G', 140, 140, '주의', '-'],
      ['알코올 솜', 0, 0, '없음', 6],
      ['멸균 거즈', 35, 35, '정상', '-'],
      ['마스크팩', 25, 25, '부족', 100],
      ['진정 크림 50mL', 6, 0, '없음', 15],
      ['선크림 50mL', 9, 9, '정상', '-'],
      ['복사 용지 A4', 2, 2, '정상', '-'],
      ['영수증 용지', 8, 8, '정상', '-'],
      ['일회용 장갑 M', 3, 3, '주의', '-'],
    ])
    expect(afterSetup().filter((r) => r[4] !== '-')).toHaveLength(6)
  })
})

describe('시술별 재료 엑셀로 넣기', () => {
  const items = ITEMS.slice(1).map((r, i) => ({ id: `i${i + 2}`, name: r[0], aliases: [] as string[], unit: r[2], active: true }))
  const read = (rows: string[][], treatments: string[] = []) => {
    const h = findHeaderRow(MATERIAL_FIELDS, rows)
    return checkMaterialRows(rows, h, guessColumns(MATERIAL_FIELDS, rows[h]), { items, treatments })
  }
  const idOf = (name: string) => items.find((i) => i.name === name)!.id

  it('실습 파일 9줄을 빨간 줄 없이 읽고 시술 4개로 묶는다', () => {
    const check = read(MATERIALS)
    expect([check.lines.length, check.errorLines, canImport(check)]).toEqual([9, 0, true])
    const groups = groupTreatments(check.lines.map((l) => l.row))
    expect(groups.map((g) => [g.name, g.lines.length])).toEqual([
      ['보톡스 사각턱', 3],
      ['필러 팔자', 3],
      ['수분 관리', 2],
      ['레이저 토닝', 1],
    ])
    expect(groups[0].lines).toEqual([
      { item_id: idOf('보툴리눔 톡신 100U'), qty: 1 },
      { item_id: idOf('주사기 1mL'), qty: 1 },
      { item_id: idOf('주사바늘 30G'), qty: 2 },
    ])
  })

  it('빨간 줄: 없는 품목, 0 이하 수량, 같은 시술의 같은 품목. 단위가 다르면 알린다', () => {
    const check = read([
      MATERIALS[0],
      ['보톡스 사각턱', '톡신', '1', '병'],
      ['보톡스 사각턱', '주사기 1mL', '0', '개'],
      ['필러 팔자', '멸균 거즈', '1', '팩'],
      ['필러팔자', '멸균거즈', '2', '장'],
    ])
    expect(check.lines.map((l) => l.errors)).toEqual([
      ['품목 관리에 없는 품목이에요(품목명이나 다른 이름과 같게 적어 주세요)'],
      ['1건당 수량은 0보다 큰 숫자로 적어 주세요(소수 셋째 자리까지)'],
      [],
      ['같은 시술의 같은 품목이 4번째 줄에도 있어요'],
    ])
    expect(check.lines[3].notes[0]).toMatch(/품목의 단위는 '팩'/)
  })

  it('이미 있는 시술은 그 이름으로 합치고, 띄어쓰기만 다른 이름은 하나로 본다', () => {
    const check = read(
      [MATERIALS[0], ['수분관리', '마스크팩', '1', '장'], ['수분 관리', '멸균 거즈', '1', '팩']],
      ['수분 관리'],
    )
    expect(check.lines[0].notes).toEqual(['이미 있는 시술이에요. 재료를 이 파일 내용으로 바꿔요'])
    expect(groupTreatments(check.lines.map((l) => l.row), ['수분 관리']).map((g) => [g.name, g.lines.length])).toEqual([['수분 관리', 2]])
  })

  it('건수 × 재료를 품목마다 더한다(8차시 정답표의 뺄 수량)', () => {
    const groups = groupTreatments(read(MATERIALS).lines.map((l) => l.row))
    const count: Record<string, number> = { '보톡스 사각턱': 3, '필러 팔자': 1, '수분 관리': 4, '레이저 토닝': 2 }
    const minus = materialsFor(groups.map((g) => ({ lines: g.lines, count: count[g.name] })))
    const byName = Object.fromEntries(minus.map((m) => [items.find((i) => i.id === m.item_id)!.name, m.qty]))
    expect(byName).toEqual({ '보툴리눔 톡신 100U': 3, '주사기 1mL': 3, '주사바늘 30G': 8, '히알루론산 필러 1mL': 2, '멸균 거즈': 5, 마스크팩: 6 })
  })
})

describe('이름 맞추기와 다른 이름', () => {
  const items = [
    { id: 'a', name: '히알루론산 필러 1mL', aliases: [], active: true },
    { id: 'b', name: '보툴리눔 톡신 100U', aliases: ['보툴리눔톡신 100단위'], active: true },
    { id: 'c', name: '옛 품목', aliases: [], active: false },
  ]
  it('띄어쓰기와 대소문자를 무시하고 품목명이나 다른 이름으로 찾는다. 쓰지 않는 품목은 찾지 않는다', () => {
    expect(nameKey(' 히알루론산 필러 1ML ')).toBe('히알루론산필러1ml')
    expect(findItemByName(items, '히알루론산 필러 1ml')?.id).toBe('a')
    expect(findItemByName(items, '보툴리눔톡신100단위')?.id).toBe('b')
    expect(findItemByName(items, '옛품목')).toBeNull()
    expect(findItemByName(items, '배송비')).toBeNull()
  })
  it('다른 품목이 쓰는 이름은 다른 이름으로 더하지 못한다', () => {
    expect(aliasProblem('보툴리눔 톡신100U', 'a', items)).toBe("'보툴리눔 톡신 100U' 품목이 이미 쓰는 이름이에요.")
    expect(aliasProblem('리도카인크림 30g', 'a', items)).toBeNull()
    expect(aliasProblem(' ', 'a', items)).toBe('다른 이름을 넣어 주세요.')
  })
  it('품목을 저장할 때 설정에 없는 분류와 겹친 다른 이름을 막는다', () => {
    const draft = { name: '거즈', category: '약품', code: '', spec: '', unit: '팩', min_qty: null, target_qty: null, order_unit: null, vendor_name: '', vendor_contact: '', location: '', controlled: false, active: true, memo: '', base_cost: null, aliases: [] as string[] }
    expect(itemProblem(draft, CATS)).toBeNull()
    expect(itemProblem({ ...draft, category: '청소' }, CATS)).toMatch(/분류/)
    expect(itemProblem({ ...draft, category: '청소' }, CATS, '청소')).toBeNull()
    expect(itemProblem({ ...draft, aliases: ['거 즈'] })).toMatch(/다른 이름/)
  })
  it('시술 이름은 띄어쓰기만 다르면 같은 시술로 본다', () => {
    expect(treatmentProblem('보톡스사각턱', ['보톡스 사각턱'])).toMatch(/같은 이름/)
    expect(treatmentProblem('보톡스 이마', ['보톡스 사각턱'])).toBeNull()
  })
})

describe('병원 설정의 재고 규정과 권한', () => {
  it('설정이 비어 있으면 기본값(분류 6개, 유효기간 알림 60일, 단가는 총괄실장 이상)', () => {
    const s = mergeSettings({})
    expect(s.stock).toEqual({ categories: ['약품', '소모품', '부자재', '판매제품', '사무용품', '기타'], expiry_days: 60, cost_viewer: 'admin' })
    expect(mergeSettings({ stock: { cost_viewer: 'nobody', expiry_days: 30 } }).stock).toMatchObject({ cost_viewer: 'admin', expiry_days: 30 })
  })
  it('역할마다 할 수 있는 일', () => {
    const r = (role: 'owner' | 'admin' | 'manager' | 'staff' | 'kiosk', perms: 'stock'[] = [], cv: 'admin' | 'owner' = 'admin') => {
      const x = stockRights({ role, perms }, cv)
      return [x.view, x.write, x.manage, x.cost, x.admin]
    }
    expect(r('staff')).toEqual([true, false, false, false, false])
    expect(r('staff', ['stock'])).toEqual([true, true, false, false, false])
    expect(r('manager')).toEqual([true, true, true, false, false])
    expect(r('admin')).toEqual([true, true, true, true, true])
    expect(r('admin', [], 'owner')).toEqual([true, true, true, false, true])
    expect(r('owner', [], 'owner')).toEqual([true, true, true, true, true])
    expect(r('kiosk')).toEqual([false, false, false, false, false])
  })
})

// 거래명세서로 입고의 정답표: 실습 파일 12h-09-invoice.xlsx(거래처A)와 연습본 12h-09-invoice-practice.xlsx(거래처B)를 옮긴 표로 센다.
// 지금 수량은 8차시(진료 목록으로 빼기)를 마친 뒤의 수량이다.
import { describe, expect, it } from 'vitest'
import { findInvoiceColumns, inboundMemo, planInbound, readInvoice, type InvoiceItem } from './invoiceImport'

const TODAY = '2026-12-18'
const HEADER = ['품목', '규격', '수량', '단가', '금액', '유효기간', '로트']
const INVOICE_A: string[][] = [
  HEADER,
  ['보툴리눔톡신 100단위', '100U/병', '20', '51000', '1020000', '2028-06-30', 'BT2701'],
  ['히알루론산 필러 1ml', '1mL', '30', '45000', '1350000', '2028-09-30', 'HA2701'],
  ['리도카인크림 30g', '30g', '5', '8000', '40000', '2028-03-31', 'LC2701'],
  ['배송비', '', '1', '3000', '3000', '', ''],
]
const INVOICE_B: string[][] = [
  HEADER,
  ['주사기 1mL', '1mL', '100', '100', '10000', '2029-01-31', 'SY2701'],
  ['알코올솜', '100매', '6', '3000', '18000', '2028-12-31', 'AC2701'],
  ['니트릴 장갑 M', '100매', '4', '6000', '24000', '', 'NG2701'],
  ['주사바늘 30G', '30G 13mm', '', '50', '', '2029-06-30', 'ND2701'],
  ['멸균 거즈', '5x5cm 10매', '20', '1500', '30000', '2026-12-01', 'GZ2612'],
]

const item = (id: string, name: string, qty: number, unit = '개', aliases: string[] = []): InvoiceItem => ({ id, name, qty, unit, aliases, active: true })
const ITEMS = [
  item('bt', '보툴리눔 톡신 100U', 1, '병'),
  item('ha', '히알루론산 필러 1mL', 6),
  item('lc', '리도카인 크림', 10),
  item('sy', '주사기 1mL', 47),
  item('nd', '주사바늘 30G', 132),
  item('ac', '알코올 솜', 0, '박스'),
  item('gz', '멸균 거즈', 27, '팩'),
  item('gl', '일회용 장갑 M', 2),
]
const read = (rows: string[][]) => readInvoice(rows, findInvoiceColumns(rows)!, TODAY)

describe('거래명세서 읽기', () => {
  it('열 이름으로 품목, 수량, 단가, 유효기간, 로트 열을 찾는다(규격, 금액은 쓰지 않는다)', () => {
    expect(findInvoiceColumns(INVOICE_A)).toEqual({ headerRow: 0, item: 0, qty: 2, cost: 3, expiry: 5, lot: 6 })
    expect(findInvoiceColumns([['규격', '금액']])).toBeNull()
  })
  it('줄마다 수량, 단가, 유효기간, 로트', () => {
    expect(read(INVOICE_A).map((l) => [l.text, l.qty, l.cost, l.expiry, l.lot, l.red])).toEqual([
      ['보툴리눔톡신 100단위', 20, 51000, '2028-06-30', 'BT2701', null],
      ['히알루론산 필러 1ml', 30, 45000, '2028-09-30', 'HA2701', null],
      ['리도카인크림 30g', 5, 8000, '2028-03-31', 'LC2701', null],
      ['배송비', 1, 3000, null, '', null],
    ])
  })
})

describe('거래처A 정답표', () => {
  it("'히알루론산 필러 1ml'만 저절로 맞고, 나머지 셋은 골라야 한다", () => {
    const p = planInbound(read(INVOICE_A), ITEMS)
    expect(p.rows.map((r) => [r.text, r.item?.name ?? null, r.pending])).toEqual([
      ['보툴리눔톡신 100단위', null, true],
      ['히알루론산 필러 1ml', '히알루론산 필러 1mL', false],
      ['리도카인크림 30g', null, true],
      ['배송비', null, true],
    ])
    expect(p.pending).toBe(3)
  })

  it('두 줄은 품목을 고르고 배송비는 넣지 않음: 들어온 뒤 수량과 더할 다른 이름', () => {
    const p = planInbound(read(INVOICE_A), ITEMS, { 2: 'bt', 4: 'lc', 5: 'skip' })
    expect(p.pending).toBe(0)
    expect(p.inserts.map((r) => [r.item!.name, r.now, r.qty, r.after, r.cost])).toEqual([
      ['보툴리눔 톡신 100U', 1, 20, 21, 51000],
      ['히알루론산 필러 1mL', 6, 30, 36, 45000],
      ['리도카인 크림', 10, 5, 15, 8000],
    ])
    expect(p.aliases).toEqual([
      { itemId: 'bt', alias: '보툴리눔톡신 100단위' },
      { itemId: 'lc', alias: '리도카인크림 30g' },
    ])
  })

  it('다른 이름을 기억한 뒤에는 다음 명세서에서 저절로 맞는다', () => {
    const items = ITEMS.map((i) => (i.id === 'bt' ? { ...i, aliases: ['보툴리눔톡신 100단위'] } : i.id === 'lc' ? { ...i, aliases: ['리도카인크림 30g'] } : i))
    const p = planInbound(read(INVOICE_A), items, { 5: 'skip' })
    expect([p.pending, p.inserts.length, p.aliases.length]).toEqual([0, 3, 0])
  })
})

describe('거래처B 연습본', () => {
  it('저절로 맞는 줄, 골라야 하는 줄, 빨간 줄 두 개', () => {
    const p = planInbound(read(INVOICE_B), ITEMS)
    expect(p.rows.map((r) => [r.text, r.item?.name ?? null, r.red])).toEqual([
      ['주사기 1mL', '주사기 1mL', null],
      ['알코올솜', '알코올 솜', null],
      ['니트릴 장갑 M', null, null],
      ['주사바늘 30G', '주사바늘 30G', '수량이 비었거나 0 이하예요'],
      ['멸균 거즈', '멸균 거즈', '유효기간이 지났어요'],
    ])
    expect([p.pending, p.red]).toEqual([1, 2])
  })
  it('장갑을 고르면 빨간 줄을 뺀 세 줄만 들어간다', () => {
    const p = planInbound(read(INVOICE_B), ITEMS, { 4: 'gl' })
    expect(p.inserts.map((r) => [r.item!.name, r.after])).toEqual([
      ['주사기 1mL', 147],
      ['알코올 솜', 6],
      ['일회용 장갑 M', 6],
    ])
    expect(p.aliases).toEqual([{ itemId: 'gl', alias: '니트릴 장갑 M' }])
  })
})

describe('그 밖의 규칙', () => {
  it('같은 품목이 두 줄이면 앞 줄에 이어서 더한다', () => {
    const p = planInbound(read([HEADER, ['주사기 1mL', '', '10', '100', '', '', ''], ['주사기1ML', '', '5', '100', '', '', '']]), ITEMS)
    expect(p.inserts.map((r) => [r.now, r.after])).toEqual([
      [47, 57],
      [57, 62],
    ])
  })
  it('쓰지 않는 품목에는 맞추지 않는다. 읽을 수 없는 유효기간, 0 수량, 틀린 단가는 빨간 줄', () => {
    const items = ITEMS.map((i) => (i.id === 'sy' ? { ...i, active: false } : i))
    const p = planInbound(
      read([HEADER, ['주사기 1mL', '', '10', '', '', '', ''], ['멸균 거즈', '', '2', '', '', '내년', ''], ['알코올 솜', '', '0', '', '', '', ''], ['일회용 장갑 M', '', '1', '육천', '', '', '']]),
      items,
    )
    expect(p.rows.map((r) => [r.item?.id ?? null, r.red])).toEqual([
      [null, null],
      ['gz', '유효기간을 읽을 수 없어요'],
      ['ac', '수량이 비었거나 0 이하예요'],
      ['gl', '단가를 확인해 주세요'],
    ])
  })
  it('메모', () => {
    expect(inboundMemo('거래처A')).toBe('거래명세서 (거래처A)')
    expect(inboundMemo('')).toBe('거래명세서')
  })
})

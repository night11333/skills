// 거래명세서로 입고의 계산: 거래처가 보낸 거래명세서 파일의 줄을 우리 병원 품목과 맞추고, 넣으면 안 되는 줄을 거른다.
// 화면은 src/features/stock/InvoiceImportModal.tsx.
// - 이름 맞추기: 띄어쓰기와 대소문자를 무시하고 품목명이나 품목의 '다른 이름'과 같으면 그 품목이다(findItemByName).
// - 맞지 않은 줄은 사람이 품목을 고르고, 고른 이름은 그 품목의 '다른 이름'으로 더한다. 배송비처럼 품목이 아닌 줄은 '넣지 않음'.
// - 빨간 줄: 수량이 비었거나 0 이하, 유효기간이 오늘보다 앞이거나 읽을 수 없음, 단가가 숫자가 아님. 빨간 줄은 넣지 않는다.
import { parseDate } from './attendanceImport'
import { findItemByName, nameKey, round3 } from './stock'

const HEADERS = {
  item: /^(품목|품목명|품명|제품명|상품명|품목및규격)$/,
  qty: /^(수량|입고수량|출고수량)$/,
  cost: /^(단가|공급단가|매입단가)(\(원\))?$/,
  expiry: /^(유효기간|유효기한|사용기한|유통기한)$/,
  lot: /^(로트|로트번호|lot|lotno|제조번호)$/i,
}

export interface InvoiceColumns {
  headerRow: number
  item: number
  qty: number
  cost: number
  expiry: number
  lot: number
}

/** 열 이름으로 품목, 수량, 단가, 유효기간, 로트 열을 찾는다. 품목과 수량 열이 없으면 null. 맨 위 제목 줄을 건너뛰려고 앞의 10줄을 본다. */
export function findInvoiceColumns(rows: readonly string[][]): InvoiceColumns | null {
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const names = (rows[r] ?? []).map((h) => String(h ?? '').replace(/\s+/g, ''))
    const at = (re: RegExp) => names.findIndex((n) => re.test(n))
    const cols = { headerRow: r, item: at(HEADERS.item), qty: at(HEADERS.qty), cost: at(HEADERS.cost), expiry: at(HEADERS.expiry), lot: at(HEADERS.lot) }
    if (cols.item >= 0 && cols.qty >= 0) return cols
  }
  return null
}

export interface InvoiceLine {
  /** 파일에서 몇 번째 줄인지(1부터) */
  line: number
  /** 거래명세서에 적힌 품목 이름 */
  text: string
  qty: number | null
  cost: number | null
  expiry: string | null
  lot: string
  /** 넣지 않는 까닭(빨간 줄). 없으면 null */
  red: string | null
}

const num = (raw: string): number | null | undefined => {
  const t = raw.replace(/[,\s₩]/g, '').replace(/원$/, '')
  if (!t) return null
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined
}

/** 거래명세서의 줄을 읽고 빨간 줄을 표시한다. 품목 칸이 빈 줄(합계 줄 등)은 건너뛴다. */
export function readInvoice(rows: readonly string[][], cols: InvoiceColumns, today: string): InvoiceLine[] {
  const out: InvoiceLine[] = []
  for (let r = cols.headerRow + 1; r < rows.length; r++) {
    const cell = (i: number) => (i >= 0 ? String(rows[r]?.[i] ?? '').trim() : '')
    const text = cell(cols.item)
    if (!text) continue
    const q = num(cell(cols.qty))
    const c = num(cell(cols.cost))
    const expiryText = cell(cols.expiry).split(/[ T]/)[0]
    const expiry = expiryText ? parseDate(expiryText) : null
    let red: string | null = null
    if (q === null || q === undefined || q <= 0) red = '수량이 비었거나 0 이하예요'
    else if (round3(q) !== q) red = '수량은 소수 셋째 자리까지예요'
    else if (expiryText && !expiry) red = '유효기간을 읽을 수 없어요'
    else if (expiry && expiry < today) red = '유효기간이 지났어요'
    else if (c === undefined || (c !== null && c < 0)) red = '단가를 확인해 주세요'
    out.push({ line: r + 1, text, qty: q ?? null, cost: c ?? null, expiry, lot: cell(cols.lot), red })
  }
  return out
}

export interface InvoiceItem {
  id: string
  name: string
  aliases: string[]
  active: boolean
  unit: string
  /** 지금 수량(장부) */
  qty: number
}

/** 줄마다 사람이 고른 것: 품목 번호, '넣지 않음'(skip). 고르지 않았으면 없음 */
export type InvoiceChoice = string | 'skip'

export interface InboundRow extends InvoiceLine {
  /** 저절로 맞은 품목이면 true */
  auto: boolean
  /** 맞은 품목(저절로 맞았거나 사람이 고름). 넣지 않음이나 아직 고르지 않았으면 null. 빨간 줄은 품목이 있어도 넣지 않는다 */
  item: InvoiceItem | null
  skip: boolean
  /** 아직 품목을 고르지 않은 줄 */
  pending: boolean
  now: number | null
  after: number | null
}

export interface InboundPlan {
  rows: InboundRow[]
  /** 넣을 줄 */
  inserts: InboundRow[]
  /** 다른 이름으로 더할 것(사람이 고른 줄의 이름). 이미 그 품목의 이름이면 빠진다 */
  aliases: { itemId: string; alias: string }[]
  /** 품목을 골라야 하는 줄 수. 0이어야 넣을 수 있다 */
  pending: number
  red: number
}

/** 줄마다 품목을 맞추고, 들어온 뒤 수량을 센다. 같은 품목이 여러 줄이면 앞 줄에 이어서 더한다. */
export function planInbound(lines: InvoiceLine[], items: InvoiceItem[], choices: Record<number, InvoiceChoice | undefined> = {}): InboundPlan {
  const running = new Map<string, number>()
  const aliases = new Map<string, { itemId: string; alias: string }>()
  const rows = lines.map((l): InboundRow => {
    const found = findItemByName(items, l.text)
    const choice = choices[l.line]
    const skip = !found && choice === 'skip'
    const picked = !found && choice && choice !== 'skip' ? (items.find((i) => i.id === choice && i.active) ?? null) : null
    const item = skip ? null : (found ?? picked)
    const pending = !l.red && !item && !skip
    let now: number | null = null
    let after: number | null = null
    if (item && !l.red && l.qty) {
      now = running.get(item.id) ?? item.qty
      after = round3(now + l.qty)
      running.set(item.id, after)
      if (!found && nameKey(item.name) !== nameKey(l.text) && !item.aliases.some((a) => nameKey(a) === nameKey(l.text))) aliases.set(`${item.id}|${nameKey(l.text)}`, { itemId: item.id, alias: l.text })
    }
    return { ...l, auto: Boolean(found), item, skip, pending, now, after }
  })
  return {
    rows,
    inserts: rows.filter((r) => r.item && !r.red),
    aliases: [...aliases.values()],
    pending: rows.filter((r) => r.pending).length,
    red: rows.filter((r) => r.red).length,
  }
}

/** 입고 기록의 메모: '거래명세서 (거래처A)' */
export const inboundMemo = (vendor: string) => (vendor.trim() ? `거래명세서 (${vendor.trim()})` : '거래명세서')

// 재고관리의 계산 규칙: 현재고, 쓸 수 있는 재고, 단가와 재고 금액, 유효기간별 남은 수량, 발주 필요 판정과 제안 수량, 실사 차이, 시술별 재료, 이름 맞추기, 권한.
// 현재고는 DB가 입고·출고 기록에서 센다(supabase/migrations/stk_01_stock.sql의 stock_levels). 여기의 규칙은 그 계산의 정답표이고, 화면은 나머지 판정에 쓴다.
// 금액은 관리용 어림이다. 수량은 유효기간별로 보지만 금액은 가장 최근 입고 단가 하나로 매긴다.
// 마약류 안내의 근거: 마약류 관리에 관한 법률 제11조·제12조, 같은 법 시행규칙 제21조·제23조(2026-12-09 확인).
import { diffDays } from './dates'
import { roleAtLeast, type PermTag, type Role } from './roles'

// 앞뒤가 숫자가 아닌 자리에서만 찾는다(긴 숫자 줄의 한가운데를 전화번호로 보지 않는다). DB의 medipeople_private.has_patient_info와 같은 모양이다.
const PHONE = /(^|[^0-9])01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}([^0-9]|$)/
const RRN = /(^|[^0-9])[0-9]{6}[- ]?[1-8][0-9]{6}([^0-9]|$)/

/** 글에 휴대전화 번호나 주민등록번호 모양이 있으면 그 이름을 돌려준다. 재고 기록에는 환자의 연락처를 적지 않는다. */
export function patientInfoIn(text: string | null | undefined): '전화번호' | '주민등록번호' | null {
  if (!text) return null
  if (RRN.test(text)) return '주민등록번호'
  if (PHONE.test(text)) return '전화번호'
  return null
}

/** 이름 견주기용 열쇠: 띄어쓰기를 모두 빼고 영문은 소문자로. '히알루론산 필러 1ml'과 '히알루론산 필러 1mL'은 같다. DB의 medipeople_private.stock_name_key와 같다. */
export const nameKey = (s: string | null | undefined) => (s ?? '').replace(/\s+/g, '').toLowerCase()

/** 재고 기록의 구분. '시술 사용'은 진료 목록으로 뺄 때 생기고, '실사조정'은 실사를 확정할 때 생긴다. */
export type StockKind = '입고' | '출고' | '사용' | '폐기' | '반품' | '실사조정' | '시술 사용'
/** 사람이 직접 넣는 구분 */
export const MANUAL_KINDS = ['입고', '사용', '출고', '폐기', '반품'] as const
export type ManualKind = (typeof MANUAL_KINDS)[number]
export const KIND_HELP: Record<StockKind, string> = {
  입고: '거래처에서 들어온 수량',
  출고: '다른 부서나 지점으로 내보낸 수량',
  사용: '시술 말고 쓴 수량',
  폐기: '버린 수량(유효기간 지남, 파손)',
  반품: '거래처로 돌려보낸 수량',
  실사조정: '실사에서 장부와 다른 만큼 맞춘 수량',
  '시술 사용': '시술에 쓴 재료(시술별 재료 × 건수)',
}

/** 수량은 소수 셋째 자리까지 다룬다(0.5병, 0.125개). */
export const round3 = (v: number) => Math.round((v + Number.EPSILON) * 1000) / 1000

/** 그 기록이 재고를 얼마나 바꾸는지. 입고는 더하고, 실사조정은 적힌 부호대로, 나머지는 뺀다. */
export function txDelta(kind: StockKind, qty: number): number {
  if (kind === '입고' || kind === '실사조정') return qty
  return -qty
}

/** 계산에 쓰는 재고 기록 한 줄. DB의 stock_tx 표와 칸 이름이 같다. */
export interface StockTxLike {
  item_id: string
  tx_date: string
  kind: StockKind
  qty: number
  status: '정상' | '취소'
}

export interface StockTotals {
  /** 현재고 = 입고 − (출고 + 사용 + 폐기 + 반품) ± 실사조정 − 시술 사용 */
  qty: number
  inQty: number
  /** 사람이 넣은 출고·사용·폐기·반품의 합 */
  outQty: number
  adjQty: number
  /** 시술에 쓴 수량 */
  usedQty: number
}

const EMPTY_TOTALS: StockTotals = { qty: 0, inQty: 0, outQty: 0, adjQty: 0, usedQty: 0 }

/** 품목마다 현재고와 그 내역을 센다. 취소한 줄은 세지 않는다. */
export function stockTotals(rows: StockTxLike[]): Map<string, StockTotals> {
  const out = new Map<string, StockTotals>()
  for (const r of rows) {
    if (r.status !== '정상') continue
    const t = out.get(r.item_id) ?? { ...EMPTY_TOTALS }
    if (r.kind === '입고') t.inQty += r.qty
    else if (r.kind === '실사조정') t.adjQty += r.qty
    else if (r.kind === '시술 사용') t.usedQty += r.qty
    else t.outQty += r.qty
    out.set(r.item_id, t)
  }
  for (const t of out.values()) {
    t.inQty = round3(t.inQty)
    t.outQty = round3(t.outQty)
    t.adjQty = round3(t.adjQty)
    t.usedQty = round3(t.usedQty)
    t.qty = round3(t.inQty - t.outQty + t.adjQty - t.usedQty)
  }
  return out
}

export const totalsOf = (m: Map<string, StockTotals>, itemId: string): StockTotals => m.get(itemId) ?? EMPTY_TOTALS

/** 기간 안에 쓴 수량: 출고, 사용, 시술 사용. 폐기와 반품은 쓴 것이 아니라서 넣지 않는다. */
export function usageBetween(rows: StockTxLike[], from: string, to: string): Map<string, number> {
  const out = new Map<string, number>()
  for (const r of rows) {
    if (r.status !== '정상' || r.tx_date < from || r.tx_date > to) continue
    if (r.kind !== '출고' && r.kind !== '사용' && r.kind !== '시술 사용') continue
    out.set(r.item_id, round3((out.get(r.item_id) ?? 0) + r.qty))
  }
  return out
}

// ---------- 단가와 재고 금액 ----------

export interface CostedInbound {
  tx_date: string
  /** 같은 날 넣은 줄의 순서를 정한다 */
  created_at?: string
  unit_cost: number | null
}

/**
 * 단가: 0원보다 큰 가장 최근 입고 단가를 쓰고, 그런 입고가 없으면 품목의 기준 단가를 쓴다.
 * 덤으로 받아 0원으로 넣은 입고는 수량만 더하고 단가는 건드리지 않는다.
 */
export function unitCostOf(baseCost: number | null | undefined, inbound: CostedInbound[]): number {
  let best: CostedInbound | null = null
  for (const r of inbound) {
    if (!r.unit_cost || r.unit_cost <= 0) continue
    if (!best || r.tx_date > best.tx_date || (r.tx_date === best.tx_date && (r.created_at ?? '') >= (best.created_at ?? ''))) best = r
  }
  return best?.unit_cost ?? baseCost ?? 0
}

/** 재고 금액 = 현재고 × 단가를 원 단위로 반올림. 장부가 0보다 작으면 0원으로 본다. */
export const stockValue = (qty: number, unitCost: number) => Math.round(Math.max(0, qty) * unitCost)

// ---------- 유효기간별 남은 수량 ----------

export interface InboundLot {
  tx_date: string
  qty: number
  lot_no: string | null
  expiry_date: string | null
}

export interface RemainingLot extends InboundLot {
  /** 이 입고분에서 남았다고 보는 수량 */
  left: number
  /** 유효기간까지 남은 날. 지났으면 음수, 유효기간을 적지 않았으면 null */
  daysLeft: number | null
}

/**
 * 지금 남은 수량이 어느 입고분인지 어림한다.
 * 유효기간이 짧은 것부터 썼다고 보고, 유효기간이 긴 입고분부터 현재고를 채운다.
 * 유효기간을 적지 않은 입고분은 가장 늦게까지 남는 것으로 보고, 그 안에서는 늦게 들어온 것부터 채운다.
 * 돌려주는 순서는 유효기간이 가까운 것부터다.
 */
export function remainingLots(qty: number, inbound: InboundLot[], today: string): RemainingLot[] {
  const sorted = [...inbound].sort((a, b) => {
    if (a.expiry_date === null && b.expiry_date !== null) return -1
    if (a.expiry_date !== null && b.expiry_date === null) return 1
    if (a.expiry_date !== b.expiry_date) return (b.expiry_date ?? '').localeCompare(a.expiry_date ?? '')
    return b.tx_date.localeCompare(a.tx_date)
  })
  const out: RemainingLot[] = []
  let rest = round3(Math.max(0, qty))
  for (const lot of sorted) {
    if (rest <= 0) break
    const left = round3(Math.min(rest, lot.qty))
    if (left <= 0) continue
    out.push({ ...lot, left, daysLeft: lot.expiry_date ? diffDays(today, lot.expiry_date) : null })
    rest = round3(rest - left)
  }
  return out.reverse()
}

/** 남은 수량 가운데 유효기간이 지난 것으로 보이는 수량. 유효기간 당일까지는 쓸 수 있다고 본다. */
export const expiredQty = (lots: RemainingLot[]) => round3(lots.reduce((s, l) => s + (l.daysLeft !== null && l.daysLeft < 0 ? l.left : 0), 0))

/** 쓸 수 있는 재고 = 현재고 − 유효기간이 지난 수량 */
export const usableQty = (qty: number, lots: RemainingLot[]) => round3(qty - expiredQty(lots))

export type ExpiryLevel = '지남' | '임박' | '알림' | null

/** 유효기간 알림: 지났으면 '지남', 14일 안이면 '임박', 병원 설정의 알림 일수 안이면 '알림'. */
export function expiryLevel(daysLeft: number | null, alertDays: number): ExpiryLevel {
  if (daysLeft === null) return null
  if (daysLeft < 0) return '지남'
  if (daysLeft <= Math.min(14, alertDays)) return '임박'
  if (daysLeft <= alertDays) return '알림'
  return null
}

// ---------- 상태와 발주 ----------

export type StockStatus = '없음' | '부족' | '주의' | '정상'

/**
 * 재고 상태. 쓸 수 있는 재고가 0 이하이면 '없음', 최소 재고 이하이면 '부족', 최소 재고의 1.5배 이하이면 '주의'.
 * 최소 재고를 적지 않은 품목은 0 이하일 때만 '없음'이고 나머지는 '정상'이다.
 */
export function stockStatus(usable: number, min: number | null): StockStatus {
  if (usable <= 0) return '없음'
  if (min !== null && min > 0) {
    if (usable <= min) return '부족'
    if (usable <= min * 1.5) return '주의'
  }
  return '정상'
}

/** 최소 재고가 비어 있는 품목에 제안하는 값: 최근 90일 사용량의 월평균(÷ 3)의 50%를 올림. 쓴 적이 없으면 제안하지 않는다. */
export function suggestMin(use90: number): number | null {
  if (!(use90 > 0)) return null
  return Math.ceil(round3((use90 / 3) * 0.5))
}

export interface ReorderItem {
  id: string
  name: string
  active: boolean
  min_qty: number | null
  target_qty: number | null
  order_unit: number | null
  vendor_name: string | null
}

export interface ReorderInput {
  /** 쓸 수 있는 재고 */
  usable: number
  /** 최근 90일 사용량 */
  use90: number
  /** 발주해 놓고 아직 들어오지 않은 수량 */
  onOrder: number
}

export interface ReorderRow {
  item: ReorderItem
  usable: number
  /** 판정에 쓴 최소 재고(적은 값이 없으면 최근 사용량으로 제안한 값) */
  min: number
  minSuggested: boolean
  target: number
  unit: number
  suggest: number
  onOrder: number
  reason: string
}

/**
 * 발주 제안 수량 = (목표 재고 − 쓸 수 있는 재고)를 발주 단위로 올림. 적어도 발주 단위 하나.
 */
export function suggestQty(target: number, usable: number, unit: number): number {
  const u = unit > 0 ? unit : 1
  const need = Math.max(0, round3(target - usable))
  return round3(Math.max(u, Math.ceil(round3(need / u)) * u))
}

/**
 * 발주가 필요한지 본다. 필요 없으면 null.
 * - 쓸 수 있는 재고가 최소 재고 이하이면 올린다.
 * - 최소 재고를 적지 않은 품목은 최근 사용량으로 제안한 값(suggestMin)을 최소 재고로 본다. 쓴 적이 없으면 올리지 않는다.
 * - 목표 재고는 적정 재고이고, 비어 있으면 최소 재고 × 2다. 발주 단위가 비어 있으면 1이다.
 */
export function reorderRow(item: ReorderItem, i: ReorderInput): ReorderRow | null {
  if (!item.active) return null
  const own = item.min_qty !== null && item.min_qty > 0 ? item.min_qty : null
  const min = own ?? suggestMin(i.use90)
  if (min === null || i.usable > min) return null
  const target = item.target_qty !== null && item.target_qty > 0 ? item.target_qty : min * 2
  const unit = item.order_unit !== null && item.order_unit > 0 ? item.order_unit : 1
  return {
    item,
    usable: i.usable,
    min,
    minSuggested: own === null,
    target,
    unit,
    suggest: suggestQty(target, i.usable, unit),
    onOrder: i.onOrder,
    reason: own === null ? '최근 사용량으로 본 최소 재고 이하' : `최소 재고 ${min} 이하`,
  }
}

/**
 * 발주 필요 목록과 입고 대기 목록. 발주해 놓은 수량이 있는 품목은 '입고 대기'로 따로 보여 주어 두 번 주문하지 않게 한다.
 * 모자란 정도가 큰 품목부터 보여 준다.
 */
export function reorderList(items: ReorderItem[], input: (id: string) => ReorderInput): { need: ReorderRow[]; waiting: ReorderRow[] } {
  const rows = items.map((it) => reorderRow(it, input(it.id))).filter((r): r is ReorderRow => r !== null)
  rows.sort((a, b) => a.usable - a.min - (b.usable - b.min) || a.item.name.localeCompare(b.item.name, 'ko'))
  return { need: rows.filter((r) => r.onOrder <= 0), waiting: rows.filter((r) => r.onOrder > 0) }
}

export interface OrderLine {
  vendor: string
  name: string
  qty: number
  unit: string
}

export const NO_VENDOR = '거래처 미지정'

/** 발주할 줄을 거래처별로 묶는다. 거래처가 없는 품목은 '거래처 미지정'으로 묶어 맨 뒤에 둔다. */
export function groupByVendor<T extends { vendor: string }>(lines: T[]): { vendor: string; lines: T[] }[] {
  const map = new Map<string, T[]>()
  for (const l of lines) {
    const key = l.vendor.trim() || NO_VENDOR
    map.set(key, [...(map.get(key) ?? []), l])
  }
  return [...map.entries()].sort(([a], [b]) => (a === NO_VENDOR ? 1 : b === NO_VENDOR ? -1 : a.localeCompare(b, 'ko'))).map(([vendor, ls]) => ({ vendor, lines: ls }))
}

/** 메신저로 보낼 발주 글. 거래처마다 한 묶음이고 금액은 싣지 않는다. */
export function orderText(lines: OrderLine[], hospital: string, date: string): string {
  return groupByVendor(lines)
    .map((g) => [`[${g.vendor}] ${hospital} 발주 (${date})`, ...g.lines.map((l) => `- ${l.name} ${l.qty}${l.unit}`)].join('\n'))
    .join('\n\n')
}

// ---------- 실사 ----------

/** 실사 차이 = 실제로 센 수량 − 장부 수량. 실제 수량을 비운 줄은 조정하지 않는다(null). */
export const countDiff = (book: number, actual: number | null): number | null => (actual === null ? null : round3(actual - book))

export interface CountLineLike {
  item_id: string
  book_qty: number
  actual_qty: number | null
  reason: string | null
  rechecked_at: string | null
}

/**
 * 실사를 확정하기 전에 확인한다. 문제가 있으면 안내 글을 돌려준다.
 * - 센 품목이 하나는 있어야 한다.
 * - 차이가 있는 줄은 사유가 있어야 한다.
 * - 마약류·향정 품목에 차이가 있으면 총괄실장 이상의 재확인이 있어야 한다.
 */
export function countProblem(lines: CountLineLike[], itemOf: (id: string) => { name: string; controlled: boolean } | undefined): string | null {
  const counted = lines.filter((l) => l.actual_qty !== null)
  if (counted.length === 0) return '실제 수량을 적은 품목이 없어요.'
  for (const l of counted) {
    if (l.actual_qty! < 0) return `${itemOf(l.item_id)?.name ?? '품목'}의 실제 수량이 0보다 작아요.`
    const diff = countDiff(l.book_qty, l.actual_qty)
    if (!diff) continue
    const item = itemOf(l.item_id)
    if (!l.reason?.trim()) return `${item?.name ?? '품목'}에 차이가 있어요. 차이 사유를 적어 주세요.`
    if (item?.controlled && !l.rechecked_at) return `${item.name}은 마약류·향정 품목이에요. 차이가 있으면 총괄실장 이상이 다시 세어 확인해야 확정할 수 있어요.`
  }
  return null
}

// ---------- 시술별 재료 ----------

export interface MaterialLine {
  item_id: string
  qty: number
}

/** 시술별 재료 줄을 저장하기 전에 확인한다. */
export function usageProblem(lines: MaterialLine[]): string | null {
  const seen = new Set<string>()
  for (const l of lines) {
    if (!l.item_id) return '재료의 품목을 골라 주세요.'
    if (seen.has(l.item_id)) return '같은 품목이 두 줄 있어요. 한 줄로 합쳐 주세요.'
    seen.add(l.item_id)
    if (!Number.isFinite(l.qty) || l.qty <= 0) return '수량은 0보다 큰 숫자로 넣어 주세요.'
    if (round3(l.qty) !== l.qty) return '수량은 소수 셋째 자리까지 넣을 수 있어요.'
    if (l.qty > 100000) return '수량이 너무 커요. 숫자를 확인해 주세요.'
  }
  return null
}

/** 시술 이름을 저장하기 전에 확인한다. 띄어쓰기와 대소문자만 다른 이름은 같은 시술로 본다. */
export function treatmentProblem(name: string, others: string[]): string | null {
  const t = name.trim()
  if (!t) return '시술 이름을 넣어 주세요.'
  if (t.length > 60) return '시술 이름은 60자까지 넣을 수 있어요.'
  if (patientInfoIn(t)) return '시술 이름에 전화번호나 주민등록번호 모양의 글자가 있어요.'
  if (others.some((o) => nameKey(o) === nameKey(t))) return '같은 이름의 시술이 이미 있어요. 띄어쓰기와 대소문자는 가리지 않아요.'
  return null
}

/** 건수 × 시술별 재료를 품목마다 더한다. 진료 목록으로 뺄 때 쓴다. */
export function materialsFor(counts: { lines: MaterialLine[]; count: number }[]): MaterialLine[] {
  const out = new Map<string, number>()
  for (const c of counts) for (const l of c.lines) out.set(l.item_id, round3((out.get(l.item_id) ?? 0) + l.qty * c.count))
  return [...out.entries()].map(([item_id, qty]) => ({ item_id, qty }))
}

// ---------- 다른 이름 ----------

/**
 * 품목의 다른 이름(거래명세서 등에 다르게 적힌 이름)을 더하기 전에 확인한다.
 * 띄어쓰기와 대소문자를 빼고 견주어, 다른 품목의 이름이나 다른 이름과 같으면 안 된다.
 */
export function aliasProblem(alias: string, itemId: string, items: { id: string; name: string; aliases: string[] }[]): string | null {
  const t = alias.trim()
  if (!t) return '다른 이름을 넣어 주세요.'
  if (t.length > 80) return '다른 이름은 80자까지 넣을 수 있어요.'
  if (patientInfoIn(t)) return '다른 이름에 전화번호나 주민등록번호 모양의 글자가 있어요.'
  const k = nameKey(t)
  const clash = items.find((i) => i.id !== itemId && [i.name, ...i.aliases].some((n) => nameKey(n) === k))
  return clash ? `'${clash.name}' 품목이 이미 쓰는 이름이에요.` : null
}

/** 이름으로 품목을 찾는다. 띄어쓰기와 대소문자를 무시하고 품목명이나 다른 이름과 같으면 그 품목이다. 쓰지 않는 품목은 찾지 않는다. */
export function findItemByName<T extends { name: string; aliases: string[]; active: boolean }>(items: T[], text: string): T | null {
  const k = nameKey(text)
  if (!k) return null
  return items.find((i) => i.active && [i.name, ...i.aliases].some((n) => nameKey(n) === k)) ?? null
}

// ---------- 저장 전 확인 ----------

export interface TxDraft {
  tx_date: string
  item_id: string
  kind: StockKind
  qty: number
  unit_cost: number | null
  lot_no: string
  expiry_date: string
  dept: string
  memo: string
}

/** 입출고 한 줄을 저장하기 전에 확인한다. */
export function txProblem(d: TxDraft, today: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d.tx_date)) return '날짜를 넣어 주세요.'
  if (d.tx_date > today) return '오늘보다 뒤의 날짜에는 기록을 넣을 수 없어요.'
  if (!d.item_id) return '품목을 골라 주세요.'
  if (!(MANUAL_KINDS as readonly string[]).includes(d.kind)) return "실사조정은 '재고 실사'에서 확정할 때만 생겨요."
  if (!Number.isFinite(d.qty) || d.qty <= 0) return '수량은 0보다 큰 숫자로 넣어 주세요.'
  if (round3(d.qty) !== d.qty) return '수량은 소수 셋째 자리까지 넣을 수 있어요.'
  if (d.kind === '입고') {
    if (d.unit_cost !== null && (!Number.isFinite(d.unit_cost) || d.unit_cost < 0)) return '단가는 0 이상의 숫자로 넣어 주세요.'
    if (d.expiry_date && !/^\d{4}-\d{2}-\d{2}$/.test(d.expiry_date)) return '유효기간을 날짜로 넣어 주세요.'
  } else if (d.unit_cost !== null || d.lot_no.trim() || d.expiry_date) return '단가, 제조번호, 유효기간은 입고에만 적어요.'
  const found = patientInfoIn(d.memo)
  if (found) return `메모에 ${found} 모양의 글자가 있어요. 재고 기록에는 환자의 이름과 연락처를 적지 않아요.`
  return null
}

export interface ItemDraft {
  name: string
  category: string
  code: string
  spec: string
  unit: string
  min_qty: number | null
  target_qty: number | null
  order_unit: number | null
  vendor_name: string
  vendor_contact: string
  location: string
  controlled: boolean
  active: boolean
  memo: string
  /** 다른 이름(거래명세서 등에 다르게 적힌 이름) */
  aliases: string[]
  /** 기준 단가. null이면 적어 둔 값을 그대로 둔다(단가를 볼 수 없는 사람이 고칠 때) */
  base_cost: number | null
}

const nonNeg = (v: number | null) => v === null || (Number.isFinite(v) && v >= 0)

/** 품목을 저장하기 전에 확인한다. categories를 주면 그 목록에 있는 분류여야 한다('기타'와 지금 쓰는 분류는 된다). */
export function itemProblem(d: ItemDraft, categories?: string[], current?: string): string | null {
  if (!d.name.trim()) return '품목명을 넣어 주세요.'
  if (!d.unit.trim()) return '단위를 넣어 주세요.'
  if (categories && d.category !== '기타' && d.category !== current && !categories.includes(d.category)) return '병원 설정에 없는 분류예요.'
  if (![d.min_qty, d.target_qty, d.order_unit, d.base_cost].every(nonNeg)) return '숫자 칸은 0 이상으로 넣어 주세요.'
  if (d.min_qty !== null && d.target_qty !== null && d.target_qty > 0 && d.target_qty < d.min_qty) return '적정 재고가 최소 재고보다 작아요.'
  if (d.order_unit !== null && d.order_unit === 0) return '발주 단위는 0보다 크게 넣거나 비워 주세요.'
  const found = patientInfoIn(d.memo)
  if (found) return `메모에 ${found} 모양의 글자가 있어요. 재고에는 환자의 이름과 연락처를 적지 않아요.`
  const keys = d.aliases.map(nameKey)
  if (keys.includes(nameKey(d.name))) return '다른 이름에 품목명과 같은 이름이 있어요.'
  if (new Set(keys).size !== keys.length) return '다른 이름에 같은 이름이 두 번 있어요.'
  return null
}

// ---------- 권한 ----------

export interface StockRights {
  /** 품목과 수량을 본다: 직원 이상(출퇴근 단말기는 보지 못한다) */
  view: boolean
  /** 입출고를 적고, 실사를 만들어 세고, 발주함 표시를 하고, 다른 이름을 더한다: 실장·팀장 이상과 '재고 입출고' 표시가 있는 직원 */
  write: boolean
  /** 품목을 넣고 고치고, 시술별 재료를 정하고, 실사를 확정한다: 실장·팀장 이상 */
  manage: boolean
  /** 단가와 재고 금액을 본다: 총괄실장 이상. 병원 설정에서 '대표원장만'으로 좁힐 수 있다 */
  cost: boolean
  /** 마약류·향정 표시를 바꾸고, 재확인과 관리자 확인을 한다: 총괄실장 이상 */
  admin: boolean
}

/** 단가와 재고 금액을 보는 사람(병원 설정의 stock.cost_viewer). admin: 총괄실장 이상, owner: 대표원장만 */
export type CostViewer = 'admin' | 'owner'

/** 지금 로그인한 사람이 재고에서 할 수 있는 일. DB의 함수와 RLS가 같은 규칙으로 막는다. */
export function stockRights(me: { role: Role; perms: PermTag[] }, costViewer: CostViewer = 'admin'): StockRights {
  const manage = roleAtLeast(me.role, 'manager')
  const admin = roleAtLeast(me.role, 'admin')
  return {
    view: roleAtLeast(me.role, 'staff'),
    write: manage || (me.role === 'staff' && me.perms.includes('stock')),
    manage,
    cost: costViewer === 'owner' ? me.role === 'owner' : admin,
    admin,
  }
}

/** 마약류·향정 품목의 화면에 붙이는 안내. 근거: 마약류 관리에 관한 법률 제11조·제12조, 같은 법 시행규칙 제21조·제23조(2026-12-09 확인). */
export const CONTROLLED_NOTE =
  '이 기록은 병원 안에서 수량을 맞춰 보는 용도예요. 마약류통합관리시스템(NIMS) 보고를 대신하지 않아요. 수량이 맞지 않으면 사고마약류 보고 대상일 수 있으니 원장님께 바로 알려 주세요.'

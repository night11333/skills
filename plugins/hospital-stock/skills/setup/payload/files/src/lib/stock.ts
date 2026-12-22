// 재고관리 자료 읽기·쓰기. 표는 읽기만 하고, 쓰기는 모두 DB 함수(supabase/migrations/stk_*.sql)를 부른다.
// 권한은 DB가 막는다. 여기서는 요청만 보낸다. 현재고는 DB의 보기(stock_levels)가 센 값을 읽는다.
// 수업에서 직접 만드는 화면(진료 목록으로 빼기, 거래명세서로 입고)은 여기의 useTreatmentMaterials, useAddUsage, useAddStockTx, useCloseOrder, useAddItemAlias를 쓴다.
import { useMemo } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { DEFAULT_SETTINGS } from '@/domain/settings'
import {
  expiredQty,
  nameKey,
  expiryLevel,
  remainingLots,
  reorderList,
  round3,
  stockRights,
  stockStatus,
  stockValue,
  type ExpiryLevel,
  type ItemDraft,
  type MaterialLine,
  type RemainingLot,
  type ReorderRow,
  type StockStatus,
  type TxDraft,
} from '@/domain/stock'
import { useMe } from './auth'
import { useSettings } from './data'
import { supabase } from './supabase'
import { useToday } from './today'
import type { StockCostRow, StockCountLineRow, StockCountRow, StockItemCheckRow, StockItemRow, StockLevelRow, StockLotRow, StockOrderRow, StockTreatmentRow, StockTxRow, TreatmentMaterialRow } from './stockTypes'

/** 한 번에 1,000줄까지만 오므로 끝까지 나눠 읽는다. */
async function readAll<T>(page: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += 1000) {
    const { data, error } = await page(from, from + 999)
    if (error) throw error
    const rows = (data ?? []) as T[]
    out.push(...rows)
    if (rows.length < 1000) return out
  }
}

/** 지금 로그인한 사람이 재고에서 할 수 있는 일과 병원 설정의 재고 기준 */
export function useStockRights() {
  const me = useMe()
  const settings = useSettings()
  const rules = settings.data?.stock ?? DEFAULT_SETTINGS.stock
  return useMemo(() => ({ ...stockRights(me, rules.cost_viewer), rules }), [me, rules])
}

// ---------- 읽기 ----------

const ITEM = 'id, name, category, code, spec, unit, min_qty, target_qty, order_unit, vendor_name, vendor_contact, location, controlled, active, memo, aliases, updated_at, updated_name'

export function useStockItems(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'items'],
    enabled,
    queryFn: () => readAll<StockItemRow>((a, b) => supabase.from('stock_items').select(ITEM).order('category').order('name').range(a, b)),
  })
}

/** 품목마다의 현재고. DB가 센다. */
export function useStockLevels(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'levels'],
    enabled,
    queryFn: () => readAll<StockLevelRow>((a, b) => supabase.from('stock_levels').select('item_id, qty, in_qty, out_qty, adj_qty, used_qty, use30, use90, last_tx_date').order('item_id').range(a, b)),
  })
}

/** 품목마다의 단가. 단가를 보는 사람에게만 온다(나머지는 빈 목록). */
export function useStockCosts(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'costs'],
    enabled,
    queryFn: () => readAll<StockCostRow>((a, b) => supabase.from('stock_costs').select('item_id, base_cost, last_cost, last_cost_date, unit_cost').order('item_id').range(a, b)),
  })
}

/** 취소하지 않은 입고분 모두. 유효기간별 남은 수량을 어림하는 데 쓴다. */
export function useStockLots(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'lots'],
    enabled,
    queryFn: () => readAll<StockLotRow>((a, b) => supabase.from('stock_tx').select('item_id, tx_date, qty, lot_no, expiry_date').eq('kind', '입고').eq('status', '정상').order('tx_date').order('id').range(a, b)),
  })
}

const TX = 'id, tx_date, item_id, kind, qty, delta, lot_no, expiry_date, dept, memo, source, count_id, status, cancel_reason, canceled_at, canceled_name, created_at, created_by, created_name, cost:stock_tx_costs(unit_cost)'

/** 기간 안의 재고 기록(취소한 줄도 함께 온다) */
export function useStockTx(from: string, to: string, enabled = true) {
  return useQuery({
    queryKey: ['stock', 'tx', from, to],
    enabled,
    queryFn: () => readAll<StockTxRow>((a, b) => supabase.from('stock_tx').select(TX).gte('tx_date', from).lte('tx_date', to).order('tx_date', { ascending: false }).order('created_at', { ascending: false }).order('id').range(a, b)),
  })
}

/** 한 품목의 최근 기록 100줄(품목 상세 창) */
export function useStockTxOfItem(itemId: string | null) {
  return useQuery({
    queryKey: ['stock', 'tx-item', itemId],
    enabled: Boolean(itemId),
    queryFn: async () => {
      const { data, error } = await supabase.from('stock_tx').select(TX).eq('item_id', itemId!).order('tx_date', { ascending: false }).order('created_at', { ascending: false }).limit(100)
      if (error) throw error
      return (data ?? []) as unknown as StockTxRow[]
    },
  })
}


export function useStockCounts(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'counts'],
    enabled,
    queryFn: () =>
      readAll<StockCountRow>((a, b) =>
        supabase.from('stock_counts').select('id, count_date, status, memo, created_at, created_name, confirmed_on, confirmed_at, confirmed_name, canceled_at, canceled_name, cancel_reason').order('created_at', { ascending: false }).range(a, b),
      ),
  })
}

export function useStockCountLines(countId: string | null) {
  return useQuery({
    queryKey: ['stock', 'count-lines', countId],
    enabled: Boolean(countId),
    queryFn: () =>
      readAll<StockCountLineRow>((a, b) => supabase.from('stock_count_lines').select('id, count_id, item_id, book_qty, actual_qty, diff, reason, rechecked_at, rechecked_name, updated_at, updated_name').eq('count_id', countId!).order('id').range(a, b)),
  })
}

/** 마약류·향정 품목의 관리자 확인(새것부터) */
export function useStockChecks(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'checks'],
    enabled,
    queryFn: () => readAll<StockItemCheckRow>((a, b) => supabase.from('stock_item_checks').select('id, item_id, book_qty, actual_qty, note, count_id, checked_at, checked_name').order('checked_at', { ascending: false }).range(a, b)),
  })
}

/** 열려 있는 발주함 표시(입고 대기) */
export function useStockOrders(enabled = true) {
  return useQuery({
    queryKey: ['stock', 'orders'],
    enabled,
    queryFn: () => readAll<StockOrderRow>((a, b) => supabase.from('stock_orders').select('id, item_id, qty, ordered_on, memo, status, created_at, created_name, closed_at, closed_name').eq('status', '발주').order('ordered_on').range(a, b)),
  })
}

/** 시술 하나와 그 시술 1건에 쓰는 재료 */
export interface TreatmentWithMaterials extends StockTreatmentRow {
  lines: MaterialLine[]
}

/**
 * 시술별 재료표. 시술(쓰지 않는 시술 포함)마다 재료 줄(쓰는 줄만)을 묶어 준다.
 * of(이름)은 띄어쓰기와 대소문자를 무시하고 쓰는 시술을 찾는다. 진료 목록의 진료 항목을 견줄 때 쓴다.
 */
export function useTreatmentMaterials(enabled = true) {
  const treatments = useQuery({
    queryKey: ['stock', 'treatments'],
    enabled,
    queryFn: () => readAll<StockTreatmentRow>((a, b) => supabase.from('stock_treatments').select('id, name, active, updated_at, updated_name').order('name').range(a, b)),
  })
  const materials = useQuery({
    queryKey: ['stock', 'treatment-materials'],
    enabled,
    queryFn: () => readAll<TreatmentMaterialRow>((a, b) => supabase.from('treatment_materials').select('id, treatment_id, item_id, qty, active').eq('active', true).order('id').range(a, b)),
  })
  const list = useMemo<TreatmentWithMaterials[]>(() => {
    const by = new Map<string, MaterialLine[]>()
    for (const r of materials.data ?? []) by.set(r.treatment_id, [...(by.get(r.treatment_id) ?? []), { item_id: r.item_id, qty: Number(r.qty) }])
    return (treatments.data ?? []).map((t) => ({ ...t, lines: by.get(t.id) ?? [] }))
  }, [treatments.data, materials.data])
  const of = (name: string) => list.find((t) => t.active && nameKey(t.name) === nameKey(name)) ?? null
  return {
    data: treatments.data && materials.data ? list : undefined,
    isLoading: treatments.isLoading || materials.isLoading,
    error: treatments.error ?? materials.error,
    of,
  }
}

// ---------- 재고 현황판: 읽은 것을 품목마다 한 줄로 모은다 ----------

export interface BoardRow {
  item: StockItemRow
  /** 현재고(장부) */
  qty: number
  /** 유효기간이 지난 것으로 보이는 수량 */
  expired: number
  /** 쓸 수 있는 재고 = 현재고 − 유효기간이 지난 수량 */
  usable: number
  status: StockStatus
  use30: number
  use90: number
  /** 지금 쓰는 속도로 버티는 날 수. 최근 30일에 쓴 적이 없으면 null */
  daysCover: number | null
  lots: RemainingLot[]
  /** 유효기간이 가장 가까운 입고분 */
  nearest: RemainingLot | null
  expiry: ExpiryLevel
  /** 발주해 놓고 아직 들어오지 않은 수량 */
  onOrder: number
  order: StockOrderRow | null
  /** 단가와 재고 금액. 총괄실장 이상에게만 값이 있다 */
  unitCost: number | null
  value: number | null
  lastCheck: StockItemCheckRow | null
  lastTxDate: string | null
}

export function buildBoard(i: {
  items: StockItemRow[]
  levels: StockLevelRow[]
  lots: StockLotRow[]
  costs: StockCostRow[]
  orders: StockOrderRow[]
  checks: StockItemCheckRow[]
  today: string
  expiryDays: number
  showCost: boolean
}): BoardRow[] {
  const level = new Map(i.levels.map((l) => [l.item_id, l]))
  const cost = new Map(i.costs.map((c) => [c.item_id, c]))
  const order = new Map(i.orders.filter((o) => o.status === '발주').map((o) => [o.item_id, o]))
  const lots = new Map<string, StockLotRow[]>()
  for (const l of i.lots) lots.set(l.item_id, [...(lots.get(l.item_id) ?? []), l])
  const check = new Map<string, StockItemCheckRow>()
  for (const c of i.checks) if (!check.has(c.item_id) || c.checked_at > check.get(c.item_id)!.checked_at) check.set(c.item_id, c)

  return i.items.map((item) => {
    const lv = level.get(item.id)
    const qty = Number(lv?.qty ?? 0)
    const remaining = remainingLots(qty, (lots.get(item.id) ?? []).map((l) => ({ ...l, qty: Number(l.qty) })), i.today)
    const expired = expiredQty(remaining)
    const usable = round3(qty - expired)
    const use30 = Number(lv?.use30 ?? 0)
    const withExpiry = remaining.filter((l) => l.daysLeft !== null)
    const nearest = withExpiry[0] ?? null
    const c = cost.get(item.id)
    const unitCost = i.showCost ? Number(c?.unit_cost ?? 0) : null
    const o = order.get(item.id) ?? null
    return {
      item,
      qty,
      expired,
      usable,
      status: stockStatus(usable, item.min_qty === null ? null : Number(item.min_qty)),
      use30,
      use90: Number(lv?.use90 ?? 0),
      daysCover: use30 > 0 ? Math.floor(Math.max(0, usable) / (use30 / 30)) : null,
      lots: remaining,
      nearest,
      expiry: nearest ? expiryLevel(nearest.daysLeft, i.expiryDays) : null,
      onOrder: o ? Number(o.qty) : 0,
      order: o,
      unitCost,
      value: unitCost === null ? null : stockValue(qty, unitCost),
      lastCheck: check.get(item.id) ?? null,
      lastTxDate: lv?.last_tx_date ?? null,
    }
  })
}

/** 발주 필요와 입고 대기. 쓰는 품목만 본다. */
export function boardReorder(rows: BoardRow[]): { need: ReorderRow[]; waiting: ReorderRow[] } {
  const by = new Map(rows.map((r) => [r.item.id, r]))
  return reorderList(
    rows.map((r) => ({
      id: r.item.id,
      name: r.item.name,
      active: r.item.active,
      min_qty: r.item.min_qty === null ? null : Number(r.item.min_qty),
      target_qty: r.item.target_qty === null ? null : Number(r.item.target_qty),
      order_unit: r.item.order_unit === null ? null : Number(r.item.order_unit),
      vendor_name: r.item.vendor_name,
    })),
    (id) => {
      const r = by.get(id)!
      return { usable: r.usable, use90: r.use90, onOrder: r.onOrder }
    },
  )
}

/** 재고 현황판. 화면 여러 곳(재고 현황, 발주, 대시보드, 알림)이 같이 쓴다. */
export function useStockBoard(enabled = true) {
  const today = useToday()
  const rights = useStockRights()
  const on = enabled && rights.view
  const items = useStockItems(on)
  const levels = useStockLevels(on)
  const lots = useStockLots(on)
  const costs = useStockCosts(on && rights.cost)
  const orders = useStockOrders(on)
  const checks = useStockChecks(on)
  const ready = Boolean(items.data && levels.data && lots.data && orders.data && checks.data && (!rights.cost || costs.data))
  const rows = useMemo(
    () =>
      ready
        ? buildBoard({ items: items.data!, levels: levels.data!, lots: lots.data!, costs: costs.data ?? [], orders: orders.data!, checks: checks.data!, today, expiryDays: rights.rules.expiry_days, showCost: rights.cost })
        : [],
    [ready, items.data, levels.data, lots.data, costs.data, orders.data, checks.data, today, rights.rules.expiry_days, rights.cost],
  )
  const reorder = useMemo(() => boardReorder(rows), [rows])
  return {
    rows,
    reorder,
    rights,
    today,
    ready,
    isLoading: on && !ready && !items.error && !levels.error,
    error: items.error ?? levels.error ?? lots.error ?? orders.error ?? checks.error ?? costs.error,
  }
}

// ---------- 쓰기 ----------

function useRefreshStock() {
  const qc = useQueryClient()
  return () => qc.invalidateQueries({ queryKey: ['stock'] })
}

/** 화면의 품목 초안을 DB 함수에 보낼 꼴로 바꾼다. 기준 단가를 볼 수 없는 사람은 그 칸을 보내지 않는다(DB가 그대로 둔다). 다른 이름도 함께 보낸다. */
const itemPayload = (d: ItemDraft, sendCost: boolean) => {
  const { base_cost, ...rest } = d
  return sendCost ? { ...rest, base_cost: base_cost ?? 0 } : rest
}

export function useStockItemSave() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { id: string | null; data: ItemDraft; sendCost: boolean }) => {
      const { data, error } = await supabase.rpc('stock_item_save', { p_id: v.id, p_data: itemPayload(v.data, v.sendCost) })
      if (error) throw error
      return data as string
    },
    onSuccess: refresh,
  })
}

/**
 * 재고 기록(입고·출고·사용·폐기·반품)을 넣는다. 한 번에 여러 줄.
 * 입고에는 단가(unit_cost), 유효기간(expiry_date), 제조번호·로트(lot_no)를 함께 적을 수 있다. 입고를 넣으면 그 품목의 열린 발주함 표시가 DB에서 닫힌다.
 */
export function useAddStockTx() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (rows: TxDraft[]) => {
      const { data, error } = await supabase.rpc('stock_tx_add', { p_rows: rows })
      if (error) throw error
      return data as number
    },
    onSuccess: refresh,
  })
}

export function useStockTxCancel() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { id: string; reason: string }) => {
      const { error } = await supabase.rpc('stock_tx_cancel', { p_id: v.id, p_reason: v.reason })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useCountStart() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async ({ memo }: { memo: string }) => {
      const { data, error } = await supabase.rpc('stock_count_start', { p_memo: memo || null })
      if (error) throw error
      return data as string
    },
    onSuccess: refresh,
  })
}

export interface CountLineInput {
  item_id: string
  actual_qty: number | null
  reason: string
}

export function useCountSave() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { id: string; lines: CountLineInput[] }) => {
      const { error } = await supabase.rpc('stock_count_save', { p_id: v.id, p_lines: v.lines })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useCountRecheck() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { lineId: string; on: boolean }) => {
      const { error } = await supabase.rpc('stock_count_recheck', { p_line_id: v.lineId, p_on: v.on })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useCountConfirm() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc('stock_count_confirm', { p_id: id })
      if (error) throw error
      return data as number
    },
    onSuccess: refresh,
  })
}

export function useCountCancel() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { id: string; reason: string }) => {
      const { error } = await supabase.rpc('stock_count_cancel', { p_id: v.id, p_reason: v.reason || null })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/** 마약류·향정 품목의 관리자 확인을 남긴다(총괄실장 이상). */
export function useStockItemCheck() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { itemId: string; actual: number; note: string }) => {
      const { error } = await supabase.rpc('stock_item_check', { p_item: v.itemId, p_actual: v.actual, p_note: v.note || null })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

export function useOrderMark() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (rows: { item_id: string; qty: number; memo?: string }[]) => {
      const { data, error } = await supabase.rpc('stock_order_mark', { p_rows: rows })
      if (error) throw error
      return data as number
    },
    onSuccess: refresh,
  })
}

/**
 * 발주함 표시를 닫는다. status는 '입고'(받았음) 또는 '취소'(발주를 거둠).
 * 이미 닫힌 표시면 아무 일도 하지 않는다(입고를 넣으면 DB가 먼저 닫기 때문이다). 닫았으면 true를 돌려준다.
 */
export function useCloseOrder() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { id: string; status: '입고' | '취소' }) => {
      const { data, error } = await supabase.rpc('stock_order_close', { p_id: v.id, p_status: v.status })
      if (error) throw error
      return data as boolean
    },
    onSuccess: refresh,
  })
}

/** 품목에 다른 이름을 더한다(거래명세서 등에 다르게 적힌 이름). 다른 품목이 쓰는 이름이면 DB가 거절한다. */
export function useAddItemAlias() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { itemId: string; alias: string }) => {
      const { error } = await supabase.rpc('stock_item_alias_add', { p_item: v.itemId, p_alias: v.alias })
      if (error) throw error
    },
    onSuccess: refresh,
  })
}

/**
 * 시술에 쓴 재료를 '시술 사용' 기록으로 한꺼번에 뺀다. 한 날짜에 여러 품목.
 * rows: [{ item_id, qty }]. memo는 모든 줄에 같이 적힌다(예: '진료 목록 (2027-01-15)').
 * 같은 날짜에 진료 목록으로 뺀 줄이 이미 있으면 DB가 거절한다. 사람에게 한 번 더 묻고 넣겠다고 하면 again: true로 보낸다.
 * 이미 뺀 날짜인지는 useStockTx(날짜, 날짜)에서 kind '시술 사용', source '진료 목록', status '정상'인 줄이 있는지로 본다.
 */
export function useAddUsage() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { date: string; rows: MaterialLine[]; memo: string; again?: boolean }) => {
      const { data, error } = await supabase.rpc('stock_usage_add', { p_date: v.date, p_rows: v.rows, p_memo: v.memo || null, p_again: v.again ?? false })
      if (error) throw error
      return data as number
    },
    onSuccess: refresh,
  })
}

/** 시술 하나를 넣거나 고친다(이름, 쓰는지, 1건에 쓰는 재료). 실장·팀장 이상만 한다. 새로 넣으면 번호를 돌려준다. */
export function useSaveTreatment() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (v: { id: string | null; name: string; active: boolean; lines: MaterialLine[] }) => {
      const { data, error } = await supabase.rpc('stock_treatment_save', { p_id: v.id, p_name: v.name, p_active: v.active, p_lines: v.lines })
      if (error) throw error
      return data as string
    },
    onSuccess: refresh,
  })
}

/** 시술별 재료표 파일을 한꺼번에 넣는다. 시술마다 재료를 파일 내용으로 바꾼다. 넣은 시술 수를 돌려준다. */
export function useImportTreatments() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (rows: { name: string; lines: MaterialLine[] }[]) => {
      const { data, error } = await supabase.rpc('stock_treatments_import', { p_rows: rows })
      if (error) throw error
      return data as number
    },
    onSuccess: refresh,
  })
}

/** 품목 파일을 한꺼번에 넣는다. 한 줄이라도 틀리면 한 줄도 넣지 않는다. 넣은 품목 수를 돌려준다. */
export function useImportItems() {
  const refresh = useRefreshStock()
  return useMutation({
    mutationFn: async (rows: Record<string, unknown>[]) => {
      const { data, error } = await supabase.rpc('stock_items_import', { p_rows: rows })
      if (error) throw error
      return data as number
    },
    onSuccess: refresh,
  })
}

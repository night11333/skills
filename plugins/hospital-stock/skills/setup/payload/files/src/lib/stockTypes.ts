// 재고관리 표의 한 줄 모양. DB 표(supabase/migrations/stk_01_stock.sql, stk_02_treatments.sql)와 칸 이름이 같다.
import type { StockKind } from '@/domain/stock'

/** 재고 품목 한 줄. 금액(기준 단가)은 이 표에 없다(StockCostRow). */
export interface StockItemRow {
  id: string
  name: string
  category: string
  code: string | null
  spec: string | null
  unit: string
  min_qty: number | null
  target_qty: number | null
  order_unit: number | null
  vendor_name: string | null
  vendor_contact: string | null
  location: string | null
  /** 마약류·향정 표시 */
  controlled: boolean
  active: boolean
  memo: string | null
  /** 다른 이름: 거래명세서 등에 다르게 적힌 이름. 이름 맞추기에 쓴다 */
  aliases: string[]
  updated_at: string
  updated_name: string | null
}

/** 품목마다의 현재고(DB의 보기 stock_levels). DB가 재고 기록에서 센다. */
export interface StockLevelRow {
  item_id: string
  qty: number
  in_qty: number
  out_qty: number
  adj_qty: number
  used_qty: number
  use30: number
  use90: number
  last_tx_date: string | null
}

/** 품목마다의 단가(DB의 보기 stock_costs). 단가를 보는 사람에게만 온다. */
export interface StockCostRow {
  item_id: string
  base_cost: number
  last_cost: number | null
  last_cost_date: string | null
  /** 0원보다 큰 가장 최근 입고 단가, 없으면 기준 단가 */
  unit_cost: number
}

/** 재고 기록이 어디서 생겼는지. 직접: 손으로 넣음, 실사: 실사 확정, 진료 목록: 진료 목록이나 시술별 재료로 뺌 */
export type StockTxSource = '직접' | '실사' | '진료 목록'

/** 재고 기록 한 줄. 계산에 쓰는 칸의 모양은 src/domain/stock.ts의 StockTxLike와 같다. */
export interface StockTxRow {
  id: string
  tx_date: string
  item_id: string
  kind: StockKind
  qty: number
  delta: number
  lot_no: string | null
  expiry_date: string | null
  dept: string | null
  memo: string | null
  source: StockTxSource
  count_id: string | null
  status: '정상' | '취소'
  cancel_reason: string | null
  canceled_at: string | null
  canceled_name: string | null
  created_at: string
  created_by: string | null
  created_name: string | null
  /** 입고 단가. 단가를 보는 사람에게만 온다 */
  cost?: { unit_cost: number } | { unit_cost: number }[] | null
}

/** 입고분 한 줄(유효기간별 남은 수량을 어림하는 데 쓴다) */
export interface StockLotRow {
  item_id: string
  tx_date: string
  qty: number
  lot_no: string | null
  expiry_date: string | null
}

export interface StockCountRow {
  id: string
  count_date: string
  status: '작성중' | '확정' | '취소'
  memo: string | null
  created_at: string
  created_name: string | null
  confirmed_on: string | null
  confirmed_at: string | null
  confirmed_name: string | null
  canceled_at: string | null
  canceled_name: string | null
  cancel_reason: string | null
}

export interface StockCountLineRow {
  id: string
  count_id: string
  item_id: string
  book_qty: number
  actual_qty: number | null
  diff: number | null
  reason: string | null
  rechecked_at: string | null
  rechecked_name: string | null
  updated_at: string
  updated_name: string | null
}

/** 마약류·향정 품목의 관리자 확인 */
export interface StockItemCheckRow {
  id: string
  item_id: string
  book_qty: number
  actual_qty: number
  note: string | null
  count_id: string | null
  checked_at: string
  checked_name: string | null
}

/** 발주함 표시 */
export interface StockOrderRow {
  id: string
  item_id: string
  qty: number
  ordered_on: string
  memo: string | null
  status: '발주' | '입고' | '취소'
  created_at: string
  created_name: string | null
  closed_at: string | null
  closed_name: string | null
}

/** 시술 목록 한 줄(재고에서 재료를 빼려고 쓰는 시술 이름). 매출의 시술·가격표와는 따로다. */
export interface StockTreatmentRow {
  id: string
  name: string
  active: boolean
  updated_at: string
  updated_name: string | null
}

/** 시술 1건에 쓰는 재료 한 줄 */
export interface TreatmentMaterialRow {
  id: string
  treatment_id: string
  item_id: string
  qty: number
  active: boolean
}

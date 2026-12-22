// 재고 파일 읽기 규칙: 품목 파일(재고 대장)과 시술별 재료표 파일을 줄마다 확인하고, DB 함수에 보낼 모양으로 바꾼다.
// - 파일은 브라우저에서만 읽는다. 여기서는 글자 표(줄과 칸)로 바뀐 것을 받는다(src/lib/readTable.ts).
// - 새 줄만 넣는다. 한 줄이라도 빨간 줄(오류)이 있으면 넣지 않는다.
// - 주민등록번호, 연락처, 주소, 계좌, 환자에 관한 열은 읽지 않고 고를 수도 없다.
// DB 함수(supabase/migrations/stk_03_items_import.sql의 stock_items_import, stk_02_treatments.sql의 stock_treatments_import)가 같은 규칙을 한 번 더 본다.
import { parseDate } from './attendanceImport'
import { nameKey, patientInfoIn, round3 } from './stock'

/** 한 번에 넣는 줄 수의 끝. DB 함수도 같은 수를 본다 */
export const STOCK_IMPORT_MAX_ROWS = 1000

export interface StockImportField {
  key: string
  /** 양식의 열 이름 */
  label: string
  required?: boolean
  /** 파일의 열 이름을 보고 짐작하는 모양(빈칸을 뺀 글자에 견준다) */
  hint: RegExp
  /** 양식의 '적는 법' 시트에 쓰는 설명 */
  help: string
}

export const ITEM_FIELDS: StockImportField[] = [
  { key: 'name', label: '품목명', required: true, hint: /^(품목명|품목|품명|제품명|재료명)$/, help: '품목의 이름. 같은 이름은 한 번만' },
  { key: 'category', label: '분류', hint: /^(분류|품목분류|카테고리)$/, help: '병원 설정에 적어 둔 품목 분류. 비우면 기타' },
  { key: 'aliases', label: '다른 이름', hint: /^(다른이름|별칭|다른품목명|거래처품목명)$/, help: '거래명세서 등에 다르게 적힌 이름. 여럿이면 쉼표로 나눠요' },
  { key: 'code', label: '코드', hint: /^(코드|품목코드)$/, help: '병원이 쓰는 코드. 없으면 비워요' },
  { key: 'spec', label: '규격', hint: /^규격$/, help: '예: 1mL 100개입' },
  { key: 'unit', label: '단위', required: true, hint: /^단위$/, help: '세는 말. 예: 개, 병, 박스' },
  { key: 'min_qty', label: '최소 재고', hint: /^(최소재고|안전재고|최소수량|최소)$/, help: '이 수량 이하가 되면 알려 줘요' },
  { key: 'target_qty', label: '적정 재고', hint: /^(적정재고|적정수량|적정)$/, help: '발주할 때 채우려는 수량' },
  { key: 'order_unit', label: '발주 단위', hint: /^(발주단위|주문단위)$/, help: '한 번에 묶어서 사는 수량. 예: 10' },
  { key: 'vendor_name', label: '거래처', hint: /^(거래처|거래처명|공급처|구매처|업체|업체명)$/, help: '사는 곳의 이름' },
  { key: 'location', label: '보관 위치', hint: /^(보관위치|위치|보관장소)$/, help: '예: 1번 냉장고' },
  { key: 'controlled', label: '마약류·향정', hint: /^(마약류·?향정|마약류|향정)(여부)?$/, help: '해당하면 예, 아니면 비워요' },
  { key: 'base_cost', label: '기준 단가', hint: /^(기준단가|단가|매입단가|구매단가|입고단가)(\(원\))?$/, help: '단위 하나의 값(원). 단가를 보는 사람만 봐요' },
  { key: 'now_qty', label: '지금 있는 수량', hint: /^(지금있는수량|현재고|현재수량|재고수량|재고|수량)$/, help: '오늘 세어 본 수량. 0이면 비워요' },
  { key: 'expiry_date', label: '유효기간', hint: /^(유효기간|유효기한|사용기한|유통기한)$/, help: '지금 있는 것 가운데 가장 빠른 날짜. 예: 2027-06-30' },
]

export const MATERIAL_FIELDS: StockImportField[] = [
  { key: 'treatment', label: '시술명', required: true, hint: /^(시술명|시술|시술이름|진료항목|항목)$/, help: '진료 목록에 적히는 시술 이름. 띄어쓰기는 가리지 않아요' },
  { key: 'item', label: '품목명', required: true, hint: /^(품목명|품목|재료|재료명)$/, help: '품목 관리에 있는 품목명이나 다른 이름' },
  { key: 'qty', label: '1건당 수량', required: true, hint: /^(1건당수량|건당수량|수량|사용량|소요량)$/, help: '시술 1건에 쓰는 양. 소수 셋째 자리까지' },
  { key: 'unit', label: '단위', hint: /^단위$/, help: '확인용이에요. 품목의 단위와 다르면 알려 줘요' },
]

/** 읽지 않는 열. 파일에 있어도 DB로 보내지 않고, 열 맞추기에서도 고를 수 없다 */
const BLOCKED = /주민|생년월일|생일|연락처|전화|휴대폰|핸드폰|이메일|메일|e-?mail|주소|계좌|은행|환자|고객명|고객이름|차트|급여|연봉|월급|기본급|시급|비밀번호|password/i
export const isBlockedColumn = (header: string) => BLOCKED.test(header.replace(/\s+/g, ''))

/** 열 맞추기: 칸의 key마다 파일의 몇 번째 열인지. 없으면 -1 */
export type ColumnMap = Record<string, number>

export function guessColumns(fields: StockImportField[], header: readonly string[]): ColumnMap {
  const map: ColumnMap = {}
  const used = new Set<number>()
  const names = header.map((h) => (h ?? '').replace(/\s+/g, '').replace(/\*$/, ''))
  for (const f of fields) {
    const own = f.label.replace(/\s+/g, '')
    let i = names.findIndex((n, k) => !used.has(k) && n === own)
    if (i < 0) i = names.findIndex((n, k) => !used.has(k) && !isBlockedColumn(n) && f.hint.test(n))
    map[f.key] = i
    if (i >= 0) used.add(i)
  }
  return map
}

/** 열 이름이 있는 줄을 찾는다. 맨 위에 제목 줄이 있는 파일이 많아서 앞의 10줄을 본다. 못 찾으면 첫 줄로 본다. */
export function findHeaderRow(fields: StockImportField[], rows: readonly string[][]): number {
  const must = fields.filter((f) => f.required).map((f) => f.key)
  let best = 0
  let score = 0
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const map = guessColumns(fields, rows[i])
    const hit = Object.values(map).filter((n) => n >= 0).length
    const s = hit + (must.every((k) => map[k] >= 0) ? 100 : 0)
    if (s > score) {
      best = i
      score = s
    }
  }
  return best
}

/** 파일에 있지만 넣지 않는 열. blocked는 개인정보라 읽지 않는 열이다 */
export function unusedColumns(header: readonly string[], map: ColumnMap): { name: string; blocked: boolean }[] {
  const used = new Set(Object.values(map))
  return header
    .map((name, i) => ({ name: (name ?? '').trim(), blocked: isBlockedColumn(name ?? ''), i }))
    .filter((c) => c.name && !used.has(c.i))
    .map(({ name, blocked }) => ({ name, blocked }))
}

/** 숫자: 쉼표와 '원'을 뺀다. 빈칸은 null, 숫자가 아니면 undefined */
export function parseAmount(raw: string): number | null | undefined {
  const t = raw.replace(/[,\s₩]/g, '').replace(/원$/, '')
  if (!t) return null
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined
}

const YES = /^(o|y|yes|true|1|예|네|해당|있음|○|ㅇ)$/i
const NO = /^(x|n|no|false|0|아니오|아니요|해당없음|없음|×)$/i

/** 예/아니오. 빈칸은 null, 읽을 수 없으면 undefined */
export function parseYesNo(raw: string): boolean | null | undefined {
  const t = raw.trim()
  if (!t) return null
  if (YES.test(t)) return true
  if (NO.test(t)) return false
  return undefined
}

const decimals = (n: number) => (String(n).split('.')[1] ?? '').length

// ---------- 줄 확인 ----------

export interface ImportLine<R> {
  /** 파일에서 몇 번째 줄인지(1부터) */
  line: number
  /** 화면에 보여 주는 값(필드 차례대로) */
  cells: string[]
  errors: string[]
  /** 넣을 수는 있지만 확인하면 좋은 것 */
  notes: string[]
  row: R
}

export interface ImportCheck<R> {
  lines: ImportLine<R>[]
  errorLines: number
  /** 파일 전체의 문제(줄이 너무 많음, 꼭 있어야 하는 열이 없음). 있으면 넣지 못한다 */
  problem: string | null
}

/** 넣을 수 있는지: 파일 전체의 문제도, 빨간 줄도 없어야 한다 */
export const canImport = (c: ImportCheck<unknown> | null): boolean => Boolean(c && !c.problem && c.errorLines === 0 && c.lines.length > 0)

/** 열 맞추기를 확인하고, 줄마다 make를 불러 확인한다. 빈 줄은 건너뛴다. */
function checkTable<R>(fields: StockImportField[], rows: readonly string[][], headerRow: number, map: ColumnMap, make: (at: (key: string) => string, errors: string[], notes: string[], line: number) => R): ImportCheck<R> {
  const missing = fields.filter((f) => f.required && (map[f.key] ?? -1) < 0).map((f) => f.label)
  if (missing.length) return { lines: [], errorLines: 0, problem: `꼭 있어야 하는 열을 골라 주세요: ${missing.join(', ')}` }
  const picked = Object.values(map).filter((i) => i >= 0)
  if (new Set(picked).size !== picked.length) return { lines: [], errorLines: 0, problem: '같은 열을 두 칸에 골랐어요. 열 맞추기를 확인해 주세요.' }
  if (picked.some((i) => isBlockedColumn(rows[headerRow]?.[i] ?? ''))) return { lines: [], errorLines: 0, problem: '개인정보가 들어 있는 열은 고를 수 없어요.' }
  const lines: ImportLine<R>[] = []
  rows.forEach((cells, i) => {
    if (i <= headerRow) return
    const at = (key: string) => ((map[key] ?? -1) >= 0 ? String(cells[map[key]] ?? '').trim() : '')
    const values = fields.map((f) => at(f.key))
    if (values.every((v) => !v)) return
    const line = i + 1
    const errors: string[] = []
    const notes: string[] = []
    for (const f of fields) {
      const v = at(f.key)
      if (f.required && !v) errors.push(`${f.label} 칸이 비어 있어요`)
      const info = patientInfoIn(v)
      if (info) errors.push(`${f.label}에 ${info} 모양의 글자가 있어요`)
    }
    lines.push({ line, cells: values, errors, notes, row: make(at, errors, notes, line) })
  })
  const problem = lines.length === 0 ? '넣을 줄이 없어요.' : lines.length > STOCK_IMPORT_MAX_ROWS ? `한 번에 ${STOCK_IMPORT_MAX_ROWS.toLocaleString('ko-KR')}줄까지 넣을 수 있어요. 파일을 나눠 주세요.` : null
  return { lines, errorLines: lines.filter((l) => l.errors.length).length, problem }
}

/** 숫자 칸 하나. 0 이상이고 소수 자리와 위쪽 끝을 지켜야 한다 */
function amount(raw: string, label: string, places: number, max: number, errors: string[]): number | null {
  const n = parseAmount(raw)
  if (n === null) return null
  if (n === undefined || n < 0 || n > max || decimals(n) > places) {
    errors.push(`${label} 값을 확인해 주세요`)
    return null
  }
  return n
}

// ---------- 품목 파일 ----------

/** DB 함수(stock_items_import)에 보내는 품목 한 줄 */
export interface ItemImportRow {
  line: number
  name: string
  category: string
  aliases: string[]
  code: string | null
  spec: string | null
  unit: string
  min_qty: number | null
  target_qty: number | null
  order_unit: number | null
  vendor_name: string | null
  location: string | null
  controlled: boolean
  base_cost: number | null
  /** 지금 있는 수량. 오늘 날짜의 입고 한 줄로 들어간다 */
  now_qty: number | null
  expiry_date: string | null
}

export interface ItemImportContext {
  today: string
  /** 이미 있는 품목(이름과 다른 이름). 겹치는 줄을 찾는 데 쓴다 */
  items: { name: string; aliases: string[] }[]
  /** 병원 설정의 품목 분류 */
  categories: string[]
}

const QTY_MAX = 99_999_999

export function checkItemRows(rows: readonly string[][], headerRow: number, map: ColumnMap, ctx: ItemImportContext): ImportCheck<ItemImportRow> {
  const taken = new Map<string, string>()
  for (const it of ctx.items) for (const n of [it.name, ...it.aliases]) taken.set(nameKey(n), it.name)
  const seen = new Map<string, number>()
  return checkTable(ITEM_FIELDS, rows, headerRow, map, (at, errors, notes, line) => {
    const name = at('name')
    const aliases = [...new Set(at('aliases').split(/[,;\n]/).map((a) => a.trim()).filter(Boolean))]
    for (const n of [name, ...aliases].filter(Boolean)) {
      const k = nameKey(n)
      const owner = taken.get(k)
      if (owner) errors.push(owner === n ? '같은 이름의 품목이 이미 있어요' : `'${n}'은 이미 있는 품목 '${owner}'의 이름이에요`)
      const first = seen.get(k)
      if (first !== undefined && first !== line) errors.push(`'${n}'이 ${first}번째 줄과 같아요(띄어쓰기와 대소문자는 가리지 않아요)`)
      else seen.set(k, line)
    }
    const category = at('category')
    if (category && category !== '기타' && !ctx.categories.includes(category)) errors.push('병원 설정에 없는 분류예요')
    const min = amount(at('min_qty'), '최소 재고', 3, QTY_MAX, errors)
    const target = amount(at('target_qty'), '적정 재고', 3, QTY_MAX, errors)
    const order = amount(at('order_unit'), '발주 단위', 3, QTY_MAX, errors)
    const cost = amount(at('base_cost'), '기준 단가', 2, 2_000_000_000, errors)
    const now = amount(at('now_qty'), '지금 있는 수량', 3, QTY_MAX, errors)
    if (order === 0) errors.push('발주 단위는 0보다 크게 적거나 비워 주세요')
    if (min !== null && target !== null && target > 0 && target < min) errors.push('적정 재고가 최소 재고보다 작아요')
    const controlled = parseYesNo(at('controlled'))
    if (controlled === undefined) errors.push('마약류·향정은 예나 아니오로 적어 주세요')
    const expiry = at('expiry_date') ? parseDate(at('expiry_date')) : null
    if (at('expiry_date') && !expiry) errors.push('유효기간을 읽을 수 없어요')
    if (expiry && !now) errors.push('유효기간은 지금 있는 수량과 함께 적어 주세요')
    if (expiry && expiry < ctx.today) notes.push('유효기간이 지났어요')
    if (cost === null) notes.push('기준 단가가 없어서 재고 금액이 0원으로 나와요')
    if (min === null) notes.push('최소 재고가 비어 있어요. 쓴 기록이 쌓이면 사용량으로 어림해 알려요')
    return {
      line,
      name,
      category: category || '기타',
      aliases,
      code: at('code') || null,
      spec: at('spec') || null,
      unit: at('unit'),
      min_qty: min,
      target_qty: target,
      order_unit: order,
      vendor_name: at('vendor_name') || null,
      location: at('location') || null,
      controlled: controlled ?? false,
      base_cost: cost,
      now_qty: now || null,
      expiry_date: expiry,
    }
  })
}

// ---------- 시술별 재료표 파일 ----------

/** DB 함수(stock_treatments_import)에 보내는 시술 하나. 파일의 같은 시술 줄을 모은 것이다 */
export interface TreatmentImportRow {
  name: string
  lines: { item_id: string; qty: number }[]
}

export interface MaterialImportLine {
  treatment: string
  item_id: string | null
  item_name: string | null
  qty: number | null
}

export interface MaterialImportContext {
  /** 쓰는 품목(이름, 다른 이름, 단위) */
  items: { id: string; name: string; aliases: string[]; unit: string; active: boolean }[]
  /** 이미 있는 시술 이름. 파일의 시술이 있으면 그 시술의 재료를 파일 내용으로 바꾼다 */
  treatments: string[]
}

export function checkMaterialRows(rows: readonly string[][], headerRow: number, map: ColumnMap, ctx: MaterialImportContext): ImportCheck<MaterialImportLine> {
  const seen = new Map<string, number>()
  return checkTable(MATERIAL_FIELDS, rows, headerRow, map, (at, errors, notes, line) => {
    const treatment = at('treatment')
    if (treatment.length > 60) errors.push('시술 이름은 60자까지 넣을 수 있어요')
    const k = nameKey(at('item'))
    const item = k ? (ctx.items.find((i) => i.active && [i.name, ...i.aliases].some((n) => nameKey(n) === k)) ?? null) : null
    if (at('item') && !item) errors.push('품목 관리에 없는 품목이에요(품목명이나 다른 이름과 같게 적어 주세요)')
    const n = parseAmount(at('qty'))
    let qty: number | null = null
    if (at('qty') && (n === null || n === undefined || n <= 0 || n > 100000 || decimals(n) > 3)) errors.push('1건당 수량은 0보다 큰 숫자로 적어 주세요(소수 셋째 자리까지)')
    else if (n) qty = round3(n)
    if (item && at('unit') && nameKey(at('unit')) !== nameKey(item.unit)) notes.push(`품목의 단위는 '${item.unit}'이에요. 수량이 '${item.unit}' 기준인지 확인해 주세요`)
    if (treatment && item) {
      const key = `${nameKey(treatment)}|${item.id}`
      const first = seen.get(key)
      if (first !== undefined) errors.push(`같은 시술의 같은 품목이 ${first}번째 줄에도 있어요`)
      else seen.set(key, line)
    }
    if (treatment && ctx.treatments.some((t) => nameKey(t) === nameKey(treatment))) notes.push('이미 있는 시술이에요. 재료를 이 파일 내용으로 바꿔요')
    return { treatment, item_id: item?.id ?? null, item_name: item?.name ?? null, qty }
  })
}

/** 확인한 줄을 시술마다 모은다. 띄어쓰기와 대소문자만 다른 시술 이름은 처음 나온 이름으로 합친다. 이미 있는 시술이면 그 이름을 쓴다. */
export function groupTreatments(lines: MaterialImportLine[], existing: string[] = []): TreatmentImportRow[] {
  const out = new Map<string, TreatmentImportRow>()
  for (const l of lines) {
    if (!l.treatment || !l.item_id || !l.qty) continue
    const k = nameKey(l.treatment)
    const name = existing.find((t) => nameKey(t) === k) ?? l.treatment
    const g = out.get(k) ?? { name, lines: [] }
    g.lines.push({ item_id: l.item_id, qty: l.qty })
    out.set(k, g)
  }
  return [...out.values()]
}

/** 내려받는 양식. 첫 시트는 열 이름만 있고(여기에 적어서 올린다), 둘째 시트가 적는 법이다. 가져올 때는 첫 시트만 읽는다. */
export function templateSheets(name: string, fields: StockImportField[]): { name: string; header: string[]; rows: string[][] }[] {
  return [
    { name, header: fields.map((f) => f.label), rows: [] },
    { name: '적는 법', header: ['열 이름', '꼭 적기', '적는 법'], rows: fields.map((f) => [f.label, f.required ? '예' : '', f.help]) },
  ]
}

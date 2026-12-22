// 진료 목록으로 재료 빼기의 계산: 전자차트에서 내려받은 진료 목록 파일에서 진료일과 진료 항목만 읽고,
// 진료 항목마다 건수를 세어 시술별 재료표를 곱한다. 화면은 src/features/stock/UsageImportModal.tsx.
// - 차트번호, 이름 같은 다른 열은 읽지 않는다. 표에서 두 열만 떼어 내고 나머지는 바로 버린다.
// - 진료 항목 이름은 띄어쓰기와 대소문자를 무시하고 시술 이름과 견준다.
// - 재료표에 없는 진료 항목(상담 등)은 건수만 보여 주고 빼지 않는다.
import { parseDate } from './attendanceImport'
import { materialsFor, nameKey, round3, type MaterialLine } from './stock'

/** 진료일 열과 진료 항목 열로 알아보는 열 이름(빈칸을 뺀 글자에 견준다) */
const DATE_HEADER = /^(진료일|진료일자|진료날짜|내원일|내원일자|방문일|일자|날짜)$/
const ITEM_HEADER = /^(진료항목|진료내용|시술|시술명|시술항목|처방|처방명|항목)$/

export interface VisitColumns {
  /** 열 이름이 있는 줄(0부터) */
  headerRow: number
  date: number
  item: number
}

/** 열 이름으로 진료일 열과 진료 항목 열을 찾는다. 맨 위 제목 줄을 건너뛰려고 앞의 10줄을 본다. 못 찾으면 null */
export function findVisitColumns(rows: readonly string[][]): VisitColumns | null {
  for (let r = 0; r < Math.min(10, rows.length); r++) {
    const names = (rows[r] ?? []).map((h) => String(h ?? '').replace(/\s+/g, ''))
    const date = names.findIndex((n) => DATE_HEADER.test(n))
    const item = names.findIndex((n) => ITEM_HEADER.test(n))
    if (date >= 0 && item >= 0) return { headerRow: r, date, item }
  }
  return null
}

/** 진료 한 줄: 진료일과 진료 항목만 */
export interface Visit {
  date: string
  item: string
}

/** 표에서 진료일과 진료 항목만 떼어 낸다. 날짜를 읽지 못한 줄과 진료 항목이 빈 줄은 건너뛰고 그 수를 센다. */
export function pickVisits(rows: readonly string[][], cols: VisitColumns): { visits: Visit[]; skipped: number } {
  const visits: Visit[] = []
  let skipped = 0
  for (let r = cols.headerRow + 1; r < rows.length; r++) {
    const rawDate = String(rows[r]?.[cols.date] ?? '').trim()
    const item = String(rows[r]?.[cols.item] ?? '').trim()
    if (!rawDate && !item) continue
    // 엑셀 날짜에 시각이 붙어 오면(2027-01-15 09:30:00) 날짜만 쓴다.
    const date = parseDate(rawDate.split(/[ T]/)[0])
    if (!date || !item) {
      skipped++
      continue
    }
    visits.push({ date, item })
  }
  return { visits, skipped }
}

/** 파일에 있는 진료일(빠른 날부터) */
export const visitDates = (visits: Visit[]): string[] => [...new Set(visits.map((v) => v.date))].sort()

/** 고른 날의 진료 항목별 건수. 띄어쓰기·대소문자만 다른 이름은 처음 나온 이름으로 합친다. 많은 것부터. */
export function countVisits(visits: Visit[], date: string): { name: string; count: number }[] {
  const out = new Map<string, { name: string; count: number }>()
  for (const v of visits) {
    if (v.date !== date) continue
    const k = nameKey(v.item)
    const e = out.get(k) ?? { name: v.item, count: 0 }
    e.count++
    out.set(k, e)
  }
  return [...out.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'ko'))
}

export interface UsageTreatment {
  name: string
  active: boolean
  lines: MaterialLine[]
}

export interface UsagePlanLine {
  item_id: string
  name: string
  unit: string
  /** 지금 수량(장부) */
  now: number
  /** 뺄 수량 */
  minus: number
  /** 뺀 뒤 수량. 0보다 작으면 화면에서 빨갛게 보여 준다 */
  after: number
}

export interface UsagePlan {
  /** 재료표에 있는 진료: 시술 이름(재료표의 이름)과 건수 */
  matched: { name: string; file: string; count: number }[]
  /** 재료표에 없는 진료: 빼지 않는다 */
  unknown: { name: string; count: number }[]
  /** 품목마다 뺄 수량(품목 이름 순서) */
  lines: UsagePlanLine[]
}

/**
 * 건수 × 시술별 재료로 품목마다 뺄 수량을 센다.
 * 쓰는 시술(active)만 맞춘다. 재료가 없는 시술은 맞기는 하지만 뺄 것이 없다.
 */
export function usagePlan(counts: { name: string; count: number }[], treatments: UsageTreatment[], items: { id: string; name: string; unit: string; qty: number }[]): UsagePlan {
  const byKey = new Map(treatments.filter((t) => t.active).map((t) => [nameKey(t.name), t]))
  const matched: UsagePlan['matched'] = []
  const unknown: UsagePlan['unknown'] = []
  const use: { lines: MaterialLine[]; count: number }[] = []
  for (const c of counts) {
    const t = byKey.get(nameKey(c.name))
    if (!t) {
      unknown.push({ name: c.name, count: c.count })
      continue
    }
    matched.push({ name: t.name, file: c.name, count: c.count })
    use.push({ lines: t.lines, count: c.count })
  }
  const itemOf = new Map(items.map((i) => [i.id, i]))
  const lines = materialsFor(use)
    .filter((l) => l.qty > 0)
    .map((l) => {
      const it = itemOf.get(l.item_id)
      const now = it?.qty ?? 0
      return { item_id: l.item_id, name: it?.name ?? '알 수 없는 품목', unit: it?.unit ?? '', now, minus: l.qty, after: round3(now - l.qty) }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ko'))
  return { matched, unknown, lines }
}

/** 메모: '진료 목록 (2027-01-15)' */
export const usageMemo = (date: string) => `진료 목록 (${date})`

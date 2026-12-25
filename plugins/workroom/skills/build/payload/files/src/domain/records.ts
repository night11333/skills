// 기록(records 표의 한 줄)을 고르고, 줄 세우고, 칸 값을 검사하는 순수 함수.
// 화면과 DB 를 모르는 계산만 둔다. 시험은 records.test.ts 에 있다.
import type { Column, NowMenu } from './config'
import { dateKo, diffDays, isDateText, kstDateOf } from './dates'

export type Source = 'me' | 'claude'

/** records 표의 한 줄 */
export interface RecordRow {
  id: string
  owner: string
  menu: string
  data: Record<string, unknown>
  confirmed: boolean
  source: Source
  created_at: string
  updated_at: string
}

/** DB 에서 온 값을 기록 모양으로 다듬는다. id 나 menu 가 없으면 null. */
export function readRecord(raw: unknown): RecordRow | null {
  if (typeof raw !== 'object' || raw === null) return null
  const r = raw as Record<string, unknown>
  if (typeof r.id !== 'string' || typeof r.menu !== 'string') return null
  const data = typeof r.data === 'object' && r.data !== null && !Array.isArray(r.data) ? (r.data as Record<string, unknown>) : {}
  return {
    id: r.id,
    owner: typeof r.owner === 'string' ? r.owner : '',
    menu: r.menu,
    data,
    confirmed: r.confirmed === true,
    source: r.source === 'claude' ? 'claude' : 'me',
    created_at: typeof r.created_at === 'string' ? r.created_at : '',
    updated_at: typeof r.updated_at === 'string' ? r.updated_at : '',
  }
}

export function readRecords(raw: unknown): RecordRow[] {
  return (Array.isArray(raw) ? raw : []).map(readRecord).filter((r): r is RecordRow => r !== null)
}

// ---------- 칸 값 ----------

/** 입력 창이 들고 있는 값. check 칸은 참 거짓, 나머지는 글자 */
export type FormValues = Record<string, string | boolean>

/** 어떤 값이든 화면에 보여 줄 짧은 글자로 */
export function plain(v: unknown): string {
  if (v === null || v === undefined) return ''
  if (typeof v === 'string') return v
  if (typeof v === 'number') return String(v)
  if (typeof v === 'boolean') return v ? '예' : ''
  return ''
}

/** 기록의 data 를 입력 창의 값으로 바꾼다. data 를 주지 않으면 빈 값. */
export function toFormValues(columns: Column[], data: Record<string, unknown> = {}): FormValues {
  const values: FormValues = {}
  for (const c of columns) values[c.key] = c.type === 'check' ? data[c.key] === true : plain(data[c.key])
  return values
}

/** 칸 값 검사. 고칠 칸의 key 와 안내 글을 돌려준다. 고칠 것이 없으면 빈 객체. */
export function checkValues(columns: Column[], values: FormValues): Record<string, string> {
  const errors: Record<string, string> = {}
  for (const c of columns) {
    const v = values[c.key]
    if (c.type === 'check') {
      if (c.required && v !== true) errors[c.key] = `'${c.label}' 칸에 표시해 주세요.`
      continue
    }
    const text = typeof v === 'string' ? v.trim() : ''
    if (!text) {
      if (c.required) errors[c.key] = `'${c.label}' 칸을 채워 주세요.`
      continue
    }
    if (c.type === 'date' && !isDateText(text)) errors[c.key] = '날짜를 2026-01-31 꼴로 넣어 주세요.'
    if (c.type === 'select' && !c.options.includes(text)) errors[c.key] = `'${c.label}' 칸은 목록에서 골라 주세요.`
  }
  return errors
}

/**
 * 입력 창의 값을 저장할 data 로 바꾼다.
 * base(고치기 전 data)에 있던 다른 키는 그대로 둔다. 설정에서 빠진 칸의 값을 잃지 않으려는 것이다.
 */
export function toData(columns: Column[], values: FormValues, base: Record<string, unknown> = {}): Record<string, unknown> {
  const data: Record<string, unknown> = { ...base }
  for (const c of columns) {
    const v = values[c.key]
    if (c.type === 'check') {
      data[c.key] = v === true
      continue
    }
    const text = typeof v === 'string' ? v.trim() : ''
    if (text) data[c.key] = text
    else delete data[c.key]
  }
  return data
}

/** 칸 값을 목록에 보여 줄 글자로 */
export function cellText(column: Column, value: unknown): string {
  if (column.type === 'check') return value === true ? '예' : ''
  if (column.type === 'date') return isDateText(value) ? dateKo(value) : plain(value)
  return plain(value)
}

// ---------- 기록 한 줄에서 뽑는 것 ----------

const titleColumn = (menu: NowMenu) => menu.columns.find((c) => c.key === menu.titleField) ?? menu.columns[0]

/** 제목으로 쓰는 칸의 key */
export const titleKeyOf = (menu: NowMenu): string | undefined => titleColumn(menu)?.key

/** 목록에서 굵게 보일 글자. titleField 가 없으면 첫 칸. */
export function recordTitle(menu: NowMenu, record: RecordRow): string {
  const column = titleColumn(menu)
  return (column ? cellText(column, record.data[column.key]) : '') || '(제목 없음)'
}

/** 기록의 날짜. dateField 값이 날짜 꼴이면 그 값, 아니면 만든 날(한국 시간). */
export function recordDate(menu: NowMenu, record: RecordRow): string {
  const v = menu.dateField ? record.data[menu.dateField] : undefined
  return isDateText(v) ? v : kstDateOf(record.created_at)
}

/** 제목과 날짜로 쓰지 않은 나머지 칸 가운데 값이 있는 것 */
export function recordDetails(menu: NowMenu, record: RecordRow): { key: string; label: string; text: string }[] {
  const skip = new Set([titleColumn(menu)?.key, menu.dateField])
  return menu.columns
    .filter((c) => !skip.has(c.key))
    .map((c) => ({ key: c.key, label: c.label, text: c.type === 'check' ? (record.data[c.key] === true ? c.label : '') : cellText(c, record.data[c.key]) }))
    .filter((d) => d.text !== '')
}

// ---------- 고르기와 줄 세우기 ----------

const newestFirst = (a: RecordRow, b: RecordRow) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : 0)

/** 목록의 차례: 날짜가 늦은 것부터. 날짜가 같으면 나중에 만든 것부터. */
export function sortRecords(menu: NowMenu, records: RecordRow[]): RecordRow[] {
  return [...records].sort((a, b) => {
    const da = recordDate(menu, a)
    const db = recordDate(menu, b)
    return da < db ? 1 : da > db ? -1 : newestFirst(a, b)
  })
}

/** 확인하지 않은 기록만, 나중에 만든 것부터 */
export function pickUnconfirmed(records: RecordRow[]): RecordRow[] {
  return records.filter((r) => !r.confirmed).sort(newestFirst)
}

/** 메뉴마다 기록이 몇 개인지 센다 */
export function countByMenu(records: RecordRow[]): Record<string, number> {
  const counts: Record<string, number> = {}
  for (const r of records) counts[r.menu] = (counts[r.menu] ?? 0) + 1
  return counts
}

/** 가장 최근에 만든 기록 n개 */
export function pickRecent(records: RecordRow[], n = 5): RecordRow[] {
  return [...records].sort(newestFirst).slice(0, n)
}

export interface Upcoming {
  /** 날짜가 지났는데 아직 확인하지 않은 것. 오래된 것부터. */
  overdue: RecordRow[]
  /** 오늘부터 days 일 뒤까지(그날도 넣는다). 가까운 날부터. */
  upcoming: RecordRow[]
}

/**
 * '다가오는 것' 카드에 보일 기록을 고른다. today 는 한국 시간의 오늘('YYYY-MM-DD').
 * dateField 값이 날짜 꼴이 아닌 기록은 넣지 않는다.
 */
export function pickUpcoming(menu: NowMenu, records: RecordRow[], today: string, days: number): Upcoming {
  const field = menu.dateField
  if (!field || !isDateText(today)) return { overdue: [], upcoming: [] }
  const dated = records
    .map((record) => ({ record, date: record.data[field] }))
    .filter((x): x is { record: RecordRow; date: string } => isDateText(x.date))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : -newestFirst(a.record, b.record)))
  const overdue = dated.filter((x) => x.date < today && !x.record.confirmed)
  const upcoming = dated.filter((x) => {
    const gap = diffDays(today, x.date)
    return gap >= 0 && gap <= days
  })
  return { overdue: overdue.map((x) => x.record), upcoming: upcoming.map((x) => x.record) }
}

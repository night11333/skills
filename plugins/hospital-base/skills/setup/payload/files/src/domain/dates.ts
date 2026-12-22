// 날짜는 모두 'YYYY-MM-DD' 글자로 다룬다. 계산은 UTC 기준으로 해서 시간대 영향을 받지 않는다.

export const pad = (n: number) => String(n).padStart(2, '0')

function toUTC(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  return Date.UTC(y, (m || 1) - 1, d || 1)
}

function fromUTC(ms: number): string {
  const d = new Date(ms)
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

const DAY = 86_400_000

/** 한국 시간(UTC+9)의 지금 */
export function nowKST(at: number = Date.now()) {
  const d = new Date(at + 9 * 3_600_000)
  const date = `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`
  return { date, time, stamp: `${date} ${time}:${pad(d.getUTCSeconds())}` }
}

export const todayKST = () => nowKST().date

export function addDays(iso: string, n: number): string {
  return fromUTC(toUTC(iso) + n * DAY)
}

/** b - a (일) */
export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY)
}

export function weekday(iso: string): number {
  return new Date(toUTC(iso)).getUTCDay()
}

export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토']
export const weekdayKo = (iso: string) => WEEKDAY_KO[weekday(iso)]

export const monthOf = (iso: string) => iso.slice(0, 7)

export function addMonths(ym: string, n: number): string {
  const [y, m] = ym.split('-').map(Number)
  const t = y * 12 + (m - 1) + n
  return `${Math.floor(t / 12)}-${pad((t % 12) + 1)}`
}

export function daysInMonth(ym: string): number {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m, 0)).getUTCDate()
}

export function monthRange(ym: string) {
  const n = daysInMonth(ym)
  const from = `${ym}-01`
  const to = `${ym}-${pad(n)}`
  const days = Array.from({ length: n }, (_, i) => `${ym}-${pad(i + 1)}`)
  return { from, to, days }
}

export function daysBetween(from: string, to: string): string[] {
  const out: string[] = []
  if (!from || !to || to < from) return out
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d)
  return out
}

/** 같은 날짜의 n년 뒤(2월 29일은 2월 28일로) */
export function addYears(iso: string, n: number): string {
  const [y, m, d] = iso.split('-').map(Number)
  const ym = `${y + n}-${pad(m)}`
  return `${ym}-${pad(Math.min(d, daysInMonth(ym)))}`
}

export function addMonthsToDate(iso: string, n: number): string {
  const [, , d] = iso.split('-').map(Number)
  const ym = addMonths(iso.slice(0, 7), n)
  return `${ym}-${pad(Math.min(d, daysInMonth(ym)))}`
}

/** a 부터 b 까지 다 채운 해 수 */
export function fullYears(a: string, b: string): number {
  if (!a || !b || b < a) return 0
  let n = Number(b.slice(0, 4)) - Number(a.slice(0, 4))
  if (addYears(a, n) > b) n -= 1
  return Math.max(0, n)
}

/** a 부터 b 까지 다 채운 달 수 */
export function fullMonths(a: string, b: string): number {
  if (!a || !b || b < a) return 0
  const [ay, am] = a.split('-').map(Number)
  const [by, bm] = b.split('-').map(Number)
  let n = (by - ay) * 12 + (bm - am)
  if (addMonthsToDate(a, n) > b) n -= 1
  return Math.max(0, n)
}

/** 월요일 시작 주의 첫날 */
export function weekStart(iso: string): string {
  const w = weekday(iso)
  return addDays(iso, w === 0 ? -6 : 1 - w)
}

/** 'HH:MM' → 분. 비어 있으면 null */
export function hm(s: unknown): number | null {
  if (typeof s !== 'string' || !/^\d{1,2}:\d{2}/.test(s)) return null
  const [h, m] = s.split(':').map(Number)
  return h * 60 + m
}

/** 분 → 'HH:MM' (24시를 넘으면 그대로 26:00 처럼) */
export function toHM(min: number): string {
  const sign = min < 0 ? '-' : ''
  const a = Math.abs(Math.round(min))
  return `${sign}${pad(Math.floor(a / 60))}:${pad(a % 60)}`
}

export function periodKey(frequency: string, iso: string): string {
  if (frequency === '매주') return `${weekStart(iso)}주`
  if (frequency === '매월') return monthOf(iso)
  return iso
}

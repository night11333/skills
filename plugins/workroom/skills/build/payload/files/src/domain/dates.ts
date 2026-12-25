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
  return { date, time }
}

/** 한국 시간의 오늘 */
export const todayKST = (at: number = Date.now()) => nowKST(at).date

/** 'YYYY-MM-DD' 꼴이고 달력에 있는 날인지 (2026-02-30 은 아니다) */
export function isDateText(v: unknown): v is string {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false
  return fromUTC(toUTC(v)) === v
}

/** DB 의 시각 글자(2026-01-05T15:30:00+00:00)가 한국 시간으로 며칠인지. 읽지 못하면 '' */
export function kstDateOf(stamp: unknown): string {
  if (typeof stamp !== 'string') return ''
  const ms = Date.parse(stamp)
  return Number.isNaN(ms) ? '' : nowKST(ms).date
}

/** 시각 글자(2026-12-29T14:05:00+09:00)를 한국 시간의 '오후 2:05' 로. 읽지 못하면 '' */
export function timeKo(stamp: unknown): string {
  if (typeof stamp !== 'string') return ''
  const ms = Date.parse(stamp)
  if (Number.isNaN(ms)) return ''
  const [h, m] = nowKST(ms).time.split(':').map(Number)
  return `${h < 12 ? '오전' : '오후'} ${h % 12 || 12}:${pad(m)}`
}

export function addDays(iso: string, n: number): string {
  return fromUTC(toUTC(iso) + n * DAY)
}

/** b - a (일) */
export function diffDays(a: string, b: string): number {
  return Math.round((toUTC(b) - toUTC(a)) / DAY)
}

export const WEEKDAY_KO = ['일', '월', '화', '수', '목', '금', '토']

/** 2026-12-03 → 12월 3일(목) */
export function dateKo(iso?: string, withYear = false): string {
  if (!iso || !isDateText(iso)) return ''
  const [y, m, d] = iso.split('-').map(Number)
  const w = WEEKDAY_KO[new Date(toUTC(iso)).getUTCDay()]
  return `${withYear ? `${y}년 ` : ''}${m}월 ${d}일(${w})`
}

/** 오늘과 견준 말: 오늘, 내일, 3일 뒤, 어제, 2일 지남 */
export function dayGap(today: string, iso: string): string {
  const n = diffDays(today, iso)
  if (n === 0) return '오늘'
  if (n === 1) return '내일'
  if (n === -1) return '어제'
  return n > 0 ? `${n}일 뒤` : `${-n}일 지남`
}

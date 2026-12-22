// 화면에 숫자·날짜·이름을 보여 주는 방법을 한곳에 둔다.
import { WEEKDAY_KO, weekday } from '@/domain/dates'

const n = (v: unknown) => Number(v) || 0

/** 1,234,000 */
export const fmt = (v: unknown, digits = 0) =>
  n(v).toLocaleString('ko-KR', { maximumFractionDigits: digits, minimumFractionDigits: 0 })

/** 1,234,000원 */
export const won = (v: unknown) => `${Math.round(n(v)).toLocaleString('ko-KR')}원`

/** 차트·타일용 짧은 금액: 1.2억, 3,450만, 9,800 */
export function wonShort(v: unknown): string {
  const x = Math.round(n(v))
  const a = Math.abs(x)
  const sign = x < 0 ? '-' : ''
  if (a >= 100_000_000) return `${sign}${(a / 100_000_000).toFixed(a >= 1_000_000_000 ? 1 : 2).replace(/\.?0+$/, '')}억`
  if (a >= 10_000) return `${sign}${Math.round(a / 10_000).toLocaleString('ko-KR')}만`
  return `${sign}${a.toLocaleString('ko-KR')}`
}

/** 비율(0.123) → 12.3% */
export const pct = (ratio: number, digits = 1) => (Number.isFinite(ratio) ? `${(ratio * 100).toFixed(digits)}%` : '-')

/** 앞에 +, - 를 붙인다 */
export const signed = (v: number, f: (x: number) => string = fmt) => (v > 0 ? `+${f(v)}` : v < 0 ? `-${f(-v)}` : f(0))

/** 분 → 12시간 30분 */
export function hoursLabel(min: number): string {
  const m = Math.round(n(min))
  if (m === 0) return '0'
  const h = Math.floor(Math.abs(m) / 60)
  const r = Math.abs(m) % 60
  const s = m < 0 ? '-' : ''
  return r ? (h ? `${s}${h}시간 ${r}분` : `${s}${r}분`) : `${s}${h}시간`
}

/** 분 → 12.5 (시간, 소수 첫째 자리) */
export const hoursNum = (min: number) => Math.round((n(min) / 60) * 10) / 10

/** 분 → 09:30 */
export function clock(min: number | null | undefined): string {
  if (min === null || min === undefined) return ''
  const m = ((Math.round(min) % 1440) + 1440) % 1440
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`
}

/** 2026-12-03 → 12월 3일(목) */
export function dateKo(iso?: string, withYear = false): string {
  if (!iso) return ''
  const [y, m, d] = iso.split('-').map(Number)
  const w = WEEKDAY_KO[weekday(iso)]
  return `${withYear ? `${y}년 ` : ''}${m}월 ${d}일(${w})`
}

/** 2026-12 → 2026년 12월 */
export function monthKo(ym?: string): string {
  if (!ym) return ''
  const [y, m] = ym.split('-').map(Number)
  return `${y}년 ${m}월`
}

/** 2026-12-03 → 12/03 */
export const shortDate = (iso?: string) => (iso ? iso.slice(5).replace('-', '/') : '')

/** 파일 크기 */
export function bytes(v: number): string {
  if (v >= 1024 * 1024) return `${(v / 1024 / 1024).toFixed(1)}MB`
  if (v >= 1024) return `${Math.round(v / 1024)}KB`
  return `${v}B`
}

/** 고객 이름 가리기: 김민수 → 김*수, 김수 → 김*, 남궁민수 → 남**수 */
export function maskName(name?: unknown): string {
  const s = String(name ?? '').trim()
  if (!s) return ''
  const chars = [...s]
  if (chars.length === 1) return '*'
  if (chars.length === 2) return `${chars[0]}*`
  return `${chars[0]}${'*'.repeat(chars.length - 2)}${chars[chars.length - 1]}`
}

/** 어떤 값이든 표에 보여 줄 짧은 글자로 */
export function plain(v: unknown): string {
  if (v === null || v === undefined || v === '') return ''
  if (typeof v === 'boolean') return v ? '예' : ''
  if (Array.isArray(v)) return v.map((x) => (typeof x === 'object' ? '' : String(x))).filter(Boolean).join(', ')
  if (typeof v === 'object') return ''
  return String(v)
}

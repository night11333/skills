// 날짜 계산 시험: 한국 시간의 오늘, 날짜 꼴 검사, 날짜 더하기와 빼기
import { describe, expect, it } from 'vitest'
import { addDays, dateKo, dayGap, diffDays, isDateText, kstDateOf, timeKo, todayKST } from './dates'

describe('한국 시간의 오늘', () => {
  it('UTC 14:59 까지는 같은 날, 15:00 부터는 다음 날이다', () => {
    expect(todayKST(Date.UTC(2026, 11, 31, 14, 59))).toBe('2026-12-31')
    expect(todayKST(Date.UTC(2026, 11, 31, 15, 0))).toBe('2027-01-01')
  })

  it('DB 의 시각 글자를 한국 날짜로 바꾼다', () => {
    expect(kstDateOf('2026-01-05T14:59:59+00:00')).toBe('2026-01-05')
    expect(kstDateOf('2026-01-05T15:00:00+00:00')).toBe('2026-01-06')
    expect(kstDateOf('2026-01-06T08:00:00+09:00')).toBe('2026-01-06')
    expect(kstDateOf('엉뚱한 값')).toBe('')
    expect(kstDateOf(null)).toBe('')
  })

  it('시각 글자를 한국 시간의 오전·오후 시각으로 바꾼다', () => {
    expect(timeKo('2026-12-29T14:05:00+09:00')).toBe('오후 2:05')
    expect(timeKo('2026-12-29T09:00:00+09:00')).toBe('오전 9:00')
    expect(timeKo('2026-12-29T00:30:00+09:00')).toBe('오전 12:30')
    expect(timeKo('2026-12-29T12:00:00+09:00')).toBe('오후 12:00')
    expect(timeKo('2026-12-29T23:59:00+09:00')).toBe('오후 11:59')
    // 다른 시간대로 적힌 시각도 한국 시간으로 읽는다.
    expect(timeKo('2026-12-29T05:05:00Z')).toBe('오후 2:05')
    expect(timeKo('엉뚱한 값')).toBe('')
    expect(timeKo(null)).toBe('')
  })
})

describe('날짜 꼴 검사', () => {
  it('YYYY-MM-DD 이고 달력에 있는 날만 받는다', () => {
    expect(isDateText('2026-02-28')).toBe(true)
    expect(isDateText('2028-02-29')).toBe(true)
    expect(isDateText('2026-02-29')).toBe(false)
    expect(isDateText('2026-13-01')).toBe(false)
    expect(isDateText('2026-1-5')).toBe(false)
    expect(isDateText('2026/01/05')).toBe(false)
    expect(isDateText('')).toBe(false)
    expect(isDateText(20260105)).toBe(false)
    expect(isDateText(null)).toBe(false)
  })
})

describe('날짜 더하기와 빼기', () => {
  it('달과 해를 넘어간다', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
    expect(diffDays('2026-12-30', '2027-01-02')).toBe(3)
    expect(diffDays('2026-01-05', '2026-01-01')).toBe(-4)
  })

  it('보여 줄 글자로 바꾼다', () => {
    expect(dateKo('2026-12-03')).toBe('12월 3일(목)')
    expect(dateKo('2026-12-03', true)).toBe('2026년 12월 3일(목)')
    expect(dateKo('')).toBe('')
    expect(dateKo('날짜 아님')).toBe('')
  })

  it('오늘과 견준 말을 만든다', () => {
    expect(dayGap('2026-01-05', '2026-01-05')).toBe('오늘')
    expect(dayGap('2026-01-05', '2026-01-06')).toBe('내일')
    expect(dayGap('2026-01-05', '2026-01-08')).toBe('3일 뒤')
    expect(dayGap('2026-01-05', '2026-01-04')).toBe('어제')
    expect(dayGap('2026-01-05', '2026-01-01')).toBe('4일 지남')
  })
})

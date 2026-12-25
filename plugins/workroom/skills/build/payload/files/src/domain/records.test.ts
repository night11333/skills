// 기록 고르기와 칸 값 검사 시험
import { describe, expect, it } from 'vitest'
import { findNowMenu, readConfig, type NowMenu } from './config'
import {
  cellText,
  checkValues,
  countByMenu,
  pickRecent,
  pickUnconfirmed,
  pickUpcoming,
  readRecord,
  readRecords,
  recordDate,
  recordDetails,
  recordTitle,
  sortRecords,
  titleKeyOf,
  toData,
  toFormValues,
  type RecordRow,
} from './records'

const config = readConfig({
  menus: [
    {
      key: 'schedule',
      label: '일정',
      when: 'now',
      columns: [
        { key: 'date', label: '날짜', type: 'date', required: true },
        { key: 'customer', label: '고객', type: 'text' },
        { key: 'kind', label: '종류', type: 'select', options: ['전화', '미팅'] },
        { key: 'content', label: '내용', type: 'longtext' },
        { key: 'done', label: '끝남', type: 'check' },
      ],
      titleField: 'customer',
      dateField: 'date',
    },
    { key: 'memo', label: '메모', when: 'now', columns: [{ key: 'text', label: '메모', type: 'longtext' }] },
  ],
})
const schedule = findNowMenu(config, 'schedule') as NowMenu
const memo = findNowMenu(config, 'memo') as NowMenu

let seq = 0
/** 시험용 기록. created_at 은 만들 때마다 1분씩 늦어진다. */
function rec(data: Record<string, unknown>, over: Partial<RecordRow> = {}): RecordRow {
  seq += 1
  const at = new Date(Date.UTC(2026, 0, 1, 0, seq)).toISOString()
  return { id: `r${seq}`, owner: 'u1', menu: 'schedule', data, confirmed: true, source: 'me', created_at: at, updated_at: at, ...over }
}

describe('DB 에서 온 값 다듬기', () => {
  it('모양이 맞는 줄만 기록으로 본다', () => {
    const rows = readRecords([
      { id: 'a', owner: 'u1', menu: 'schedule', data: { date: '2026-01-05' }, confirmed: false, source: 'claude', created_at: '2026-01-01T00:00:00+00:00', updated_at: '2026-01-01T00:00:00+00:00' },
      { id: 'b', menu: 'schedule', data: null },
      { id: 'c', menu: 'schedule', data: ['배열'], source: '모르는 값', confirmed: 'yes' },
      { menu: 'schedule' },
      null,
      '글자',
    ])
    expect(rows.map((r) => r.id)).toEqual(['a', 'b', 'c'])
    expect(rows[0]).toMatchObject({ confirmed: false, source: 'claude', data: { date: '2026-01-05' } })
    expect(rows[1]).toMatchObject({ data: {}, confirmed: false, source: 'me', owner: '' })
    expect(rows[2]).toMatchObject({ data: {}, confirmed: false, source: 'me' })
    expect(readRecords(null)).toEqual([])
    expect(readRecord(undefined)).toBeNull()
  })
})

describe('칸 값 검사', () => {
  const ok = { date: '2026-01-05', customer: '고객 ㄱ', kind: '전화', content: '', done: false }

  it('약속대로 넣으면 고칠 것이 없다', () => {
    expect(checkValues(schedule.columns, ok)).toEqual({})
    expect(checkValues(schedule.columns, { date: '2026-01-05' })).toEqual({})
  })

  it('꼭 채울 칸이 비면 알려 준다', () => {
    expect(Object.keys(checkValues(schedule.columns, { ...ok, date: '' }))).toEqual(['date'])
    expect(Object.keys(checkValues(schedule.columns, { ...ok, date: '   ' }))).toEqual(['date'])
    expect(Object.keys(checkValues(schedule.columns, {}))).toEqual(['date'])
  })

  it('날짜 꼴이 아니면 알려 준다', () => {
    expect(Object.keys(checkValues(schedule.columns, { ...ok, date: '2026-02-30' }))).toEqual(['date'])
    expect(Object.keys(checkValues(schedule.columns, { ...ok, date: '1월 5일' }))).toEqual(['date'])
  })

  it('select 칸은 options 가운데 하나여야 한다', () => {
    expect(Object.keys(checkValues(schedule.columns, { ...ok, kind: '문자' }))).toEqual(['kind'])
    expect(checkValues(schedule.columns, { ...ok, kind: '' })).toEqual({})
  })

  it('꼭 표시할 check 칸은 표시해야 한다', () => {
    const columns = [{ key: 'agree', label: '동의', type: 'check' as const, required: true, options: [] }]
    expect(Object.keys(checkValues(columns, { agree: false }))).toEqual(['agree'])
    expect(checkValues(columns, { agree: true })).toEqual({})
  })
})

describe('입력 창의 값과 저장할 data', () => {
  it('빈 입력 창은 칸마다 빈 값을 가진다', () => {
    expect(toFormValues(schedule.columns)).toEqual({ date: '', customer: '', kind: '', content: '', done: false })
  })

  it('기록의 data 를 입력 창의 값으로 바꾼다', () => {
    expect(toFormValues(schedule.columns, { date: '2026-01-05', customer: '고객 ㄱ', done: true, count: 3, extra: '설정에 없는 칸' })).toEqual({
      date: '2026-01-05',
      customer: '고객 ㄱ',
      kind: '',
      content: '',
      done: true,
    })
    expect(toFormValues(schedule.columns, { customer: 12, done: 'yes', content: null })).toMatchObject({ customer: '12', done: false, content: '' })
  })

  it('저장할 때 앞뒤 빈칸을 떼고, 빈 칸은 지우고, 설정에 없는 키는 그대로 둔다', () => {
    const base = { date: '2026-01-05', customer: '고객 ㄱ', kind: '전화', extra: '설정에 없는 칸' }
    const data = toData(schedule.columns, { date: '2026-01-06', customer: '  고객 ㄴ ', kind: '', content: '', done: true }, base)
    expect(data).toEqual({ date: '2026-01-06', customer: '고객 ㄴ', done: true, extra: '설정에 없는 칸' })
    expect(base.kind).toBe('전화')
  })

  it('새 기록은 넣은 칸만 담는다', () => {
    expect(toData(schedule.columns, { date: '2026-01-06', customer: '', kind: '미팅', content: '', done: false })).toEqual({ date: '2026-01-06', kind: '미팅', done: false })
  })
})

describe('기록 한 줄에서 뽑는 것', () => {
  it('제목은 titleField, 없으면 첫 칸이다', () => {
    expect(recordTitle(schedule, rec({ date: '2026-01-05', customer: '고객 ㄱ' }))).toBe('고객 ㄱ')
    expect(recordTitle(schedule, rec({ date: '2026-01-05' }))).toBe('(제목 없음)')
    expect(recordTitle(memo, rec({ text: '첫 칸이 제목' }, { menu: 'memo' }))).toBe('첫 칸이 제목')
    expect(titleKeyOf(schedule)).toBe('customer')
    expect(titleKeyOf(memo)).toBe('text')
  })

  it('날짜는 dateField, 없거나 꼴이 다르면 만든 날(한국 시간)이다', () => {
    expect(recordDate(schedule, rec({ date: '2026-03-02' }))).toBe('2026-03-02')
    expect(recordDate(schedule, rec({ date: '곧' }, { created_at: '2026-01-05T15:30:00+00:00' }))).toBe('2026-01-06')
    expect(recordDate(memo, rec({ text: '메모' }, { created_at: '2026-01-05T10:00:00+00:00' }))).toBe('2026-01-05')
  })

  it('칸 값을 보여 줄 글자로 바꾼다', () => {
    const [date, customer, , , done] = schedule.columns
    expect(cellText(date, '2026-12-03')).toBe('12월 3일(목)')
    expect(cellText(date, '곧')).toBe('곧')
    expect(cellText(customer, 12)).toBe('12')
    expect(cellText(customer, { a: 1 })).toBe('')
    expect(cellText(done, true)).toBe('예')
    expect(cellText(done, false)).toBe('')
  })

  it('제목과 날짜가 아닌 칸 가운데 값이 있는 것만 덧붙인다', () => {
    const details = recordDetails(schedule, rec({ date: '2026-01-05', customer: '고객 ㄱ', kind: '전화', content: '', done: true }))
    expect(details.map((d) => d.text)).toEqual(['전화', '끝남'])
  })
})

describe('줄 세우기와 고르기', () => {
  it('목록은 날짜가 늦은 것부터, 같으면 나중에 만든 것부터다', () => {
    const a = rec({ date: '2026-01-05', customer: 'a' })
    const b = rec({ date: '2026-01-09', customer: 'b' })
    const c = rec({ date: '2026-01-05', customer: 'c' })
    const d = rec({ customer: 'd' }, { created_at: '2026-01-07T00:00:00+00:00' })
    const input = [a, b, c, d]
    expect(sortRecords(schedule, input).map((r) => r.data.customer)).toEqual(['b', 'd', 'c', 'a'])
    expect(input.map((r) => r.data.customer)).toEqual(['a', 'b', 'c', 'd'])
  })

  it('확인하지 않은 기록만 나중에 만든 것부터 고른다', () => {
    const a = rec({}, { confirmed: false, source: 'claude' })
    const b = rec({})
    const c = rec({}, { confirmed: false, source: 'claude', menu: 'memo' })
    expect(pickUnconfirmed([a, b, c]).map((r) => r.id)).toEqual([c.id, a.id])
    expect(countByMenu(pickUnconfirmed([a, b, c]))).toEqual({ schedule: 1, memo: 1 })
  })

  it('가장 최근에 만든 다섯 개를 고른다', () => {
    const all = Array.from({ length: 7 }, (_, i) => rec({ customer: String(i) }))
    expect(pickRecent(all).map((r) => r.data.customer)).toEqual(['6', '5', '4', '3', '2'])
    expect(pickRecent(all.slice(0, 2))).toHaveLength(2)
  })
})

describe("'다가오는 것' 카드에 보일 기록", () => {
  const today = '2026-01-05'
  const past = rec({ date: '2026-01-02', customer: '지난 것(확인함)' })
  const pastWaiting = rec({ date: '2026-01-03', customer: '지난 것(확인 안 함)' }, { confirmed: false, source: 'claude' })
  const olderWaiting = rec({ date: '2025-12-30', customer: '더 지난 것(확인 안 함)' }, { confirmed: false, source: 'claude' })
  const onToday = rec({ date: '2026-01-05', customer: '오늘' })
  const in3 = rec({ date: '2026-01-08', customer: '사흘 뒤' }, { confirmed: false, source: 'claude' })
  const in7 = rec({ date: '2026-01-12', customer: '이레 뒤' })
  const in8 = rec({ date: '2026-01-13', customer: '여드레 뒤' })
  const noDate = rec({ customer: '날짜 없음' })
  const badDate = rec({ date: '2026-01-32', customer: '날짜 꼴이 아님' })
  const all = [in8, in7, noDate, in3, badDate, onToday, olderWaiting, pastWaiting, past]

  it('오늘부터 days 일 뒤까지를 가까운 날부터 고른다(오늘과 마지막 날도 넣는다)', () => {
    const { upcoming } = pickUpcoming(schedule, all, today, 7)
    expect(upcoming.map((r) => r.data.customer)).toEqual(['오늘', '사흘 뒤', '이레 뒤'])
  })

  it('날짜가 지났는데 확인하지 않은 것은 따로, 오래된 것부터 고른다', () => {
    const { overdue } = pickUpcoming(schedule, all, today, 7)
    expect(overdue.map((r) => r.data.customer)).toEqual(['더 지난 것(확인 안 함)', '지난 것(확인 안 함)'])
  })

  it('days 가 0 이면 오늘 것만 고른다', () => {
    expect(pickUpcoming(schedule, all, today, 0).upcoming.map((r) => r.data.customer)).toEqual(['오늘'])
  })

  it('날짜가 같으면 먼저 만든 것부터다', () => {
    const first = rec({ date: '2026-01-06', customer: '먼저' })
    const second = rec({ date: '2026-01-06', customer: '나중' })
    expect(pickUpcoming(schedule, [second, first], today, 7).upcoming.map((r) => r.data.customer)).toEqual(['먼저', '나중'])
  })

  it('날짜 칸이 없는 메뉴나 오늘이 날짜 꼴이 아니면 아무것도 고르지 않는다', () => {
    expect(pickUpcoming(memo, all, today, 7)).toEqual({ overdue: [], upcoming: [] })
    expect(pickUpcoming(schedule, all, '오늘', 7)).toEqual({ overdue: [], upcoming: [] })
  })
})

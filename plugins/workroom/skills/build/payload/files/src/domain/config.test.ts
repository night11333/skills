// 설정 파일 읽기 시험: 약속대로면 그대로 읽고, 약속과 다른 부분은 그 부분만 건너뛴다.
import { describe, expect, it } from 'vitest'
import shippedText from '@/workroom.config.json?raw'
import { DEFAULT_TITLE, findMenu, findNowMenu, readConfig, readConfigText, type NowMenu } from './config'

const schedule = {
  key: 'schedule',
  label: '일정',
  block: '챙김',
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
}
const contracts = { key: 'contracts', label: '계약', block: '진행판', when: 'later', say: "'계약' 메뉴를 더해 줘." }

describe('약속대로 쓴 설정', () => {
  const config = readConfig({
    title: '내 업무',
    menus: [schedule, contracts],
    cards: [
      { type: 'unconfirmed', title: '확인을 기다리는 것' },
      { type: 'upcoming', title: '오늘 일정', menu: 'schedule', days: 3 },
      { type: 'recent', title: '최근 일정', menu: 'schedule' },
      { type: 'later', title: '오래 멈춘 계약', note: "'계약' 메뉴를 만들면 채워져요" },
    ],
  })

  it('건너뛴 것 없이 읽는다', () => {
    expect(config.problems).toEqual([])
    expect(config.broken).toBe(false)
    expect(config.title).toBe('내 업무')
    expect(config.menus.map((m) => [m.key, m.when])).toEqual([
      ['schedule', 'now'],
      ['contracts', 'later'],
    ])
    expect(config.cards.map((c) => c.type)).toEqual(['unconfirmed', 'upcoming', 'recent', 'later'])
  })

  it('칸의 종류와 고를 값, 꼭 채울 칸을 읽는다', () => {
    const menu = findNowMenu(config, 'schedule') as NowMenu
    expect(menu.columns.map((c) => c.type)).toEqual(['date', 'text', 'select', 'longtext', 'check'])
    expect(menu.columns.map((c) => c.required)).toEqual([true, false, false, false, false])
    expect(menu.columns[2].options).toEqual(['전화', '미팅'])
    expect(menu.titleField).toBe('customer')
    expect(menu.dateField).toBe('date')
  })

  it('메뉴를 key 로 찾는다', () => {
    expect(findMenu(config, 'contracts')).toMatchObject({ when: 'later', say: "'계약' 메뉴를 더해 줘." })
    expect(findNowMenu(config, 'contracts')).toBeUndefined()
    expect(findMenu(config, '없는 메뉴')).toBeUndefined()
    expect(findMenu(config, undefined)).toBeUndefined()
  })

  it('upcoming 카드의 days 를 읽는다', () => {
    expect(config.cards[1]).toEqual({ type: 'upcoming', title: '오늘 일정', menu: 'schedule', days: 3 })
  })

  it('calendar 를 적지 않은 메뉴는 캘린더에 올리지 않는다', () => {
    expect((findNowMenu(config, 'schedule') as NowMenu).calendar).toBe(false)
  })
})

describe('캘린더에 올리는 메뉴(calendar)', () => {
  it('날짜 칸이 있는 메뉴에 calendar: true 를 적으면 켜진다', () => {
    const config = readConfig({ menus: [{ ...schedule, calendar: true }] })
    expect((config.menus[0] as NowMenu).calendar).toBe(true)
    expect(config.problems).toEqual([])
  })

  it('true 가 아닌 값은 끈 것으로 본다', () => {
    for (const calendar of [false, 'true', 1, null, undefined]) {
      const config = readConfig({ menus: [{ ...schedule, calendar }] })
      expect((config.menus[0] as NowMenu).calendar).toBe(false)
      expect(config.problems).toEqual([])
    }
  })

  it('날짜 칸이 없으면 그 표시만 건너뛰고 메뉴는 그대로 둔다', () => {
    const config = readConfig({ menus: [{ ...schedule, dateField: undefined, calendar: true }, { ...schedule, key: 'wrong', dateField: 'customer', calendar: true }] })
    expect(config.menus.map((m) => [m.key, m.when, (m as NowMenu).calendar])).toEqual([
      ['schedule', 'now', false],
      ['wrong', 'now', false],
    ])
    // 뒤의 메뉴는 dateField 가 날짜 칸이 아니라는 것과 calendar 를 건너뛴 것, 두 가지가 적힌다.
    expect(config.problems).toHaveLength(3)
    expect(config.problems.filter((p) => p.includes('calendar'))).toHaveLength(2)
  })

  it("'나중에' 메뉴에 적은 calendar 는 보지 않는다", () => {
    const config = readConfig({ menus: [{ ...contracts, calendar: true }] })
    expect(config.menus[0]).not.toHaveProperty('calendar')
    expect(config.problems).toEqual([])
  })
})

describe('약속과 다른 메뉴', () => {
  it('모르는 type 의 칸은 그 칸만 건너뛴다', () => {
    const config = readConfig({ menus: [{ ...schedule, columns: [...schedule.columns, { key: 'price', label: '금액', type: 'money' }] }] })
    const menu = findNowMenu(config, 'schedule') as NowMenu
    expect(menu.columns.map((c) => c.key)).toEqual(['date', 'customer', 'kind', 'content', 'done'])
    expect(config.problems).toHaveLength(1)
  })

  it('고를 값이 없는 select 칸은 글자 칸으로 본다', () => {
    const config = readConfig({ menus: [{ key: 'a', label: '가', when: 'now', columns: [{ key: 'kind', label: '종류', type: 'select' }] }] })
    expect((config.menus[0] as NowMenu).columns[0]).toMatchObject({ type: 'text', options: [] })
  })

  it('key 가 없거나 겹치는 메뉴와 칸은 건너뛴다', () => {
    const config = readConfig({
      menus: [schedule, { label: '이름 없음', when: 'later' }, { ...contracts, key: 'schedule' }, '글자', null, { key: 'b', when: 'now', columns: [{ key: 'x', type: 'text' }, { key: 'x', type: 'date' }, { type: 'text' }, 3] }],
    })
    expect(config.menus.map((m) => m.key)).toEqual(['schedule', 'b'])
    expect((config.menus[1] as NowMenu).columns).toEqual([{ key: 'x', label: 'x', type: 'text', required: false, options: [] }])
    expect(config.menus[1].label).toBe('b')
  })

  it("when 이 다르거나 쓸 칸이 없는 메뉴는 '나중에' 메뉴로 보여 준다", () => {
    const config = readConfig({ menus: [{ key: 'a', label: '가', when: 'soon' }, { key: 'b', label: '나', when: 'now', columns: [] }, { key: 'c', label: '다', when: 'now' }] })
    expect(config.menus.map((m) => m.when)).toEqual(['later', 'later', 'later'])
    expect(config.menus[0]).toMatchObject({ say: "'가' 메뉴를 만들어 줘." })
  })

  it('titleField 와 dateField 가 맞지 않으면 쓰지 않는다', () => {
    const config = readConfig({ menus: [{ ...schedule, titleField: 'nothing', dateField: 'customer' }, { ...schedule, key: 'plain', titleField: undefined, dateField: undefined }] })
    expect(config.menus[0]).toMatchObject({ titleField: null, dateField: null })
    expect(config.menus[1]).toMatchObject({ titleField: null, dateField: null })
    expect(config.problems).toHaveLength(2)
  })
})

describe('약속과 다른 카드', () => {
  const read = (cards: unknown[]) => readConfig({ menus: [schedule, contracts, { ...schedule, key: 'memo', label: '메모', dateField: undefined }], cards })

  it('모르는 type 과 없는 메뉴의 카드는 건너뛴다', () => {
    const config = read([{ type: 'chart', title: '그림' }, { type: 'upcoming', title: '없는 메뉴', menu: 'nothing' }, { type: 'recent', menu: 'nothing' }, 7, { type: 'unconfirmed' }])
    expect(config.cards).toEqual([{ type: 'unconfirmed', title: '확인을 기다리는 것' }])
    expect(config.problems).toHaveLength(4)
  })

  it("아직 만들지 않은 메뉴의 카드는 '나중에' 카드로 보여 준다", () => {
    const config = read([{ type: 'upcoming', title: '오래 멈춘 계약', menu: 'contracts' }, { type: 'recent', menu: 'contracts' }])
    expect(config.cards).toEqual([
      { type: 'later', title: '오래 멈춘 계약', note: "'계약' 메뉴를 만들면 채워져요" },
      { type: 'later', title: '계약', note: "'계약' 메뉴를 만들면 채워져요" },
    ])
  })

  it('날짜 칸이 없는 메뉴의 upcoming 카드는 건너뛰고, recent 카드는 보여 준다', () => {
    const config = read([{ type: 'upcoming', title: '메모', menu: 'memo' }, { type: 'recent', title: '최근 메모', menu: 'memo' }])
    expect(config.cards).toEqual([{ type: 'recent', title: '최근 메모', menu: 'memo' }])
  })

  it('days 가 없거나 숫자가 아니면 7일로 본다', () => {
    const config = read([{ type: 'upcoming', menu: 'schedule' }, { type: 'upcoming', menu: 'schedule', days: '삼' }, { type: 'upcoming', menu: 'schedule', days: -1 }, { type: 'upcoming', menu: 'schedule', days: 0 }, { type: 'upcoming', menu: 'schedule', days: 2.9 }])
    expect(config.cards.map((c) => (c.type === 'upcoming' ? c.days : null))).toEqual([7, 7, 7, 0, 2])
    expect(config.cards[0]).toMatchObject({ title: '일정' })
  })
})

describe('구글 카드(calendar, mail)', () => {
  const read = (cards: unknown[]) => readConfig({ menus: [schedule], cards })

  it('약속대로 쓴 카드를 그대로 읽는다', () => {
    const config = read([{ type: 'calendar', title: '이번 주 캘린더', days: 7 }, { type: 'mail', title: '새 메일', max: 3 }])
    expect(config.cards).toEqual([
      { type: 'calendar', title: '이번 주 캘린더', days: 7 },
      { type: 'mail', title: '새 메일', max: 3 },
    ])
    expect(config.problems).toEqual([])
  })

  it('이름과 숫자가 없으면 기본값을 쓴다', () => {
    const config = read([{ type: 'calendar' }, { type: 'mail' }])
    expect(config.cards).toEqual([
      { type: 'calendar', title: '오늘 캘린더', days: 1 },
      { type: 'mail', title: '받은 메일', max: 5 },
    ])
    expect(config.problems).toEqual([])
  })

  it('calendar 카드의 days 는 1~14 로 맞춘다', () => {
    const config = read([0, -3, 1, 2.9, 14, 15, 100, '삼', null].map((days) => ({ type: 'calendar', days })))
    expect(config.cards.map((c) => (c.type === 'calendar' ? c.days : null))).toEqual([1, 1, 1, 2, 14, 14, 14, 1, 1])
  })

  it('mail 카드의 max 는 1~10 으로 맞춘다', () => {
    const config = read([0, -1, 1, 7.5, 10, 11, '열', undefined].map((max) => ({ type: 'mail', max })))
    expect(config.cards.map((c) => (c.type === 'mail' ? c.max : null))).toEqual([1, 1, 1, 7, 10, 10, 5, 5])
  })

  it('메뉴가 하나도 없어도 읽는다(메뉴에 매이지 않는 카드다)', () => {
    const config = readConfig({ cards: [{ type: 'calendar' }, { type: 'mail' }] })
    expect(config.cards.map((c) => c.type)).toEqual(['calendar', 'mail'])
  })

  it('지금 있는 카드 넷에 두 카드를 더한 여섯 개를 모두 읽는다', () => {
    const config = readConfig({
      menus: [schedule, contracts],
      cards: [
        { type: 'unconfirmed', title: '확인을 기다리는 것' },
        { type: 'upcoming', title: '오늘 일정', menu: 'schedule', days: 3 },
        { type: 'recent', title: '최근 일정', menu: 'schedule' },
        { type: 'later', title: '오래 멈춘 계약', note: "'계약' 메뉴를 만들면 채워져요" },
        { type: 'calendar', title: '오늘 캘린더', days: 1 },
        { type: 'mail', title: '받은 메일', max: 5 },
      ],
    })
    expect(config.cards.map((c) => c.type)).toEqual(['unconfirmed', 'upcoming', 'recent', 'later', 'calendar', 'mail'])
    expect(config.problems).toEqual([])
  })
})

describe('읽지 못하는 설정', () => {
  it('모양이 아예 달라도 던지지 않고 빈 설정을 돌려준다', () => {
    for (const raw of [null, undefined, 3, '글자', [], true]) {
      const config = readConfig(raw)
      expect(config).toMatchObject({ title: DEFAULT_TITLE, menus: [], cards: [], broken: true })
    }
    expect(readConfig({})).toMatchObject({ title: DEFAULT_TITLE, menus: [], cards: [], broken: false, problems: [] })
    expect(readConfig({ title: 5, menus: '없음', cards: {} })).toMatchObject({ title: '5', menus: [], cards: [] })
  })

  it('JSON 이 깨져 있어도 던지지 않는다', () => {
    expect(readConfigText('{ "title": ')).toMatchObject({ broken: true, menus: [] })
    expect(readConfigText('')).toMatchObject({ broken: true })
    expect(readConfigText('{"title":"가"}')).toMatchObject({ broken: false, title: '가' })
  })

  it('맨 앞에 BOM 이 붙어 있어도 읽는다', () => {
    expect(readConfigText('\uFEFF{"title":"가"}')).toMatchObject({ broken: false, title: '가' })
  })
})

describe('지금 들어 있는 설정 파일(src/workroom.config.json)', () => {
  // 이 파일을 새로 쓴 뒤 이 시험을 돌리면 약속대로 썼는지 알 수 있다.
  it('건너뛰는 부분 없이 읽힌다', () => {
    const config = readConfigText(shippedText)
    expect(config.problems).toEqual([])
    expect(config.broken).toBe(false)
  })
})

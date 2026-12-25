// 설정 파일(src/workroom.config.json)을 읽어 화면이 쓸 모양으로 다듬는다.
// 메뉴와 칸, 대시보드 카드는 모두 이 파일에서 온다. 약속과 다른 부분은 건너뛰고 problems 에 적는다. 화면은 죽지 않는다.

export type ColumnType = 'text' | 'longtext' | 'date' | 'select' | 'check'
const COLUMN_TYPES: readonly string[] = ['text', 'longtext', 'date', 'select', 'check']

/** 기록의 칸 하나. 값은 records.data 에 key 로 들어간다. */
export interface Column {
  key: string
  label: string
  type: ColumnType
  required: boolean
  /** select 칸에서 고를 수 있는 값 */
  options: string[]
}

/** 기록을 넣고 보는 화면이 있는 메뉴 */
export interface NowMenu {
  key: string
  label: string
  block: string
  when: 'now'
  columns: Column[]
  /** 목록에서 굵게 보일 칸. 없으면 첫 칸 */
  titleField: string | null
  /** 날짜순 정렬과 '다가오는 것' 카드에 쓰는 칸. 없으면 만든 날 */
  dateField: string | null
  /** 확인한 기록을 구글 캘린더에도 올릴지. dateField 가 있을 때만 true 가 된다. */
  calendar: boolean
}

/** 아직 만들지 않은 메뉴 */
export interface LaterMenu {
  key: string
  label: string
  block: string
  when: 'later'
  /** Claude 에게 할 말 */
  say: string
}

export type Menu = NowMenu | LaterMenu

export type Card =
  | { type: 'unconfirmed'; title: string }
  | { type: 'upcoming'; title: string; menu: string; days: number }
  | { type: 'recent'; title: string; menu: string }
  | { type: 'later'; title: string; note: string }
  /** 구글 캘린더의 일정. 오늘부터 days 일 동안 */
  | { type: 'calendar'; title: string; days: number }
  /** 지메일의 받은 메일 max 개 */
  | { type: 'mail'; title: string; max: number }

export interface Config {
  title: string
  menus: Menu[]
  cards: Card[]
  /** 건너뛴 부분과 그 까닭 */
  problems: string[]
  /** 파일을 아예 읽지 못했으면 true */
  broken: boolean
}

export const DEFAULT_TITLE = '업무 프로그램'
export const DEFAULT_DAYS = 7
/** 캘린더 카드가 보여 주는 날 수: 없으면 1, 1~14 */
export const CALENDAR_DAYS = { fallback: 1, min: 1, max: 14 }
/** 메일 카드가 보여 주는 메일 수: 없으면 5, 1~10 */
export const MAIL_MAX = { fallback: 5, min: 1, max: 10 }

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '')
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])

/** 숫자면 소수점 아래를 버리고 min~max 안으로 맞춘다. 숫자가 아니면 fallback. */
function within(v: unknown, range: { fallback: number; min: number; max: number }): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) return range.fallback
  return Math.min(range.max, Math.max(range.min, Math.floor(v)))
}

export const defaultSay = (label: string) => `'${label}' 메뉴를 만들어 줘.`

function readColumn(raw: unknown, where: string, seen: Set<string>, problems: string[]): Column | null {
  if (!isObj(raw)) {
    problems.push(`${where}: 칸의 모양이 달라서 건너뛰었어요.`)
    return null
  }
  const key = str(raw.key)
  if (!key) {
    problems.push(`${where}: key 가 없는 칸을 건너뛰었어요.`)
    return null
  }
  if (seen.has(key)) {
    problems.push(`${where}: '${key}' 칸이 두 번 나와서 뒤의 것을 건너뛰었어요.`)
    return null
  }
  const type = str(raw.type)
  if (!COLUMN_TYPES.includes(type)) {
    problems.push(`${where}: '${key}' 칸의 type '${type}' 은 모르는 종류라 건너뛰었어요.`)
    return null
  }
  seen.add(key)
  const options = [...new Set(list(raw.options).map(str).filter(Boolean))]
  const column: Column = { key, label: str(raw.label) || key, type: type as ColumnType, required: raw.required === true, options }
  if (column.type === 'select' && options.length === 0) {
    problems.push(`${where}: '${key}' 칸에 고를 값(options)이 없어서 글자 칸으로 보여 줘요.`)
    column.type = 'text'
  }
  if (column.type !== 'select') column.options = []
  return column
}

function readMenu(raw: unknown, index: number, seen: Set<string>, problems: string[]): Menu | null {
  const where = `메뉴 ${index + 1}번`
  if (!isObj(raw)) {
    problems.push(`${where}: 모양이 달라서 건너뛰었어요.`)
    return null
  }
  const key = str(raw.key)
  if (!key) {
    problems.push(`${where}: key 가 없어서 건너뛰었어요.`)
    return null
  }
  if (seen.has(key)) {
    problems.push(`${where}: '${key}' 메뉴가 두 번 나와서 뒤의 것을 건너뛰었어요.`)
    return null
  }
  seen.add(key)
  const label = str(raw.label) || key
  const block = str(raw.block)
  const later: LaterMenu = { key, label, block, when: 'later', say: str(raw.say) || defaultSay(label) }

  if (raw.when === 'later') return later
  if (raw.when !== 'now') {
    problems.push(`${where}: when 이 'now' 도 'later' 도 아니라서 나중에 만들 메뉴로 보여 줘요.`)
    return later
  }

  const seenColumns = new Set<string>()
  const columns = list(raw.columns)
    .map((c) => readColumn(c, `'${label}' 메뉴`, seenColumns, problems))
    .filter((c): c is Column => c !== null)
  if (columns.length === 0) {
    problems.push(`${where}: 쓸 수 있는 칸이 없어서 나중에 만들 메뉴로 보여 줘요.`)
    return later
  }

  let titleField: string | null = str(raw.titleField) || null
  if (titleField && !columns.some((c) => c.key === titleField)) {
    problems.push(`'${label}' 메뉴: titleField '${titleField}' 칸이 없어서 첫 칸을 써요.`)
    titleField = null
  }
  let dateField: string | null = str(raw.dateField) || null
  if (dateField && !columns.some((c) => c.key === dateField && c.type === 'date')) {
    problems.push(`'${label}' 메뉴: dateField '${dateField}' 가 날짜 칸이 아니라서 만든 날을 써요.`)
    dateField = null
  }
  // 캘린더에는 날짜가 있어야 올릴 수 있다.
  let calendar = raw.calendar === true
  if (calendar && !dateField) {
    problems.push(`'${label}' 메뉴: 날짜 칸(dateField)이 없어서 캘린더에 올리기(calendar)를 건너뛰었어요.`)
    calendar = false
  }
  return { key, label, block, when: 'now', columns, titleField, dateField, calendar }
}

function readCard(raw: unknown, index: number, menus: Menu[], problems: string[]): Card | null {
  const where = `카드 ${index + 1}번`
  if (!isObj(raw)) {
    problems.push(`${where}: 모양이 달라서 건너뛰었어요.`)
    return null
  }
  const type = str(raw.type)
  const title = str(raw.title)

  if (type === 'unconfirmed') return { type, title: title || '확인을 기다리는 것' }
  if (type === 'later') return { type, title: title || '나중에 채워질 카드', note: str(raw.note) || '나중에 채워져요' }
  if (type === 'calendar') return { type, title: title || '오늘 캘린더', days: within(raw.days, CALENDAR_DAYS) }
  if (type === 'mail') return { type, title: title || '받은 메일', max: within(raw.max, MAIL_MAX) }

  if (type === 'upcoming' || type === 'recent') {
    const menu = menus.find((m) => m.key === str(raw.menu))
    if (!menu) {
      problems.push(`${where}: '${str(raw.menu)}' 메뉴가 없어서 건너뛰었어요.`)
      return null
    }
    const cardTitle = title || menu.label
    // 아직 만들지 않은 메뉴의 카드는 '나중에' 카드로 보여 준다.
    if (menu.when === 'later') return { type: 'later', title: cardTitle, note: `'${menu.label}' 메뉴를 만들면 채워져요` }
    if (type === 'recent') return { type, title: cardTitle, menu: menu.key }
    if (!menu.dateField) {
      problems.push(`${where}: '${menu.label}' 메뉴에 날짜 칸(dateField)이 없어서 건너뛰었어요.`)
      return null
    }
    const days = typeof raw.days === 'number' && Number.isFinite(raw.days) && raw.days >= 0 ? Math.floor(raw.days) : DEFAULT_DAYS
    return { type, title: cardTitle, menu: menu.key, days }
  }

  problems.push(`${where}: type '${type}' 은 모르는 종류라 건너뛰었어요.`)
  return null
}

/** 설정(JSON 을 읽은 값)을 다듬는다. 어떤 값이 와도 던지지 않는다. */
export function readConfig(raw: unknown): Config {
  const problems: string[] = []
  if (!isObj(raw)) {
    return { title: DEFAULT_TITLE, menus: [], cards: [], problems: ['설정 파일의 모양이 달라서 읽지 못했어요.'], broken: true }
  }
  const seen = new Set<string>()
  const menus = list(raw.menus)
    .map((m, i) => readMenu(m, i, seen, problems))
    .filter((m): m is Menu => m !== null)
  const cards = list(raw.cards)
    .map((c, i) => readCard(c, i, menus, problems))
    .filter((c): c is Card => c !== null)
  return { title: str(raw.title) || DEFAULT_TITLE, menus, cards, problems, broken: false }
}

/** 설정 파일의 글자를 읽는다. JSON 이 깨져 있어도 던지지 않는다. 맨 앞의 BOM(윈도우 프로그램이 붙이는 표시)은 떼고 읽는다. */
export function readConfigText(text: string): Config {
  try {
    return readConfig(JSON.parse(text.replace(/^\uFEFF/, '')))
  } catch {
    return { title: DEFAULT_TITLE, menus: [], cards: [], problems: ['설정 파일이 JSON 꼴이 아니라서 읽지 못했어요.'], broken: true }
  }
}

export function findMenu(config: Config, key: string | undefined): Menu | undefined {
  return config.menus.find((m) => m.key === key)
}

export function findNowMenu(config: Config, key: string | undefined): NowMenu | undefined {
  const menu = findMenu(config, key)
  return menu?.when === 'now' ? menu : undefined
}

// 구글 캘린더·지메일 서버 함수(google)의 답을 다듬고, 화면에 보일 글자를 만드는 순수 함수.
// 화면과 서버를 모르는 계산만 둔다. 시험은 google.test.ts 에 있다.
import type { NowMenu } from './config'
import { dateKo, isDateText, kstDateOf, timeKo } from './dates'
import { titleKeyOf } from './records'

// ---------- 답의 모양 ----------

/** 구글에 닿지 못하는 까닭: 아직 연결하지 않음, 허락이 끝남, 허락을 새로 받지 못함 */
export type Why = 'not_connected' | 'expired' | 'refresh_failed'
const WHYS: readonly string[] = ['not_connected', 'expired', 'refresh_failed']

/** 요청 하나의 결과. 됨(ok), 구글이 연결되지 않음(off), 오류(error) 가운데 하나다. */
export type GoogleResult<T> = { state: 'ok'; data: T } | { state: 'off'; why: Why } | { state: 'error'; message: string }

/** 캘린더의 일정 하나 */
export interface CalendarEvent {
  id: string
  title: string
  /** 시각(2026-12-29T14:00:00+09:00)이거나, 종일이면 날짜(2026-12-29). 없으면 '' */
  start: string
  end: string
  allDay: boolean
  /** 구글 캘린더에서 이 일정을 여는 주소 */
  link: string | null
}

/** 받은 메일 하나. 본문은 받지 않고 첫 줄(snippet)만 받는다. */
export interface MailItem {
  id: string
  from: string
  subject: string
  /** 받은 시각. 없으면 '' */
  date: string
  snippet: string
  unread: boolean
  /** 지메일에서 이 메일을 여는 주소 */
  link: string | null
}

/** 기록 하나를 캘린더에 올린 결과. 올리지 않았으면 그 까닭(날짜가 없음, 아직 확인하지 않음) */
export type PushOutcome = { pushed: true } | { pushed: false; why: 'no_date' | 'unconfirmed' }

export interface PushAllOutcome {
  pushed: number
  skipped: number
}

type Obj = Record<string, unknown>
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v)
const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '')
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0)

export const BAD_REPLY = '구글에서 온 답을 읽지 못했어요. 잠시 뒤에 다시 해 주세요.'
export const NO_REACH = '구글에 닿지 못했어요. 잠시 뒤에 다시 해 주세요.'
export const TOO_SLOW = '구글에서 답이 늦어요. 잠시 뒤에 다시 해 주세요.'
export const NO_NETWORK = '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'

// ---------- 답 가르기 ----------

/**
 * 서버 함수의 답을 셋으로 가른다. status 는 HTTP 상태, body 는 JSON 으로 읽은 값(읽지 못했으면 null).
 * 함수가 아직 올라가지 않아 404 가 오면 '아직 연결하지 않음'으로 본다.
 */
export function sortReply(status: number, body: unknown): GoogleResult<Obj> {
  if (isObj(body) && body.connected === false) return { state: 'off', why: WHYS.includes(text(body.why)) ? (text(body.why) as Why) : 'not_connected' }
  if (status >= 200 && status < 300) return isObj(body) ? { state: 'ok', data: body } : { state: 'error', message: BAD_REPLY }
  if (isObj(body) && text(body.error)) return { state: 'error', message: text(body.error) }
  if (status === 404) return { state: 'off', why: 'not_connected' }
  return { state: 'error', message: NO_REACH }
}

/**
 * 답이 아예 오지 않았을 때. 기다리다 끊었으면 늦다고, 인터넷이 끊겼으면 연결을 보라고 알린다.
 * 전에는 답하던 함수가 답하지 않으면 잠시 뒤에 다시 하라고 알린다.
 * 이번에 프로그램을 연 뒤로 함수가 한 번도 답한 적이 없으면 아직 올리지 않은 것으로 본다.
 * 올라가지 않은 함수는 브라우저가 미리 물어보는 요청(preflight)에서 막아서, 404 가 화면까지 오지 않고 답이 없는 것으로 보인다.
 */
export function sortNoAnswer(seen: { timedOut: boolean; offline: boolean; answeredBefore: boolean }): GoogleResult<never> {
  if (seen.timedOut) return { state: 'error', message: TOO_SLOW }
  if (seen.offline) return { state: 'error', message: NO_NETWORK }
  if (seen.answeredBefore) return { state: 'error', message: NO_REACH }
  return { state: 'off', why: 'not_connected' }
}

function mapOk<T>(reply: GoogleResult<Obj>, read: (body: Obj) => T | null): GoogleResult<T> {
  if (reply.state !== 'ok') return reply
  const data = read(reply.data)
  return data === null ? { state: 'error', message: BAD_REPLY } : { state: 'ok', data }
}

/** 새 탭으로 열 주소. https 로 시작하는 것만 쓴다. */
const safeLink = (v: unknown): string | null => (/^https:\/\/\S+$/i.test(text(v)) ? text(v) : null)

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** 메일의 첫 줄에 섞여 오는 HTML 표기(&#39; 같은 것)와 보이지 않는 글자를 걷어 내고 한 줄로 만든다. */
export function plainLine(v: unknown): string {
  if (typeof v !== 'string') return ''
  return v
    .replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (all, name: string) => {
      if (name[0] !== '#') return NAMED[name.toLowerCase()] ?? all
      const code = name[1].toLowerCase() === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10)
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : all
    })
    .replace(/[\u200B-\u200D\u2060\uFEFF]|\u034F/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

export function readEvents(reply: GoogleResult<Obj>): GoogleResult<CalendarEvent[]> {
  return mapOk(reply, (body) =>
    (Array.isArray(body.events) ? body.events : []).filter(isObj).map((e, i) => ({
      id: text(e.id) || `event-${i}`,
      title: text(e.title) || '(제목 없음)',
      start: text(e.start),
      end: text(e.end),
      allDay: e.allDay === true,
      link: safeLink(e.link),
    })),
  )
}

export function readMessages(reply: GoogleResult<Obj>): GoogleResult<MailItem[]> {
  return mapOk(reply, (body) =>
    (Array.isArray(body.messages) ? body.messages : []).filter(isObj).map((m, i) => ({
      id: text(m.id) || `mail-${i}`,
      from: plainLine(m.from) || '(보낸 사람 없음)',
      subject: plainLine(m.subject) || '(제목 없음)',
      date: text(m.date),
      snippet: plainLine(m.snippet),
      unread: m.unread === true,
      link: safeLink(m.link),
    })),
  )
}

export function readPush(reply: GoogleResult<Obj>): GoogleResult<PushOutcome> {
  return mapOk(reply, (body): PushOutcome | null => {
    if (body.ok === true) return { pushed: true }
    return body.why === 'no_date' || body.why === 'unconfirmed' ? { pushed: false, why: body.why } : null
  })
}

export function readRemove(reply: GoogleResult<Obj>): GoogleResult<{ removed: boolean }> {
  return mapOk(reply, (body) => (body.ok === true ? { removed: body.removed === true } : null))
}

export function readPushAll(reply: GoogleResult<Obj>): GoogleResult<PushAllOutcome> {
  return mapOk(reply, (body) => (body.ok === true ? { pushed: count(body.pushed), skipped: count(body.skipped) } : null))
}

// ---------- 캘린더에 올릴 메뉴 ----------

/** 서버 함수에 알려 줄 메뉴의 칸: 날짜 칸, 제목 칸, 메뉴 이름 */
export interface CalendarFields {
  dateField: string
  titleField: string | null
  label: string
}

/** 캘린더에 올리는 메뉴(calendar: true)면 그 칸을, 아니면 null 을 돌려준다. 제목 칸이 날짜 칸이면 제목은 보내지 않는다. */
export function calendarFields(menu: NowMenu): CalendarFields | null {
  if (!menu.calendar || !menu.dateField) return null
  const titleKey = titleKeyOf(menu)
  return { dateField: menu.dateField, titleField: titleKey && titleKey !== menu.dateField ? titleKey : null, label: menu.label }
}

// ---------- 화면에 보일 글자 ----------

/**
 * 일정의 때. today 는 한국 시간의 오늘('YYYY-MM-DD').
 * 오늘이면 '오후 2:00~오후 3:00' 이나 '종일', 다른 날이면 앞에 날짜를 붙인다.
 */
export function eventWhen(event: Pick<CalendarEvent, 'start' | 'end' | 'allDay'>, today: string): string {
  if (event.allDay || isDateText(event.start)) {
    if (!isDateText(event.start)) return '종일'
    // 종일 일정의 끝 날짜는 마지막 날의 다음 날이다. 며칠짜리 일정이 오늘에 걸쳐 있으면 오늘 일정으로 본다.
    const coversToday = event.start === today || (event.start < today && isDateText(event.end) && today < event.end)
    return coversToday ? '종일' : `${dateKo(event.start)} 종일`
  }
  const date = kstDateOf(event.start)
  if (!date) return ''
  const from = timeKo(event.start)
  const to = kstDateOf(event.end) === date && event.end !== event.start ? timeKo(event.end) : ''
  const time = to && to !== from ? `${from}~${to}` : from
  return date === today ? time : `${dateKo(date)} ${time}`
}

/** 메일을 받은 때. 오늘 받았으면 시각, 다른 날이면 날짜(해가 다르면 해도). */
export function mailWhen(date: string, today: string): string {
  const day = kstDateOf(date)
  if (!day) return ''
  return day === today ? timeKo(date) : dateKo(day, day.slice(0, 4) !== today.slice(0, 4))
}

/** 캘린더 카드가 보여 주는 동안 */
export const calendarSpan = (days: number) => (days <= 1 ? '오늘 하루의 일정' : `오늘부터 ${days}일 동안의 일정`)

/** 구글을 연결하려고 Claude 에게 보내는 말 */
export const SETUP_SAY = '/google-connect:setup'

/** 구글이 연결되지 않았을 때 카드와 메뉴 화면에 보이는 안내 */
export function offNote(service: 'calendar' | 'mail', why: Why): string {
  if (why === 'expired') return `구글 연결이 끝났어요. Claude 에게 ${SETUP_SAY} 을 다시 보내요.`
  if (why === 'refresh_failed') return `구글 연결을 확인하지 못했어요. 잠시 뒤에 다시 불러와요. 계속 그러면 Claude 에게 ${SETUP_SAY} 을 다시 보내요.`
  return `${service === 'calendar' ? '구글 캘린더를' : '지메일을'} 아직 연결하지 않았어요. Claude 에게 ${SETUP_SAY} 을 보내요.`
}

export interface ToastText {
  tone: 'ok' | 'err'
  text: string
}

/**
 * 기록을 저장한 뒤 캘린더에 올린 결과로 띄울 알림. 알릴 것이 없으면 null.
 * 구글을 연결하지 않은 사람과, 날짜가 없거나 확인하지 않아 올리지 않은 기록에는 아무 말도 하지 않는다.
 */
export function pushToast(result: GoogleResult<PushOutcome>): ToastText | null {
  if (result.state === 'ok') return result.data.pushed ? { tone: 'ok', text: '구글 캘린더에도 올렸어요.' } : null
  if (result.state === 'off' && result.why === 'not_connected') return null
  return { tone: 'err', text: '저장은 됐어요. 구글 캘린더에는 올리지 못했어요.' }
}

/** 기록을 지우기 전에 캘린더의 일정을 지운 결과로 띄울 알림. 알릴 것이 없으면 null. */
export function removeToast(result: GoogleResult<{ removed: boolean }> | null): ToastText | null {
  if (!result || result.state === 'ok') return null
  if (result.state === 'off' && result.why === 'not_connected') return null
  return { tone: 'err', text: '기록은 지웠어요. 구글 캘린더의 일정은 지우지 못했어요.' }
}

/** '캘린더에 모두 올리기'가 끝난 뒤의 글 */
export function pushAllText({ pushed, skipped }: PushAllOutcome): string {
  if (pushed === 0 && skipped === 0) return '캘린더에 올릴 기록이 없어요. 확인한 기록만 올려요.'
  if (skipped === 0) return `${pushed}건을 올렸어요.`
  return `${pushed}건을 올리고 ${skipped}건은 건너뛰었어요. 날짜가 없거나 아직 확인하지 않은 기록이에요.`
}

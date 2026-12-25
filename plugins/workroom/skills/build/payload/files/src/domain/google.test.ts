// 구글 카드와 캘린더 올리기 시험: 서버 함수의 답 가르기, 답 다듬기, 화면에 보일 글자
import { describe, expect, it } from 'vitest'
import { findNowMenu, readConfig, type NowMenu } from './config'
import {
  BAD_REPLY,
  calendarFields,
  calendarSpan,
  eventWhen,
  mailWhen,
  NO_NETWORK,
  NO_REACH,
  offNote,
  plainLine,
  pushAllText,
  pushToast,
  readEvents,
  readMessages,
  readPush,
  readPushAll,
  readRemove,
  removeToast,
  sortNoAnswer,
  sortReply,
  TOO_SLOW,
} from './google'

const TODAY = '2026-12-29'
const ok = (data: Record<string, unknown>) => ({ state: 'ok' as const, data })

describe('서버 함수의 답 가르기', () => {
  it('200 으로 온 답은 그대로 쓴다', () => {
    expect(sortReply(200, { connected: true, events: [] })).toEqual({ state: 'ok', data: { connected: true, events: [] } })
    expect(sortReply(200, { ok: false, why: 'no_date' })).toEqual({ state: 'ok', data: { ok: false, why: 'no_date' } })
  })

  it('connected: false 면 연결되지 않은 것이고, 까닭을 함께 돌려준다', () => {
    expect(sortReply(200, { connected: false, ok: false, why: 'not_connected' })).toEqual({ state: 'off', why: 'not_connected' })
    expect(sortReply(200, { connected: false, ok: false, why: 'expired' })).toEqual({ state: 'off', why: 'expired' })
    expect(sortReply(200, { connected: false, ok: false, why: 'refresh_failed' })).toEqual({ state: 'off', why: 'refresh_failed' })
    // 모르는 까닭은 아직 연결하지 않은 것으로 본다.
    expect(sortReply(200, { connected: false, why: '새 까닭' })).toEqual({ state: 'off', why: 'not_connected' })
    expect(sortReply(200, { connected: false })).toEqual({ state: 'off', why: 'not_connected' })
  })

  it('함수가 아직 올라가지 않아 404 가 오면 아직 연결하지 않은 것으로 본다', () => {
    expect(sortReply(404, { code: 'NOT_FOUND', message: 'Requested function was not found' })).toEqual({ state: 'off', why: 'not_connected' })
    expect(sortReply(404, null)).toEqual({ state: 'off', why: 'not_connected' })
  })

  it('함수가 쉬운 글과 함께 준 오류는 그 글을 쓴다', () => {
    expect(sortReply(502, { error: '캘린더를 읽지 못했어요.' })).toEqual({ state: 'error', message: '캘린더를 읽지 못했어요.' })
    expect(sortReply(403, { error: '내 기록이 아니에요.' })).toEqual({ state: 'error', message: '내 기록이 아니에요.' })
    expect(sortReply(404, { error: '찾지 못했어요.' })).toEqual({ state: 'error', message: '찾지 못했어요.' })
  })

  it('글이 없는 오류와 읽지 못한 답은 미리 정한 글로 알린다', () => {
    expect(sortReply(500, null)).toEqual({ state: 'error', message: NO_REACH })
    expect(sortReply(401, { code: 401, message: 'Invalid JWT' })).toEqual({ state: 'error', message: NO_REACH })
    expect(sortReply(500, { error: '   ' })).toEqual({ state: 'error', message: NO_REACH })
    for (const body of [null, undefined, 'ok', 3, []]) expect(sortReply(200, body)).toEqual({ state: 'error', message: BAD_REPLY })
  })

  it('답이 아예 오지 않았을 때를 가른다', () => {
    expect(sortNoAnswer({ timedOut: true, offline: false, answeredBefore: false })).toEqual({ state: 'error', message: TOO_SLOW })
    expect(sortNoAnswer({ timedOut: false, offline: true, answeredBefore: false })).toEqual({ state: 'error', message: NO_NETWORK })
    expect(sortNoAnswer({ timedOut: false, offline: true, answeredBefore: true })).toEqual({ state: 'error', message: NO_NETWORK })
    expect(sortNoAnswer({ timedOut: false, offline: false, answeredBefore: true })).toEqual({ state: 'error', message: NO_REACH })
    // 한 번도 답한 적이 없으면 아직 올리지 않은 함수로 본다.
    expect(sortNoAnswer({ timedOut: false, offline: false, answeredBefore: false })).toEqual({ state: 'off', why: 'not_connected' })
  })
})

describe('캘린더 일정 다듬기', () => {
  it('약속대로 온 일정을 읽는다', () => {
    const result = readEvents(
      ok({
        connected: true,
        events: [
          { id: 'a', title: '회의', start: '2026-12-29T14:00:00+09:00', end: '2026-12-29T15:00:00+09:00', allDay: false, link: 'https://example.com/event?eid=a' },
          { id: 'b', title: '쉬는 날', start: '2026-12-30', end: '2026-12-31', allDay: true, link: null },
        ],
      }),
    )
    expect(result).toEqual({
      state: 'ok',
      data: [
        { id: 'a', title: '회의', start: '2026-12-29T14:00:00+09:00', end: '2026-12-29T15:00:00+09:00', allDay: false, link: 'https://example.com/event?eid=a' },
        { id: 'b', title: '쉬는 날', start: '2026-12-30', end: '2026-12-31', allDay: true, link: null },
      ],
    })
  })

  it('빠진 값은 채우고, 모양이 다른 것은 건너뛴다', () => {
    const result = readEvents(ok({ connected: true, events: [{ start: null, end: null }, '글자', null, { id: 'c', title: '  ', link: 5 }] }))
    expect(result).toEqual({
      state: 'ok',
      data: [
        { id: 'event-0', title: '(제목 없음)', start: '', end: '', allDay: false, link: null },
        { id: 'c', title: '(제목 없음)', start: '', end: '', allDay: false, link: null },
      ],
    })
    expect(readEvents(ok({ connected: true }))).toEqual({ state: 'ok', data: [] })
  })

  it('https 로 시작하지 않는 주소는 쓰지 않는다', () => {
    const links = ['https://example.com/a', 'http://example.com/a', 'javascript:alert(1)', '//example.com', 'https://exa mple.com', '']
    const result = readEvents(ok({ events: links.map((link, i) => ({ id: String(i), link })) }))
    expect(result.state === 'ok' && result.data.map((e) => e.link)).toEqual(['https://example.com/a', null, null, null, null, null])
  })

  it('연결 안 됨과 오류는 그대로 넘긴다', () => {
    expect(readEvents({ state: 'off', why: 'expired' })).toEqual({ state: 'off', why: 'expired' })
    expect(readEvents({ state: 'error', message: '오류' })).toEqual({ state: 'error', message: '오류' })
  })
})

describe('받은 메일 다듬기', () => {
  it('약속대로 온 메일을 읽고, 첫 줄의 HTML 표기를 푼다', () => {
    const result = readMessages(
      ok({
        connected: true,
        messages: [{ id: 'm1', from: '보낸 곳', subject: '견적 &amp; 일정', date: '2026-12-29T01:30:00.000Z', snippet: '안녕하세요. &quot;내일&quot; 뵙겠습니다 &#39;꼭&#39;', unread: true, link: 'https://example.com/mail/m1' }],
      }),
    )
    expect(result).toEqual({
      state: 'ok',
      data: [{ id: 'm1', from: '보낸 곳', subject: '견적 & 일정', date: '2026-12-29T01:30:00.000Z', snippet: '안녕하세요. "내일" 뵙겠습니다 \'꼭\'', unread: true, link: 'https://example.com/mail/m1' }],
    })
  })

  it('빠진 값은 채운다', () => {
    expect(readMessages(ok({ messages: [{ date: null }, 7] }))).toEqual({
      state: 'ok',
      data: [{ id: 'mail-0', from: '(보낸 사람 없음)', subject: '(제목 없음)', date: '', snippet: '', unread: false, link: null }],
    })
    expect(readMessages(ok({}))).toEqual({ state: 'ok', data: [] })
  })

  it('HTML 표기와 보이지 않는 글자를 걷어 내고 한 줄로 만든다', () => {
    expect(plainLine('a &lt;b&gt; &amp;&nbsp;c')).toBe('a <b> & c')
    expect(plainLine('&#44032;&#xB098;')).toBe('가나')
    expect(plainLine('첫 줄\r\n  둘째 줄\t끝 ')).toBe('첫 줄 둘째 줄 끝')
    expect(plainLine('가\u200B\u200C\u034F나\uFEFF')).toBe('가나')
    // 모르는 표기는 그대로 둔다.
    expect(plainLine('&unknown; &#0; &#99999999;')).toBe('&unknown; &#0; &#99999999;')
    expect(plainLine(null)).toBe('')
    expect(plainLine(3)).toBe('')
  })
})

describe('캘린더에 올리기의 답', () => {
  it('기록 하나를 올린 결과를 읽는다', () => {
    expect(readPush(ok({ ok: true, eventId: 'e1' }))).toEqual({ state: 'ok', data: { pushed: true } })
    expect(readPush(ok({ ok: false, why: 'no_date' }))).toEqual({ state: 'ok', data: { pushed: false, why: 'no_date' } })
    expect(readPush(ok({ ok: false, why: 'unconfirmed' }))).toEqual({ state: 'ok', data: { pushed: false, why: 'unconfirmed' } })
    expect(readPush(ok({ ok: false, why: '모르는 까닭' }))).toEqual({ state: 'error', message: BAD_REPLY })
    expect(readPush(ok({}))).toEqual({ state: 'error', message: BAD_REPLY })
    expect(readPush({ state: 'off', why: 'not_connected' })).toEqual({ state: 'off', why: 'not_connected' })
  })

  it('일정을 지운 결과와 모두 올린 결과를 읽는다', () => {
    expect(readRemove(ok({ ok: true, removed: true }))).toEqual({ state: 'ok', data: { removed: true } })
    expect(readRemove(ok({ ok: true, removed: false }))).toEqual({ state: 'ok', data: { removed: false } })
    expect(readRemove(ok({}))).toEqual({ state: 'error', message: BAD_REPLY })
    expect(readPushAll(ok({ ok: true, pushed: 3, skipped: 1 }))).toEqual({ state: 'ok', data: { pushed: 3, skipped: 1 } })
    expect(readPushAll(ok({ ok: true, pushed: '셋', skipped: -2 }))).toEqual({ state: 'ok', data: { pushed: 0, skipped: 0 } })
    expect(readPushAll(ok({ pushed: 3 }))).toEqual({ state: 'error', message: BAD_REPLY })
  })

  it('저장한 뒤에 띄울 알림을 고른다', () => {
    expect(pushToast({ state: 'ok', data: { pushed: true } })).toEqual({ tone: 'ok', text: '구글 캘린더에도 올렸어요.' })
    // 날짜가 없거나 확인하지 않은 기록, 구글을 연결하지 않은 사람에게는 아무 말도 하지 않는다.
    expect(pushToast({ state: 'ok', data: { pushed: false, why: 'no_date' } })).toBeNull()
    expect(pushToast({ state: 'ok', data: { pushed: false, why: 'unconfirmed' } })).toBeNull()
    expect(pushToast({ state: 'off', why: 'not_connected' })).toBeNull()
    const failed = { tone: 'err', text: '저장은 됐어요. 구글 캘린더에는 올리지 못했어요.' }
    expect(pushToast({ state: 'off', why: 'expired' })).toEqual(failed)
    expect(pushToast({ state: 'off', why: 'refresh_failed' })).toEqual(failed)
    expect(pushToast({ state: 'error', message: '캘린더에 닿지 못했어요.' })).toEqual(failed)
  })

  it('지운 뒤에 띄울 알림을 고른다', () => {
    expect(removeToast(null)).toBeNull()
    expect(removeToast({ state: 'ok', data: { removed: true } })).toBeNull()
    expect(removeToast({ state: 'ok', data: { removed: false } })).toBeNull()
    expect(removeToast({ state: 'off', why: 'not_connected' })).toBeNull()
    const failed = { tone: 'err', text: '기록은 지웠어요. 구글 캘린더의 일정은 지우지 못했어요.' }
    expect(removeToast({ state: 'off', why: 'expired' })).toEqual(failed)
    expect(removeToast({ state: 'error', message: '오류' })).toEqual(failed)
  })

  it('모두 올린 뒤의 글을 만든다', () => {
    expect(pushAllText({ pushed: 5, skipped: 0 })).toBe('5건을 올렸어요.')
    expect(pushAllText({ pushed: 5, skipped: 2 })).toBe('5건을 올리고 2건은 건너뛰었어요. 날짜가 없거나 아직 확인하지 않은 기록이에요.')
    expect(pushAllText({ pushed: 0, skipped: 2 })).toBe('0건을 올리고 2건은 건너뛰었어요. 날짜가 없거나 아직 확인하지 않은 기록이에요.')
    expect(pushAllText({ pushed: 0, skipped: 0 })).toBe('캘린더에 올릴 기록이 없어요. 확인한 기록만 올려요.')
  })
})

describe('캘린더에 올릴 메뉴의 칸', () => {
  const columns = [
    { key: 'date', label: '날짜', type: 'date' },
    { key: 'title', label: '제목', type: 'text' },
  ]
  const menuOf = (extra: Record<string, unknown>) => findNowMenu(readConfig({ menus: [{ key: 'tasks', label: '할 일', when: 'now', columns, ...extra }] }), 'tasks') as NowMenu

  it('calendar: true 인 메뉴만 칸을 돌려준다', () => {
    expect(calendarFields(menuOf({ dateField: 'date', titleField: 'title', calendar: true }))).toEqual({ dateField: 'date', titleField: 'title', label: '할 일' })
    expect(calendarFields(menuOf({ dateField: 'date', titleField: 'title' }))).toBeNull()
    expect(calendarFields(menuOf({ titleField: 'title', calendar: true }))).toBeNull()
  })

  it('제목으로 쓰는 칸이 날짜 칸이면 제목은 보내지 않는다', () => {
    // titleField 가 없으면 첫 칸(여기서는 날짜 칸)이 제목이다.
    expect(calendarFields(menuOf({ dateField: 'date', calendar: true }))).toEqual({ dateField: 'date', titleField: null, label: '할 일' })
    expect(calendarFields(menuOf({ dateField: 'date', titleField: 'date', calendar: true }))).toEqual({ dateField: 'date', titleField: null, label: '할 일' })
  })
})

describe('일정의 때', () => {
  const at = (start: string, end: string, allDay = false) => eventWhen({ start, end, allDay }, TODAY)

  it('오늘 일정은 시각만, 다른 날 일정은 날짜도 적는다', () => {
    expect(at('2026-12-29T14:00:00+09:00', '2026-12-29T15:30:00+09:00')).toBe('오후 2:00~오후 3:30')
    expect(at('2026-12-30T09:00:00+09:00', '2026-12-30T10:00:00+09:00')).toBe('12월 30일(수) 오전 9:00~오전 10:00')
  })

  it('한국 시간으로 오늘인지 본다', () => {
    // UTC 로는 28일 저녁이지만 한국 시간으로는 29일 아침이다.
    expect(at('2026-12-28T23:00:00Z', '2026-12-29T00:00:00Z')).toBe('오전 8:00~오전 9:00')
  })

  it('끝나는 때가 없거나, 다른 날이거나, 시작과 같으면 시작만 적는다', () => {
    expect(at('2026-12-29T14:00:00+09:00', '')).toBe('오후 2:00')
    expect(at('2026-12-29T23:00:00+09:00', '2026-12-30T01:00:00+09:00')).toBe('오후 11:00')
    expect(at('2026-12-29T14:00:00+09:00', '2026-12-29T14:00:00+09:00')).toBe('오후 2:00')
  })

  it("종일 일정은 '종일', 오늘이 아니면 날짜도 적는다", () => {
    expect(at('2026-12-29', '2026-12-30', true)).toBe('종일')
    expect(at('2026-12-31', '2027-01-01', true)).toBe('12월 31일(목) 종일')
    // allDay 표시가 빠져도 날짜만 왔으면 종일로 본다.
    expect(at('2026-12-29', '2026-12-30')).toBe('종일')
  })

  it('며칠짜리 종일 일정이 오늘에 걸쳐 있으면 오늘 일정으로 본다', () => {
    expect(at('2026-12-27', '2026-12-31', true)).toBe('종일')
    // 끝 날짜는 마지막 날의 다음 날이라, 29일에 끝나는 일정은 오늘에 걸치지 않는다.
    expect(at('2026-12-27', '2026-12-29', true)).toBe('12월 27일(일) 종일')
  })

  it('읽지 못하는 값이 와도 던지지 않는다', () => {
    expect(at('', '')).toBe('')
    expect(at('엉뚱한 값', '엉뚱한 값')).toBe('')
    expect(at('', '', true)).toBe('종일')
  })

  it('카드가 보여 주는 동안을 적는다', () => {
    expect(calendarSpan(1)).toBe('오늘 하루의 일정')
    expect(calendarSpan(7)).toBe('오늘부터 7일 동안의 일정')
  })
})

describe('메일을 받은 때', () => {
  it('오늘 받았으면 시각, 다른 날이면 날짜를 적는다', () => {
    expect(mailWhen('2026-12-29T01:30:00.000Z', TODAY)).toBe('오전 10:30')
    expect(mailWhen('2026-12-28T01:30:00.000Z', TODAY)).toBe('12월 28일(월)')
    // UTC 로는 28일이지만 한국 시간으로는 오늘이다.
    expect(mailWhen('2026-12-28T15:10:00.000Z', TODAY)).toBe('오전 12:10')
  })

  it('해가 다르면 해도 적는다', () => {
    expect(mailWhen('2025-11-03T03:00:00.000Z', TODAY)).toBe('2025년 11월 3일(월)')
  })

  it('읽지 못하면 빈 글자다', () => {
    expect(mailWhen('', TODAY)).toBe('')
    expect(mailWhen('엉뚱한 값', TODAY)).toBe('')
  })
})

describe('구글이 연결되지 않았을 때의 안내', () => {
  it('아직 연결하지 않았으면 연결하는 말을 알려 준다', () => {
    expect(offNote('calendar', 'not_connected')).toBe('구글 캘린더를 아직 연결하지 않았어요. Claude 에게 /google-connect:setup 을 보내요.')
    expect(offNote('mail', 'not_connected')).toBe('지메일을 아직 연결하지 않았어요. Claude 에게 /google-connect:setup 을 보내요.')
  })

  it('허락이 끝났으면 다시 연결하라고 알린다', () => {
    expect(offNote('calendar', 'expired')).toBe('구글 연결이 끝났어요. Claude 에게 /google-connect:setup 을 다시 보내요.')
    expect(offNote('mail', 'expired')).toBe('구글 연결이 끝났어요. Claude 에게 /google-connect:setup 을 다시 보내요.')
  })

  it('허락을 새로 받지 못했으면 다시 불러오라고 알린다', () => {
    expect(offNote('calendar', 'refresh_failed')).toContain('잠시 뒤에 다시 불러와요')
  })
})

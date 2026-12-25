// 구글 캘린더·지메일 요청. 화면은 구글에 바로 닿지 않고 서버 함수(google)에만 말한다. 구글의 키와 토큰은 서버에만 있다.
// 여기 함수는 던지지 않는다. 결과는 셋 가운데 하나다: 됨(ok), 구글이 연결되지 않음(off), 오류(error).
import { useQuery } from '@tanstack/react-query'
import {
  NO_NETWORK,
  readEvents,
  readMessages,
  readPush,
  readPushAll,
  readRemove,
  sortNoAnswer,
  sortReply,
  type CalendarEvent,
  type CalendarFields,
  type GoogleResult,
  type MailItem,
  type PushAllOutcome,
  type PushOutcome,
} from '@/domain/google'
import { supabase } from './supabase'

// 답의 모양은 domain/google.ts 에 적혀 있다. 화면은 여기서 가져다 쓴다.
export type { CalendarEvent, CalendarFields, GoogleResult, MailItem, PushAllOutcome, PushOutcome, Why } from '@/domain/google'

/** 요청 하나를 기다리는 시간 */
const WAIT_MS = 20_000
/** '모두 올리기'는 기록마다 구글에 다녀오므로 더 기다린다. */
const WAIT_ALL_MS = 120_000

/** 이번에 프로그램을 연 뒤로 서버 함수가 답한 적이 있는지 */
let answeredBefore = false

/** 서버 함수를 부른다. 로그인한 사람의 연결(supabase)로 보낸다. */
async function call(body: Record<string, unknown>, waitMs = WAIT_MS): Promise<GoogleResult<Record<string, unknown>>> {
  try {
    const { data, error } = await supabase.functions.invoke('google', { body, timeout: waitMs })
    if (!error) {
      answeredBefore = true
      return sortReply(200, data)
    }
    // 4xx·5xx 로 온 답은 오류의 context 에 들어 있다.
    const context: unknown = (error as { context?: unknown }).context
    if (typeof Response !== 'undefined' && context instanceof Response) return sortReply(context.status, await context.json().catch(() => null))
    return sortNoAnswer({
      timedOut: (context as { name?: unknown } | null)?.name === 'AbortError',
      offline: typeof navigator !== 'undefined' && navigator.onLine === false,
      answeredBefore,
    })
  } catch {
    return { state: 'error', message: NO_NETWORK }
  }
}

/** 오늘부터 days 일 동안의 캘린더 일정 */
export async function fetchEvents(days: number): Promise<GoogleResult<CalendarEvent[]>> {
  return readEvents(await call({ action: 'today', days }))
}

/** 받은 메일 max 개. 보기만 한다. */
export async function fetchInbox(max: number): Promise<GoogleResult<MailItem[]>> {
  return readMessages(await call({ action: 'inbox', max }))
}

/** 기록 하나를 캘린더에 올린다. 이미 올린 기록이면 그 일정을 고친다. */
export async function pushRecord(id: string, fields: CalendarFields): Promise<GoogleResult<PushOutcome>> {
  return readPush(await call({ action: 'push', id, ...fields }))
}

/** 기록에 짝지은 캘린더 일정을 지운다. */
export async function removeRecord(id: string): Promise<GoogleResult<{ removed: boolean }>> {
  return readRemove(await call({ action: 'remove', id }))
}

/** 메뉴 하나의 확인한 기록을 모두 캘린더에 올린다. */
export async function pushAllRecords(menu: string, fields: CalendarFields): Promise<GoogleResult<PushAllOutcome>> {
  return readPushAll(await call({ action: 'push-all', menu, ...fields }, WAIT_ALL_MS))
}

// ---------- 카드가 쓰는 읽기 ----------
// 읽은 것은 화면의 기억에만 둔다(저장하지 않는다). 로그아웃하면 App 이 함께 지운다.

/** 캘린더 일정을 다시 읽게 할 때 쓰는 이름 */
export const EVENTS_KEY = ['google', 'today'] as const

const cardQuery = { staleTime: 60_000, retry: false } as const

export function useCalendarEvents(days: number) {
  return useQuery({ queryKey: [...EVENTS_KEY, days], queryFn: () => fetchEvents(days), ...cardQuery })
}

export function useInbox(max: number) {
  return useQuery({ queryKey: ['google', 'inbox', max], queryFn: () => fetchInbox(max), ...cardQuery })
}

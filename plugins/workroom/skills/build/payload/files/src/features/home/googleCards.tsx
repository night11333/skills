// 구글 카드 두 가지: 캘린더 일정과 받은 메일. 둘 다 보기만 한다.
// 화면은 구글에 바로 닿지 않는다. 서버 함수가 읽어 준 것을 보여 주고, 누르면 구글의 화면이 새 탭으로 열린다.
import { RefreshCw } from 'lucide-react'
import type { ReactNode } from 'react'
import { GoogleOffNote } from '@/components/GoogleOffNote'
import { Badge, Button, cn, Empty } from '@/components/ui'
import { calendarSpan, eventWhen, mailWhen } from '@/domain/google'
import { useCalendarEvents, useInbox, type GoogleResult, type MailItem } from '@/lib/google'
import { Frame, Line, Lines, MAX_LINES, OutLink } from './cardParts'

/** 구글 카드의 공통 틀: 다시 불러오는 버튼, 불러오는 중, 오류, 연결 안내, 내용 */
function GoogleFrame<T>({
  title,
  sub,
  service,
  query,
  children,
}: {
  title: string
  sub: string
  service: 'calendar' | 'mail'
  query: { data: GoogleResult<T> | undefined; error: unknown; isLoading: boolean; isFetching: boolean; refetch: () => unknown }
  children: (data: T) => ReactNode
}) {
  const result = query.data
  const reload = (
    <Button size="icon" variant="ghost" aria-label="다시 불러오기" title="다시 불러오기" loading={query.isFetching} icon={<RefreshCw className="h-4 w-4" />} onClick={() => void query.refetch()} />
  )
  return (
    <Frame title={title} sub={sub} actions={reload} loading={query.isLoading} error={result?.state === 'error' ? result.message : query.error}>
      {result?.state === 'off' ? (
        <GoogleOffNote service={service} why={result.why} className="m-3" />
      ) : result?.state === 'ok' ? (
        children(result.data)
      ) : null}
    </Frame>
  )
}

/** 구글 캘린더의 일정. 오늘부터 days 일 동안. 누르면 구글 캘린더에서 그 일정이 열린다. */
export function CalendarCard({ title, days, today }: { title: string; days: number; today: string }) {
  const query = useCalendarEvents(days)
  return (
    <GoogleFrame title={title} sub={calendarSpan(days)} service="calendar" query={query}>
      {(events) =>
        events.length === 0 ? (
          <Empty>일정이 없어요.</Empty>
        ) : (
          <Lines hidden={events.length - MAX_LINES}>
            {events.slice(0, MAX_LINES).map((event) => (
              <Line key={event.id} href={event.link ?? undefined} title={event.title} meta={eventWhen(event, today)} />
            ))}
          </Lines>
        )
      }
    </GoogleFrame>
  )
}

/** 받은 메일 한 줄: 보낸 사람과 받은 때, 제목, 첫 줄. 안 읽은 메일은 제목이 굵고 딱지가 붙는다. */
function MailLine({ mail, today }: { mail: MailItem; today: string }) {
  const body = (
    <span className="min-w-0 flex-1">
      <span className="flex items-center gap-2 text-xs text-slate-500">
        <span className="min-w-0 truncate">{mail.from}</span>
        {mail.unread && <Badge tone="brand">안 읽음</Badge>}
        <span className="tabular ml-auto shrink-0">{mailWhen(mail.date, today)}</span>
      </span>
      <span className={cn('mt-0.5 block truncate text-sm text-slate-900', mail.unread ? 'font-semibold' : 'font-normal')}>{mail.subject}</span>
      {mail.snippet && <span className="block truncate text-xs text-slate-500">{mail.snippet}</span>}
    </span>
  )
  return <li>{mail.link ? <OutLink href={mail.link}>{body}</OutLink> : <div className="flex items-center gap-2 px-4 py-2.5">{body}</div>}</li>
}

/** 지메일의 받은 메일 max 개. 누르면 지메일에서 그 메일이 열린다. 내용은 화면에만 두고 저장하지 않는다. */
export function MailCard({ title, max, today }: { title: string; max: number; today: string }) {
  const query = useInbox(max)
  return (
    <GoogleFrame title={title} sub={`최근에 받은 메일 ${max}개`} service="mail" query={query}>
      {(mails) => (
        <>
          {mails.length === 0 ? (
            <Empty>받은 메일이 없어요.</Empty>
          ) : (
            <Lines hidden={0}>
              {mails.map((mail) => (
                <MailLine key={mail.id} mail={mail} today={today} />
              ))}
            </Lines>
          )}
          <p className="border-t border-sand-100 px-4 py-2 text-xs text-slate-500">보기만 해요. 답장은 지메일에서 보내요.</p>
        </>
      )}
    </GoogleFrame>
  )
}

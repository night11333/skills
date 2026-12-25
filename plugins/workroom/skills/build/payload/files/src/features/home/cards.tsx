// 대시보드 카드. 어떤 카드를 보일지는 설정 파일의 cards 가 정한다.
import { ChevronRight } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Card, CardHeader, Empty, ErrorNote, Loading } from '@/components/ui'
import { findNowMenu, type Card as CardConfig, type NowMenu } from '@/domain/config'
import { dateKo, dayGap } from '@/domain/dates'
import { pickRecent, pickUnconfirmed, pickUpcoming, recordDate, recordTitle, type RecordRow } from '@/domain/records'
import { UnconfirmedBadge } from '@/features/records/parts'
import { menuPath, recordPath } from '@/layout/nav'
import { config } from '@/lib/config'
import { useRecords, useUnconfirmed } from '@/lib/data'

/** 카드 하나에 보이는 줄 수. 넘으면 '외 N개'로 줄인다. */
const MAX_LINES = 8

/** 카드 안의 한 줄. to 가 있으면 누를 수 있다. */
function Line({ to, title, meta, waiting }: { to?: string; title: string; meta: string; waiting?: boolean }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-900">{title}</span>
        <span className="tabular block truncate text-xs text-slate-500">{meta}</span>
      </span>
      {waiting && <UnconfirmedBadge />}
      {to && <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />}
    </>
  )
  return (
    <li>
      {to ? (
        <Link to={to} className="flex items-center gap-2 px-4 py-2.5 transition-colors hover:bg-sand-50">
          {body}
        </Link>
      ) : (
        <div className="flex items-center gap-2 px-4 py-2.5">{body}</div>
      )}
    </li>
  )
}

function Lines({ children, hidden }: { children: ReactNode; hidden: number }) {
  return (
    <>
      <ul className="divide-y divide-sand-100">{children}</ul>
      {hidden > 0 && <p className="border-t border-sand-100 px-4 py-2 text-xs text-slate-500">외 {hidden}개</p>}
    </>
  )
}

/** 자료를 읽는 카드의 공통 틀: 불러오는 중, 오류, 내용 */
function Frame({ title, sub, actions, loading, error, children }: { title: string; sub?: string; actions?: ReactNode; loading: boolean; error: unknown; children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <CardHeader title={title} sub={sub} actions={actions} />
      {error ? <ErrorNote error={error} className="m-3" /> : loading ? <Loading /> : children}
    </Card>
  )
}

const MoreLink = ({ menu }: { menu: NowMenu }) => (
  <Link to={menuPath(menu.key)} className="text-xs font-medium text-brand-700 hover:underline">
    모두 보기
  </Link>
)

/** 모든 메뉴에서 아직 확인하지 않은 기록. 누르면 그 기록으로 간다. */
function UnconfirmedCard({ title }: { title: string }) {
  const query = useUnconfirmed()
  const list = pickUnconfirmed(query.data ?? [])
  return (
    <Frame title={title} sub="Claude 가 넣어 둔 기록을 살펴보고 확인해요." actions={list.length > 0 && <Badge tone="amber">{list.length}개</Badge>} loading={query.isLoading} error={query.error}>
      {list.length === 0 ? (
        <Empty>확인을 기다리는 기록이 없어요.</Empty>
      ) : (
        <Lines hidden={list.length - MAX_LINES}>
          {list.slice(0, MAX_LINES).map((r) => {
            const menu = findNowMenu(config, r.menu)
            return menu ? (
              <Line key={r.id} to={recordPath(menu.key, r.id)} title={recordTitle(menu, r)} meta={`${menu.label} · ${dateKo(recordDate(menu, r))}`} />
            ) : (
              <Line key={r.id} title="열 수 없는 기록" meta={`'${r.menu}' 메뉴의 화면이 아직 없어요`} />
            )
          })}
        </Lines>
      )}
    </Frame>
  )
}

/** 날짜가 오늘부터 days 일 안인 기록. 날짜가 지났는데 확인하지 않은 것은 위쪽에 따로 보인다. */
function UpcomingCard({ title, menu, days, today }: { title: string; menu: NowMenu; days: number; today: string }) {
  const query = useRecords(menu.key)
  const { overdue, upcoming } = pickUpcoming(menu, query.data ?? [], today, days)
  const line = (r: RecordRow) => {
    const date = recordDate(menu, r)
    return <Line key={r.id} to={recordPath(menu.key, r.id)} title={recordTitle(menu, r)} meta={`${dateKo(date)} · ${dayGap(today, date)}`} waiting={!r.confirmed} />
  }
  return (
    <Frame title={title} sub={days === 0 ? '오늘 날짜인 것' : `오늘부터 ${days}일 뒤까지`} actions={<MoreLink menu={menu} />} loading={query.isLoading} error={query.error}>
      {overdue.length > 0 && (
        <>
          <p className="bg-amber-50 px-4 py-1.5 text-xs font-medium text-amber-900">날짜가 지났는데 아직 확인하지 않은 것</p>
          <Lines hidden={overdue.length - MAX_LINES}>{overdue.slice(0, MAX_LINES).map(line)}</Lines>
          <p className="border-t border-sand-100 bg-sand-50 px-4 py-1.5 text-xs font-medium text-slate-600">다가오는 것</p>
        </>
      )}
      {upcoming.length === 0 ? (
        <Empty>{days === 0 ? '오늘 날짜인 기록이 없어요.' : `오늘부터 ${days}일 뒤까지 잡힌 것이 없어요.`}</Empty>
      ) : (
        <Lines hidden={upcoming.length - MAX_LINES}>{upcoming.slice(0, MAX_LINES).map(line)}</Lines>
      )}
    </Frame>
  )
}

/** 가장 최근에 만든 기록 다섯 개 */
function RecentCard({ title, menu }: { title: string; menu: NowMenu }) {
  const query = useRecords(menu.key)
  const list = pickRecent(query.data ?? [], 5)
  return (
    <Frame title={title} sub="최근에 만든 다섯 개" actions={<MoreLink menu={menu} />} loading={query.isLoading} error={query.error}>
      {list.length === 0 ? (
        <Empty>아직 기록이 없어요.</Empty>
      ) : (
        <Lines hidden={0}>
          {list.map((r) => (
            <Line key={r.id} to={recordPath(menu.key, r.id)} title={recordTitle(menu, r)} meta={dateKo(recordDate(menu, r))} waiting={!r.confirmed} />
          ))}
        </Lines>
      )}
    </Frame>
  )
}

/** 아직 채워지지 않는 카드 */
function LaterCard({ title, note }: { title: string; note: string }) {
  return (
    <Card className="min-w-0">
      <CardHeader title={title} actions={<Badge tone="sand">나중에</Badge>} />
      <Empty>{note}</Empty>
    </Card>
  )
}

/** 설정의 카드 하나를 그린다. 메뉴를 찾지 못한 카드는 그리지 않는다. */
export function DashboardCard({ card, today }: { card: CardConfig; today: string }) {
  if (card.type === 'unconfirmed') return <UnconfirmedCard title={card.title} />
  if (card.type === 'later') return <LaterCard title={card.title} note={card.note} />
  const menu = findNowMenu(config, card.menu)
  if (!menu) return null
  return card.type === 'upcoming' ? <UpcomingCard title={card.title} menu={menu} days={card.days} today={today} /> : <RecentCard title={card.title} menu={menu} />
}

// 홈 > 알림 모아 보기: 내가 처리할 일과 나에게 온 소식을 한곳에 모은다.
// ③에서는 휴가 신청·승인과 출퇴근 수정 요청·정정을 모은다. 뒤 단계가 종류를 더한다.
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Card, CardHeader, Empty, ErrorNote, Loading, Note, PageHeader, type Tone } from '@/components/ui'
import type { AlertItem } from '@/domain/alerts'
import { NEWS_DAYS, useAlerts } from '@/lib/alerts'
import { explain } from '@/lib/supabase'
import { stamp } from '@/features/leave/shared'

const TONE: Record<AlertItem['tone'], Tone> = { warn: 'amber', info: 'neutral', ok: 'green', error: 'red' }

export default function AlertsPage() {
  const alerts = useAlerts()
  // 이 화면을 연 순간의 '마지막으로 본 때'를 붙잡아 둔다. 그래야 이번에 처음 보는 소식에 '새 소식'이 붙는다.
  const [seenAtOpen, setSeenAtOpen] = useState<string | null>(null)
  useEffect(() => {
    if (alerts.isLoading || seenAtOpen !== null) return
    setSeenAtOpen(alerts.lastSeen)
    alerts.markSeen()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [alerts.isLoading])

  const todo = alerts.items.filter((a) => a.group === 'todo')
  const news = alerts.items.filter((a) => a.group === 'news')

  return (
    <>
      <PageHeader title="알림 모아 보기" sub="내가 처리할 일과 나에게 온 소식을 한곳에 모았어요." />
      <ErrorNote error={alerts.error ? explain(alerts.error) : null} />
      {alerts.isLoading ? (
        <Loading />
      ) : (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title={`처리할 일 ${todo.length}건`} sub="처리하면 여기에서 사라져요." />
            {todo.length === 0 ? <Empty>지금 처리할 일이 없어요.</Empty> : <AlertList items={todo} />}
          </Card>
          <Card>
            <CardHeader title={`소식 ${news.length}건`} sub={`최근 ${NEWS_DAYS}일 동안 처리된 내 신청과 고쳐진 내 기록이에요.`} />
            {news.length === 0 ? <Empty>새 소식이 없어요.</Empty> : <AlertList items={news} newAfter={seenAtOpen ?? ''} />}
          </Card>
        </div>
      )}
      <Note className="mt-4">지금은 휴가 신청과 출퇴근 수정 요청을 모아요. 기능을 만들 때마다 알림 종류가 늘어나요. 메뉴 옆 숫자는 처리할 일과 아직 보지 않은 소식을 더한 값이에요.</Note>
    </>
  )
}

function AlertList({ items, newAfter }: { items: AlertItem[]; newAfter?: string }) {
  return (
    <ul className="divide-y divide-sand-100">
      {items.map((a) => (
        <li key={a.id}>
          <Link to={a.link} className="flex items-start gap-3 px-4 py-3 hover:bg-sand-50">
            <Badge tone={TONE[a.tone]} className="mt-0.5 shrink-0">
              {a.kind}
            </Badge>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-medium text-slate-900">
                {a.title}
                {newAfter !== undefined && a.at > newAfter && <span className="ml-2 text-xs font-semibold text-brand-700">새 소식</span>}
              </span>
              <span className="mt-0.5 block text-sm break-words text-slate-600">{a.detail}</span>
            </span>
            <span className="tabular shrink-0 text-xs text-slate-400">{stamp(a.at)}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

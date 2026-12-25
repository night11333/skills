// 대시보드: 프로그램을 열면 처음 보이는 화면. 카드는 설정 파일의 cards 대로 놓는다.
import { Card, Empty, Note, PageHeader } from '@/components/ui'
import { dateKo } from '@/domain/dates'
import { config } from '@/lib/config'
import { useToday } from '@/lib/today'
import { DashboardCard } from './cards'

export default function DashboardPage() {
  const today = useToday()
  return (
    <>
      <PageHeader title="대시보드" sub={dateKo(today, true)} />
      {config.broken && (
        <Note tone="warn" className="mb-4">
          설정 파일(src/workroom.config.json)을 읽지 못했어요. Claude 에게 이 글을 보여 주세요.
        </Note>
      )}
      {config.cards.length === 0 ? (
        <Card>
          <Empty>아직 카드가 없어요. Claude 에게 대시보드에 보고 싶은 것을 말해요.</Empty>
        </Card>
      ) : (
        <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {config.cards.map((card, i) => (
            <DashboardCard key={i} card={card} today={today} />
          ))}
        </div>
      )}
    </>
  )
}

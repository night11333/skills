// 구글이 연결되지 않았을 때의 안내. 대시보드의 구글 카드와 메뉴 화면이 함께 쓴다.
import { Note } from '@/components/ui'
import { offNote, SETUP_SAY, type Why } from '@/domain/google'

export function GoogleOffNote({ service, why, className }: { service: 'calendar' | 'mail'; why: Why; className?: string }) {
  // Claude 에게 보낼 말은 줄이 바뀌어도 끊기지 않게 한 덩어리로 보여 준다.
  const [before, after] = offNote(service, why).split(SETUP_SAY)
  return (
    <Note tone={why === 'not_connected' ? 'info' : 'warn'} className={className}>
      {before}
      {after !== undefined && <span className="font-medium whitespace-nowrap select-all">{SETUP_SAY}</span>}
      {after}
    </Note>
  )
}

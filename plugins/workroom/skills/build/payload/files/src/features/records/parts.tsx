// 기록을 보여 주는 작은 부품. 메뉴 화면과 대시보드 카드가 함께 쓴다.
import { Check } from 'lucide-react'
import { Badge, Button } from '@/components/ui'
import type { NowMenu } from '@/domain/config'
import { dateKo } from '@/domain/dates'
import { recordDate, recordDetails, recordTitle, titleKeyOf, type RecordRow } from '@/domain/records'

/** 확인하지 않은 기록에 붙이는 표시 */
export function UnconfirmedBadge({ className }: { className?: string }) {
  return (
    <Badge tone="amber" className={className}>
      아직 확인하지 않음
    </Badge>
  )
}

/** 목록의 한 줄. 누르면 기록이 열리고, 확인하지 않은 기록에는 '확인' 버튼이 붙는다. */
export function RecordItem({
  menu,
  record,
  confirming,
  onOpen,
  onConfirm,
}: {
  menu: NowMenu
  record: RecordRow
  confirming: boolean
  onOpen: () => void
  onConfirm: () => void
}) {
  const details = recordDetails(menu, record)
  // 날짜 칸이 제목으로 쓰이면 날짜를 한 번 더 적지 않는다.
  const date = titleKeyOf(menu) === menu.dateField ? '' : dateKo(recordDate(menu, record), true)
  const meta = [date, record.source === 'claude' ? 'Claude 가 넣음' : ''].filter(Boolean).join(' · ')
  return (
    <li className="flex items-start gap-1 px-2 py-1.5 sm:px-3">
      <button type="button" onClick={onOpen} className="min-w-0 flex-1 rounded-lg px-2 py-2 text-left transition-colors hover:bg-sand-50">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold break-words text-slate-900">{recordTitle(menu, record)}</span>
          {!record.confirmed && <UnconfirmedBadge />}
        </span>
        {meta && <span className="tabular mt-0.5 block text-xs text-slate-500">{meta}</span>}
        {details.length > 0 && <span className="mt-1 line-clamp-2 block text-sm break-words text-slate-600">{details.map((d) => d.text).join(' · ')}</span>}
      </button>
      {!record.confirmed && (
        <Button size="sm" variant="soft" className="mt-2" loading={confirming} icon={<Check className="h-4 w-4" />} onClick={onConfirm}>
          확인
        </Button>
      )}
    </li>
  )
}

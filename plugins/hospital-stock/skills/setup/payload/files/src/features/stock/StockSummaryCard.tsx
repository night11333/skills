// 통합 대시보드의 '재고' 카드(실장·팀장 이상). 재고 현황판과 같은 자료를 읽어 숫자만 보여 준다.
import { Link } from 'react-router-dom'
import { Card, CardHeader, Stat } from '@/components/ui'
import { won } from '@/lib/format'
import { useStockBoard } from '@/lib/stock'

export function StockSummaryCard() {
  const board = useStockBoard()
  const { rights } = board
  if (!rights.write || !board.ready) return null
  const active = board.rows.filter((r) => r.item.active)
  if (active.length === 0) return null
  const out = active.filter((r) => r.status === '없음')
  const low = active.filter((r) => r.status === '부족')
  const expired = active.filter((r) => r.expired > 0)
  const soon = active.filter((r) => r.expired <= 0 && r.expiry !== null)
  const { need, waiting } = board.reorder
  const total = active.reduce((s, r) => s + (r.value ?? 0), 0)

  return (
    <Card className="mt-4">
      <CardHeader
        title="재고"
        sub={need.length ? `발주가 필요한 품목: ${need.slice(0, 3).map((r) => r.item.name).join(', ')}${need.length > 3 ? ` 말고 ${need.length - 3}개` : ''}` : '발주가 필요한 품목이 없어요.'}
        actions={
          <Link to="/stock" className="text-sm font-medium text-brand-700 underline">
            재고 현황 보기
          </Link>
        }
      />
      <div className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
        <Stat label="재고 없음·부족" value={`${out.length + low.length}개`} sub={`없음 ${out.length}개 · 부족 ${low.length}개`} tone={out.length ? 'bad' : low.length ? 'warn' : 'neutral'} />
        <Stat
          label="발주 필요"
          value={`${need.length}개`}
          tone={need.length ? 'warn' : 'neutral'}
          sub={
            <Link to="/stock/reorder" className="underline">
              {waiting.length ? `입고 대기 ${waiting.length}개` : '발주 필요 품목 보기'}
            </Link>
          }
        />
        <Stat label="유효기간 알림" value={`${expired.length + soon.length}개`} sub={expired.length ? `지난 것으로 보이는 품목 ${expired.length}개` : `${rights.rules.expiry_days}일 안에 끝나는 품목`} tone={expired.length ? 'bad' : soon.length ? 'warn' : 'neutral'} />
        {rights.cost ? <Stat label="재고 금액(어림)" value={won(total)} sub="수량 × 가장 최근 입고 단가" /> : <Stat label="쓰는 품목" value={`${active.length}개`} />}
      </div>
    </Card>
  )
}

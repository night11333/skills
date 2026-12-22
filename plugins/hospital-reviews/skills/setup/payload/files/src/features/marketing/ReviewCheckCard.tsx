// 홈의 '확인할 후기' 카드(후기관리 스킬). 지난 90일 동안 들어온 후기 가운데 아직 확인하지 않은 확인할 후기 수를 보여 준다.
// 확인할 후기: 불만으로 나뉘었거나, 별점이 병원 설정의 기준(처음 값 3점) 이하인 후기.
import { Link } from 'react-router-dom'
import { Card, CardHeader, ErrorNote } from '@/components/ui'
import { addDays } from '@/domain/dates'
import { reviewNeedsCheck } from '@/domain/reviews'
import { useCanUseReviews, useReviewSettings, useUncheckedReviews } from '@/lib/reviews'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'

export function ReviewCheckCard() {
  const today = useToday()
  const can = useCanUseReviews()
  const settings = useReviewSettings()
  const list = useUncheckedReviews(addDays(today, -89), can)
  if (!can) return null
  const alert = settings.data?.alert_rating ?? 3
  const count = (list.data ?? []).filter((r) => reviewNeedsCheck(r, alert)).length
  return (
    <Card className="mt-4">
      <CardHeader
        title="확인할 후기"
        sub={alert ? `지난 90일 동안 들어온 후기 가운데 불만이거나 별점 ${alert}점 이하인데 아직 확인하지 않은 후기예요.` : '지난 90일 동안 들어온 불만 후기 가운데 아직 확인하지 않은 후기예요.'}
        actions={
          <Link to="/marketing/reviews" className="text-sm text-brand-800 underline">
            고객 후기 보기
          </Link>
        }
      />
      <ErrorNote error={list.error ? explain(list.error) : null} />
      <div className="px-4 pb-4">
        <span className={`tabular text-2xl font-bold ${count > 0 ? 'text-red-600' : 'text-slate-900'}`}>{list.isLoading ? '…' : `${count}건`}</span>
      </div>
    </Card>
  )
}

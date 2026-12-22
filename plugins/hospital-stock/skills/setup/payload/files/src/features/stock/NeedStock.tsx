// 재고를 적는 사람(실장·팀장 이상과 '재고 입출고' 표시가 있는 직원)만 여는 화면을 감싼다. 자료는 DB의 RLS와 함수가 한 번 더 막는다.
import type { ReactNode } from 'react'
import { stockRights } from '@/domain/stock'
import { useMe } from '@/lib/auth'

export function NeedStockWrite({ children }: { children: ReactNode }) {
  const me = useMe()
  if (stockRights(me).write) return <>{children}</>
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <h1 className="text-lg font-semibold text-slate-900">권한이 없어요</h1>
      <p className="mt-2 text-sm leading-relaxed text-slate-500">이 화면은 재고를 적는 사람만 열어요. 필요하면 총괄실장에게 계정의 '재고 입출고' 표시를 부탁해 주세요.</p>
    </div>
  )
}

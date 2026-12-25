// 대시보드 카드가 함께 쓰는 부품: 한 줄, 줄 묶음, 자료를 읽는 카드의 틀
import { ChevronRight, ExternalLink } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Card, CardHeader, ErrorNote, Loading } from '@/components/ui'
import { UnconfirmedBadge } from '@/features/records/parts'

/** 카드 하나에 보이는 줄 수. 넘으면 '외 N개'로 줄인다. */
export const MAX_LINES = 8

/** 누를 수 있는 줄의 모양 */
export const LINE_LINK = 'flex items-center gap-2 px-4 py-2.5 transition-colors hover:bg-sand-50'

/** 프로그램 밖의 주소(구글 캘린더, 지메일)를 새 탭으로 여는 줄 */
export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={LINE_LINK}>
      {children}
      <ExternalLink className="h-4 w-4 shrink-0 text-slate-400" />
    </a>
  )
}

/** 카드 안의 한 줄. to 가 있으면 프로그램 안의 화면으로 가고, href 가 있으면 새 탭으로 연다. */
export function Line({ to, href, title, meta, waiting }: { to?: string; href?: string; title: string; meta: string; waiting?: boolean }) {
  const body = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-slate-900">{title}</span>
        <span className="tabular block truncate text-xs text-slate-500">{meta}</span>
      </span>
      {waiting && <UnconfirmedBadge />}
    </>
  )
  return (
    <li>
      {to ? (
        <Link to={to} className={LINE_LINK}>
          {body}
          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400" />
        </Link>
      ) : href ? (
        <OutLink href={href}>{body}</OutLink>
      ) : (
        <div className="flex items-center gap-2 px-4 py-2.5">{body}</div>
      )}
    </li>
  )
}

export function Lines({ children, hidden }: { children: ReactNode; hidden: number }) {
  return (
    <>
      <ul className="divide-y divide-sand-100">{children}</ul>
      {hidden > 0 && <p className="border-t border-sand-100 px-4 py-2 text-xs text-slate-500">외 {hidden}개</p>}
    </>
  )
}

/** 자료를 읽는 카드의 공통 틀: 불러오는 중, 오류, 내용 */
export function Frame({ title, sub, actions, loading, error, children }: { title: string; sub?: string; actions?: ReactNode; loading: boolean; error: unknown; children: ReactNode }) {
  return (
    <Card className="min-w-0">
      <CardHeader title={title} sub={sub} actions={actions} />
      {error ? <ErrorNote error={error} className="m-3" /> : loading ? <Loading /> : children}
    </Card>
  )
}

// 프로그램 표시: 이름 옆에 붙는 작은 그림. 특정한 이름이나 상표를 담지 않은 중립적인 모양이다.
import { cn } from './ui'

/** 확인 표시가 붙은 목록 두 줄 */
export function AppMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" fill="none" stroke="currentColor" strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" className={cn('h-9 w-9', className)} aria-hidden="true">
      <rect x="1.3" y="1.3" width="37.4" height="37.4" rx="9" />
      <path d="M10 14.5l2.6 2.6 4.6-5.2" />
      <path d="M22 14.5h8" />
      <path d="M10 26l2.6 2.6 4.6-5.2" />
      <path d="M22 26h8" />
    </svg>
  )
}

/** 그림과 프로그램 이름을 나란히 */
export function AppLockup({ title, className }: { title: string; className?: string }) {
  return (
    <div className={cn('flex items-center gap-3 text-brand-900', className)}>
      <AppMark />
      <p className="text-lg font-bold tracking-[-0.02em]">{title}</p>
    </div>
  )
}

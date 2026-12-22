// 이 프로그램을 만든 곳(병원사람들, Medi People)의 표시
import { cn } from './ui'

export const BRAND = { name: '병원사람들', english: 'Medi People' } as const

export const copyrightLine = () => `© ${new Date().getFullYear()} ${BRAND.name} (${BRAND.english})`

/** 병원사람들 심벌: 지붕이 있는 건물과 그 옆의 두 점(받은 로고를 보고 다시 그린 것) */
export function BrandMark({ className, accent = 'var(--color-sand-500)', strokeWidth = 1.8 }: { className?: string; accent?: string; strokeWidth?: number }) {
  return (
    <svg viewBox="0 0 46 54" fill="none" stroke="currentColor" strokeWidth={strokeWidth} className={cn('h-9 w-auto', className)} role="img" aria-label={`${BRAND.name} 심벌`}>
      <rect x="1" y="1" width="36" height="52" />
      <path d="M19 1v7" />
      <path d="M1 20.5 19 8l18 12.5" />
      <path d="M1 27h36M1 35h36M1 43h36" />
      <rect x="41.6" y="18.6" width="2.6" height="2.6" fill={accent} stroke="none" />
      <rect x="41.6" y="32.6" width="2.6" height="2.6" fill={accent} stroke="none" />
    </svg>
  )
}

export function BrandLockup({ tone = 'dark', size = 'md', className }: { tone?: 'dark' | 'light'; size?: 'md' | 'lg'; className?: string }) {
  const light = tone === 'light'
  return (
    <div className={cn('flex items-center', size === 'lg' ? 'gap-4' : 'gap-3', light ? 'text-white' : 'text-brand-900', className)}>
      <BrandMark className={size === 'lg' ? 'h-14' : 'h-9'} accent={light ? 'var(--color-sand-300)' : 'var(--color-sand-500)'} />
      <div className="leading-none">
        <p className={cn('font-bold tracking-[-0.02em]', size === 'lg' ? 'text-3xl' : 'text-lg')}>{BRAND.name}</p>
        <p className={cn('mt-1.5 font-medium tracking-[0.18em]', size === 'lg' ? 'text-sm' : 'text-[10px]', light ? 'text-brand-200' : 'text-brand-700')}>{BRAND.english}</p>
      </div>
    </div>
  )
}

// 화면 공통 부품: 버튼, 카드, 배지, 입력칸, 창(모달), 확인창, 알림 메시지, 탭, 머리글, 숫자 타일 등.
// 강조는 바탕색·글자 굵기·배지로 하고, 한쪽에만 색 줄을 넣는 테두리는 쓰지 않는다.
import { ChevronLeft, ChevronRight, CircleAlert, LoaderCircle, X } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'
import { addDays, addMonths } from '@/domain/dates'
import { dateKo, monthKo } from '@/lib/format'

export function cn(...xs: (string | false | null | undefined)[]) {
  return xs.filter(Boolean).join(' ')
}

// ---------- 버튼 ----------
type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft'
const VARIANT: Record<Variant, string> = {
  primary: 'bg-brand-900 text-white hover:bg-brand-800 disabled:bg-brand-900/50',
  secondary: 'border border-sand-300 bg-white text-slate-800 hover:bg-sand-50 disabled:text-slate-400',
  ghost: 'text-slate-700 hover:bg-sand-100 disabled:text-slate-400',
  danger: 'bg-red-600 text-white hover:bg-red-700 disabled:bg-red-300',
  soft: 'bg-brand-50 text-brand-900 hover:bg-brand-100 disabled:text-brand-300',
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading,
  icon,
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant
  size?: 'sm' | 'md' | 'lg' | 'icon'
  loading?: boolean
  icon?: ReactNode
}) {
  return (
    <button
      type="button"
      {...rest}
      disabled={rest.disabled || loading}
      className={cn(
        'inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed',
        size === 'sm' && 'h-8 px-2.5 text-[13px]',
        size === 'md' && 'h-9 px-3.5 text-sm',
        size === 'lg' && 'h-11 px-5 text-[15px]',
        size === 'icon' && 'h-8 w-8 text-sm',
        VARIANT[variant],
        className,
      )}
    >
      {loading ? <LoaderCircle className="h-4 w-4 animate-spin" /> : icon}
      {children}
    </button>
  )
}

// ---------- 카드 ----------
export function Card({ className, children }: { className?: string; children: ReactNode }) {
  return <div className={cn('print-plain rounded-xl border border-sand-200 bg-white', className)}>{children}</div>
}

export function CardHeader({ title, sub, actions, className }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; className?: string }) {
  return (
    <div className={cn('flex flex-wrap items-start justify-between gap-2 border-b border-sand-100 px-4 py-3', className)}>
      <div className="min-w-0">
        <h3 className="text-[15px] font-semibold text-slate-900">{title}</h3>
        {sub && <p className="mt-0.5 text-xs text-slate-500">{sub}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-1.5">{actions}</div>}
    </div>
  )
}

// ---------- 배지 ----------
export type Tone = 'neutral' | 'brand' | 'green' | 'amber' | 'red' | 'blue' | 'violet' | 'sand'
const TONE: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700',
  brand: 'bg-brand-100 text-brand-900',
  green: 'bg-emerald-50 text-emerald-700',
  amber: 'bg-amber-50 text-amber-800',
  red: 'bg-red-50 text-red-700',
  blue: 'bg-sky-50 text-sky-800',
  violet: 'bg-violet-50 text-violet-700',
  sand: 'bg-sand-100 text-sand-700',
}
export function Badge({ tone = 'neutral', children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn('inline-flex items-center rounded-md px-1.5 py-0.5 text-xs font-medium whitespace-nowrap', TONE[tone], className)}>
      {children}
    </span>
  )
}

/** 자주 쓰는 상태 글자 → 배지 색. 뒤쪽 목록은 체험판에서 숨긴 메뉴(재고·구매·시설·문서 등)에만 쓰는 상태다 */
export function statusTone(s: unknown): Tone {
  const v = String(s ?? '')
  if (/^(승인|완료|정상|확정|사용중|진행중|재직|내원|결제함|예)$/.test(v) || (/^(입고완료|이수|합격|음성|채택|거래 중)$/.test(v))) return 'green'
  if (/^(신청|대기|예약|주의|진행중)$/.test(v) || (/^(요청|접수|작성|작성중|검토중|발주|처리중|갱신 검토|부족)$/.test(v))) return 'amber'
  if (/^(반려|취소|결근|노쇼|만료|퇴사|없음|긴급|사용중지|폐기|환불|소진)$/.test(v) || (/^(불합격|양성|해지|미이수|수리중)$/.test(v))) return 'red'
  if (/^(지각|조퇴|지각·조퇴|퇴근 누락|높음|보류|휴직)$/.test(v) || (v === '점검중')) return 'amber'
  if (/^(휴가|휴무|휴일근무|신규)$/.test(v)) return 'blue'
  if (/^(재방문)$/.test(v)) return 'brand'
  return 'neutral'
}
export const StatusBadge = ({ value }: { value: unknown }) =>
  value === undefined || value === null || value === '' ? null : <Badge tone={statusTone(value)}>{String(value)}</Badge>

// ---------- 입력칸 ----------
const inputBase =
  'h-9 w-full rounded-lg border border-sand-300 bg-white px-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none disabled:bg-sand-50 disabled:text-slate-500'

export function Input({ className, ...rest }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...rest} className={cn(inputBase, className)} />
}

export function Select({ className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select {...rest} className={cn(inputBase, 'pr-7', className)}>
      {children}
    </select>
  )
}

export function Textarea({ className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...rest} className={cn(inputBase, 'h-auto min-h-[76px] py-2 leading-relaxed', className)} />
}

export function Checkbox({ checked, onChange, label, disabled, className }: { checked: boolean; onChange: (v: boolean) => void; label?: ReactNode; disabled?: boolean; className?: string }) {
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2 text-sm select-none', disabled && 'cursor-not-allowed opacity-60', className)}>
      <input
        type="checkbox"
        className="h-4 w-4 rounded border-sand-400 accent-brand-800"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      {label}
    </label>
  )
}

/** 1,000 단위 쉼표를 넣는 금액 입력칸. 값은 숫자(비우면 '') */
export function MoneyInput({
  value,
  onChange,
  className,
  suffix = '원',
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> & {
  value: number | '' | undefined | null
  onChange: (v: number | '') => void
  suffix?: string
}) {
  const shown = value === '' || value === undefined || value === null ? '' : Number(value).toLocaleString('ko-KR')
  return (
    <div className={cn('relative', className)}>
      <input
        {...rest}
        inputMode="numeric"
        value={shown}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^\d-]/g, '')
          if (raw === '' || raw === '-') onChange('')
          else onChange(Number(raw))
        }}
        className={cn(inputBase, 'pr-7 text-right tabular')}
      />
      <span className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-xs text-slate-400">{suffix}</span>
    </div>
  )
}

export function Field({ label, help, required, error, children, className }: { label: ReactNode; help?: ReactNode; required?: boolean; error?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0', className)}>
      <div className="mb-1 flex items-baseline gap-1 text-[13px] font-medium text-slate-700">
        {label}
        {required && <span className="text-red-500">*</span>}
      </div>
      {children}
      {error ? <p className="mt-1 text-xs text-red-600">{error}</p> : help ? <p className="mt-1 text-xs leading-relaxed text-slate-500">{help}</p> : null}
    </div>
  )
}

// ---------- 창(모달) ----------
export function Modal({
  open,
  onClose,
  title,
  sub,
  children,
  footer,
  size = 'md',
}: {
  open: boolean
  onClose: () => void
  title: ReactNode
  sub?: ReactNode
  children: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg' | 'xl'
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
  }, [open, onClose])
  if (!open) return null
  return createPortal(
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        className={cn(
          'my-auto w-full rounded-2xl bg-white shadow-xl',
          size === 'sm' && 'max-w-md',
          size === 'md' && 'max-w-2xl',
          size === 'lg' && 'max-w-4xl',
          size === 'xl' && 'max-w-6xl',
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-sand-100 px-5 py-4">
          <div>
            <h2 className="text-lg font-semibold text-slate-900">{title}</h2>
            {sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg p-1.5 text-slate-500 hover:bg-sand-100" aria-label="닫기">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="max-h-[calc(100vh-200px)] overflow-y-auto px-5 py-4">{children}</div>
        {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t border-sand-100 px-5 py-3">{footer}</div>}
      </div>
    </div>,
    document.body,
  )
}

// ---------- 확인창 ----------
interface ConfirmOpts {
  title: string
  message?: ReactNode
  ok?: string
  /** 그만두는 버튼의 글자. 확인 버튼에 '취소'가 들어갈 때 헷갈리지 않게 바꾼다. */
  cancel?: string
  danger?: boolean
}
const ConfirmCtx = createContext<(o: ConfirmOpts) => Promise<boolean>>(async () => false)

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<(ConfirmOpts & { resolve: (v: boolean) => void }) | null>(null)
  const ask = useCallback((o: ConfirmOpts) => new Promise<boolean>((resolve) => setState({ ...o, resolve })), [])
  const close = (v: boolean) => {
    state?.resolve(v)
    setState(null)
  }
  return (
    <ConfirmCtx.Provider value={ask}>
      {children}
      <Modal
        open={!!state}
        onClose={() => close(false)}
        title={state?.title ?? ''}
        size="sm"
        footer={
          <>
            <Button onClick={() => close(false)}>{state?.cancel ?? '취소'}</Button>
            <Button variant={state?.danger ? 'danger' : 'primary'} onClick={() => close(true)} autoFocus>
              {state?.ok ?? '확인'}
            </Button>
          </>
        }
      >
        <div className="text-sm leading-relaxed whitespace-pre-line text-slate-700">{state?.message}</div>
      </Modal>
    </ConfirmCtx.Provider>
  )
}
export const useConfirm = () => useContext(ConfirmCtx)

// ---------- 알림 메시지(토스트) ----------
interface ToastItem {
  id: number
  text: string
  tone: 'ok' | 'err'
}
const ToastCtx = createContext<{ ok: (t: string) => void; err: (t: string) => void }>({ ok: () => {}, err: () => {} })

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([])
  const push = useCallback((text: string, tone: ToastItem['tone']) => {
    const id = Date.now() + Math.random()
    setItems((xs) => [...xs.slice(-3), { id, text, tone }])
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), tone === 'err' ? 6000 : 2600)
  }, [])
  const api = useRef({ ok: (t: string) => push(t, 'ok'), err: (t: string) => push(t, 'err') })
  return (
    <ToastCtx.Provider value={api.current}>
      {children}
      {createPortal(
        <div className="no-print pointer-events-none fixed right-4 bottom-4 z-[60] flex w-[min(380px,calc(100vw-2rem))] flex-col gap-2">
          {items.map((t) => (
            <div
              key={t.id}
              role="status"
              className={cn(
                'pointer-events-auto rounded-xl px-4 py-3 text-sm whitespace-pre-line shadow-lg',
                t.tone === 'ok' ? 'bg-brand-900 text-white' : 'bg-red-600 text-white',
              )}
            >
              {t.text}
            </div>
          ))}
        </div>,
        document.body,
      )}
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)

// ---------- 탭 ----------
export function Tabs<T extends string>({ value, onChange, items, className }: { value: T; onChange: (v: T) => void; items: { value: T; label: ReactNode; count?: number }[]; className?: string }) {
  return (
    <div className={cn('no-print inline-flex flex-wrap gap-1 rounded-xl bg-sand-100 p-1', className)} role="tablist">
      {items.map((it) => (
        <button
          key={it.value}
          type="button"
          role="tab"
          aria-selected={value === it.value}
          onClick={() => onChange(it.value)}
          className={cn(
            'inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium whitespace-nowrap transition-colors',
            value === it.value ? 'bg-white text-brand-900 shadow-sm' : 'text-slate-600 hover:text-slate-900',
          )}
        >
          {it.label}
          {it.count !== undefined && it.count > 0 && (
            <span className={cn('rounded-full px-1.5 text-[11px] tabular', value === it.value ? 'bg-brand-100 text-brand-900' : 'bg-sand-200 text-slate-700')}>{it.count}</span>
          )}
        </button>
      ))}
    </div>
  )
}

// ---------- 화면 머리글 ----------
export function PageHeader({ title, sub, actions }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-xl font-bold tracking-tight text-slate-900">{title}</h1>
        {sub && <p className="mt-1 text-sm text-slate-500">{sub}</p>}
      </div>
      {actions && <div className="no-print flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  )
}

// ---------- 숫자 타일 ----------
export function Stat({
  label,
  value,
  sub,
  tone = 'neutral',
  onClick,
  className,
}: {
  label: ReactNode
  value: ReactNode
  sub?: ReactNode
  tone?: 'neutral' | 'good' | 'bad' | 'warn'
  onClick?: () => void
  className?: string
}) {
  const Tag = onClick ? 'button' : 'div'
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={cn(
        'print-plain rounded-xl border border-sand-200 bg-white px-4 py-3 text-left',
        onClick && 'transition-colors hover:bg-sand-50',
        className,
      )}
    >
      <div className="text-[13px] text-slate-500">{label}</div>
      <div
        className={cn(
          'mt-1 text-[22px] leading-tight font-bold tracking-tight tabular',
          tone === 'good' && 'text-emerald-700',
          tone === 'bad' && 'text-red-600',
          tone === 'warn' && 'text-amber-700',
          tone === 'neutral' && 'text-slate-900',
        )}
      >
        {value}
      </div>
      {sub && <div className="mt-1 text-xs text-slate-500">{sub}</div>}
    </Tag>
  )
}

/** 목표 대비 진행 막대 */
export function Meter({ value, max, label, className }: { value: number; max: number; label?: ReactNode; className?: string }) {
  const r = max > 0 ? Math.max(0, Math.min(1, value / max)) : 0
  return (
    <div className={className}>
      {label && <div className="mb-1 flex justify-between text-xs text-slate-500">{label}</div>}
      <div className="h-2 overflow-hidden rounded-full bg-sand-100" role="meter" aria-valuenow={Math.round(r * 100)} aria-valuemin={0} aria-valuemax={100}>
        <div className={cn('h-full rounded-full', r >= 1 ? 'bg-emerald-600' : 'bg-brand-700')} style={{ width: `${r * 100}%` }} />
      </div>
    </div>
  )
}

// ---------- 상태 표시 ----------
export function Empty({ children = '자료가 없어요.', className }: { children?: ReactNode; className?: string }) {
  return <div className={cn('px-4 py-10 text-center text-sm text-slate-500', className)}>{children}</div>
}

export function Loading({ label = '불러오는 중이에요…' }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-sm text-slate-500">
      <LoaderCircle className="h-4 w-4 animate-spin" /> {label}
    </div>
  )
}

export function Note({ tone = 'info', children, className }: { tone?: 'info' | 'warn' | 'error' | 'ok'; children: ReactNode; className?: string }) {
  return (
    <div
      className={cn(
        'flex gap-2 rounded-xl px-3.5 py-2.5 text-sm leading-relaxed',
        tone === 'info' && 'bg-sand-100 text-slate-700',
        tone === 'warn' && 'bg-amber-50 text-amber-900',
        tone === 'error' && 'bg-red-50 text-red-800',
        tone === 'ok' && 'bg-emerald-50 text-emerald-800',
        className,
      )}
    >
      {tone !== 'info' && tone !== 'ok' && <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" />}
      <div className="min-w-0 whitespace-pre-line">{children}</div>
    </div>
  )
}

export function ErrorNote({ error }: { error: unknown }) {
  if (!error) return null
  return <Note tone="error">{error instanceof Error ? error.message : String(error)}</Note>
}

// ---------- 날짜·달 고르기 ----------
export function MonthNav({ value, onChange, max }: { value: string; onChange: (v: string) => void; max?: string }) {
  const id = useId()
  return (
    <div className="no-print inline-flex items-center gap-1">
      <Button size="icon" variant="ghost" onClick={() => onChange(addMonths(value, -1))} aria-label="이전 달">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <label htmlFor={id} className="relative">
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg border border-sand-300 bg-white text-sm font-semibold tabular">
          {monthKo(value)}
        </span>
        <input id={id} type="month" value={value} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} className="h-9 w-36 cursor-pointer rounded-lg opacity-0" />
      </label>
      <Button size="icon" variant="ghost" onClick={() => onChange(addMonths(value, 1))} disabled={!!max && value >= max} aria-label="다음 달">
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  )
}

export function DayNav({ value, onChange, max }: { value: string; onChange: (v: string) => void; max?: string }) {
  const id = useId()
  return (
    <div className="no-print inline-flex items-center gap-1">
      <Button size="icon" variant="ghost" onClick={() => onChange(addDays(value, -1))} aria-label="전날">
        <ChevronLeft className="h-4 w-4" />
      </Button>
      <label htmlFor={id} className="relative">
        <span className="pointer-events-none absolute inset-0 flex items-center justify-center rounded-lg border border-sand-300 bg-white text-sm font-semibold">
          {dateKo(value)}
        </span>
        <input id={id} type="date" value={value} max={max} onChange={(e) => e.target.value && onChange(e.target.value)} className="h-9 w-40 cursor-pointer rounded-lg opacity-0" />
      </label>
      <Button size="icon" variant="ghost" onClick={() => onChange(addDays(value, 1))} disabled={!!max && value >= max} aria-label="다음 날">
        <ChevronRight className="h-4 w-4" />
      </Button>
    </div>
  )
}

/** 기간 고르기: 시작일~종료일 */
export function RangePicker({ from, to, onChange }: { from: string; to: string; onChange: (from: string, to: string) => void }) {
  return (
    <div className="no-print inline-flex items-center gap-1.5">
      <Input type="date" value={from} onChange={(e) => onChange(e.target.value, to)} className="w-[150px]" aria-label="시작일" />
      <span className="text-slate-400">~</span>
      <Input type="date" value={to} onChange={(e) => onChange(from, e.target.value)} className="w-[150px]" aria-label="종료일" />
    </div>
  )
}

/** 표 위의 도구 줄 */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('no-print mb-3 flex flex-wrap items-center gap-2', className)}>{children}</div>
}

/** 정의 목록(라벨: 값) */
export function KV({ items, className }: { items: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={cn('grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm', className)}>
      {items.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="text-slate-500">{k}</dt>
          <dd className="text-right font-medium text-slate-900 tabular">{v}</dd>
        </div>
      ))}
    </dl>
  )
}

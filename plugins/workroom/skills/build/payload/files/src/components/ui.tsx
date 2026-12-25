// 화면 공통 부품: 버튼, 카드, 배지, 입력칸, 창(모달), 확인창, 알림 메시지, 머리글 등.
// 강조는 바탕색·글자 굵기·배지로 하고, 한쪽에만 색 줄을 넣는 테두리는 쓰지 않는다.
import { CircleAlert, LoaderCircle, X } from 'lucide-react'
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react'
import { createPortal } from 'react-dom'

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
// 창 위에 확인창이 뜨면 Esc 는 맨 위의 창만 닫는다.
const openModals: object[] = []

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
  const closeRef = useRef(onClose)
  useEffect(() => {
    closeRef.current = onClose
  })
  useEffect(() => {
    if (!open) return
    const me = {}
    openModals.push(me)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && openModals[openModals.length - 1] === me) closeRef.current()
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
      const i = openModals.indexOf(me)
      if (i >= 0) openModals.splice(i, 1)
    }
  }, [open])
  if (!open) return null
  return createPortal(
    <div className="no-print fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-slate-900/40 p-3 sm:p-6" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div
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
          <div className="min-w-0">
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
            <Button onClick={() => close(false)}>취소</Button>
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

export function ErrorNote({ error, className }: { error: unknown; className?: string }) {
  if (!error) return null
  return (
    <Note tone="error" className={className}>
      {error instanceof Error ? error.message : String(error)}
    </Note>
  )
}

/** 목록 위의 도구 줄 */
export function Toolbar({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn('no-print mb-3 flex flex-wrap items-center gap-2', className)}>{children}</div>
}

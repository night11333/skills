// 출퇴근 단말기 화면. 데스크 태블릿에 단말기 계정으로 로그인해 두고, 직원이 사번과 PIN을 넣어 출근·퇴근을 찍는다.
// 단말기 계정은 이 화면만 쓴다. 다른 표는 읽지 못하고 출퇴근 함수(kiosk_clock)만 부른다.
import { Delete } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { BrandLockup } from '@/components/brand'
import { Button, Note, cn, useConfirm } from '@/components/ui'
import { kioskClock } from '@/lib/attendance'
import { useAuth } from '@/lib/auth'
import { useSettings } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { explain } from '@/lib/supabase'
import { useNow } from '@/lib/today'

type Message = { tone: 'ok' | 'error'; title: string; text: string }

export default function KioskPage() {
  const { signOut } = useAuth()
  const confirm = useConfirm()
  const settings = useSettings()
  const now = useNow(5_000)
  const [empNo, setEmpNo] = useState('')
  const [pin, setPin] = useState('')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<Message | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const empInput = useRef<HTMLInputElement>(null)

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), [])

  function show(next: Message, ms: number) {
    setMessage(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setMessage(null), ms)
  }

  async function punch(action: 'in' | 'out') {
    if (!empNo.trim()) return show({ tone: 'error', title: '사번을 넣어 주세요', text: '사번은 직원 명부에 적힌 번호예요.' }, 4000)
    if (pin.length < 4) return show({ tone: 'error', title: 'PIN을 넣어 주세요', text: 'PIN은 숫자 4~6자리예요.' }, 4000)
    setBusy(true)
    try {
      const res = await kioskClock(empNo.trim(), pin, action)
      if (res.ok) {
        show({ tone: 'ok', title: `${res.name} 님, ${res.time} ${action === 'in' ? '출근' : '퇴근'}했어요`, text: action === 'in' ? '오늘도 잘 부탁드려요.' : '수고하셨어요.' }, 5000)
        setEmpNo('')
        setPin('')
        empInput.current?.focus()
      } else {
        show({ tone: 'error', title: '찍지 못했어요', text: res.error ?? '다시 해 주세요.' }, 6000)
        setPin('')
      }
    } catch (e) {
      show({ tone: 'error', title: '찍지 못했어요', text: explain(e) }, 6000)
    } finally {
      setBusy(false)
    }
  }

  async function leave() {
    const ok = await confirm({ title: '단말기에서 로그아웃할까요?', message: '로그아웃하면 직원이 출퇴근을 찍을 수 없어요. 다시 쓰려면 단말기 계정으로 로그인해야 해요.', ok: '로그아웃' })
    if (ok) void signOut()
  }

  const off = settings.data && !settings.data.clock.kiosk
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '지움', '0', '←']

  return (
    <div className="flex min-h-full flex-col bg-sand-50">
      <header className="flex items-center justify-between px-5 py-4">
        <BrandLockup />
        <Button variant="ghost" size="sm" onClick={() => void leave()}>
          로그아웃
        </Button>
      </header>
      <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 pb-10">
        <div className="text-center">
          <p className="text-sm text-slate-500">{settings.data?.hospital.name || '출퇴근 단말기'}</p>
          <p className="tabular mt-1 text-6xl font-bold tracking-tight text-brand-900">{now.time}</p>
          <p className="mt-1 text-slate-600">{dateKo(now.date, true)}</p>
        </div>

        {off ? (
          <Note tone="warn" className="mt-6">
            이 병원은 단말기 출퇴근을 쓰지 않아요. [설정 &gt; 병원 설정 &gt; 근태 기준]에서 켤 수 있어요.
          </Note>
        ) : (
          <div className="mt-6 rounded-2xl border border-sand-200 bg-white p-5">
            <div
              role="status"
              aria-live="polite"
              className={cn(
                'mb-4 min-h-[68px] rounded-xl px-4 py-3 text-center',
                !message && 'bg-sand-50 text-slate-600',
                message?.tone === 'ok' && 'bg-emerald-50 text-emerald-800',
                message?.tone === 'error' && 'bg-red-50 text-red-800',
              )}
            >
              <p className="font-semibold">{message?.title ?? '사번과 PIN을 넣고 출근이나 퇴근을 눌러 주세요'}</p>
              <p className="mt-0.5 text-sm">{message?.text ?? 'PIN은 내 화면에서 정해요.'}</p>
            </div>

            <label className="block text-[13px] font-medium text-slate-700" htmlFor="kiosk-emp-no">
              사번
            </label>
            <input
              id="kiosk-emp-no"
              ref={empInput}
              className="mt-1 h-12 w-full rounded-lg border border-sand-300 bg-white px-2.5 text-center text-lg tracking-wide text-slate-900 placeholder:text-slate-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-100 focus:outline-none"
              value={empNo}
              onChange={(e) => setEmpNo(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              placeholder="예: A-001"
            />

            <p className="mt-4 text-[13px] font-medium text-slate-700">PIN</p>
            <div className="mt-1 flex h-12 items-center justify-center gap-2 rounded-lg border border-sand-300" aria-label={`PIN ${pin.length}자리 넣음`}>
              {pin.length === 0 ? <span className="text-sm text-slate-400">아래 숫자를 눌러 주세요</span> : Array.from({ length: pin.length }, (_, i) => <span key={i} className="h-3 w-3 rounded-full bg-brand-900" />)}
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              {keys.map((k) => (
                <button
                  key={k}
                  type="button"
                  disabled={busy}
                  onClick={() => (k === '지움' ? setPin('') : k === '←' ? setPin((p) => p.slice(0, -1)) : setPin((p) => (p.length < 6 ? p + k : p)))}
                  className="flex h-14 items-center justify-center rounded-xl border border-sand-200 bg-white text-xl font-semibold text-slate-900 transition-colors hover:bg-sand-50 active:bg-sand-100 disabled:text-slate-400"
                  aria-label={k === '←' ? '한 글자 지우기' : k === '지움' ? 'PIN 모두 지우기' : k}
                >
                  {k === '←' ? <Delete className="h-5 w-5" /> : k === '지움' ? <span className="text-sm">모두 지움</span> : k}
                </button>
              ))}
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <Button variant="primary" size="lg" className="h-14 text-lg" onClick={() => void punch('in')} loading={busy}>
                출근
              </Button>
              <Button size="lg" className="h-14 text-lg" onClick={() => void punch('out')} disabled={busy}>
                퇴근
              </Button>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}

// 아이디 로그인. 가입 화면은 두지 않는다. 계정은 총괄실장이 직원 명부에서 만든다.
import { useState, type FormEvent } from 'react'
import { BrandLockup, copyrightLine } from '@/components/brand'
import { Button, Field, Input, Note } from '@/components/ui'
import { useAuth } from '@/lib/auth'

export function LoginPage({ notice }: { notice?: string }) {
  const { signIn } = useAuth()
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!loginId.trim() || !password) {
      setError('아이디와 비밀번호를 넣어 주세요.')
      return
    }
    setBusy(true)
    setError(await signIn(loginId, password))
    setBusy(false)
  }

  return (
    <div className="flex min-h-full items-center justify-center bg-sand-50 px-4 py-10">
      <div className="w-full max-w-sm">
        <BrandLockup className="mb-8 justify-center" />
        <form onSubmit={onSubmit} className="space-y-4 rounded-2xl border border-sand-200 bg-white p-6">
          <div>
            <h1 className="text-lg font-bold text-slate-900">로그인</h1>
            <p className="mt-1 text-sm text-slate-500">병원에서 받은 아이디와 비밀번호로 들어와요.</p>
          </div>
          {notice && <Note tone="warn">{notice}</Note>}
          {error && <Note tone="error">{error}</Note>}
          <Field label="아이디">
            <Input type="text" autoComplete="username" autoCapitalize="none" spellCheck={false} value={loginId} onChange={(e) => setLoginId(e.target.value)} autoFocus />
          </Field>
          <Field label="비밀번호">
            <Input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" size="lg" className="w-full" loading={busy}>
            로그인
          </Button>
          <p className="text-xs leading-relaxed text-slate-500">비밀번호를 잊었으면 총괄실장에게 새 비밀번호를 정해 달라고 해 주세요.</p>
        </form>
        <p className="mt-6 text-center text-[11px] text-slate-400">{copyrightLine()}</p>
      </div>
    </div>
  )
}

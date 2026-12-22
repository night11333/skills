// 설정 > 내 비밀번호: 로그인한 사람이 자기 비밀번호를 바꾼다.
import { useState, type FormEvent } from 'react'
import { Button, Card, CardHeader, Field, Input, Note, PageHeader, useToast } from '@/components/ui'
import { toLoginId } from '@/domain/loginId'
import { passwordProblem } from '@/domain/password'
import { useMe } from '@/lib/auth'
import { explain, supabase } from '@/lib/supabase'

export default function PasswordPage() {
  const me = useMe()
  const toast = useToast()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [again, setAgain] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    const problem = passwordProblem(next)
    if (!current) return setError('지금 쓰는 비밀번호를 넣어 주세요.')
    if (problem) return setError(problem)
    if (next !== again) return setError('새 비밀번호를 두 칸에 같게 넣어 주세요.')
    if (next === current) return setError('지금 쓰는 비밀번호와 다른 비밀번호로 정해요.')
    setBusy(true)
    setError(null)
    try {
      // 지금 비밀번호가 맞는지 먼저 확인한다(자리를 비운 사이 남이 바꾸지 못하게).
      const check = await supabase.auth.signInWithPassword({ email: me.email, password: current })
      if (check.error) throw new Error('지금 쓰는 비밀번호가 맞지 않아요.')
      const { error: updateError } = await supabase.auth.updateUser({ password: next })
      if (updateError) throw updateError
      toast.ok('비밀번호를 바꿨어요.')
      setCurrent('')
      setNext('')
      setAgain('')
    } catch (err) {
      setError(explain(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <PageHeader title="내 비밀번호" sub="받은 임시 비밀번호는 처음 들어온 뒤 바로 바꿔요." />
      <Card className="max-w-md">
        <CardHeader title="비밀번호 바꾸기" sub={`아이디 ${toLoginId(me.email)}`} />
        <form onSubmit={onSubmit} className="space-y-3 p-4">
          {error && <Note tone="error">{error}</Note>}
          <Field label="지금 쓰는 비밀번호" required>
            <Input type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label="새 비밀번호" required help="8자 이상, 글자와 숫자를 섞어요.">
            <Input type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field label="새 비밀번호 한 번 더" required>
            <Input type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </Field>
          <Button type="submit" variant="primary" loading={busy}>
            바꾸기
          </Button>
        </form>
      </Card>
    </>
  )
}

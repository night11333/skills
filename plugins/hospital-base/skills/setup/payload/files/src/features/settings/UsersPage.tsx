// 설정 > 계정·권한: 계정 목록, 역할·업무 권한 바꾸기, 로그인 막기, 비밀번호 초기화
// 역할과 업무 권한은 DB에 바로 쓰고(트리거가 규칙을 지킨다), 막기와 비밀번호는 서버 함수가 한다.
import { useState } from 'react'
import { Badge, Button, Card, Checkbox, Empty, ErrorNote, Field, Input, Loading, Modal, Note, PageHeader, Select, useConfirm, useToast } from '@/components/ui'
import { toLoginId } from '@/domain/loginId'
import { passwordProblem } from '@/domain/password'
import { canChangeRole, PERM_TAG_LABEL, PERM_TAGS, ROLE_HELP, ROLE_LABEL, ROLES, type PermTag, type Role } from '@/domain/roles'
import { useMe } from '@/lib/auth'
import { useAccounts, useAdminUsers, useUpdateAccount } from '@/lib/data'
import { explain } from '@/lib/supabase'
import type { AccountWithEmployee } from '@/lib/types'

export default function UsersPage() {
  const me = useMe()
  const accounts = useAccounts()
  const update = useUpdateAccount()
  const adminUsers = useAdminUsers()
  const toast = useToast()
  const confirm = useConfirm()
  const [resetting, setResetting] = useState<AccountWithEmployee | null>(null)
  const [password, setPassword] = useState('')
  const [resetError, setResetError] = useState<string | null>(null)

  const nameOf = (a: AccountWithEmployee) => a.employee?.name || a.display_name || toLoginId(a.email) || '이름 없음'
  /** 이 계정을 내가 다뤄도 되는지(대표원장 계정은 대표원장만) */
  const canTouch = (a: AccountWithEmployee) => a.role !== 'owner' || me.role === 'owner'

  async function changeRole(a: AccountWithEmployee, next: Role) {
    if (next === a.role) return
    const ok = await confirm({ title: `${nameOf(a)} 님의 역할을 바꿀까요?`, message: `${ROLE_LABEL[a.role]}에서 ${ROLE_LABEL[next]}(으)로 바꿔요. ${ROLE_HELP[next]}`, ok: '바꾸기' })
    if (!ok) return
    try {
      await update.mutateAsync({ userId: a.user_id, values: { role: next } })
      toast.ok('역할을 바꿨어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function togglePerm(a: AccountWithEmployee, tag: PermTag, on: boolean) {
    const perms = on ? [...new Set([...a.perms, tag])] : a.perms.filter((p) => p !== tag)
    try {
      await update.mutateAsync({ userId: a.user_id, values: { perms } })
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function setActive(a: AccountWithEmployee, active: boolean) {
    const ok = await confirm({
      title: active ? `${nameOf(a)} 님의 로그인을 다시 열까요?` : `${nameOf(a)} 님의 로그인을 막을까요?`,
      message: active ? '다시 들어올 수 있게 돼요.' : '바로 들어올 수 없게 돼요. 기록은 그대로 남아요.',
      ok: active ? '다시 열기' : '로그인 막기',
      danger: !active,
    })
    if (!ok) return
    try {
      await adminUsers.mutateAsync({ action: 'set_active', user_id: a.user_id, active })
      toast.ok(active ? '로그인을 다시 열었어요.' : '로그인을 막았어요.')
    } catch (e) {
      toast.err(explain(e))
    }
  }

  async function submitReset() {
    if (!resetting) return
    const problem = passwordProblem(password)
    if (problem) return setResetError(problem)
    try {
      await adminUsers.mutateAsync({ action: 'reset_password', user_id: resetting.user_id, password })
      toast.ok('새 비밀번호로 바꿨어요. 직원에게 따로 알려 주세요.')
      setResetting(null)
    } catch (e) {
      setResetError(explain(e))
    }
  }

  const rows = accounts.data ?? []

  return (
    <>
      <PageHeader title="계정·권한" sub="누가 들어올 수 있는지, 무엇을 볼 수 있는지 정해요. 새 계정은 [인사·근태 > 직원 명부]에서 만들어요." />
      <ErrorNote error={accounts.error ? explain(accounts.error) : null} />
      <Card className="overflow-x-auto">
        {accounts.isLoading ? (
          <Loading />
        ) : rows.length === 0 ? (
          <Empty>계정이 아직 없어요.</Empty>
        ) : (
          <table className="w-full min-w-[820px] text-sm">
            <thead>
              <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                {['이름', '아이디', '역할', '업무 권한', '상태', ''].map((h, i) => (
                  <th key={i} className="px-3 py-2.5 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-sand-100">
              {rows.map((a) => {
                const isSelf = a.user_id === me.userId
                const touch = canTouch(a)
                const left = a.employee?.status === '퇴사'
                return (
                  <tr key={a.user_id}>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span className="font-medium text-slate-900">{nameOf(a)}</span>
                      {isSelf && <span className="ml-1.5 text-xs text-slate-400">나</span>}
                      {!a.employee && <p className="text-xs text-amber-700">직원 명부와 이어지지 않았어요</p>}
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{toLoginId(a.email)}</td>
                    <td className="px-3 py-2.5">
                      <Select className="w-36" value={a.role} disabled={isSelf || !touch || update.isPending} onChange={(e) => void changeRole(a, e.target.value as Role)} aria-label={`${nameOf(a)} 역할`}>
                        {ROLES.filter((r) => r === a.role || canChangeRole({ role: me.role, isSelf }, a.role, r)).map((r) => (
                          <option key={r} value={r}>
                            {ROLE_LABEL[r]}
                          </option>
                        ))}
                      </Select>
                    </td>
                    <td className="px-3 py-2.5">
                      {a.role === 'staff' ? (
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {PERM_TAGS.map((tag) => (
                            <Checkbox key={tag} checked={a.perms.includes(tag)} disabled={isSelf || update.isPending} onChange={(on) => void togglePerm(a, tag, on)} label={<span className="text-[13px]">{PERM_TAG_LABEL[tag]}</span>} />
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-slate-400">직원 역할에만 더해요</span>
                      )}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">{left ? <Badge tone="red">퇴사</Badge> : a.active ? <Badge tone="green">사용 중</Badge> : <Badge tone="red">로그인 막힘</Badge>}</td>
                    <td className="px-3 py-2.5 text-right whitespace-nowrap">
                      {touch && (
                        <>
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => {
                              setPassword('')
                              setResetError(null)
                              setResetting(a)
                            }}
                          >
                            비밀번호 초기화
                          </Button>
                          {!isSelf && (
                            <Button size="sm" variant="ghost" className={a.active ? 'text-red-700' : undefined} onClick={() => void setActive(a, !a.active)}>
                              {a.active ? '로그인 막기' : '다시 열기'}
                            </Button>
                          )}
                        </>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </Card>
      <Note className="mt-4">
        역할은 대표원장과 총괄실장만 바꿔요. 자기 역할은 스스로 바꿀 수 없고, 대표원장 계정은 대표원장만 바꿔요. 업무 권한은 뒤에 만드는 매출, 재고, 마케팅 메뉴에서 쓰여요.
      </Note>

      <Modal
        open={resetting !== null}
        onClose={() => setResetting(null)}
        title="비밀번호 초기화"
        sub={resetting ? `${nameOf(resetting)} 님의 비밀번호를 새로 정해요.` : undefined}
        size="sm"
        footer={
          <div className="flex w-full justify-end gap-2">
            <Button onClick={() => setResetting(null)}>닫기</Button>
            <Button variant="primary" onClick={() => void submitReset()} loading={adminUsers.isPending}>
              바꾸기
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          {resetError && <Note tone="error">{resetError}</Note>}
          <Field label="새 비밀번호" required help="8자 이상, 글자와 숫자를 섞어요. 직원이 들어온 뒤 [내 비밀번호]에서 바꾸게 알려 주세요.">
            <Input type="text" autoComplete="off" value={password} onChange={(e) => setPassword(e.target.value)} />
          </Field>
        </div>
      </Modal>
    </>
  )
}

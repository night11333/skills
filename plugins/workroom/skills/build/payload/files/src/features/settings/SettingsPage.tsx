// 설정: 비밀번호 바꾸기와 로그아웃. 메뉴와 칸은 여기서 고치지 않고 Claude 에게 말로 시킨다.
import { LogOut } from 'lucide-react'
import { Button, Card, CardHeader, Note, PageHeader } from '@/components/ui'
import { useAuth, useMe } from '@/lib/auth'
import { config } from '@/lib/config'
import { PasswordCard } from './PasswordCard'

export default function SettingsPage() {
  const me = useMe()
  const { signOut } = useAuth()
  return (
    <>
      <PageHeader title="설정" />
      <div className="max-w-md space-y-4">
        <Note>메뉴나 칸을 바꾸고 싶으면 Claude 에게 말로 시켜요.</Note>
        <PasswordCard />
        <Card>
          <CardHeader title="로그아웃" sub={`지금 아이디: ${me.loginId}`} />
          <div className="p-4">
            <Button icon={<LogOut className="h-4 w-4" />} onClick={() => void signOut()}>
              로그아웃
            </Button>
          </div>
        </Card>
        {config.problems.length > 0 && (
          <Card>
            <CardHeader title="설정 파일에서 건너뛴 부분" sub="Claude 에게 이 글을 보여 주면 고칠 수 있어요." />
            <ul className="list-disc space-y-1 py-3 pr-4 pl-8 text-sm leading-relaxed text-slate-700">
              {config.problems.map((p, i) => (
                <li key={i}>{p}</li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    </>
  )
}

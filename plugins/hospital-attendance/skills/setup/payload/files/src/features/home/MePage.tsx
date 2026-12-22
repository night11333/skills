// 내 화면. 직원이 자기 정보를 보고 출퇴근을 찍고 휴가를 신청한다. 내 업무는 뒤 단계에서 붙인다.
import { Link } from 'react-router-dom'
import { Card, CardHeader, KV, Note, PageHeader, StatusBadge } from '@/components/ui'
import { toLoginId } from '@/domain/loginId'
import { ROLE_HELP, ROLE_LABEL } from '@/domain/roles'
import { tenureLabel } from '@/domain/tenure'
import { MyClockCard } from '@/features/attendance/MyClockCard'
import { MyLeaveCard } from '@/features/leave/MyLeaveCard'
import { useMe } from '@/lib/auth'
import { dateKo } from '@/lib/format'
import { useToday } from '@/lib/today'

export default function MePage() {
  const me = useMe()
  const today = useToday()
  const emp = me.employee

  return (
    <>
      <PageHeader title="내 화면" sub={`${me.name} 님, ${dateKo(today, true)}이에요.`} />
      <div className="grid gap-4 lg:grid-cols-2">
        <MyClockCard />
        <MyLeaveCard />
        <Card>
          <CardHeader title="내 정보" />
          <div className="px-4 py-3">
            {emp ? (
              <KV
                items={[
                  ['이름', emp.name],
                  ['부서', emp.dept || '정하지 않음'],
                  ['직책', emp.position || '정하지 않음'],
                  ['입사일', dateKo(emp.hire_date, true)],
                  ['근속', tenureLabel(emp.hire_date, today, emp.leave_date)],
                  ['상태', <StatusBadge value={emp.status} />],
                ]}
              />
            ) : (
              <Note tone="warn">이 계정은 직원 명부와 이어지지 않았어요. 총괄실장에게 이어 달라고 해 주세요.</Note>
            )}
          </div>
        </Card>
        <Card>
          <CardHeader title="내 계정" />
          <div className="space-y-3 px-4 py-3">
            <KV
              items={[
                ['아이디', toLoginId(me.email)],
                ['역할', ROLE_LABEL[me.role]],
              ]}
            />
            <p className="text-sm leading-relaxed text-slate-500">{ROLE_HELP[me.role]}</p>
            <Link to="/settings/password" className="inline-block text-sm font-medium text-brand-700 underline">
              비밀번호 바꾸기
            </Link>
          </div>
        </Card>
      </div>
    </>
  )
}

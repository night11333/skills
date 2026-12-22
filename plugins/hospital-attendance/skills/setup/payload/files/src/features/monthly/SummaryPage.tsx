// 인사·근태 > 월 근태·연장근무: 직원마다 한 달의 지각·결근·연장·휴일·야간 근무를 모아 본다.
// 실장·팀장 이상이 본다. 급여 금액은 여기에 나오지 않는다(월 급여 정산은 총괄실장 이상만 본다).
import { Download } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge, Button, Card, Empty, ErrorNote, Loading, Modal, MonthNav, Note, PageHeader, Select, Stat, Toolbar, cn, useToast } from '@/components/ui'
import { addDays, monthRange } from '@/domain/dates'
import { totalOf } from '@/domain/monthly'
import { AttStatus, minLabel, otLabel, planLabel } from '@/features/attendance/shared'
import { clock, dateKo, hoursLabel, monthKo, shortDate } from '@/lib/format'
import { useMonthAttendance, type MonthPerson } from '@/lib/monthAttendance'
import { downloadExcelSheets } from '@/lib/readTable'

import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'
import { dailySheet, summarySheet } from './sheets'

const h = (min: number) => (min > 0 ? hoursLabel(min) : '')
const n = (v: number, unit: string) => (v > 0 ? `${v}${unit}` : '')

export default function SummaryPage() {
  const today = useToday()
  const toast = useToast()
  const [ym, setYm] = useState(today.slice(0, 7))
  const [dept, setDept] = useState('')
  const [detail, setDetail] = useState<string | null>(null)

  const att = useMonthAttendance(ym)

  const settings = att.settings.data

  const all = att.people ?? []
  const people = all.filter((p) => !dept || p.emp.dept === dept)
  const depts = [...new Set(all.map((p) => p.emp.dept).filter((d): d is string => Boolean(d)))].sort()
  const total = totalOf(people.map((p) => p.summary))
  const open = people.reduce((v, p) => v + p.summary.absentOpenDays, 0)
  const leaveWork = people.reduce((v, p) => v + p.summary.leaveWorkDates.length, 0)
  const picked = all.find((p) => p.emp.id === detail) ?? null
  const weeklyOn = settings?.work.weekly_ot !== false

  async function download() {
    try {
      await downloadExcelSheets(`월근태_${ym}.xlsx`, [summarySheet(people), dailySheet(people, ym)])
    } catch (e) {
      toast.err(explain(e))
    }
  }

  return (
    <>
      <PageHeader
        title="월 근태·연장근무"
        sub="출퇴근 기록과 휴가를 모아 직원마다 한 달을 계산해요. 이름을 누르면 날짜별 내역이 보여요."
        actions={
          <Button icon={<Download className="h-4 w-4" />} onClick={() => void download()} disabled={people.length === 0}>
            정산 자료 엑셀
          </Button>
        }
      />
      <ErrorNote error={att.error ? explain(att.error) : null} />
      <Toolbar>
        <MonthNav value={ym} onChange={setYm} max={today.slice(0, 7)} />
        <Select className="w-40!" value={dept} onChange={(e) => setDept(e.target.value)} aria-label="부서">
          <option value="">모든 부서</option>
          {depts.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </Select>

        <span className="ml-auto text-sm text-slate-500">{people.length}명</span>
      </Toolbar>

      {att.isLoading || !att.people ? (
        <Loading />
      ) : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <Stat label="지각" value={`${total.lateCount}번`} tone={total.lateCount ? 'warn' : 'neutral'} sub={total.lateMin ? hoursLabel(total.lateMin) : undefined} />
            <Stat label="결근" value={`${total.absentDays}일`} tone={total.absentDays ? 'bad' : 'neutral'} sub={open ? `확인 전 ${open}일` : undefined} />
            <Stat label="퇴근 누락" value={`${total.missingOut}일`} tone={total.missingOut ? 'warn' : 'neutral'} />
            <Stat label="연장" value={total.otMin ? hoursLabel(total.otMin) : '0분'} sub={weeklyOn ? '하루 기준과 주 40시간 초과' : '하루 기준'} />
            <Stat label="휴일·야간" value={total.holidayMin + total.nightMin ? hoursLabel(total.holidayMin + total.nightMin) : '0분'} sub={`휴일 ${h(total.holidayMin) || '0분'}, 야간 ${h(total.nightMin) || '0분'}`} />
            <Stat label="주 한도 초과" value={`${total.overWeeks}주`} tone={total.overWeeks ? 'bad' : 'neutral'} sub={`한 주 ${settings?.work.weekly_limit_hours ?? 52}시간`} />
          </div>

          {(total.missingOut > 0 || leaveWork > 0) && (
            <Note tone="warn" className="mb-3">
              정산하기 전에 고칠 것이 있어요. {total.missingOut > 0 ? `퇴근 누락 ${total.missingOut}일` : ''}
              {total.missingOut > 0 && leaveWork > 0 ? ', ' : ''}
              {leaveWork > 0 ? `휴가인 날의 출근 기록 ${leaveWork}일` : ''}. <Link to="/hr/attendance" className="font-medium underline">출퇴근 기록</Link>에서 고쳐 주세요.
            </Note>
          )}

          <Card className="overflow-x-auto">
            {people.length === 0 ? (
              <Empty>{monthKo(ym)}에 재직한 직원이 없어요.</Empty>
            ) : (
              <table className="w-full min-w-[1040px] text-[13px] [&_td]:px-2! [&_th]:px-2!">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    {['이름', '부서', '근무일', '출근일', '지각', '조퇴', '결근', '퇴근 누락', '소정근로', '실근무', '연장', '휴일근무', '야간', '휴가', '주 한도'].map((x) => (
                      <th key={x} className="px-3 py-2.5 font-medium whitespace-nowrap">
                        {x}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {people.map(({ emp, summary: s }) => (
                    <tr key={emp.id} className="cursor-pointer hover:bg-sand-50" onClick={() => setDetail(emp.id)}>
                      <td className="px-3 py-2.5 font-medium whitespace-nowrap text-brand-800 underline decoration-sand-300 underline-offset-2">
                        {emp.name}
                        {emp.clock_exempt && <span className="block text-xs font-normal text-slate-400 no-underline">출퇴근 안 찍음</span>}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{emp.dept}</td>
                      <td className="tabular px-3 py-2.5 text-slate-700">{s.workDays}</td>
                      <td className="tabular px-3 py-2.5 text-slate-700">{s.attendDays}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-amber-800">{s.lateCount ? `${s.lateCount}번 ${hoursLabel(s.lateMin)}` : ''}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-amber-800">{s.earlyCount ? `${s.earlyCount}번 ${hoursLabel(s.earlyMin)}` : ''}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-red-700">
                        {n(s.absentDays, '일')}
                        {s.absentOpenDays > 0 && <span className="text-xs text-slate-500"> 확인 전 {s.absentOpenDays}일</span>}
                      </td>
                      <td className="tabular px-3 py-2.5 text-amber-800">{n(s.missingOut, '일')}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{h(s.scheduledMin)}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-900">{h(s.workedMin)}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-900">
                        {h(s.otMin + s.weeklyOtMin)}
                        {s.weeklyOtMin > 0 && <span className="text-xs text-slate-500"> 주 {hoursLabel(s.weeklyOtMin)}</span>}
                      </td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{h(s.holidayMin + s.holidayOver8Min)}</td>
                      <td className="tabular px-3 py-2.5 whitespace-nowrap text-slate-700">{h(s.nightMin)}</td>
                      <td className="tabular px-3 py-2.5 text-slate-700">{n(s.leaveTotal, '일')}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">{s.overWeeks > 0 && <Badge tone="red">{s.overWeeks}주 초과</Badge>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Card>
          <p className="mt-3 text-xs leading-relaxed text-slate-500">
            연장은 하루 기준으로 인정한 분{weeklyOn ? '에 주 40시간을 넘은 분을 더한 값이에요. 두 값은 겹치지 않게 세고, 달이 바뀌는 주는 그 주의 일요일이 든 달에 넣어요' : '이에요. 주 40시간 초과는 병원 설정에서 꺼 두었어요'}. 휴일근무는 쉬는 날에 일한 시간이라 연장에 넣지 않아요. 근태와 수당 계산은 관리용 추정이에요. 실제는 노무사의 계산을 따라요.
          </p>
        </>
      )}

      <DetailModal person={picked} month={ym} onClose={() => setDetail(null)} />
    </>
  )
}

function DetailModal({ person, month, onClose }: { person: MonthPerson | null; month: string; onClose: () => void }) {
  if (!person) return null
  const { from, to } = monthRange(month)
  const { emp, summary: s } = person
  const days = person.days.filter((r) => r.date >= from && r.date <= to && (r.plan.work || r.clockIn !== null))
  return (
    <Modal open onClose={onClose} title={`${emp.name} 님의 ${monthKo(month)}`} sub={[emp.dept, emp.position].filter(Boolean).join(' · ') || undefined} size="lg">
      <div className="space-y-4">
        <div>
          <h3 className="mb-1.5 text-sm font-semibold text-slate-900">주별 합계</h3>
          <div className="overflow-x-auto rounded-lg border border-sand-200">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                  {['주', '정해진 근무', '실근무', '주 40시간 초과', ''].map((x, i) => (
                    <th key={i} className="px-3 py-2 font-medium whitespace-nowrap">
                      {x}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-sand-100">
                {s.weeks.map((w) => (
                  <tr key={w.start} className={cn(!w.counted && 'text-slate-400')}>
                    <td className="tabular px-3 py-2 whitespace-nowrap">
                      {shortDate(w.start)} ~ {shortDate(addDays(w.start, 6))}
                    </td>
                    <td className="tabular px-3 py-2">{h(w.scheduled)}</td>
                    <td className="tabular px-3 py-2">{h(w.worked)}</td>
                    <td className="tabular px-3 py-2">{h(w.weeklyOt)}</td>
                    <td className="px-3 py-2 text-xs whitespace-nowrap">
                      {w.over && <Badge tone="red">주 한도 초과</Badge>}
                      {!w.counted && '다음 달에 넣는 주'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div>
          <h3 className="mb-1.5 text-sm font-semibold text-slate-900">날짜별 내역</h3>
          {days.length === 0 ? (
            <p className="text-sm text-slate-500">근무하는 날과 기록이 없어요.</p>
          ) : (
            <div className="overflow-x-auto rounded-lg border border-sand-200">
              <table className="w-full min-w-[720px] text-sm">
                <thead>
                  <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                    {['날짜', '정해진 근무', '출근', '퇴근', '상태', '근무', '지각', '조퇴', '연장', '휴일', '야간'].map((x) => (
                      <th key={x} className="px-3 py-2 font-medium whitespace-nowrap">
                        {x}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-sand-100">
                  {days.map((r) => (
                    <tr key={r.date}>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap text-slate-700">{dateKo(r.date)}</td>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap text-slate-600">
                        {planLabel(r)}
                        {r.plan.shift ? ` (${r.plan.shift})` : ''}
                      </td>
                      <td className="tabular px-3 py-1.5">{r.clockIn === null ? '' : clock(r.clockIn)}</td>
                      <td className="tabular px-3 py-1.5">{r.clockOut === null ? '' : clock(r.clockOut)}</td>
                      <td className="px-3 py-1.5">
                        <AttStatus value={r.status} />
                      </td>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap">{minLabel(r.worked)}</td>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap text-amber-800">{minLabel(r.late)}</td>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap text-amber-800">{minLabel(r.early)}</td>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap">{r.plan.work ? otLabel(r) : ''}</td>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap">{minLabel(r.holiday + r.holidayOver8)}</td>
                      <td className="tabular px-3 py-1.5 whitespace-nowrap">{minLabel(r.night)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        {emp.clock_exempt && <Note>출퇴근을 찍지 않는 직원이에요. 기록이 없는 근무일은 정해진 근무를 한 것으로 봐요.</Note>}
      </div>
    </Modal>
  )
}

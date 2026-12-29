// 설정 > 병원 설정: 병원 정보, 부서·직종, 근태 기준(출퇴근 방법, 연장 계산 방식), 근무 종류, 휴가·연차, 공휴일. 총괄실장 이상만 고친다(RLS가 같은 규칙으로 막는다).
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card, CardHeader, Checkbox, ErrorNote, Field, Input, Loading, Note, PageHeader, Select, Tabs, Textarea, useToast } from '@/components/ui'
import { holidaysOfYear, KR_HOLIDAYS } from '@/domain/holidays'
import { LEAVE_ALWAYS_ON, LEAVE_NOTE, LEAVE_TYPES } from '@/domain/leave'
import { shiftsProblem } from '@/domain/schedule'
import { cleanList, type Settings } from '@/domain/settings'
import { useSaveSettings, useSettings } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { ShiftsTab } from './ShiftsTab'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'

type Tab = 'hospital' | 'lists' | 'work' | 'shifts' | 'leave' | 'holidays'

export default function SettingsPage() {
  const settings = useSettings()
  const save = useSaveSettings()
  const toast = useToast()
  const today = useToday()
  const [tab, setTab] = useState<Tab>('hospital')
  const [draft, setDraft] = useState<Settings | null>(null)
  const [deptText, setDeptText] = useState('')
  const [jobText, setJobText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [newHoliday, setNewHoliday] = useState({ date: '', name: '' })

  // DB에서 읽은 값을 고칠 초안으로 옮긴다.
  useEffect(() => {
    if (settings.data) {
      setDraft(settings.data)
      setDeptText(settings.data.departments.join('\n'))
      setJobText(settings.data.jobs.join('\n'))
    }
  }, [settings.data])

  if (settings.isLoading || !draft) return settings.error ? <ErrorNote error={explain(settings.error)} /> : <Loading />

  const setHospital = (key: keyof Settings['hospital'], value: string) => setDraft({ ...draft, hospital: { ...draft.hospital, [key]: value } })
  const setWork = <K extends keyof Settings['work']>(key: K, value: Settings['work'][K]) => setDraft({ ...draft, work: { ...draft.work, [key]: value } })
  const setClock = (key: keyof Settings['clock'], on: boolean) => setDraft({ ...draft, clock: { ...draft.clock, [key]: on } })
  const setLeave = <K extends keyof Settings['leave']>(key: K, value: Settings['leave'][K]) => setDraft({ ...draft, leave: { ...draft.leave, [key]: value } })
  const toggleLeaveType = (t: string, on: boolean) => setLeave('types_off', on ? draft.leave.types_off.filter((x) => x !== t) : [...draft.leave.types_off.filter((x) => x !== t), t])
  // 근태관리 스킬: 부서마다 요일별 필수 인원. 월요일부터 일곱 칸이다.
  const staffDepts = cleanList(deptText.split('\n'))
  const setStaffing = (dept: string, day: number, value: number) => {
    const row = [...(draft.staffing[dept] ?? [0, 0, 0, 0, 0, 0, 0])]
    row[day] = Math.max(0, Math.floor(value) || 0)
    setDraft({ ...draft, staffing: { ...draft.staffing, [dept]: row } })
  }
  const num = (v: string) => (v === '' ? 0 : Number(v))
  const otUnit = draft.work.ot_mode === 'unit'

  async function submit() {
    if (!draft) return
    const departments = cleanList(deptText.split('\n'))
    // 없어진 부서의 필수 인원은 지우고, 모두 0인 부서도 지운다.
    const staffing = Object.fromEntries(Object.entries(draft.staffing).filter(([d, row]) => departments.includes(d) && Array.isArray(row) && row.some((n) => Number(n) > 0)))
    const next: Settings = { ...draft, departments, jobs: cleanList(jobText.split('\n')), staffing }
    if (!next.hospital.name.trim()) return setError('병원 이름을 넣어 주세요.')
    if (next.departments.length === 0) return setError('부서를 하나 이상 넣어 주세요.')
    const w = next.work
    if ([w.late_grace_min, w.ot_unit_min, w.ot_min_minutes, w.weekly_limit_hours].some((v) => !Number.isFinite(v) || v < 0)) return setError('근태 기준의 숫자를 확인해 주세요.')
    if (w.ot_unit_min < 1) return setError('연장 단위는 1분 이상으로 넣어 주세요.')
    if (!next.clock.kiosk && !next.clock.self && !next.clock.file) return setError('출퇴근 방법을 하나 이상 켜 주세요.')
    const shiftError = shiftsProblem(next.shifts)
    if (shiftError) return setError(`근무 종류 탭: ${shiftError}`)
    setError(null)
    try {
      await save.mutateAsync(next)
      toast.ok('저장했어요.')
    } catch (e) {
      setError(explain(e))
    }
  }

  const year = Number(today.slice(0, 4))
  const years = [year, year + 1]
  const official = (y: number) =>
    Object.entries(KR_HOLIDAYS)
      .filter(([d]) => d.startsWith(`${y}-`))
      .sort(([a], [b]) => a.localeCompare(b))

  function addHoliday() {
    if (!draft || !newHoliday.date) return
    const rest = draft.holidays_extra.filter((h) => h.date !== newHoliday.date)
    setDraft({
      ...draft,
      holidays_extra: [...rest, { date: newHoliday.date, name: newHoliday.name.trim() || '병원 휴진' }].sort((a, b) => a.date.localeCompare(b.date)),
      holidays_removed: draft.holidays_removed.filter((d) => d !== newHoliday.date),
    })
    setNewHoliday({ date: '', name: '' })
  }

  return (
    <>
      <PageHeader
        title="병원 설정"
        sub="병원에 맞게 고치면 다른 화면이 이 값을 써요."
        actions={
          <Button variant="primary" onClick={() => void submit()} loading={save.isPending}>
            저장
          </Button>
        }
      />
      <Tabs
        value={tab}
        onChange={setTab}
        className="mb-4"
        items={[
          { value: 'hospital', label: '병원 정보' },
          { value: 'lists', label: '부서·직종' },
          { value: 'work', label: '근태 기준' },
          { value: 'shifts', label: '근무 종류' },
          { value: 'leave', label: '휴가·연차' },
          { value: 'holidays', label: '공휴일' },
        ]}
      />
      {error && (
        <Note tone="error" className="mb-4">
          {error}
        </Note>
      )}

      {tab === 'hospital' && (
        <Card>
          <CardHeader title="병원 정보" />
          <div className="grid gap-3 p-4 sm:grid-cols-2">
            <Field label="병원 이름" required help="왼쪽 메뉴 위에 보여요.">
              <Input value={draft.hospital.name} onChange={(e) => setHospital('name', e.target.value)} />
            </Field>
            <Field label="대표자">
              <Input value={draft.hospital.ceo} onChange={(e) => setHospital('ceo', e.target.value)} />
            </Field>
            <Field label="사업자번호">
              <Input value={draft.hospital.biz_no} onChange={(e) => setHospital('biz_no', e.target.value)} placeholder="000-00-00000" />
            </Field>
            <Field label="전화">
              <Input value={draft.hospital.phone} onChange={(e) => setHospital('phone', e.target.value)} />
            </Field>
            <Field label="주소" className="sm:col-span-2">
              <Input value={draft.hospital.address} onChange={(e) => setHospital('address', e.target.value)} />
            </Field>
          </div>
        </Card>
      )}

      {tab === 'lists' && (
        <div className="grid gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader title="부서" sub="한 줄에 하나씩 적어요. 직원 명부의 부서 목록에 나와요." />
            <div className="p-4">
              <Textarea rows={8} value={deptText} onChange={(e) => setDeptText(e.target.value)} />
            </div>
          </Card>
          <Card>
            <CardHeader title="직종" sub="한 줄에 하나씩 적어요. 직원 명부의 직종 목록에 나와요." />
            <div className="p-4">
              <Textarea rows={8} value={jobText} onChange={(e) => setJobText(e.target.value)} />
            </div>
          </Card>
          <Note className="lg:col-span-2">목록에서 이름을 지워도 이미 적어 둔 직원의 부서와 직종은 그대로 남아요.</Note>
        </div>
      )}

      {tab === 'work' && (
        <Card className="mb-4">
          <CardHeader title="출퇴근 방법" sub="병원에서 쓰는 방법만 켜요. 끈 방법은 화면에서 사라지고 DB도 받지 않아요." />
          <div className="space-y-3 p-4">
            <div className="flex flex-col items-start gap-2">
            <Checkbox checked={draft.clock.kiosk} onChange={(on) => setClock('kiosk', on)} label="데스크의 출퇴근 단말기(태블릿)에서 사번과 PIN으로 찍기" />
            <Checkbox checked={draft.clock.self} onChange={(on) => setClock('self', on)} label="직원이 자기 화면의 출근·퇴근 버튼으로 찍기" />
            <Checkbox checked={draft.clock.file} onChange={(on) => setClock('file', on)} label="지문기에서 내려받은 파일을 실장이 올리기" />
            </div>
            <Note>단말기를 쓰려면 직원 명부의 [직원 등록]에서 역할이 '출퇴근 단말기'인 계정을 만들어 태블릿에 로그인해 두세요. 직원은 내 화면에서 PIN을 정해요.</Note>
          </div>
        </Card>
      )}

      {tab === 'work' && (
        <Card>
          <CardHeader title="근태 기준" sub="출퇴근 판정과 연장근무 계산이 이 기준을 써요." />
          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="지각 유예(분)" help="이 분까지 늦게 와도 지각으로 보지 않아요.">
              <Input type="number" min={0} value={draft.work.late_grace_min} onChange={(e) => setWork('late_grace_min', num(e.target.value))} />
            </Field>
            <Field label="연장 인정 기준">
              <Select value={draft.work.ot_basis} onChange={(e) => setWork('ot_basis', e.target.value as Settings['work']['ot_basis'])}>
                <option value="after_end">정해진 퇴근 시각 뒤 근무</option>
                <option value="over_8h">하루 8시간을 넘긴 근무</option>
              </Select>
            </Field>
            <Field label="연장 계산 방식" help="어느 방식이든 화면에는 기록상 초과 분도 함께 보여 줘요.">
              <Select value={draft.work.ot_mode} onChange={(e) => setWork('ot_mode', e.target.value as Settings['work']['ot_mode'])}>
                <option value="unit">단위로 끊어서 인정</option>
                <option value="exact">기록된 분 그대로 인정</option>
              </Select>
            </Field>
            <Field label="연장 단위(분)" help={otUnit ? '이 단위로 끊고 남는 분은 버려요.' : "'단위로 끊어서 인정'일 때만 써요."}>
              <Input type="number" min={1} value={draft.work.ot_unit_min} onChange={(e) => setWork('ot_unit_min', num(e.target.value))} disabled={!otUnit} />
            </Field>
            <Field label="최소 연장(분)" help={otUnit ? '이보다 짧은 연장근무는 인정하지 않아요.' : "'단위로 끊어서 인정'일 때만 써요."}>
              <Input type="number" min={0} value={draft.work.ot_min_minutes} onChange={(e) => setWork('ot_min_minutes', num(e.target.value))} disabled={!otUnit} />
            </Field>
            <Field label="야간 시작">
              <Input type="time" value={draft.work.night_start} onChange={(e) => setWork('night_start', e.target.value)} />
            </Field>
            <Field label="야간 끝">
              <Input type="time" value={draft.work.night_end} onChange={(e) => setWork('night_end', e.target.value)} />
            </Field>
            <Field label="주 한도 시간" help="한 주 근무가 이 시간을 넘으면 알려 줘요.">
              <Input type="number" min={0} value={draft.work.weekly_limit_hours} onChange={(e) => setWork('weekly_limit_hours', num(e.target.value))} />
            </Field>
            <div className="flex items-end pb-2 sm:col-span-2">
              <Checkbox checked={draft.work.five_plus} onChange={(on) => setWork('five_plus', on)} label="상시 근로자가 5명 이상이에요(연장·야간·휴일 가산수당 적용)" />
            </div>
            <div className="sm:col-span-2 lg:col-span-3">
              <Checkbox checked={draft.work.weekly_ot} onChange={(on) => setWork('weekly_ot', on)} label="주 40시간을 넘은 근무도 연장으로 세요" />
              <p className="ml-6 text-xs leading-relaxed text-slate-500">하루 기준으로 센 연장과 겹치지 않게 세요. 달이 바뀌는 주는 그 주의 일요일이 든 달에 넣어요. 끄면 하루 기준으로만 세요. 월 근태 화면이 이 값을 써요.</p>
            </div>
          </div>
          <div className="px-4 pb-4">
            <Note>근태와 수당 계산은 관리용 추정이에요. 실제 지급 금액은 노무사의 계산을 따라요.</Note>
          </div>
        </Card>
      )}

      {tab === 'leave' && (
        <div className="space-y-4">
          <Card>
            <CardHeader title="연차 기준과 승인" sub="휴가·연차 화면과 DB가 이 값을 써요." />
            <div className="grid gap-3 p-4 sm:grid-cols-2">
              <Field label="연차를 세는 기준" help={draft.leave.basis === 'hire' ? '직원마다 입사한 날짜에 새 기간이 시작돼요. 법의 원칙이에요.' : '모든 직원이 1월 1일에 새 기간이 시작돼요. 취업규칙에 정해 두어야 하고, 퇴직할 때 입사일 기준보다 모자라면 정산해야 해요.'}>
                <Select value={draft.leave.basis} onChange={(e) => setLeave('basis', e.target.value as Settings['leave']['basis'])}>
                  <option value="hire">입사일 기준</option>
                  <option value="fiscal">회계연도 기준(1월 1일)</option>
                </Select>
              </Field>
              <Field
                label="연차 자동 계산"
                help={
                  draft.leave.accrual === 'auto'
                    ? '입사일이나 1월 1일 기준으로 연차를 자동으로 세요.'
                    : "자동으로 세지 않아요. '연차 조정·대체휴무' 탭에서 직원마다 올해 연차 일수를 '연차 조정'으로 적어요. 1월 1일부터 12월 31일까지 쓴 연차를 빼요."
                }
              >
                <Select value={draft.leave.accrual} onChange={(e) => setLeave('accrual', e.target.value as Settings['leave']['accrual'])}>
                  <option value="auto">켜기(자동으로 세기)</option>
                  <option value="manual">끄기(관리자가 직원마다 적기)</option>
                </Select>
              </Field>
              <Field label="휴가를 승인하는 사람" help={draft.leave.approver === 'admin' ? '실장·팀장은 신청을 보기만 해요.' : '실장·팀장이 직원의 휴가를 승인해요. 출퇴근 정정과 같은 규칙이에요.'}>
                <Select value={draft.leave.approver} onChange={(e) => setLeave('approver', e.target.value as Settings['leave']['approver'])}>
                  <option value="admin">총괄실장과 대표원장만</option>
                  <option value="manager">신청한 사람보다 역할이 높은 사람</option>
                </Select>
              </Field>
            </div>
            <div className="px-4 pb-4">
              <Note>어느 쪽이든 자기 휴가는 스스로 승인하지 못해요. 총괄실장의 휴가는 대표원장이, 대표원장의 휴가는 총괄실장이 승인해요.</Note>
            </div>
          </Card>
          <Card>
            <CardHeader title="필수 인원" sub="부서마다 요일별로 꼭 있어야 하는 사람 수예요. 휴가로 이보다 적어지면 신청할 때 알려 주고, 승인할 때 다시 확인해요. 0이면 확인하지 않아요." />
            <div className="overflow-x-auto p-4">
              <table className="text-sm">
                <thead>
                  <tr className="text-left text-xs text-slate-500">
                    <th className="pr-3 pb-2 font-medium">부서</th>
                    {['월', '화', '수', '목', '금', '토', '일'].map((d) => (
                      <th key={d} className="px-1 pb-2 text-center font-medium">
                        {d}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {staffDepts.map((dept) => (
                    <tr key={dept}>
                      <td className="pr-3 py-1 whitespace-nowrap text-slate-700">{dept}</td>
                      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                        <td key={i} className="px-1 py-1">
                          <Input
                            type="number"
                            min={0}
                            className="w-14 text-center"
                            aria-label={`${dept} ${['월', '화', '수', '목', '금', '토', '일'][i]}요일 필수 인원`}
                            value={String(draft.staffing[dept]?.[i] ?? 0)}
                            onChange={(e) => setStaffing(dept, i, num(e.target.value))}
                          />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
              <Field
                label="필수 인원보다 적어질 때 승인"
                help={draft.leave.staff_short === 'ask' ? "모자라는 부서와 인원을 보여 주고 한 번 더 물어요. 그렇게 승인한 휴가에는 '필수 인원 부족을 알고 승인함'이 남아요." : '모자라면 승인하지 못해요. 다른 날을 제안하거나 반려해요.'}
              >
                <Select value={draft.leave.staff_short} onChange={(e) => setLeave('staff_short', e.target.value as Settings['leave']['staff_short'])}>
                  <option value="ask">한 번 더 묻고 승인</option>
                  <option value="block">승인 막기</option>
                </Select>
              </Field>
              <Note>반차는 근무로 세요. 신청한 직원에게는 다른 직원의 이름 없이 부서와 남는 인원만 보여 줘요.</Note>
            </div>
          </Card>
          <Card>
            <CardHeader title="휴가 종류" sub="병원에서 쓰는 종류만 켜요. 끈 종류는 신청 창에서 사라지고 DB도 받지 않아요. 이미 신청한 휴가는 그대로 남아요." />
            <div className="grid gap-x-4 gap-y-2 p-4 sm:grid-cols-2">
              {LEAVE_TYPES.map((t) => {
                const fixed = LEAVE_ALWAYS_ON.includes(t)
                return (
                  <div key={t}>
                    <Checkbox checked={fixed || !draft.leave.types_off.includes(t)} onChange={(on) => toggleLeaveType(t, on)} disabled={fixed} label={t} />
                    <p className="ml-6 text-xs text-slate-500">
                      {LEAVE_NOTE[t]}
                      {fixed ? ' 끌 수 없어요.' : ''}
                    </p>
                  </div>
                )
              })}
            </div>
            <div className="px-4 pb-4">
              <Note>반차와 반반차는 법에 정해진 휴가가 아니라 병원 규정으로 두는 휴가예요. 2027년 6월 10일부터는 연차를 나눠 쓰는 것이 법에 들어가요. 나눠 쓰는 단위와 한도는 시행령이 정해지면 다시 확인해 주세요.</Note>
            </div>
          </Card>
          <Card>
            <CardHeader title="고르는 규칙" sub="병원이 쓰기로 한 규칙만 켜요. 모두 꺼 두어도 연차 계산은 돼요." />
            <div className="space-y-3 p-4">
              <div>
                <Checkbox checked={draft.leave.opt_expiry} onChange={(on) => setLeave('opt_expiry', on)} label="연차 사용 기간과 소멸 보여 주기" />
                <p className="ml-6 text-xs leading-relaxed text-slate-500">연차마다 언제까지 써야 하는지와, 곧 사라지는 일수를 보여 줘요. 연차는 생긴 날부터 1년 동안 쓰고, 입사 1년 전에 생긴 연차는 입사 1년이 되는 날 전날까지 써요.</p>
              </div>
              <div>
                <Checkbox checked={draft.leave.opt_attendance_rate} onChange={(on) => setLeave('opt_attendance_rate', on)} label="출근율 80% 확인" />
                <p className="ml-6 text-xs leading-relaxed text-slate-500">지난 1년의 출근율을 보여 주고, 80%보다 낮으면 15일 대신 개근한 달마다 1일로 세요. 실장이 '결근'으로 확인한 날만 결근으로 봐요. 육아휴직처럼 법이 출근으로 보는 기간은 사람이 따로 확인해야 해요.</p>
              </div>
              <div>
                <Checkbox checked={draft.leave.opt_exact_year} onChange={(on) => setLeave('opt_exact_year', on)} label="딱 1년 일하고 퇴사하면 15일 없음" />
                <p className="ml-6 text-xs leading-relaxed text-slate-500">퇴사일 뒤로는 연차가 새로 생기지 않게 세요. 1년을 채운 다음 날에도 재직해야 15일이 생긴다는 고용노동부 해석(2021년 12월)을 따라요.</p>
              </div>
              <div>
                <Checkbox checked={draft.leave.opt_reschedule} onChange={(on) => setLeave('opt_reschedule', on)} label="반려 대신 '다른 날로 바꾸기' 제안" />
                <p className="ml-6 text-xs leading-relaxed text-slate-500">승인하는 사람이 다른 날을 제안하고, 신청한 사람이 받아들이거나 거절해요.</p>
              </div>
              <Note>휴가와 연차 계산은 관리용 추정이에요. 실제는 노무사의 계산을 따라요.</Note>
            </div>
          </Card>
        </div>
      )}

      {tab === 'shifts' && <ShiftsTab draft={draft} setDraft={setDraft} />}
      {tab === 'holidays' && (
        <div className="space-y-4">
          <Note tone="warn">공휴일은 해마다 정부 발표로 바뀌어요. 대체공휴일과 임시공휴일은 발표를 확인하고 아래에서 더하거나 빼 주세요.</Note>
          <Card>
            <CardHeader title="병원이 더한 휴일" sub="임시공휴일이나 병원 휴진일을 더해요." />
            <div className="space-y-3 p-4">
              <div className="flex flex-wrap items-end gap-2">
                <Field label="날짜" className="w-40">
                  <Input type="date" value={newHoliday.date} onChange={(e) => setNewHoliday({ ...newHoliday, date: e.target.value })} />
                </Field>
                <Field label="이름" className="w-56">
                  <Input value={newHoliday.name} onChange={(e) => setNewHoliday({ ...newHoliday, name: e.target.value })} placeholder="예: 병원 휴진" />
                </Field>
                <Button icon={<Plus className="h-4 w-4" />} onClick={addHoliday} disabled={!newHoliday.date}>
                  더하기
                </Button>
              </div>
              {draft.holidays_extra.length === 0 ? (
                <p className="text-sm text-slate-500">더한 휴일이 없어요.</p>
              ) : (
                <ul className="divide-y divide-sand-100 text-sm">
                  {draft.holidays_extra.map((h) => (
                    <li key={h.date} className="flex items-center gap-3 py-2">
                      <span className="tabular w-36 text-slate-600">{dateKo(h.date, true)}</span>
                      <span className="flex-1 text-slate-900">{h.name}</span>
                      <Button size="icon" variant="ghost" aria-label={`${h.date} 휴일 빼기`} onClick={() => setDraft({ ...draft, holidays_extra: draft.holidays_extra.filter((x) => x.date !== h.date) })}>
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </Card>
          {years.map((y) => (
            <Card key={y}>
              <CardHeader title={`${y}년 관공서 공휴일`} sub={`쉬는 날 ${holidaysOfYear(y, draft).length}일. 표시를 끄면 그날은 평일로 봐요.`} />
              {official(y).length === 0 ? (
                <p className="p-4 text-sm text-slate-500">이 해의 공휴일 목록이 아직 없어요. 위에서 직접 더해 주세요.</p>
              ) : (
                <ul className="grid gap-x-6 p-4 text-sm sm:grid-cols-2">
                  {official(y).map(([date, name]) => {
                    const on = !draft.holidays_removed.includes(date)
                    return (
                      <li key={date} className="py-1.5">
                        <Checkbox
                          checked={on}
                          onChange={(next) => setDraft({ ...draft, holidays_removed: next ? draft.holidays_removed.filter((d) => d !== date) : [...draft.holidays_removed, date].sort() })}
                          label={
                            <span className={on ? 'text-slate-900' : 'text-slate-400 line-through'}>
                              <span className="tabular mr-2 text-slate-500">{dateKo(date)}</span>
                              {name}
                            </span>
                          }
                        />
                      </li>
                    )
                  })}
                </ul>
              )}
            </Card>
          ))}
        </div>
      )}
    </>
  )
}

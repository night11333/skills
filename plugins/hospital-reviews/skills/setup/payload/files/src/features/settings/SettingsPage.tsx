// 설정 > 병원 설정: 병원 정보, 부서·직종, 근태 기준, 공휴일. 총괄실장 이상만 고친다(RLS가 같은 규칙으로 막는다).
import { Plus, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Button, Card, CardHeader, Checkbox, ErrorNote, Field, Input, Loading, Note, PageHeader, Select, Tabs, Textarea, useToast } from '@/components/ui'
import { holidaysOfYear, KR_HOLIDAYS } from '@/domain/holidays'
import { cleanList, type Settings } from '@/domain/settings'
import { useSaveSettings, useSettings } from '@/lib/data'
import { dateKo } from '@/lib/format'
import { explain } from '@/lib/supabase'
import { useToday } from '@/lib/today'
import { readReviewSettings } from '@/domain/reviewSettings'
import ReviewSettingsTab from './ReviewSettingsTab'

type Tab = 'hospital' | 'lists' | 'work' | 'holidays'

export default function SettingsPage() {
  const settings = useSettings()
  const save = useSaveSettings()
  const toast = useToast()
  const today = useToday()
  const [tab, setTab] = useState<Tab | 'reviews'>('hospital')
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
  const num = (v: string) => (v === '' ? 0 : Number(v))

  async function submit() {
    if (!draft) return
    const next: Settings = { ...draft, departments: cleanList(deptText.split('\n')), jobs: cleanList(jobText.split('\n')) }
    if (!next.hospital.name.trim()) return setError('병원 이름을 넣어 주세요.')
    if (next.departments.length === 0) return setError('부서를 하나 이상 넣어 주세요.')
    const w = next.work
    if ([w.late_grace_min, w.ot_unit_min, w.ot_min_minutes, w.weekly_limit_hours].some((v) => !Number.isFinite(v) || v < 0)) return setError('근태 기준의 숫자를 확인해 주세요.')
    if (w.ot_unit_min < 1) return setError('연장 단위는 1분 이상으로 넣어 주세요.')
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
          { value: 'holidays', label: '공휴일' },
          { value: 'reviews', label: '고객 후기' },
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
            <Field label="연장 단위(분)" help="이 단위로 끊고 남는 분은 버려요.">
              <Input type="number" min={1} value={draft.work.ot_unit_min} onChange={(e) => setWork('ot_unit_min', num(e.target.value))} />
            </Field>
            <Field label="최소 연장(분)" help="이보다 짧은 연장근무는 인정하지 않아요.">
              <Input type="number" min={0} value={draft.work.ot_min_minutes} onChange={(e) => setWork('ot_min_minutes', num(e.target.value))} />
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
          </div>
          <div className="px-4 pb-4">
            <Note>근태와 수당 계산은 관리용 추정이에요. 실제 지급 금액은 노무사의 계산을 따라요.</Note>
          </div>
        </Card>
      )}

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

      {/* 후기관리 스킬 */}
      {tab === 'reviews' && <ReviewSettingsTab value={readReviewSettings(draft)} onChange={(v) => setDraft({ ...draft, reviews: v } as Settings)} />}
    </>
  )
}

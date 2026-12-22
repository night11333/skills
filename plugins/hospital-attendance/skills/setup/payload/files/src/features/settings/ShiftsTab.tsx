// 병원 설정의 근무 종류 탭(근태관리 스킬, 완성본 ④의 근무표 탭에서 근무 종류 칸만 뗌). 근무표 자동 작성이 이 근무 종류로 칸을 채운다.
// 값은 병원 설정 화면의 초안에 담고, 저장은 그 화면의 [저장]이 한다.
import { Plus, Trash2 } from 'lucide-react'
import { Button, Card, CardHeader, Checkbox, Input, Note } from '@/components/ui'
import { shiftMinutes, shiftsProblem, shortBreakShifts } from '@/domain/schedule'
import type { Settings, ShiftType } from '@/domain/settings'
import { hoursLabel } from '@/lib/format'

const num = (v: string) => (v === '' ? 0 : Number(v))

export function ShiftsTab({ draft, setDraft }: { draft: Settings; setDraft: (next: Settings) => void }) {
  const shifts = draft.shifts
  const setShift = (i: number, patch: Partial<ShiftType>) => setDraft({ ...draft, shifts: shifts.map((s, j) => (j === i ? { ...s, ...patch } : s)) })
  const problem = shiftsProblem(shifts)
  const short = shortBreakShifts(shifts)

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="근무 종류"
          sub="근무표의 칸에 넣는 코드와 시각이에요. 근무표에 넣은 칸은 출퇴근 판정이 이 시각으로 봐요."
          actions={
            <Button size="sm" icon={<Plus className="h-4 w-4" />} onClick={() => setDraft({ ...draft, shifts: [...shifts, { code: '', name: '', start: '09:00', end: '18:00', break_min: 60, off: false, color: '#e6f0ef' }] })}>
              근무 종류 더하기
            </Button>
          }
        />
        <div className="overflow-x-auto p-4">
          <table className="w-full min-w-[720px] text-sm">
            <thead>
              <tr className="text-left text-xs text-slate-500">
                {['코드', '이름', '쉬는 날', '시작', '끝', '휴게(분)', '근무 시간', '색', ''].map((h, i) => (
                  <th key={i} className="px-1.5 pb-2 font-medium whitespace-nowrap">
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shifts.map((s, i) => (
                <tr key={i}>
                  <td className="px-1.5 py-1">
                    <Input className="w-20!" maxLength={4} value={s.code} onChange={(e) => setShift(i, { code: e.target.value.trim() })} aria-label="코드" />
                  </td>
                  <td className="px-1.5 py-1">
                    <Input className="w-32!" value={s.name} onChange={(e) => setShift(i, { name: e.target.value })} aria-label="이름" />
                  </td>
                  <td className="px-1.5 py-1">
                    <Checkbox checked={s.off} onChange={(on) => setShift(i, on ? { off: true, start: '', end: '', break_min: 0 } : { off: false, start: '09:00', end: '18:00', break_min: 60 })} />
                  </td>
                  <td className="px-1.5 py-1">
                    <Input type="time" className="w-32!" value={s.start} onChange={(e) => setShift(i, { start: e.target.value })} disabled={s.off} aria-label="시작" />
                  </td>
                  <td className="px-1.5 py-1">
                    <Input type="time" className="w-32!" value={s.end} onChange={(e) => setShift(i, { end: e.target.value })} disabled={s.off} aria-label="끝" />
                  </td>
                  <td className="px-1.5 py-1">
                    <Input type="number" min={0} className="w-20!" value={s.off ? '' : s.break_min} onChange={(e) => setShift(i, { break_min: num(e.target.value) })} disabled={s.off} aria-label="휴게(분)" />
                  </td>
                  <td className="tabular px-1.5 py-1 whitespace-nowrap text-slate-600">{s.off ? '' : hoursLabel(shiftMinutes(s))}</td>
                  <td className="px-1.5 py-1">
                    <input type="color" value={s.color || '#ffffff'} onChange={(e) => setShift(i, { color: e.target.value })} className="h-8 w-10 cursor-pointer rounded border border-sand-300 bg-white" aria-label="색" />
                  </td>
                  <td className="px-1.5 py-1 text-right">
                    <Button size="icon" variant="ghost" aria-label={`${s.name || s.code} 빼기`} onClick={() => setDraft({ ...draft, shifts: shifts.filter((_, j) => j !== i) })}>
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="space-y-2 px-4 pb-4">
          {problem && <Note tone="error">{problem}</Note>}
          {short.length > 0 && (
            <Note tone="warn">
              {short.map((n) => `'${n}'`).join(', ')}의 휴게가 근로기준법 제54조의 기준(4시간에 30분, 8시간에 1시간)보다 짧아요. 저장은 되지만 휴게를 어떻게 줄지 확인해 주세요. 2026년 12월 10일부터는 4시간 일하는 직원이 원하면 휴게 없이 퇴근할 수 있어요.
            </Note>
          )}
          <Note>끝 시각이 시작보다 이르면 다음 날로 봐요. 근무 종류를 지워도 이미 넣은 근무표의 칸은 넣을 때의 시각으로 남아요. 코드는 4자까지예요.</Note>
        </div>
      </Card>
    </div>
  )
}

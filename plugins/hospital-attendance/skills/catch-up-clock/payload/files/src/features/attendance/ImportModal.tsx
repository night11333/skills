// 지문기 출퇴근 파일 가져오기: 파일 고르기 → 열 맞추기 → 미리보기 → 반영.
// 파일은 브라우저에서만 읽고, 묶은 결과(직원·날짜·출근·퇴근)만 DB 함수로 보낸다.
import { Upload } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { Badge, Button, Checkbox, Field, Modal, Note, Select } from '@/components/ui'
import { buildImport, guessMapping, looksLikeHeader, type ImportMapping } from '@/domain/attendanceImport'
import { useImportAttendance, type ImportOutcome } from '@/lib/attendance'
import { dateKo } from '@/lib/format'
import { readTableFile } from '@/lib/readTable'
import { explain } from '@/lib/supabase'
import type { Employee } from '@/lib/types'

const SAVED_KEY = 'medipeople.attendance.import.mapping'

interface Saved {
  columns: number
  mapping: ImportMapping
}

function loadSaved(): Saved | null {
  try {
    return JSON.parse(localStorage.getItem(SAVED_KEY) ?? 'null') as Saved | null
  } catch {
    return null
  }
}

export function ImportModal({ open, onClose, employees }: { open: boolean; onClose: () => void; employees: Employee[] }) {
  const run = useImportAttendance()
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<string[][] | null>(null)
  const [mapping, setMapping] = useState<ImportMapping>({ empNo: -1, date: -1, time: null })
  const [hasHeader, setHasHeader] = useState(true)
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null)
  const [reading, setReading] = useState(false)

  function reset() {
    setFileName('')
    setRows(null)
    setOutcome(null)
    setError(null)
    setOnlyErrors(false)
    if (input.current) input.current.value = ''
  }
  function close() {
    if (run.isPending) return
    reset()
    onClose()
  }

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setOutcome(null)
    setReading(true)
    try {
      const table = await readTableFile(file)
      if (table.length === 0) throw new Error('파일에 줄이 없어요.')
      const columns = Math.max(...table.map((r) => r.length))
      let next = guessMapping(table[0])
      // 열 이름으로 짐작하지 못하면 지난번에 맞춘 것을 쓴다(열 수가 같을 때만).
      const saved = loadSaved()
      if ((next.empNo < 0 || next.date < 0) && saved && saved.columns === columns) next = saved.mapping
      setFileName(file.name)
      setRows(table)
      setMapping(next)
      setHasHeader(next.date >= 0 ? looksLikeHeader(table[0], next) : true)
    } catch (e) {
      setRows(null)
      setError(e instanceof Error ? e.message : explain(e))
    } finally {
      setReading(false)
    }
  }

  const columns = rows ? Math.max(...rows.map((r) => r.length)) : 0
  const columnName = (i: number) => (rows && hasHeader && rows[0][i] ? `${i + 1}열: ${rows[0][i]}` : `${i + 1}열`)
  const mapped = mapping.empNo >= 0 && mapping.date >= 0
  const result = useMemo(() => (rows && mapped ? buildImport(rows, mapping, employees, { hasHeader }) : null), [rows, mapped, mapping, employees, hasHeader])
  const nameOf = (id: string) => employees.find((e) => e.id === id)?.name ?? '알 수 없는 직원'

  async function apply() {
    if (!result || result.days.length === 0) return
    setError(null)
    try {
      localStorage.setItem(SAVED_KEY, JSON.stringify({ columns, mapping } satisfies Saved))
      const done = await run.mutateAsync(result.days.map((d) => ({ employee_id: d.employee_id, work_date: d.work_date, clock_in: d.clock_in, clock_out: d.clock_out })))
      setOutcome(done)
    } catch (e) {
      setError(explain(e))
    }
  }

  const lines = result ? (onlyErrors ? result.lines.filter((l) => l.error) : result.lines) : []
  const shownLines = lines.slice(0, 300)

  return (
    <Modal
      open={open}
      onClose={close}
      title="출퇴근 파일 가져오기"
      sub="지문기에서 내려받은 엑셀(.xlsx)이나 CSV 파일을 올려요. 파일은 이 브라우저에서만 읽어요."
      size="lg"
      footer={
        outcome ? (
          <>
            <Button onClick={reset}>다른 파일 올리기</Button>
            <Button variant="primary" onClick={close}>
              닫기
            </Button>
          </>
        ) : (
          <>
            <Button onClick={close} disabled={run.isPending}>
              닫기
            </Button>
            <Button variant="primary" onClick={() => void apply()} loading={run.isPending} disabled={!result || result.days.length === 0}>
              {result && result.errorLines > 0 ? `빨간 줄을 빼고 ${result.days.length}건 반영` : `${result?.days.length ?? 0}건 반영`}
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {error && <Note tone="error">{error}</Note>}

        {outcome ? (
          <div className="space-y-3">
            <Note tone="ok">반영했어요. 같은 파일을 다시 올려도 기록 수는 그대로예요.</Note>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {(
                [
                  ['새로 넣음', outcome.inserted],
                  ['파일 값으로 다시 맞춤', outcome.updated],
                  ['이미 같음', outcome.unchanged],
                  ['건너뜀', outcome.skipped],
                ] as const
              ).map(([label, n]) => (
                <div key={label} className="rounded-xl border border-sand-200 px-3 py-2">
                  <div className="text-xs text-slate-500">{label}</div>
                  <div className="tabular text-lg font-bold text-slate-900">{n}건</div>
                </div>
              ))}
            </div>
            {outcome.skipped_rows.length > 0 && (
              <div>
                <p className="mb-1 text-[13px] font-medium text-slate-700">건너뛴 날</p>
                <ul className="max-h-48 divide-y divide-sand-100 overflow-y-auto rounded-xl border border-sand-200 text-sm">
                  {outcome.skipped_rows.map((s, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-2 px-3 py-1.5">
                      <span className="font-medium text-slate-900">{nameOf(s.employee_id)}</span>
                      <span className="tabular text-slate-600">{dateKo(s.work_date)}</span>
                      <Badge tone="amber">{s.why}</Badge>
                    </li>
                  ))}
                </ul>
                <p className="mt-1 text-xs text-slate-500">단말기나 버튼으로 찍은 날, 실장이 넣거나 고친 날, 결근으로 확인한 날은 파일로 덮어쓰지 않아요.</p>
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="hidden" onChange={(e) => void pick(e.target.files?.[0])} />
              <Button icon={<Upload className="h-4 w-4" />} onClick={() => input.current?.click()} loading={reading}>
                파일 고르기
              </Button>
              <span className="text-sm text-slate-600">{fileName || '고른 파일이 없어요.'}</span>
            </div>

            {rows && (
              <>
                <div className="rounded-xl bg-sand-50 p-3">
                  <p className="mb-2 text-[13px] font-medium text-slate-700">열 맞추기</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field label="사번이 있는 열" required>
                      <Select value={mapping.empNo} onChange={(e) => setMapping({ ...mapping, empNo: Number(e.target.value) })}>
                        <option value={-1}>골라 주세요</option>
                        {Array.from({ length: columns }, (_, i) => (
                          <option key={i} value={i}>
                            {columnName(i)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="날짜가 있는 열" required>
                      <Select value={mapping.date} onChange={(e) => setMapping({ ...mapping, date: Number(e.target.value) })}>
                        <option value={-1}>골라 주세요</option>
                        {Array.from({ length: columns }, (_, i) => (
                          <option key={i} value={i}>
                            {columnName(i)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    <Field label="시각이 있는 열" help="날짜와 시각이 한 칸이면 '날짜 열과 같음'을 골라요.">
                      <Select value={mapping.time ?? -1} onChange={(e) => setMapping({ ...mapping, time: Number(e.target.value) < 0 ? null : Number(e.target.value) })}>
                        <option value={-1}>날짜 열과 같음</option>
                        {Array.from({ length: columns }, (_, i) => (
                          <option key={i} value={i}>
                            {columnName(i)}
                          </option>
                        ))}
                      </Select>
                    </Field>
                  </div>
                  <Checkbox className="mt-3" checked={hasHeader} onChange={setHasHeader} label="첫 줄은 열 이름이에요" />
                </div>

                {!mapped && <Note tone="warn">사번 열과 날짜 열을 골라 주세요.</Note>}
                {result && (
                  <>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                      <span className="text-slate-700">
                        읽은 줄 <b className="tabular">{result.lines.length}</b>
                      </span>
                      <span className="text-emerald-700">
                        반영할 줄 <b className="tabular">{result.okLines}</b>
                      </span>
                      <span className={result.errorLines ? 'text-red-700' : 'text-slate-500'}>
                        빨간 줄 <b className="tabular">{result.errorLines}</b>
                      </span>
                      <span className="text-slate-700">
                        직원·날짜로 묶으면 <b className="tabular">{result.days.length}</b>건
                      </span>
                      <Checkbox className="ml-auto" checked={onlyErrors} onChange={setOnlyErrors} label="빨간 줄만 보기" />
                    </div>
                    {result.errorLines > 0 && <Note tone="warn">빨간 줄은 반영하지 않아요. 파일을 고쳐 다시 올리거나, 빨간 줄을 빼고 반영할 수 있어요.</Note>}
                    <div className="max-h-72 overflow-auto rounded-xl border border-sand-200">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-white">
                          <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                            {['줄', '사번', '이름', '날짜', '시각', '확인'].map((h) => (
                              <th key={h} className="px-3 py-2 font-medium whitespace-nowrap">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sand-100">
                          {shownLines.map((l) => (
                            <tr key={l.line} className={l.error ? 'bg-red-50 text-red-800' : undefined}>
                              <td className="tabular px-3 py-1.5 text-slate-500">{l.line}</td>
                              <td className="tabular px-3 py-1.5">{l.empNo}</td>
                              <td className="px-3 py-1.5">{l.name}</td>
                              <td className="tabular px-3 py-1.5">{l.date}</td>
                              <td className="tabular px-3 py-1.5">{l.time}</td>
                              <td className="px-3 py-1.5 whitespace-nowrap">{l.error ?? '읽음'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {lines.length > shownLines.length && <p className="text-xs text-slate-500">앞의 {shownLines.length}줄만 보여 줘요. 반영은 모든 줄에 해요.</p>}
                    <p className="text-xs leading-relaxed text-slate-500">같은 직원의 같은 날 기록 가운데 가장 이른 것을 출근, 가장 늦은 것을 퇴근으로 넣어요. 기록이 하나뿐이면 출근만 넣어요.</p>
                  </>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  )
}

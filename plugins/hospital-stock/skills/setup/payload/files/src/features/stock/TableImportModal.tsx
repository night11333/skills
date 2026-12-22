// 재고 파일 가져오기 창의 틀: 파일 고르기 → 열 맞추기 → 줄마다 확인 → 넣기. 품목 파일과 시술별 재료표가 같이 쓴다.
// 파일은 이 브라우저에서만 읽고, 고른 열의 값만 DB 함수로 보낸다. 빨간 줄이 하나라도 있으면 넣지 못한다.
import { Download, Upload } from 'lucide-react'
import { useMemo, useRef, useState, type ReactNode } from 'react'
import { Badge, Button, Checkbox, Field, Modal, Note, Select } from '@/components/ui'
import { canImport, findHeaderRow, guessColumns, isBlockedColumn, templateSheets, unusedColumns, type ColumnMap, type ImportCheck, type StockImportField } from '@/domain/stockImport'
import { downloadExcelSheets, readTableFile } from '@/lib/readTable'
import { explain } from '@/lib/supabase'

const SHOWN = 300

export function TableImportModal<R>({
  title,
  sub,
  fields,
  templateName,
  check,
  onImport,
  extra,
  onClose,
}: {
  title: string
  sub: string
  fields: StockImportField[]
  /** 양식 파일과 시트의 이름 */
  templateName: string
  /** 줄마다 확인한다 */
  check: (rows: string[][], headerRow: number, map: ColumnMap) => ImportCheck<R>
  /** 넣고, 다 넣은 뒤 보여 줄 글을 돌려준다 */
  onImport: (check: ImportCheck<R>) => Promise<string>
  /** 열 맞추기 아래에 더 보여 줄 것 */
  extra?: ReactNode
  onClose: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [fileName, setFileName] = useState('')
  const [rows, setRows] = useState<string[][] | null>(null)
  const [headerRow, setHeaderRow] = useState(0)
  const [map, setMap] = useState<ColumnMap>({})
  const [onlyErrors, setOnlyErrors] = useState(false)
  const [reading, setReading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<string | null>(null)

  const header = rows?.[headerRow] ?? []
  const result = useMemo(() => (rows && done === null ? check(rows, headerRow, map) : null), [rows, headerRow, map, done, check])
  const unused = rows ? unusedColumns(header, map) : []
  const blocked = unused.filter((c) => c.blocked).map((c) => c.name)
  const skipped = unused.filter((c) => !c.blocked).map((c) => c.name)
  const noteLines = result ? result.lines.filter((l) => l.notes.length).length : 0

  async function pick(file: File | undefined) {
    if (!file) return
    setError(null)
    setReading(true)
    try {
      const table = (await readTableFile(file)).filter((r) => r.some((c) => String(c ?? '').trim()))
      if (table.length === 0) throw new Error('파일에 줄이 없어요.')
      const h = findHeaderRow(fields, table)
      setFileName(file.name)
      setRows(table)
      setHeaderRow(h)
      setMap(guessColumns(fields, table[h]))
      setOnlyErrors(false)
    } catch (e) {
      setRows(null)
      setFileName('')
      setError(e instanceof Error ? e.message : explain(e))
    } finally {
      setReading(false)
      // 고친 파일을 같은 이름으로 다시 올려도 읽도록 비운다.
      if (input.current) input.current.value = ''
    }
  }

  async function apply() {
    if (!result || !canImport(result)) return
    setError(null)
    setBusy(true)
    try {
      setDone(await onImport(result))
    } catch (e) {
      setError(explain(e))
    } finally {
      setBusy(false)
    }
  }

  async function template() {
    try {
      await downloadExcelSheets(`${templateName}_양식.xlsx`, templateSheets(templateName, fields))
    } catch (e) {
      setError(explain(e))
    }
  }

  const lines = result ? (onlyErrors ? result.lines.filter((l) => l.errors.length) : result.lines) : []
  const close = () => !busy && onClose()

  return (
    <Modal
      open
      onClose={close}
      title={title}
      sub={sub}
      size="lg"
      footer={
        done !== null ? (
          <Button variant="primary" onClick={close}>
            닫기
          </Button>
        ) : (
          <>
            <Button onClick={close} disabled={busy}>
              닫기
            </Button>
            <Button variant="primary" onClick={() => void apply()} loading={busy} disabled={!canImport(result)}>
              넣기
            </Button>
          </>
        )
      }
    >
      <div className="space-y-4">
        {error && <Note tone="error">{error}</Note>}
        {done !== null ? (
          <Note tone="ok">{done}</Note>
        ) : (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <input ref={input} type="file" accept=".xlsx,.csv,.txt" className="hidden" aria-label={`${templateName} 파일`} onChange={(e) => void pick(e.target.files?.[0])} />
              <Button icon={<Upload className="h-4 w-4" />} onClick={() => input.current?.click()} loading={reading}>
                파일 고르기
              </Button>
              <span className="text-sm text-slate-600">{fileName || '고른 파일이 없어요.'}</span>
              <Button variant="ghost" className="ml-auto" icon={<Download className="h-4 w-4" />} onClick={() => void template()}>
                양식 내려받기
              </Button>
            </div>

            {!rows && (
              <div className="rounded-xl bg-sand-50 p-3 text-sm text-slate-700">
                <p className="mb-1 font-medium">읽는 열</p>
                <p>{fields.map((f) => (f.required ? `${f.label}(꼭)` : f.label)).join(', ')}</p>
                <p className="mt-2 text-xs text-slate-500">연락처, 주민등록번호, 주소, 계좌, 환자 이름이 든 열은 파일에 있어도 읽지 않아요.</p>
              </div>
            )}

            {rows && (
              <>
                <div className="rounded-xl bg-sand-50 p-3">
                  <p className="mb-2 text-[13px] font-medium text-slate-700">열 맞추기</p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    {fields.map((f) => (
                      <Field key={f.key} label={f.label} required={f.required}>
                        <Select value={map[f.key] ?? -1} onChange={(e) => setMap({ ...map, [f.key]: Number(e.target.value) })}>
                          <option value={-1}>{f.required ? '골라 주세요' : '넣지 않음'}</option>
                          {header.map((h, i) =>
                            isBlockedColumn(h) ? null : (
                              <option key={i} value={i}>
                                {i + 1}열: {h || '이름 없음'}
                              </option>
                            ),
                          )}
                        </Select>
                      </Field>
                    ))}
                  </div>
                  {blocked.length > 0 && <p className="mt-3 text-xs text-slate-600">개인정보라서 읽지 않은 열: {blocked.join(', ')}</p>}
                  {skipped.length > 0 && <p className="mt-1 text-xs text-slate-500">넣지 않는 열: {skipped.join(', ')}</p>}
                </div>
                {extra}

                {result?.problem && <Note tone="warn">{result.problem}</Note>}
                {result && result.lines.length > 0 && (
                  <>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                      <span className="text-slate-700">
                        읽은 줄 <b className="tabular">{result.lines.length}</b>
                      </span>
                      <span className={result.errorLines ? 'text-red-700' : 'text-slate-500'}>
                        빨간 줄 <b className="tabular">{result.errorLines}</b>
                      </span>
                      <span className="text-slate-500">
                        확인하면 좋은 줄 <b className="tabular">{noteLines}</b>
                      </span>
                      {result.errorLines > 0 && <Checkbox className="ml-auto" checked={onlyErrors} onChange={setOnlyErrors} label="빨간 줄만 보기" />}
                    </div>
                    {result.errorLines > 0 ? <Note tone="warn">빨간 줄이 있으면 한 줄도 넣지 않아요. 파일에서 고친 뒤 다시 올려 주세요.</Note> : <Note>넣은 뒤에는 한꺼번에 되돌릴 수 없어요. 줄 수와 값을 확인하고 넣어 주세요.</Note>}
                    <div className="max-h-80 overflow-auto rounded-xl border border-sand-200">
                      <table className="w-full text-sm">
                        <thead className="sticky top-0 bg-white">
                          <tr className="border-b border-sand-200 text-left text-xs text-slate-500">
                            <th className="px-3 py-2 font-medium whitespace-nowrap">줄</th>
                            <th className="px-3 py-2 font-medium whitespace-nowrap">확인</th>
                            {fields.map((f) => (
                              <th key={f.key} className="px-3 py-2 font-medium whitespace-nowrap">
                                {f.label}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-sand-100">
                          {lines.slice(0, SHOWN).map((l) => (
                            <tr key={l.line} className={l.errors.length ? 'bg-red-50 text-red-800' : undefined}>
                              <td className="tabular px-3 py-1.5 text-slate-500">{l.line}</td>
                              <td className="min-w-52 px-3 py-1.5">
                                {l.errors.length > 0 ? l.errors.join(', ') : l.notes.length > 0 ? <span className="text-amber-800">{l.notes.join(', ')}</span> : <Badge tone="green">넣을 수 있어요</Badge>}
                              </td>
                              {l.cells.map((c, i) => (
                                <td key={fields[i].key} className="tabular px-3 py-1.5 whitespace-nowrap">
                                  {c}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <p className="text-xs text-slate-500">줄 번호는 빈 줄을 빼고 센 번호예요.{lines.length > SHOWN ? ` 앞의 ${SHOWN}줄만 보여 줘요. 넣을 때는 모든 줄을 넣어요.` : ''}</p>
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

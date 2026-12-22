// 직원 명부 엑셀 가져오기(근태관리 스킬, 완성본 ⑪ '실제 자료 가져오기'의 직원 명부만 뗌). 실습에서는 가짜 직원 명부(12h-04-staff.xlsx)를 넣는다.
// - 파일은 브라우저에서만 읽는다. 여기서는 글자 표(줄과 칸)로 바뀐 것을 받아 줄마다 확인하고, DB 함수에 보낼 모양으로 바꾼다.
// - 새 줄만 넣는다. 이미 있는 것과 같은 줄은 오류다. 한 줄이라도 오류면 한 줄도 넣지 않는다.
// - 주민등록번호, 연락처, 주소, 계좌, 환자에 관한 열은 읽지 않고 고를 수도 없다. 그래서 DB로 가지 않는다.
// DB 함수(supabase/migrations/att_07_staff_import.sql의 import_employees)가 같은 규칙을 한 번 더 본다.
import { parseDate, parseTime } from './attendanceImport'

export const IMPORT_TARGETS = ['직원 명부'] as const
export type ImportTarget = (typeof IMPORT_TARGETS)[number]

/** 한 번에 넣는 줄 수의 끝. DB 함수도 같은 수를 본다 */
export const IMPORT_MAX_ROWS = 1000

export interface ImportField {
  key: string
  /** 양식의 열 이름 */
  label: string
  required?: boolean
  /** 파일의 열 이름을 보고 짐작하는 모양(빈칸을 뺀 글자에 견준다) */
  hint: RegExp
  /** 양식의 '적는 법' 시트에 쓰는 설명 */
  help: string
}

export const IMPORT_FIELDS: Record<ImportTarget, ImportField[]> = {
  '직원 명부': [
    { key: 'name', label: '이름', required: true, hint: /^(이름|성명|직원명|직원이름|사원명)$/, help: '직원의 이름' },
    { key: 'emp_no', label: '사번', hint: /^(사번|사원번호|직원번호)$/, help: '병원이 쓰는 번호. 출퇴근 단말기를 쓰려면 꼭 있어야 해요' },
    { key: 'dept', label: '부서', hint: /^(부서|부서명|소속)$/, help: '병원 설정에 적어 둔 부서 이름과 똑같이' },
    { key: 'position', label: '직책', hint: /^(직책|직위|직급)$/, help: '예: 팀장' },
    { key: 'job', label: '직종', hint: /^(직종|직무)$/, help: '병원 설정에 적어 둔 직종 이름과 똑같이' },
    { key: 'hire_date', label: '입사일', required: true, hint: /^(입사일|입사일자|입사날짜)$/, help: '예: 2024-03-02. 연차를 이 날짜로 계산해요' },
    { key: 'work_days', label: '근무 요일', hint: /^(근무요일|요일)$/, help: '예: 월화수목금 또는 월~금. 비우면 월~금' },
    { key: 'work_start', label: '출근 시각', hint: /^(출근|출근시각|출근시간|근무시작)$/, help: '예: 09:00' },
    { key: 'work_end', label: '퇴근 시각', hint: /^(퇴근|퇴근시각|퇴근시간|근무종료)$/, help: '예: 18:00' },
    { key: 'break_min', label: '휴게 시간(분)', hint: /^휴게(시간)?(\(분\))?$/, help: '분으로 적어요. 비우면 60' },
    { key: 'used_leave', label: '이미 쓴 연차(일)', hint: /^(이미쓴연차|쓴연차|사용연차|연차사용|연차사용일수)(\(일\))?$/, help: '이번 연차 기간에 벌써 쓴 일수. 0.25일 단위, 없으면 비워요' },
  ],

}

/** 읽지 않는 열. 파일에 있어도 DB로 보내지 않고, 열 맞추기에서도 고를 수 없다 */
const BLOCKED = /주민|생년월일|생일|연락처|전화|휴대폰|핸드폰|이메일|메일|e-?mail|주소|계좌|은행|환자|고객명|고객이름|차트|급여|연봉|월급|기본급|시급|비밀번호|password/i
export const isBlockedColumn = (header: string) => BLOCKED.test(header.replace(/\s+/g, ''))

/** 열 맞추기: 칸의 key마다 파일의 몇 번째 열인지. 없으면 -1 */
export type ColumnMap = Record<string, number>

export function guessColumns(target: ImportTarget, header: readonly string[]): ColumnMap {
  const map: ColumnMap = {}
  const used = new Set<number>()
  const names = header.map((h) => (h ?? '').replace(/\s+/g, '').replace(/\*$/, ''))
  for (const f of IMPORT_FIELDS[target]) {
    const own = f.label.replace(/\s+/g, '')
    let i = names.findIndex((n, k) => !used.has(k) && n === own)
    if (i < 0) i = names.findIndex((n, k) => !used.has(k) && !isBlockedColumn(n) && f.hint.test(n))
    map[f.key] = i
    if (i >= 0) used.add(i)
  }
  return map
}

/** 열 이름이 있는 줄을 찾는다. 맨 위에 제목 줄이 있는 파일이 많아서 앞의 10줄을 본다. 못 찾으면 첫 줄로 본다. */
export function findHeaderRow(target: ImportTarget, rows: readonly string[][]): number {
  const must = IMPORT_FIELDS[target].filter((f) => f.required).map((f) => f.key)
  let best = 0
  let score = 0
  for (let i = 0; i < Math.min(10, rows.length); i++) {
    const map = guessColumns(target, rows[i])
    const hit = Object.values(map).filter((n) => n >= 0).length
    const full = must.every((k) => map[k] >= 0)
    const s = hit + (full ? 100 : 0)
    if (s > score) {
      best = i
      score = s
    }
  }
  return best
}

/** 파일에 있지만 넣지 않는 열. blocked는 개인정보라 읽지 않는 열이다 */
export function unusedColumns(header: readonly string[], map: ColumnMap): { name: string; blocked: boolean }[] {
  const used = new Set(Object.values(map))
  return header.map((name, i) => ({ name: (name ?? '').trim(), blocked: isBlockedColumn(name ?? ''), i })).filter((c) => c.name && !used.has(c.i)).map(({ name, blocked }) => ({ name, blocked }))
}

// ---------- 값 읽기 ----------

const WEEK = ['월', '화', '수', '목', '금', '토', '일']

/** 근무 요일: '월화수목금', '월, 화', '월~금', '월-토', '매일'. 읽을 수 없으면 null */
export function parseWorkDays(raw: string): string[] | null {
  const t = raw.replace(/요일/g, '').replace(/\s+/g, '')
  if (!t) return WEEK.slice(0, 5)
  if (t === '매일') return [...WEEK]
  if (t === '평일') return WEEK.slice(0, 5)
  const range = /^([월화수목금토일])[~\-–]([월화수목금토일])$/.exec(t)
  if (range) {
    const [a, b] = [WEEK.indexOf(range[1]), WEEK.indexOf(range[2])]
    return a <= b ? WEEK.slice(a, b + 1) : null
  }
  if (!/^[월화수목금토일,/·]+$/.test(t)) return null
  return WEEK.filter((d) => t.includes(d))
}

/** 숫자: 쉼표와 '원'을 뺀다. 빈칸은 null, 숫자가 아니면 undefined */
export function parseAmount(raw: string): number | null | undefined {
  const t = raw.replace(/[,\s₩]/g, '').replace(/원$/, '')
  if (!t) return null
  return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : undefined
}

const decimals = (n: number) => (String(n).split('.')[1] ?? '').length

// ---------- 줄 확인 ----------

/** DB 함수에 보내는 한 줄 */
export type ImportRow = Record<string, string | number | boolean | string[] | null>

export interface DataLine {
  /** 파일에서 몇 번째 줄인지(1부터, 빈 줄은 빼고 센다) */
  line: number
  /** 화면에 보여 주는 값(IMPORT_FIELDS의 차례대로) */
  cells: string[]
  errors: string[]
  /** 넣을 수는 있지만 확인하면 좋은 것 */
  notes: string[]
  row: ImportRow
}

export interface DataCheck {
  lines: DataLine[]
  errorLines: number
  noteLines: number
  /** 파일 전체의 문제(줄이 너무 많음, 꼭 있어야 하는 열이 없음). 있으면 넣지 못한다 */
  problem: string | null
}

/** 이미 DB에 있는 것과 병원 설정의 목록. 겹치는 줄과 목록에 없는 이름을 찾는 데 쓴다 */
export interface ImportContext {
  today: string
  employees: { name: string; emp_no: string | null; hire_date: string }[]
  departments: string[]
  jobs: string[]
  /** 이미 쓴 연차와 지금 있는 수량을 센 날. 비우면 오늘이다 */
  baseDate?: string
}

/** 기준 날짜를 쓰는 대상. 직원 명부는 '이미 쓴 연차'를 센 날을 쓴다 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const usesBaseDate = (_target: ImportTarget) => true

export const baseDateProblem = (target: ImportTarget, baseDate: string, today: string): string | null =>
  !usesBaseDate(target) ? null : !/^\d{4}-\d{2}-\d{2}$/.test(baseDate) ? '기준 날짜를 골라 주세요.' : baseDate > today ? '기준 날짜는 오늘까지만 고를 수 있어요.' : null

export function checkRows(target: ImportTarget, rows: readonly string[][], headerRow: number, map: ColumnMap, ctx: ImportContext): DataCheck {
  const fields = IMPORT_FIELDS[target]
  const dateProblem = ctx.baseDate === undefined ? null : baseDateProblem(target, ctx.baseDate, ctx.today)
  if (dateProblem) return { lines: [], errorLines: 0, noteLines: 0, problem: dateProblem }
  const missing = fields.filter((f) => f.required && (map[f.key] ?? -1) < 0).map((f) => f.label)
  if (missing.length) return { lines: [], errorLines: 0, noteLines: 0, problem: `꼭 있어야 하는 열을 골라 주세요: ${missing.join(', ')}` }
  const picked = Object.values(map).filter((i) => i >= 0)
  if (new Set(picked).size !== picked.length) return { lines: [], errorLines: 0, noteLines: 0, problem: '같은 열을 두 칸에 골랐어요. 열 맞추기를 확인해 주세요.' }
  if (picked.some((i) => isBlockedColumn(rows[headerRow]?.[i] ?? ''))) return { lines: [], errorLines: 0, noteLines: 0, problem: '개인정보가 들어 있는 열은 고를 수 없어요.' }

  const seen = new Map<string, number>()
  /** 파일 안에서 같은 것이 앞에 나왔으면 그 줄 번호 */
  const repeat = (key: string, line: number) => {
    const first = seen.get(key)
    if (first === undefined) seen.set(key, line)
    return first
  }
  const lines: DataLine[] = []
  rows.forEach((cells, i) => {
    if (i <= headerRow) return
    const at = (key: string) => ((map[key] ?? -1) >= 0 ? String(cells[map[key]] ?? '').trim() : '')
    const values = fields.map((f) => at(f.key))
    if (values.every((v) => !v)) return
    const line = i + 1
    const errors: string[] = []
    const notes: string[] = []
    for (const f of fields) {
      const v = at(f.key)
      if (f.required && !v) errors.push(`${f.label} 칸이 비어 있어요`)
      const info = patientInfoIn(v)
      if (info) errors.push(`${f.label}에 ${info} 모양의 글자가 있어요`)
    }
    const row: ImportRow = { line, ...employeeRow({ at, errors, notes, ctx, line, repeat }) }
    if (ctx.baseDate && usesBaseDate(target)) row.base_date = ctx.baseDate
    lines.push({ line, cells: values, errors, notes, row })
  })
  const problem = lines.length === 0 ? '넣을 줄이 없어요.' : lines.length > IMPORT_MAX_ROWS ? `한 번에 ${IMPORT_MAX_ROWS.toLocaleString('ko-KR')}줄까지 넣을 수 있어요. 파일을 나눠 주세요.` : null
  return { lines, errorLines: lines.filter((l) => l.errors.length).length, noteLines: lines.filter((l) => l.notes.length).length, problem }
}

interface RowInput {
  at: (key: string) => string
  errors: string[]
  notes: string[]
  ctx: ImportContext
  line: number
  repeat: (key: string, line: number) => number | undefined
}

/** 숫자 칸 하나. 0 이상이고 소수 자리와 위쪽 끝을 지켜야 한다 */
function amount({ at, errors }: RowInput, key: string, label: string, places: number, max: number): number | null {
  const n = parseAmount(at(key))
  if (n === null) return null
  if (n === undefined || n < 0 || n > max || decimals(n) > places) {
    errors.push(`${label} 값을 확인해 주세요`)
    return null
  }
  return n
}

function employeeRow(x: RowInput): ImportRow {
  const { at, errors, notes, ctx, line, repeat } = x
  const name = at('name')
  const empNo = at('emp_no')
  const hire = parseDate(at('hire_date'))
  if (at('hire_date') && (!hire || hire < '1950-01-01')) errors.push('입사일을 읽을 수 없어요')
  if (empNo) {
    if (ctx.employees.some((e) => (e.emp_no ?? '').trim() === empNo)) errors.push('같은 사번의 직원이 이미 있어요')
    const first = repeat(`no|${empNo}`, line)
    if (first !== undefined) errors.push(`사번이 ${first}번째 줄과 같아요`)
  } else notes.push('사번이 없으면 출퇴근 단말기를 쓸 수 없어요')
  if (name && hire) {
    if (ctx.employees.some((e) => e.name.trim() === name && e.hire_date === hire)) errors.push('이름과 입사일이 같은 직원이 이미 있어요')
    const first = repeat(`who|${name}|${hire}`, line)
    if (first !== undefined) errors.push(`이름과 입사일이 ${first}번째 줄과 같아요`)
  }
  if (at('dept') && !ctx.departments.includes(at('dept'))) errors.push('병원 설정에 없는 부서예요')
  if (at('job') && !ctx.jobs.includes(at('job'))) errors.push('병원 설정에 없는 직종이에요')
  const days = parseWorkDays(at('work_days'))
  if (!days) errors.push('근무 요일을 읽을 수 없어요')
  const start = at('work_start') ? parseTime(at('work_start')) : null
  const end = at('work_end') ? parseTime(at('work_end')) : null
  if (at('work_start') && !start) errors.push('출근 시각을 읽을 수 없어요')
  if (at('work_end') && !end) errors.push('퇴근 시각을 읽을 수 없어요')
  if (start && end && end <= start) errors.push('퇴근 시각은 출근 시각보다 늦어야 해요')
  const brk = amount(x, 'break_min', '휴게 시간', 0, 600)
  const used = amount(x, 'used_leave', '이미 쓴 연차', 2, 60)
  if (used !== null && used * 4 !== Math.trunc(used * 4)) errors.push('이미 쓴 연차는 0.25일 단위로 적어 주세요')
  if (used && hire && hire > (ctx.baseDate ?? ctx.today)) errors.push(ctx.baseDate && hire <= ctx.today ? '입사일이 기준 날짜보다 늦은데 쓴 연차가 적혀 있어요' : '입사 전인 직원에게 쓴 연차가 적혀 있어요')
  return {
    name,
    emp_no: empNo || null,
    dept: at('dept') || null,
    position: at('position') || null,
    job: at('job') || null,
    hire_date: hire,
    work_days: days ?? [],
    work_start: start,
    work_end: end,
    break_min: brk ?? 60,
    used_leave: used,
  }
}

/** 넣을 수 있는지: 파일 전체의 문제도, 빨간 줄도 없어야 한다 */
export const canImport = (c: DataCheck | null): boolean => Boolean(c && !c.problem && c.errorLines === 0 && c.lines.length > 0)

// ---------- 양식 ----------

/** 내려받는 양식. 첫 시트는 열 이름만 있고(여기에 적어서 올린다), 둘째 시트가 적는 법이다. 가져올 때는 첫 시트만 읽는다. */
export function templateSheets(target: ImportTarget): { name: string; header: string[]; rows: string[][] }[] {
  const fields = IMPORT_FIELDS[target]
  return [
    { name: target, header: fields.map((f) => f.label), rows: [] },
    { name: '적는 법', header: ['열 이름', '꼭 적기', '적는 법'], rows: fields.map((f) => [f.label, f.required ? '예' : '', f.help]) },
  ]
}

// 앞뒤가 숫자가 아닌 자리에서만 찾는다(긴 숫자 줄의 한가운데를 전화번호로 보지 않는다). 완성본 src/domain/sales.ts와 같다.
const PHONE = /(^|[^0-9])01[016789][-. ]?[0-9]{3,4}[-. ]?[0-9]{4}([^0-9]|$)/
const RRN = /(^|[^0-9])[0-9]{6}[- ]?[1-8][0-9]{6}([^0-9]|$)/

/** 글에 휴대전화 번호나 주민등록번호 모양이 있는지 */
export function patientInfoIn(text: string | null | undefined): '전화번호' | '주민등록번호' | null {
  if (!text) return null
  if (RRN.test(text)) return '주민등록번호'
  if (PHONE.test(text)) return '전화번호'
  return null
}

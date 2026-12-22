// 지문기에서 내려받은 출퇴근 파일을 읽어 '직원·날짜마다 출근과 퇴근'으로 묶는다.
// 파일은 브라우저에서만 읽는다. 여기서는 이미 글자 표(줄과 칸)로 바뀐 것을 받는다.
import { pad } from './dates'

/** 어느 열이 무엇인지. time이 null이면 날짜 열 한 칸에 날짜와 시각이 함께 있다. */
export interface ImportMapping {
  empNo: number
  date: number
  time: number | null
}

export interface ImportEmployee {
  id: string
  emp_no: string | null
  name: string
}

export type ImportError = '없는 사번' | '읽을 수 없는 날짜' | '읽을 수 없는 시각' | '같은 기록이 반복된 줄'

export interface ImportLine {
  /** 파일에서 몇 번째 줄인지(1부터) */
  line: number
  empNo: string
  name: string
  date: string
  time: string
  error: ImportError | null
}

export interface ImportDay {
  employee_id: string
  emp_no: string
  name: string
  work_date: string
  clock_in: string
  /** 그날 기록이 하나뿐이면 퇴근은 없다 */
  clock_out: string | null
  /** 그날 읽은 기록 수 */
  count: number
}

/** 날짜 읽기: 2026-10-01, 2026.10.1, 2026/10/01, 20261001, '2026-10-01 08:52'의 앞부분 */
export function parseDate(raw: string): string | null {
  const t = raw.trim()
  let m = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})/.exec(t)
  if (!m) m = /^(\d{4})(\d{2})(\d{2})(?!\d)/.exec(t)
  if (!m) return null
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])]
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null
  const iso = `${y}-${pad(mo)}-${pad(d)}`
  const check = new Date(Date.UTC(y, mo - 1, d))
  return check.getUTCMonth() === mo - 1 && check.getUTCDate() === d ? iso : null
}

/** 시각 읽기: 08:52, 8:52:10, '오후 6:41', '2026-10-01 18:41:00'의 뒷부분. 돌려주는 모양은 HH:MM */
export function parseTime(raw: string): string | null {
  const t = raw.trim()
  const m = /(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM|am|pm)?\s*$/.exec(t)
  if (!m) return null
  let h = Number(m[1])
  const min = Number(m[2])
  const pm = /오후|PM|pm/.test(t)
  const am = /오전|AM|am/.test(t)
  if (pm && h < 12) h += 12
  if (am && h === 12) h = 0
  if (h > 23 || min > 59) return null
  return `${pad(h)}:${pad(min)}`
}

const HEADER_HINTS: Record<keyof ImportMapping, RegExp> = {
  empNo: /사번|사원\s*번호|직원\s*번호|지문기\s*번호|ID|번호/i,
  date: /일자|날짜|일시|date/i,
  time: /시각|시간|time/i,
}

/** 첫 줄의 열 이름으로 열 맞춤을 짐작한다. 못 찾은 칸은 -1(시각은 null). */
export function guessMapping(header: string[]): ImportMapping {
  const find = (re: RegExp, skip: number[] = []) => header.findIndex((h, i) => !skip.includes(i) && re.test(h.trim()))
  const date = find(HEADER_HINTS.date)
  const time = find(HEADER_HINTS.time, [date])
  const empNo = find(HEADER_HINTS.empNo, [date, time])
  return { empNo, date, time: time >= 0 ? time : null }
}

/** 첫 줄이 열 이름인지: 날짜 칸을 날짜로 읽을 수 없으면 열 이름으로 본다 */
export function looksLikeHeader(first: string[] | undefined, mapping: ImportMapping): boolean {
  if (!first) return false
  return parseDate(first[mapping.date] ?? '') === null
}

export interface ImportResult {
  lines: ImportLine[]
  days: ImportDay[]
  /** 반영할 수 있는 줄 수 */
  okLines: number
  /** 빨갛게 표시하고 건너뛰는 줄 수 */
  errorLines: number
}

/**
 * 파일의 줄을 읽어 직원·날짜마다 묶는다.
 * - 하루의 첫 기록이 출근, 마지막 기록이 퇴근이다.
 * - 없는 사번, 읽을 수 없는 날짜·시각, 같은 기록이 반복된 줄은 오류로 표시하고 건너뛴다.
 * - 빈 줄은 세지 않는다.
 */
export function buildImport(rows: string[][], mapping: ImportMapping, employees: ImportEmployee[], opts: { hasHeader: boolean }): ImportResult {
  const byNo = new Map<string, ImportEmployee>()
  for (const e of employees) if (e.emp_no) byNo.set(e.emp_no.trim(), e)

  const lines: ImportLine[] = []
  const seen = new Set<string>()
  const groups = new Map<string, { emp: ImportEmployee; date: string; times: string[] }>()

  rows.forEach((cells, i) => {
    if (opts.hasHeader && i === 0) return
    if (cells.every((c) => !String(c ?? '').trim())) return
    const empNo = String(cells[mapping.empNo] ?? '').trim()
    const dateRaw = String(cells[mapping.date] ?? '')
    const timeRaw = mapping.time === null ? dateRaw : String(cells[mapping.time] ?? '')
    const emp = byNo.get(empNo)
    const date = parseDate(dateRaw)
    const time = parseTime(timeRaw)
    const line: ImportLine = { line: i + 1, empNo, name: emp?.name ?? '', date: date ?? dateRaw.trim(), time: time ?? timeRaw.trim(), error: null }

    if (!emp) line.error = '없는 사번'
    else if (!date) line.error = '읽을 수 없는 날짜'
    else if (!time) line.error = '읽을 수 없는 시각'
    else {
      const key = `${emp.id}|${date}|${time}`
      if (seen.has(key)) line.error = '같은 기록이 반복된 줄'
      else {
        seen.add(key)
        const g = groups.get(`${emp.id}|${date}`) ?? { emp, date, times: [] }
        g.times.push(time)
        groups.set(`${emp.id}|${date}`, g)
      }
    }
    lines.push(line)
  })

  const days: ImportDay[] = [...groups.values()]
    .map((g) => {
      const times = [...g.times].sort()
      return {
        employee_id: g.emp.id,
        emp_no: g.emp.emp_no ?? '',
        name: g.emp.name,
        work_date: g.date,
        clock_in: times[0],
        clock_out: times.length > 1 ? times[times.length - 1] : null,
        count: times.length,
      }
    })
    .sort((a, b) => a.work_date.localeCompare(b.work_date) || a.emp_no.localeCompare(b.emp_no))

  const errorLines = lines.filter((l) => l.error).length
  return { lines, days, okLines: lines.length - errorLines, errorLines }
}

/** 쉼표나 탭으로 나뉜 글(CSV)을 줄과 칸으로 나눈다. 따옴표로 감싼 칸 안의 쉼표와 줄바꿈을 지킨다. */
export function parseDelimited(text: string): string[][] {
  const src = text.replace(/^﻿/, '')
  const firstLine = src.slice(0, src.search(/\r?\n|$/))
  const sep = firstLine.includes('\t') ? '\t' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < src.length; i++) {
    const ch = src[i]
    if (quoted) {
      if (ch === '"') {
        if (src[i + 1] === '"') {
          cell += '"'
          i++
        } else quoted = false
      } else cell += ch
    } else if (ch === '"') quoted = true
    else if (ch === sep) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && src[i + 1] === '\n') i++
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else cell += ch
  }
  if (cell !== '' || row.length) {
    row.push(cell)
    rows.push(row)
  }
  return rows.map((r) => r.map((c) => c.trim()))
}

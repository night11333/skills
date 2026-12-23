// 진료 목록으로 빼기의 정답표: 실습 파일 12h-visits.xlsx(진료일, 시각, 차트번호, 이름, 진료 항목)를 옮긴 표로 센다.
// 차트번호와 이름은 가짜 값이고, 계산 결과에 나오지 않아야 한다.
import { describe, expect, it } from 'vitest'
import { countVisits, findVisitColumns, pickVisits, usageMemo, usagePlan, visitDates } from './usageImport'

const DAYS: [string, string, string][] = [
  ['2026-12-14', '10:20', '필러 팔자'],
  ['2026-12-14', '11:40', '보톡스 사각턱'],
  ['2026-12-14', '14:10', '수분 관리'],
  ['2026-12-14', '18:50', '레이저 토닝'],
  ['2026-12-15', '10:30', '보톡스 사각턱'],
  ['2026-12-15', '12:40', '수분 관리'],
  ['2026-12-15', '15:10', '레이저 토닝'],
  ['2026-12-15', '19:20', '필러 팔자'],
  ['2026-12-16', '11:00', '울쎄라'],
  ['2026-12-16', '13:00', '보톡스 사각턱'],
  ['2026-12-16', '18:40', '수분 관리'],
  ['2026-12-17', '10:20', '레이저 토닝'],
  ['2026-12-17', '12:30', '보톡스 사각턱'],
  ['2026-12-17', '19:00', '상담'],
  ['2026-12-18', '10:10', '보톡스 사각턱'],
  ['2026-12-18', '10:50', '수분 관리'],
  ['2026-12-18', '11:30', '상담'],
  ['2026-12-18', '12:20', '레이저 토닝'],
  ['2026-12-18', '12:50', '보톡스사각턱'],
  ['2026-12-18', '13:30', '수분 관리'],
  ['2026-12-18', '14:40', '필러 팔자'],
  ['2026-12-18', '15:20', '울쎄라'],
  ['2026-12-18', '16:00', '수분 관리'],
  ['2026-12-18', '17:10', '상담'],
  ['2026-12-18', '18:30', '보톡스 사각턱'],
  ['2026-12-18', '19:10', '레이저 토닝'],
  ['2026-12-18', '19:40', '수분 관리'],
]
const VISITS: string[][] = [['진료일', '시각', '차트번호', '이름', '진료 항목'], ...DAYS.map(([d, t, item], i) => [d, t, `C-${String(9000 + i)}`, '가*명', item])]

const ITEMS = [
  { id: 'bt', name: '보툴리눔 톡신 100U', unit: '병', qty: 4 },
  { id: 'ha', name: '히알루론산 필러 1mL', unit: '개', qty: 8 },
  { id: 'sy', name: '주사기 1mL', unit: '개', qty: 50 },
  { id: 'nd', name: '주사바늘 30G', unit: '개', qty: 140 },
  { id: 'gz', name: '멸균 거즈', unit: '팩', qty: 32 },
  { id: 'mk', name: '마스크팩', unit: '장', qty: 25 },
]
const TREATMENTS = [
  { name: '보톡스 사각턱', active: true, lines: [{ item_id: 'bt', qty: 1 }, { item_id: 'sy', qty: 1 }, { item_id: 'nd', qty: 2 }] },
  { name: '필러 팔자', active: true, lines: [{ item_id: 'ha', qty: 2 }, { item_id: 'nd', qty: 2 }, { item_id: 'gz', qty: 1 }] },
  { name: '수분 관리', active: true, lines: [{ item_id: 'mk', qty: 1 }, { item_id: 'gz', qty: 1 }] },
  { name: '레이저 토닝', active: true, lines: [{ item_id: 'mk', qty: 1 }] },
]

const read = (rows: string[][]) => {
  const cols = findVisitColumns(rows)!
  return pickVisits(rows, cols).visits
}

describe('진료 목록 읽기', () => {
  it('열 이름으로 진료일과 진료 항목 열만 찾고, 다른 열의 값은 남기지 않는다', () => {
    expect(findVisitColumns(VISITS)).toEqual({ headerRow: 0, date: 0, item: 4 })
    const visits = read(VISITS)
    expect(visits).toHaveLength(27)
    expect(Object.keys(visits[0]).sort()).toEqual(['date', 'item'])
    expect(JSON.stringify(visits)).not.toMatch(/C-9|가\*명/)
  })

  it('한 주치 파일이라 날짜를 고른다: 다섯 날', () => {
    expect(visitDates(read(VISITS))).toEqual(['2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17', '2026-12-18'])
  })

  it('맨 위에 제목 줄이 있거나, 날짜에 시각이 붙거나, 점으로 쓴 날짜도 읽는다', () => {
    const rows = [['12월 진료 목록'], ['내원일', '환자명', '진료내용'], ['2026.12.18', '가*명', '상담'], ['2026-12-18 10:10:00', '나*명', '보톡스 사각턱'], ['', '', '']]
    expect(findVisitColumns(rows)).toEqual({ headerRow: 1, date: 0, item: 2 })
    expect(read(rows)).toEqual([
      { date: '2026-12-18', item: '상담' },
      { date: '2026-12-18', item: '보톡스 사각턱' },
    ])
  })

  it('진료일이나 진료 항목 열이 없으면 찾지 못한다', () => {
    expect(findVisitColumns([['날짜', '이름']])).toBeNull()
  })

  it('날짜를 읽지 못한 줄은 건너뛰고 센다', () => {
    const rows = [['진료일', '진료 항목'], ['어제', '상담'], ['2026-12-18', '']]
    expect(pickVisits(rows, findVisitColumns(rows)!)).toEqual({ visits: [], skipped: 2 })
  })
})

describe('2026-12-18을 고른 정답표', () => {
  const day = '2026-12-18'
  const plan = () => usagePlan(countVisits(read(VISITS), day), TREATMENTS, ITEMS)

  it('그날 13줄, 진료 항목별 건수(띄어쓰기 무시)', () => {
    const counts = countVisits(read(VISITS), day)
    expect(counts.reduce((s, c) => s + c.count, 0)).toBe(13)
    expect(Object.fromEntries(counts.map((c) => [c.name, c.count]))).toEqual({ '수분 관리': 4, '보톡스 사각턱': 3, '레이저 토닝': 2, 상담: 2, '필러 팔자': 1, 울쎄라: 1 })
  })

  it('재료표에 있는 진료와 없는 진료', () => {
    const p = plan()
    expect(Object.fromEntries(p.matched.map((m) => [m.name, m.count]))).toEqual({ '보톡스 사각턱': 3, '필러 팔자': 1, '수분 관리': 4, '레이저 토닝': 2 })
    expect(Object.fromEntries(p.unknown.map((m) => [m.name, m.count]))).toEqual({ 상담: 2, 울쎄라: 1 })
  })

  it('품목마다 지금 수량, 뺄 수량, 뺀 뒤 수량', () => {
    expect(Object.fromEntries(plan().lines.map((l) => [l.name, [l.now, l.minus, l.after]]))).toEqual({
      '보툴리눔 톡신 100U': [4, 3, 1],
      '주사기 1mL': [50, 3, 47],
      '주사바늘 30G': [140, 8, 132],
      '히알루론산 필러 1mL': [8, 2, 6],
      '멸균 거즈': [32, 5, 27],
      마스크팩: [25, 6, 19],
    })
  })

  it('쓰지 않는 시술은 재료표에 없는 진료로 본다. 뺀 뒤가 0보다 작아도 계산은 그대로 한다', () => {
    const p = usagePlan(countVisits(read(VISITS), day), TREATMENTS.map((t) => (t.name === '레이저 토닝' ? { ...t, active: false } : t)), ITEMS.map((i) => (i.id === 'bt' ? { ...i, qty: 1 } : i)))
    expect(p.unknown.map((u) => u.name)).toContain('레이저 토닝')
    expect(p.lines.find((l) => l.item_id === 'bt')!.after).toBe(-2)
    expect(p.lines.find((l) => l.item_id === 'mk')!.minus).toBe(4)
  })

  it('메모', () => {
    expect(usageMemo(day)).toBe('진료 목록 (2026-12-18)')
  })
})

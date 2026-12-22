// 견본 후기 정답표(후기관리 스킬). 수업의 견본 파일(src/domain/review-sample.csv)을 넣고 뽑은 값이 정답표와 같은지 본다.
// 뽑기 규칙(src/domain/reviewExtract.ts)이나 분류 낱말을 고친 뒤에 다시 돌린다: npm test
// 우리 병원 시술을 시술 목록에 더해도 이 테스트는 그대로 통과해야 한다(아래 '시술을 더해도' 테스트).
import { describe, expect, it } from 'vitest'
import sample from './review-sample.csv?raw'
import { parseDelimited } from './attendanceImport'
import { addDays } from './dates'
import { DEFAULT_TREATMENTS, extractReview, summarizeExtracts, whyLine, type TreatmentRule } from './reviewExtract'
import { parseReviewTable, reviewNeedsCheck, reviewStats } from './reviews'

const table = parseDelimited(sample)
// 견본 파일의 가장 늦은 작성일을 '오늘'로 본다(2027-01-17, 일요일)
const TODAY = '2027-01-17'
const imp = parseReviewTable(table, { platform: null, today: TODAY })
const asInput = (r: (typeof imp.rows)[number]) => ({ ...r, class_by: '규칙' })
const extractAll = (list: readonly TreatmentRule[] = DEFAULT_TREATMENTS) => imp.rows.map((r) => ({ input: asInput(r), x: extractReview(asInput(r), list) }))

describe('견본 후기 넣기', () => {
  it('10줄 가운데 9건을 넣고, 같은 후기 1줄을 건너뛰고, 문제 줄은 없다', () => {
    expect(table.length - 1).toBe(10)
    expect([imp.rows.length, imp.duplicates, imp.problems]).toEqual([9, 1, []])
  })
  it('8번째 후기의 전화번호를 가린다', () => {
    expect(imp.rows[7].content).toContain('궁금한 건 [전화번호]로 물어봤어요')
    expect(JSON.stringify(imp.rows)).not.toContain('010-0000-0001')
  })
  it('확인할 후기는 별점 2점과 1점, 두 건이다. 평균 별점은 3.4', () => {
    expect(imp.rows.filter((r) => reviewNeedsCheck({ ...r, checked_at: null })).map((r) => r.rating)).toEqual([2, 1])
    expect(reviewStats(imp.rows.map((r) => ({ ...r, checked_at: null }))).averageRating).toBe(3.4)
  })
  it('확인할 후기 별점 기준을 2점 이하로 낮춰도 두 건, 0(별점은 안 봄)이면 불만 두 건만', () => {
    expect(imp.rows.filter((r) => reviewNeedsCheck({ ...r, checked_at: null }, 2))).toHaveLength(2)
    expect(imp.rows.filter((r) => reviewNeedsCheck({ ...r, checked_at: null }, 0)).map((r) => r.sentiment)).toEqual(['불만', '불만'])
  })
  it('수업 날이 마지막 작성일보다 이틀 앞이면 그 뒤의 후기 4줄은 넣지 않는다', () => {
    const early = parseReviewTable(table, { platform: null, today: addDays(TODAY, -2) })
    expect(early.problems.map((p) => p.why)).toEqual(Array(4).fill('작성일이 오늘보다 뒤예요.'))
  })
  it("병원 설정의 '쓰는 플랫폼'에 바비톡이 없으면 바비톡 후기 4줄은 넣지 않는다", () => {
    const only = parseReviewTable(table, { platform: null, today: TODAY, platforms: ['강남언니'] })
    expect(only.rows).toHaveLength(5)
    expect(only.problems.map((p) => p.why)).toEqual(Array(4).fill("바비톡은(는) 병원 설정의 '쓰는 플랫폼'에 없어요."))
  })
})

describe('뽑은 값(정답표)', () => {
  it('줄마다 시술, 만족, 받은 날, 시간대', () => {
    const got = extractAll().map(({ x }) => [x.treatment ?? '모름', x.satisfaction, x.received ?? '모름', (x.band ?? '모름') + (x.saturday ? ', 토요일' : '')])
    expect(got).toEqual([
      ['보톡스 사각턱', '만족', '모름', '오전'],
      ['수분 관리', '만족', '2027-01-13', '저녁'],
      ['레이저 토닝', '불만', '모름', '점심'],
      ['울쎄라', '보통', '2027-01-15', '모름'],
      ['필러 팔자', '만족', '모름', '오전, 토요일'],
      ['상담', '만족', '모름', '모름'],
      ['모름', '불만', '모름', '모름'],
      ['보톡스 사각턱', '만족', '2027-01-14', '점심'],
      ['레이저 토닝', '만족', '2027-01-15', '저녁'],
    ])
  })
  it('근거: 어느 칸이나 어느 낱말로 정했는지', () => {
    const why = extractAll().map(({ x }) => whyLine(x))
    expect(why).toEqual([
      "시술 칸, '오전'",
      "시술 칸, 시술일 칸, '퇴근'",
      "시술 칸, '점심'",
      '시술 칸, 시술일 칸',
      "시술 칸, '오전', '토요일'",
      "본문 '상담'",
      '없음',
      "시술 칸, 시술일 칸, '점심'",
      "시술 칸, '어제', '저녁'",
    ])
    const x = extractAll().map(({ x }) => x.why.satisfaction)
    expect(x[0]).toBe('별점 5점')
    expect(x[1]).toBe("좋은 말 '좋아요', 나쁜 말 없음")
    expect(x[3]).toBe('좋은 말 없음, 나쁜 말 없음')
  })
})

describe('뽑은 값 모아 보기(정답표)', () => {
  const s = summarizeExtracts(extractAll())
  it('만족 6, 보통 1, 불만 2(만족 비율 67%)', () => {
    expect(s.bySatisfaction).toEqual({ 만족: 6, 보통: 1, 불만: 2, 문의: 0 })
    expect(Math.round((s.satisfiedRate ?? 0) * 100)).toBe(67)
    expect(s.averageRating).toBe(3.4)
  })
  it('시술별 후기 수와 만족·보통·불만', () => {
    expect(s.byTreatment.map((r) => [r.treatment ?? '모름', r.count, r.만족, r.보통, r.불만])).toEqual([
      ['보톡스 사각턱', 2, 2, 0, 0],
      ['필러 팔자', 1, 1, 0, 0],
      ['수분 관리', 1, 1, 0, 0],
      ['레이저 토닝', 2, 1, 0, 1],
      ['울쎄라', 1, 0, 1, 0],
      ['상담', 1, 1, 0, 0],
      ['모름', 1, 0, 0, 1],
    ])
    expect(s.byTreatment.find((r) => r.treatment === '레이저 토닝')?.averageRating).toBe(3)
  })
  it('시간대: 오전 2, 점심 2, 오후 0, 저녁 2, 모름 3, 토요일 1', () => {
    expect(s.byBand).toEqual([
      { band: '점심', count: 2 },
      { band: '오전', count: 2 },
      { band: '오후', count: 0 },
      { band: '저녁', count: 2 },
    ])
    expect(s.unknownBand).toBe(3)
    expect(s.saturday).toBe(1)
  })
  it('받은 날: 01-13 1건, 01-14 1건, 01-15 2건(수, 목, 금)', () => {
    expect(s.byDay).toEqual([
      { date: '2027-01-13', count: 1 },
      { date: '2027-01-14', count: 1 },
      { date: '2027-01-15', count: 2 },
    ])
    expect(s.byWeekday.filter((d) => d.count > 0)).toEqual([
      { day: '수', count: 1 },
      { day: '목', count: 1 },
      { day: '금', count: 2 },
    ])
  })
  it('견본에는 시술 목록에 없는 시술 칸 값이 없다', () => {
    expect(s.unknownTreatments).toEqual([])
  })
})

describe('우리 병원에 맞게 고쳐도', () => {
  it('시술을 더하면 견본의 시술 모름 한 줄(리쥬란 맞으러 갔다는 후기)만 바뀌고 나머지는 그대로다', () => {
    const more = [...DEFAULT_TREATMENTS, { name: '리쥬란', aliases: ['스킨부스터', '연어 주사'] }, { name: '써마지', aliases: ['고주파'] }]
    const a = extractAll().map(({ x }) => [x.treatment, x.received, x.band])
    const b = extractAll(more).map(({ x }) => [x.treatment, x.received, x.band])
    const i = a.findIndex((r) => r[0] === null)
    expect(a.filter((r) => r[0] === null)).toHaveLength(1)
    expect(b[i][0]).toBe('리쥬란')
    expect(b.filter((_, k) => k !== i)).toEqual(a.filter((_, k) => k !== i))
  })
  it('목록에 없는 시술 칸 값은 모름이 되고, 모아 보기의 후보 목록에 오른다. 목록에 더하면 그 시술로 센다', () => {
    const r = { treatment: '리쥬란', treated_on: null, written_on: TODAY, content: '연어 주사 맞았어요. 좋아요.', rating: 5, sentiment: '칭찬' as const }
    const before = extractReview(r)
    expect(before.treatment).toBeNull()
    expect(before.why.note).toBe("시술 칸 '리쥬란'은(는) 시술 목록에 없어요")
    expect(summarizeExtracts([{ input: r, x: before }]).unknownTreatments).toEqual([{ name: '리쥬란', count: 1 }])
    const list = [...DEFAULT_TREATMENTS, { name: '리쥬란', aliases: ['연어 주사'] }]
    expect(extractReview(r, list).treatment).toBe('리쥬란')
    expect(extractReview({ ...r, treatment: null }, list).why.treatment).toBe("본문 '연어 주사'")
  })
  it("받은 날: '그저께', '3일 전', '오늘'", () => {
    const base = { treatment: null, written_on: '2027-01-17', rating: null, sentiment: '보통' as const }
    expect(extractReview({ ...base, content: '그저께 다녀왔어요' }).received).toBe('2027-01-15')
    expect(extractReview({ ...base, content: '3일 전에 받았어요' }).received).toBe('2027-01-14')
    expect(extractReview({ ...base, content: '오늘 받고 왔어요' }).received).toBe('2027-01-17')
  })
  it('점심은 오전보다 먼저 찾는다. 주말도 토요일 표시를 붙인다', () => {
    const base = { treatment: null, written_on: TODAY, rating: null, sentiment: '보통' as const }
    expect(extractReview({ ...base, content: '오전 진료 끝나고 점심 전에 갔어요' }).band).toBe('점심')
    expect(extractReview({ ...base, content: '주말 저녁에 갔어요' })).toMatchObject({ band: '저녁', saturday: true })
  })
  it('사람이 고친 분류는 근거에 그렇게 적는다', () => {
    const x = extractReview({ treatment: null, written_on: TODAY, content: '그냥 그랬어요', rating: null, sentiment: '불만', class_by: '사람' })
    expect([x.satisfaction, x.why.satisfaction]).toEqual(['불만', '사람이 고침'])
  })
})

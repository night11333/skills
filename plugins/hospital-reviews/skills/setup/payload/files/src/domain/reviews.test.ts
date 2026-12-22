// 고객 후기(후기관리 스킬)의 정답표: 낱말 규칙 분류, 별점 읽기, 파일 읽기, 번호 가리기, 알림 기준, 모아 보기, 권한, 병원 설정.
// 견본 후기 파일의 정답표는 src/domain/reviewExtract.test.ts에 있다.
import { describe, expect, it } from 'vitest'
import samples from './review-rule-samples.json'
import {
  canUseReviews,
  classifyReview,
  parseRating,
  parseReviewTable,
  platformRows,
  reviewNeedsCheck,
  reviewStats,
  scrubReview,
  topicRows,
  type ReviewLite,
} from './reviews'
import { DEFAULT_REVIEW_SETTINGS, readReviewSettings, treatmentsFromText, treatmentsToText } from './reviewSettings'
import { DEFAULT_TREATMENTS } from './reviewExtract'

describe('낱말 규칙 분류(review-rule-samples.json의 견본 14건)', () => {
  it.each(samples.classify.map((s) => [s.content, s.rating, s.sentiment, s.topics] as const))('%s (별점 %s) → %s', (content, rating, sentiment, topics) => {
    expect(classifyReview(content, rating)).toEqual({ sentiment, topics })
  })
  it("'불친절'을 '친절'로 세지 않는다", () => {
    expect(classifyReview('불친절해서 별로였어요', null).sentiment).toBe('불만')
  })
  it("띄어 쓰거나 붙여 써도 같은 말로 본다('또 올게요', '또올게요')", () => {
    expect(classifyReview('또 올게요', null).sentiment).toBe('칭찬')
    expect(classifyReview('또올게요', null).sentiment).toBe('칭찬')
    expect(classifyReview('효과없어요', null).sentiment).toBe('불만')
  })
})

describe('별점 읽기', () => {
  it.each([
    ['★★★★☆', 4],
    ['4.5', 4.5],
    ['8/10', 4],
    ['9', 4.5],
    ['5점', 5],
    ['', null],
    ['0', null],
    ['없음', null],
  ])('%s → %s', (text, want) => expect(parseRating(text)).toBe(want))
})

describe('번호 가리기', () => {
  it('전화번호, 주민등록번호, 카드번호, 이메일', () => {
    expect(scrubReview('연락은 010-1234-5678, 02-123-4567')).toBe('연락은 [전화번호], [전화번호]')
    expect(scrubReview('900101-1234567')).toBe('[주민번호]')
    expect(scrubReview('1234-5678-1234-5678')).toBe('[카드번호]')
    expect(scrubReview('a.b@example.com로 보내요')).toBe('[이메일]로 보내요')
  })
  it('날짜와 가격은 가리지 않는다', () => {
    expect(scrubReview('2026-12-15에 99,000원')).toBe('2026-12-15에 99,000원')
  })
})

describe('파일과 붙여 넣기 읽기', () => {
  const header = ['작성일', '작성 시각', '닉네임', '별점', '시술', '후기 내용', '병원 답글', '원문 주소']
  const table = [
    header,
    ['2026-12-15', '14:30', '김**', '5', '레이저토닝', '상담이 자세하고 친절했어요.', '감사합니다', 'https://example.com/r/1'],
    ['2026-12-14', '', '박**', '2', '리프팅', '40분을 기다렸어요. 문의는 010-1234-5678', '', ''],
    ['2026-12-14', '', '박**', '2', '리프팅', '40분을 기다렸어요. 문의는 010-1234-5678', '', ''],
    ['2026-12-20', '', '이**', '4', '', '좋아요', '', ''],
    ['날짜 없음', '', '', '3', '', '그냥 그랬어요', '', ''],
    ['2026-12-13', '', '', '', '', '', '없음', ''],
    ['', '', '', '', '', '', '', ''],
  ]
  const got = parseReviewTable(table, { platform: '네이버 플레이스', today: '2026-12-16' })

  it('작성자 열은 읽지 않는다', () => {
    expect(got.dropped).toEqual(['닉네임'])
    expect(JSON.stringify(got.rows)).not.toContain('김**')
  })
  it('두 줄을 넣고, 되풀이 하나를 건너뛰고, 세 줄의 까닭을 알려 준다', () => {
    expect(got.rows).toHaveLength(2)
    expect(got.duplicates).toBe(1)
    expect(got.problems).toEqual([
      { line: 5, why: '작성일이 오늘보다 뒤예요.' },
      { line: 6, why: '작성일을 읽지 못했어요.' },
      { line: 7, why: '후기 내용이 비어 있어요.' },
    ])
  })
  it('첫 줄: 시각, 별점, 답글, 주소, 분류', () => {
    expect(got.rows[0]).toEqual({
      platform: '네이버 플레이스',
      written_on: '2026-12-15',
      written_time: '14:30',
      rating: 5,
      treatment: '레이저토닝',
      content: '상담이 자세하고 친절했어요.',
      replied: true,
      source_url: 'https://example.com/r/1',
      treated_on: null,
      sentiment: '칭찬',
      topics: ['친절', '설명·상담'],
    })
  })
  it('본문의 전화번호는 가린다', () => {
    expect(got.rows[1].content).toBe('40분을 기다렸어요. 문의는 [전화번호]')
    expect(got.rows[1].replied).toBe(false)
    expect(got.rows[1].sentiment).toBe('불만')
  })
  it('플랫폼 열이 없고 플랫폼을 고르지 않으면 넣지 않는다', () => {
    expect(parseReviewTable(table, { platform: null, today: '2026-12-16' }).problems[0].why).toContain('플랫폼')
  })
  it('플랫폼 열의 값을 목록 이름으로 맞춘다', () => {
    const t = [['플랫폼', '작성일', '후기'], ['naver', '2026-12-01', '좋아요'], ['카카오', '2026-12-01', '좋아요'], ['인스타', '2026-12-01', '좋아요']]
    const r = parseReviewTable(t, { platform: null, today: '2026-12-16' })
    expect(r.rows.map((x) => x.platform)).toEqual(['네이버 플레이스', '카카오맵'])
    expect(r.problems).toEqual([{ line: 4, why: "'인스타'은(는) 플랫폼 목록에 없어요." }])
  })
  it('시술일은 작성일과 그 앞 2년 사이여야 한다', () => {
    const t = [['플랫폼', '작성일', '시술일', '후기 내용'], ['바비톡', '2026-12-01', '2026-12-05', '좋아요'], ['바비톡', '2026-12-01', '2026-11-20', '좋아요']]
    const r = parseReviewTable(t, { platform: null, today: '2026-12-16' })
    expect(r.problems).toEqual([{ line: 2, why: '시술일은 작성일과 그 앞 2년 사이여야 해요.' }])
    expect(r.rows[0].treated_on).toBe('2026-11-20')
  })
  it('한 번에 500건까지', () => {
    const big = [['플랫폼', '작성일', '후기'], ...Array.from({ length: 501 }, (_, i) => ['강남언니', '2026-12-01', `좋아요 ${i}`])]
    expect(parseReviewTable(big, { platform: null, today: '2026-12-16' }).problems[0].why).toContain('500건')
  })
})

describe('알림 기준과 모아 보기', () => {
  const list: ReviewLite[] = [
    { platform: '네이버 플레이스', written_on: '2026-12-01', rating: 5, sentiment: '칭찬', topics: ['친절', '시설'], checked_at: null },
    { platform: '네이버 플레이스', written_on: '2026-12-02', rating: 2, sentiment: '불만', topics: ['대기 시간', '친절'], checked_at: null },
    { platform: '카카오맵', written_on: '2026-12-03', rating: 3, sentiment: '보통', topics: ['가격'], checked_at: null },
    { platform: '카카오맵', written_on: '2026-12-04', rating: null, sentiment: '불만', topics: ['대기 시간'], checked_at: '2026-12-05T01:00:00Z' },
    { platform: '구글 지도', written_on: '2026-12-05', rating: null, sentiment: '문의·요청', topics: ['예약'], checked_at: null },
  ]
  it('별점 3점 이하이거나 불만이면서 확인하지 않은 후기가 알림에 오른다', () => {
    expect(list.map((r) => reviewNeedsCheck(r))).toEqual([false, true, true, false, false])
  })
  it('기준을 2점 이하로 바꾸면 3점 후기는 오르지 않는다', () => {
    expect(list.map((r) => reviewNeedsCheck(r, 2))).toEqual([false, true, false, false, false])
  })
  it('모아 보기: 평균 별점은 별점이 있는 세 건으로 셈한다((5+2+3)/3 = 3.33)', () => {
    expect(reviewStats(list)).toEqual({ count: 5, averageRating: 3.33, praise: 1, complaint: 2, ask: 1, needsCheck: 2 })
  })
  it('주제별: 불만이 많은 주제부터', () => {
    expect(topicRows(list)).toEqual([
      { topic: '대기 시간', praise: 0, complaint: 2, total: 2 },
      { topic: '친절', praise: 1, complaint: 1, total: 2 },
      { topic: '가격', praise: 0, complaint: 0, total: 1 },
      { topic: '시설', praise: 1, complaint: 0, total: 1 },
      { topic: '예약', praise: 0, complaint: 0, total: 1 },
    ])
  })
  it('플랫폼별', () => {
    expect(platformRows(list).map((r) => [r.platform, r.count, r.needsCheck])).toEqual([
      ['네이버 플레이스', 2, 1],
      ['카카오맵', 2, 1],
      ['구글 지도', 1, 0],
    ])
  })
})

describe('누가 쓰는지(DB의 can_mkt와 같다)', () => {
  it.each([
    ['owner', [], true],
    ['admin', [], true],
    ['manager', [], true],
    ['staff', [], false],
    ['staff', ['marketing'], true],
    ['staff', ['sales'], false],
    ['kiosk', ['marketing'], false],
  ] as const)('%s %j → %s', (role, perms, want) => expect(canUseReviews(role, perms)).toBe(want))
})

describe('병원 설정의 고객 후기 칸', () => {
  it('비어 있으면 처음 값: 플랫폼 7곳, 3점 이하, 견본 시술 6개', () => {
    expect(readReviewSettings({})).toEqual(DEFAULT_REVIEW_SETTINGS)
    expect(DEFAULT_REVIEW_SETTINGS.platforms).toHaveLength(7)
    expect(DEFAULT_REVIEW_SETTINGS.alert_rating).toBe(3)
    expect(DEFAULT_REVIEW_SETTINGS.treatments.map((t) => t.name)).toEqual(['보톡스 사각턱', '필러 팔자', '수분 관리', '레이저 토닝', '울쎄라', '상담'])
  })
  it('저장된 값을 읽고, 목록에 없는 플랫폼과 틀린 기준은 버린다', () => {
    const s = readReviewSettings({ reviews: { platforms: ['강남언니', '인스타'], alert_rating: 9, treatments: [{ name: ' 리쥬란 ', aliases: ['연어 주사', '연'] }] } })
    expect(s).toEqual({ platforms: ['강남언니'], alert_rating: 3, treatments: [{ name: '리쥬란', aliases: ['연어 주사'] }] })
  })
  it('시술 목록을 글로 바꾸고 다시 읽는다', () => {
    const text = treatmentsToText(DEFAULT_TREATMENTS)
    expect(text.split('\n')[0]).toBe('보톡스 사각턱: 보톡스, 사각턱, 톡신, 보툴리눔')
    expect(treatmentsFromText(text)).toEqual({ list: DEFAULT_TREATMENTS, problems: [] })
  })
  it('글에서 고칠 곳을 알려 준다', () => {
    const r = treatmentsFromText('리쥬란: 연어 주사, 연\n리쥬란: 스킨부스터\n써마지')
    expect(r.list).toEqual([
      { name: '리쥬란', aliases: ['연어 주사'] },
      { name: '써마지', aliases: [] },
    ])
    expect(r.problems).toEqual(["'리쥬란'의 다른 이름 '연'은(는) 2~20자로 적어 주세요.", "'리쥬란'이(가) 두 번 적혀 있어요."])
  })
})

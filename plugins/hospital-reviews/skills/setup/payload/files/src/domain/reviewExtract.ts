// 후기 뽑기 규칙(후기관리 스킬). 후기 글에서 만족, 시술, 받은 날, 시간대를 AI 없이 낱말로 뽑는다.
// 돈이 들지 않고, 후기 글이 바깥으로 나가지 않고, 같은 글이면 언제나 같은 답이 나온다. 규칙에 없는 말투는 놓치므로 뽑은 값은 '추정'이다.
// 정답표: src/domain/reviewExtract.test.ts(견본 후기 정답표). 규칙을 고친 뒤에도 그대로 통과해야 한다.
//
// 우리 병원에 맞게 고치는 곳
//   1. 시술 목록과 다른 이름: [설정 > 병원 설정 > 고객 후기]의 '시술 목록'에 적는다(DB의 병원 설정에 저장된다).
//      아래 DEFAULT_TREATMENTS는 처음 값이자 견본 후기 정답표의 기준이다. 병원 설정에 시술 목록이 있으면 그 목록을 쓴다.
//   2. 만족을 정하는 말: GOOD_WORDS(좋은 말), BAD_WORDS(나쁜 말), ASK_WORDS(묻거나 바라는 말)
//   3. 받은 날을 정하는 말: DAY_WORDS, N_DAYS_AGO
//   4. 시간대를 정하는 말: TIME_BANDS(위에 있는 시간대부터 찾는다), SATURDAY_WORDS
// 낱말 목록의 띄어쓰기 한 칸은 '띄어 써도 되고 붙여 써도 된다'는 뜻이다(예: '또 올'은 '또 올게요'와 '또올게요'를 모두 찾는다).
// 낱말은 글 안에 들어 있기만 해도 걸린다. 짧은 낱말은 다른 말 안에서도 걸리니(예: '아파'는 '아파트'에도 있다) 조금 더 긴 말로 적는다.
import type { ReviewSentiment, ReviewTopic } from './reviews'
import { addDays } from './dates'

// ---------- 낱말 목록을 찾는 식으로 바꾸기 ----------

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** 낱말 목록 → 그 가운데 하나를 찾는 식. 띄어쓰기 한 칸은 '있어도 되고 없어도 된다'. */
export function wordsRe(words: readonly string[], flags = ''): RegExp {
  const parts = words
    .map((w) => w.trim())
    .filter(Boolean)
    .map((w) => escapeRe(w).replace(/ +/g, '\\s?'))
  // 아무 낱말도 없으면 아무것도 찾지 않는 식을 돌려준다.
  return new RegExp(parts.length ? parts.join('|') : '(?!)', flags)
}

// ---------- 만족(낱말 규칙 분류) ----------

/** 나쁜 말. 좋은 말보다 먼저 찾아 지운다('불친절'이 '친절'로 세지지 않게). */
export const BAD_WORDS = [
  '불친절', '친절하지 않', '별로', '실망', '아쉬', '불만', '최악', '다시는', '비추', '후회',
  '오래 기다', '한참 기다', '대기가 길', '너무 아팠', '너무 아프', '부작용', '환불', '강요', '비싸', '과잉',
  '불쾌', '무성의', '엉망', '효과 없', '효과가 없', '효과는 없', '효과도 없', '효과 모르', '효과가 모르', '효과는 모르', '효과도 모르',
  '그대로예요', '그대로네요', '그대로입니다', '퉁명', '지저분', '안 좋', '짜증', '화가 났', '어이없',
]
/** 좋은 말 */
export const GOOD_WORDS = [
  '친절', '만족', '좋았', '좋아요', '좋습니다', '좋네요', '좋아졌', '추천', '꼼꼼', '감사', '깔끔', '편안', '편하', '자세히',
  '재방문', '또 올', '또 갈', '마음에 들', '최고', '대만족', '상냥', '쾌적', '예뻐', '이뻐',
]
/** 묻거나 바라는 말. 좋은 말도 나쁜 말도 없을 때 '문의·요청'으로 나눈다. */
export const ASK_WORDS = ['?', '궁금', '문의', '알려 주', '해 주세요', '바랍니다', '부탁', '요청', '건의', '됐으면', '되었으면']

/** 주제 낱말(완성본 그대로). 한 후기에 주제가 여럿일 수 있다. */
export const TOPIC_RULES: Record<ReviewTopic, RegExp> = {
  '대기 시간': /대기|기다리|기다렸|기다림|지연|오래\s?걸/,
  친절: /친절|불친절|상냥|응대|태도|퉁명|무뚝뚝|반겨|웃으며|웃으면서/,
  가격: /가격|비싸|비쌌|저렴|비용|가성비|금액|할인/,
  '시술 결과': /효과|결과|티가|자연스|개선|좋아졌|달라졌|변화|만족스러운\s?결과/,
  시설: /시설|깔끔|청결|깨끗|인테리어|주차|쾌적|지저분|화장실|대기실/,
  '설명·상담': /설명|상담|꼼꼼|자세|안내/,
  예약: /예약|접수|전화\s?연결|연락|변경/,
  통증: /아프|아팠|아파(?!트)|통증|따갑|따가|마취/,
}
const TOPIC_ORDER = Object.keys(TOPIC_RULES) as ReviewTopic[]

/** 글에서 찾은 나쁜 말과 좋은 말. 좋은 말은 나쁜 말을 지운 뒤에 찾는다. */
export function moodWords(content: string): { bad: string[]; good: string[] } {
  const text = String(content ?? '')
  const bad = text.match(wordsRe(BAD_WORDS, 'g')) ?? []
  const good = text.replace(wordsRe(BAD_WORDS, 'g'), ' ').match(wordsRe(GOOD_WORDS, 'g')) ?? []
  return { bad, good }
}

/**
 * 후기를 칭찬·보통·불만·문의·요청 가운데 하나와 주제로 나눈다.
 * 별점이 있으면 먼저 본다: 2점 이하는 불만, 4점 이상은 칭찬(나쁜 말이 둘 넘고 좋은 말보다 많으면 보통).
 * 별점이 3점이거나 없으면 낱말로 나눈다. 좋은 말도 나쁜 말도 없고 묻거나 바라는 말이 있으면 문의·요청이다.
 * 비꼬는 말과 돌려 말한 불만은 틀리게 나눌 수 있다. 그래서 사람이 목록에서 고친다.
 */
export function classifyReview(content: string, rating: number | null): { sentiment: ReviewSentiment; topics: ReviewTopic[] } {
  const text = String(content ?? '')
  const { bad, good } = moodWords(text)
  const neg = bad.length
  const pos = good.length
  const topics = TOPIC_ORDER.filter((t) => TOPIC_RULES[t].test(text))
  let sentiment: ReviewSentiment
  if (rating !== null && rating <= 2) sentiment = '불만'
  else if (rating !== null && rating >= 4) sentiment = neg >= 2 && neg > pos ? '보통' : '칭찬'
  else if (neg > pos) sentiment = '불만'
  else if (pos > neg) sentiment = '칭찬'
  else if (neg === 0 && wordsRe(ASK_WORDS).test(text)) sentiment = '문의·요청'
  else sentiment = '보통'
  return { sentiment, topics }
}

/** 화면에 쓰는 만족 이름: 칭찬 → 만족, 문의·요청 → 문의 */
export type Satisfaction = '만족' | '보통' | '불만' | '문의'
export const SATISFACTION: Record<ReviewSentiment, Satisfaction> = { 칭찬: '만족', 보통: '보통', 불만: '불만', '문의·요청': '문의' }
export const SATISFACTIONS: Satisfaction[] = ['만족', '보통', '불만', '문의']

// ---------- 시술 ----------

export interface TreatmentRule {
  /** 시술 이름(모아 보기에 이 이름으로 센다) */
  name: string
  /** 후기에서 이 시술을 부르는 다른 이름 */
  aliases: string[]
}

/** 처음 시술 목록(견본 병원). 우리 병원 목록은 [설정 > 병원 설정 > 고객 후기]에 적는다. */
export const DEFAULT_TREATMENTS: TreatmentRule[] = [
  { name: '보톡스 사각턱', aliases: ['보톡스', '사각턱', '톡신', '보툴리눔'] },
  { name: '필러 팔자', aliases: ['필러', '팔자'] },
  { name: '수분 관리', aliases: ['수분', '물광'] },
  { name: '레이저 토닝', aliases: ['토닝'] },
  { name: '울쎄라', aliases: ['울쎄라', '리프팅'] },
  { name: '상담', aliases: ['상담'] },
]

const squash = (s: string) => String(s ?? '').replace(/\s+/g, '').toLowerCase()

/** 글에 든 시술. 목록의 위에 있는 시술부터 본다. 시술 이름이나 다른 이름 가운데 하나가 들어 있으면 그 시술이다. */
export function findTreatment(text: string, list: readonly TreatmentRule[]): { name: string; word: string } | null {
  const t = squash(text)
  if (!t) return null
  for (const rule of list) {
    for (const word of [rule.name, ...rule.aliases]) {
      const w = squash(word)
      if (w && t.includes(w)) return { name: rule.name, word: word.trim() }
    }
  }
  return null
}

// ---------- 받은 날 ----------

/** 작성일에서 며칠 앞인지 알려 주는 말. 위에 있는 말부터 찾는다. */
export const DAY_WORDS: { words: string[]; daysBefore: number }[] = [
  { words: ['오늘'], daysBefore: 0 },
  { words: ['그제', '그저께'], daysBefore: 2 },
  { words: ['어제'], daysBefore: 1 },
]
/** '3일 전', '10일전' */
export const N_DAYS_AGO = /(\d+)\s?일\s?전/

// ---------- 시간대 ----------

/** 시간대와 그 시간대를 알려 주는 말. 위에 있는 시간대부터 찾는다(점심이 오전보다 먼저). */
export const TIME_BANDS: { band: string; words: string[] }[] = [
  { band: '점심', words: ['점심'] },
  { band: '오전', words: ['아침', '오전'] },
  { band: '오후', words: ['오후'] },
  { band: '저녁', words: ['퇴근', '저녁', '야간', '밤'] },
]
/** 토요일 표시를 붙이는 말 */
export const SATURDAY_WORDS = ['토요일', '주말']

// ---------- 한 후기에서 뽑기 ----------

export interface ExtractInput {
  treatment: string | null
  treated_on?: string | null
  written_on: string
  content: string
  rating: number | null
  sentiment: ReviewSentiment
  class_by?: string
}

export interface Extracted {
  /** 시술 목록의 이름. 못 찾으면 null(모름) */
  treatment: string | null
  satisfaction: Satisfaction
  /** 받은 날(YYYY-MM-DD). 모르면 null */
  received: string | null
  /** 시간대(TIME_BANDS의 이름). 모르면 null */
  band: string | null
  saturday: boolean
  /** 값을 정한 근거. 화면에서 마우스를 올리면 보인다 */
  why: { treatment: string | null; satisfaction: string; received: string | null; band: string[]; note: string | null }
}

const quote = (s: string) => `'${s}'`

/** 만족을 정한 근거: 사람이 고쳤으면 그렇다고, 별점으로 정했으면 별점, 아니면 찾은 낱말 */
export function satisfactionWhy(r: Pick<ExtractInput, 'content' | 'rating' | 'class_by'>): string {
  if (r.class_by === '사람') return '사람이 고침'
  if (r.rating !== null && (r.rating <= 2 || r.rating >= 4)) return `별점 ${r.rating}점`
  const { bad, good } = moodWords(r.content)
  const list = (xs: string[]) => (xs.length ? [...new Set(xs)].map(quote).join(', ') : '없음')
  return `좋은 말 ${list(good)}, 나쁜 말 ${list(bad)}`
}

/**
 * 후기 한 건에서 시술, 만족, 받은 날, 시간대를 뽑는다.
 *   시술: 후기의 시술 칸을 먼저 보고, 비었거나 목록에 없으면 본문에서 찾는다.
 *   만족: 후기의 분류(낱말 규칙이나 사람이 고친 값)를 만족·보통·불만·문의로 부른다.
 *   받은 날: 시술일 칸을 먼저 보고, 없으면 본문의 '오늘', '어제', '그제', 'N일 전'으로 작성일에서 거꾸로 센다.
 *   시간대: 본문에서 TIME_BANDS의 말을 찾는다. '토요일', '주말'이 있으면 토요일 표시를 붙인다.
 */
export function extractReview(r: ExtractInput, treatments: readonly TreatmentRule[] = DEFAULT_TREATMENTS): Extracted {
  const content = String(r.content ?? '')
  const why: Extracted['why'] = { treatment: null, satisfaction: satisfactionWhy(r), received: null, band: [], note: null }

  // 시술
  let treatment: string | null = null
  const fromField = r.treatment ? findTreatment(r.treatment, treatments) : null
  if (fromField) {
    treatment = fromField.name
    why.treatment = '시술 칸'
  } else {
    const fromBody = findTreatment(content, treatments)
    if (fromBody) {
      treatment = fromBody.name
      why.treatment = `본문 ${quote(fromBody.word)}`
    }
    if (r.treatment) why.note = `시술 칸 ${quote(r.treatment)}은(는) 시술 목록에 없어요`
  }

  // 받은 날
  let received: string | null = null
  if (r.treated_on) {
    received = r.treated_on
    why.received = '시술일 칸'
  } else {
    for (const d of DAY_WORDS) {
      const m = wordsRe(d.words).exec(content)
      if (m) {
        received = addDays(r.written_on, -d.daysBefore)
        why.received = quote(m[0])
        break
      }
    }
    if (!received) {
      const m = N_DAYS_AGO.exec(content)
      if (m) {
        received = addDays(r.written_on, -Number(m[1]))
        why.received = quote(m[0])
      }
    }
  }

  // 시간대
  let band: string | null = null
  for (const b of TIME_BANDS) {
    const m = wordsRe(b.words).exec(content)
    if (m) {
      band = b.band
      why.band.push(quote(m[0]))
      break
    }
  }
  const sat = wordsRe(SATURDAY_WORDS).exec(content)
  if (sat) why.band.push(quote(sat[0]))

  return { treatment, satisfaction: SATISFACTION[r.sentiment], received, band, saturday: Boolean(sat), why }
}

/** 근거를 한 줄로: '시술 칸, 시술일 칸, '퇴근''. 근거가 하나도 없으면 '없음' */
export function whyLine(x: Extracted): string {
  const parts = [x.why.treatment, x.why.received, ...x.why.band].filter((s): s is string => Boolean(s))
  return parts.length ? parts.join(', ') : '없음'
}

// ---------- 뽑은 값 모아 보기 ----------

export interface ExtractRow {
  /** 시술 목록의 이름, 모르면 null */
  treatment: string | null
  count: number
  만족: number
  보통: number
  불만: number
  문의: number
  /** 별점이 있는 후기의 평균(소수 둘째 자리에서 반올림) */
  averageRating: number | null
}

export interface ExtractSummary {
  count: number
  bySatisfaction: Record<Satisfaction, number>
  /** 만족 비율(0~1). 후기가 없으면 null */
  satisfiedRate: number | null
  averageRating: number | null
  /** 시술별(시술 목록 차례, 모름은 맨 끝). 후기가 없는 시술은 뺀다 */
  byTreatment: ExtractRow[]
  /** 시간대별 후기 수(TIME_BANDS 차례). 모름은 unknownBand */
  byBand: { band: string; count: number }[]
  unknownBand: number
  saturday: number
  /** 받은 날을 아는 후기의 날짜별 수(날짜 차례) */
  byDay: { date: string; count: number }[]
  /** 받은 날을 아는 후기의 요일별 수(월~일) */
  byWeekday: { day: string; count: number }[]
  /** 시술 칸에 있지만 시술 목록에 없는 이름과 수(많은 것부터). 시술 목록에 더할 후보다 */
  unknownTreatments: { name: string; count: number }[]
}

const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 100) / 100 : null)
const WEEK = ['월', '화', '수', '목', '금', '토', '일']

/** 후기 여러 건의 뽑은 값을 시술별, 시간대별, 받은 날별로 센다. */
export function summarizeExtracts(list: readonly { input: ExtractInput; x: Extracted }[], treatments: readonly TreatmentRule[] = DEFAULT_TREATMENTS): ExtractSummary {
  const bySatisfaction: Record<Satisfaction, number> = { 만족: 0, 보통: 0, 불만: 0, 문의: 0 }
  for (const { x } of list) bySatisfaction[x.satisfaction] += 1

  const names = [...treatments.map((t) => t.name), null]
  const byTreatment: ExtractRow[] = names
    .map((name) => {
      const hit = list.filter(({ x }) => x.treatment === name)
      const row: ExtractRow = { treatment: name, count: hit.length, 만족: 0, 보통: 0, 불만: 0, 문의: 0, averageRating: avg(hit.map(({ input }) => input.rating).filter((v): v is number => v !== null)) }
      for (const { x } of hit) row[x.satisfaction] += 1
      return row
    })
    .filter((r) => r.count > 0)

  const days = new Map<string, number>()
  const weekdays = new Map<string, number>()
  for (const { x } of list) {
    if (!x.received) continue
    days.set(x.received, (days.get(x.received) ?? 0) + 1)
    const w = WEEK[(new Date(`${x.received}T00:00:00Z`).getUTCDay() + 6) % 7]
    weekdays.set(w, (weekdays.get(w) ?? 0) + 1)
  }

  const unknown = new Map<string, number>()
  for (const { input, x } of list) {
    const t = String(input.treatment ?? '').trim()
    if (!t || x.why.treatment === '시술 칸') continue
    unknown.set(t, (unknown.get(t) ?? 0) + 1)
  }

  return {
    count: list.length,
    bySatisfaction,
    satisfiedRate: list.length ? bySatisfaction.만족 / list.length : null,
    averageRating: avg(list.map(({ input }) => input.rating).filter((v): v is number => v !== null)),
    byTreatment,
    byBand: TIME_BANDS.map((b) => ({ band: b.band, count: list.filter(({ x }) => x.band === b.band).length })),
    unknownBand: list.filter(({ x }) => !x.band).length,
    saturday: list.filter(({ x }) => x.saturday).length,
    byDay: [...days.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([date, count]) => ({ date, count })),
    byWeekday: WEEK.map((day) => ({ day, count: weekdays.get(day) ?? 0 })),
    unknownTreatments: [...unknown.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count })),
  }
}

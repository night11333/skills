// 마케팅 > 고객 후기(후기관리 스킬): 후기 줄 읽기, 번호 가리기, 알림 기준, 모아 보기.
// 화면과 무관한 순수 함수만 둔다. 정답표는 src/domain/reviews.test.ts와 src/domain/reviewExtract.test.ts.
// 프로그램은 후기 플랫폼에 접속하지 않는다. 후기는 사람이 붙여 넣거나, 파일로 올린다.
// 직원 노트북의 수집기(review-collector 폴더)가 만든 CSV 파일도 '파일 올리기'로 넣는다.
// 낱말 규칙 분류(만족)와 시술·받은 날·시간대 뽑기는 src/domain/reviewExtract.ts에 있다.
import { parseDate, parseTime } from './attendanceImport'
import { diffDays } from './dates'
import { classifyReview } from './reviewExtract'
import { roleAtLeast, type Role } from './roles'

export { classifyReview }

export const REVIEW_PLATFORMS = ['네이버 플레이스', '카카오맵', '구글 지도', '강남언니', '바비톡', '여신티켓', '기타'] as const
export type ReviewPlatform = (typeof REVIEW_PLATFORMS)[number]

export const REVIEW_SENTIMENTS = ['칭찬', '보통', '불만', '문의·요청'] as const
export type ReviewSentiment = (typeof REVIEW_SENTIMENTS)[number]

export const REVIEW_TOPICS = ['대기 시간', '친절', '가격', '시술 결과', '시설', '설명·상담', '예약', '통증'] as const
export type ReviewTopic = (typeof REVIEW_TOPICS)[number]

export type ReviewVia = '붙여 넣기' | '파일' | '플레이라이트'

/** 화면 맨 위의 안내. 후기의 쓰임을 적는다. */
export const REVIEW_NOTICE = '모은 후기는 병원 안에서 서비스를 고치는 데만 써요. 광고나 홈페이지에 다시 싣지 않고, 후기를 지워 달라고 하거나 후기를 대가로 혜택을 주지 않아요.'

/** 한 번에 넣을 수 있는 후기 수(DB 함수와 같다) */
export const REVIEW_IMPORT_MAX = 500

/** 확인할 후기로 올리는 별점의 처음 값: 이 점수 이하. 병원 설정에서 바꾼다 */
export const REVIEW_ALERT_RATING = 3

// ---------- 누가 무엇을 하는지 ----------

/** 후기를 보고, 넣고, 나누고, 확인한다: 실장·팀장 이상과 '마케팅' 표시가 있는 직원. DB의 can_mkt()와 같다. */
export function canUseReviews(role: Role | null | undefined, perms: readonly string[] = []): boolean {
  return roleAtLeast(role, 'manager') || (role === 'staff' && perms.includes('marketing'))
}

// ---------- 글 다듬기 ----------

// 주민등록번호와 외국인등록번호: 앞 여섯 자리 + 뒤 일곱 자리(첫 자리 1~8).
// 가운데에 줄표가 있으면 그대로 잡고, 줄표 없이 열세 자리가 붙어 있으면 앞 여섯 자리가 날짜 모양일 때만 잡는다.
const RRN = /(?<!\d)(?:\d{6} ?- ?[1-8]\d{6}|\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01]) ?[1-8]\d{6})(?!\d)/g
const CARD = /(?<!\d)\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4}(?!\d)/g
// 휴대전화(010-1234-5678, 01012345678, +82 10-1234-5678)와 지역번호가 붙은 전화(02-123-4567, 031-123-4567, 070-1234-5678)
const MOBILE = /(?:(?<!\d)01[016789]|\+82[-. ]?1[016789])[-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/g
const LANDLINE = /(?<!\d)0(?:2|[3-6][1-5]|70|50\d)[-. )] ?\d{3,4}[-. ]\d{4}(?!\d)/g
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g

/** 본문의 번호를 가린다(주민등록번호, 카드번호, 전화번호, 이메일). DB 함수가 한 번 더 가린다. */
export function scrubReview(text: string): string {
  return String(text ?? '')
    .replace(/\r\n/g, '\n')
    .replace(RRN, '[주민번호]')
    .replace(CARD, '[카드번호]')
    .replace(MOBILE, '[전화번호]')
    .replace(LANDLINE, '[전화번호]')
    .replace(EMAIL, '[이메일]')
    .trim()
}

/** '5', '4.5', '★★★★☆', '5점', '8/10' → 1~5. 읽지 못하면 null */
export function parseRating(text: string): number | null {
  const t = String(text ?? '').trim()
  if (!t) return null
  const stars = (t.match(/★/g) ?? []).length
  if (stars > 0) return Math.min(5, stars)
  const m = /(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+))?/.exec(t)
  if (!m) return null
  const v = Number(m[1])
  const outOf = m[2] ? Number(m[2]) : v > 5 && v <= 10 ? 10 : 5
  const scaled = outOf === 10 ? v / 2 : v
  return scaled >= 1 && scaled <= 5 ? Math.round(scaled * 10) / 10 : null
}

// ---------- 알림 기준과 모아 보기 ----------

export interface ReviewLite {
  platform: string
  written_on: string
  rating: number | null
  sentiment: ReviewSentiment
  topics: readonly string[]
  checked_at: string | null
  status?: string
}

/** 확인이 필요한 후기: 별점이 기준(처음 값 3점) 이하이거나 불만으로 나뉘었고, 아직 확인하지 않은 것. 기준이 0이면 별점은 보지 않는다. */
export const reviewNeedsCheck = (r: Pick<ReviewLite, 'rating' | 'sentiment' | 'checked_at'>, alertRating: number = REVIEW_ALERT_RATING) =>
  !r.checked_at && ((alertRating > 0 && r.rating !== null && r.rating <= alertRating) || r.sentiment === '불만')

export interface ReviewStats {
  count: number
  /** 별점이 있는 후기의 평균(소수 둘째 자리에서 반올림). 없으면 null */
  averageRating: number | null
  praise: number
  complaint: number
  ask: number
  /** 확인이 필요한 후기 수 */
  needsCheck: number
}

export function reviewStats(list: readonly ReviewLite[], alertRating: number = REVIEW_ALERT_RATING): ReviewStats {
  const rated = list.filter((r) => r.rating !== null)
  return {
    count: list.length,
    averageRating: rated.length ? Math.round((rated.reduce((a, r) => a + (r.rating ?? 0), 0) / rated.length) * 100) / 100 : null,
    praise: list.filter((r) => r.sentiment === '칭찬').length,
    complaint: list.filter((r) => r.sentiment === '불만').length,
    ask: list.filter((r) => r.sentiment === '문의·요청').length,
    needsCheck: list.filter((r) => reviewNeedsCheck(r, alertRating)).length,
  }
}

export interface TopicRow {
  topic: ReviewTopic
  praise: number
  complaint: number
  total: number
}

/** 주제마다 칭찬과 불만에서 나온 수. 나온 적이 없는 주제는 빼고, 불만이 많은 주제부터 */
export function topicRows(list: readonly ReviewLite[]): TopicRow[] {
  return REVIEW_TOPICS.map((topic) => {
    const hit = list.filter((r) => r.topics.includes(topic))
    return { topic, praise: hit.filter((r) => r.sentiment === '칭찬').length, complaint: hit.filter((r) => r.sentiment === '불만').length, total: hit.length }
  })
    .filter((r) => r.total > 0)
    .sort((a, b) => b.complaint - a.complaint || b.total - a.total || REVIEW_TOPICS.indexOf(a.topic) - REVIEW_TOPICS.indexOf(b.topic))
}

/** 플랫폼마다의 수 */
export function platformRows(list: readonly ReviewLite[], alertRating: number = REVIEW_ALERT_RATING): ({ platform: string } & ReviewStats)[] {
  return REVIEW_PLATFORMS.map((platform) => ({ platform, ...reviewStats(list.filter((r) => r.platform === platform), alertRating) })).filter((r) => r.count > 0)
}

// ---------- 파일과 붙여 넣기 읽기 ----------

export interface ReviewDraft {
  platform: ReviewPlatform
  written_on: string
  written_time: string | null
  rating: number | null
  treatment: string | null
  content: string
  replied: boolean
  source_url: string | null
  sentiment: ReviewSentiment
  topics: ReviewTopic[]
  /** 시술일: 후기에 적힌 시술 날짜(바비톡 '시술시기'). 작성일과 그 앞 2년 사이 */
  treated_on: string | null
}

export interface ReviewImport {
  rows: ReviewDraft[]
  problems: { line: number; why: string }[]
  /** 파일 안에서 되풀이된 줄 수(같은 플랫폼, 같은 주소나 같은 작성일·본문) */
  duplicates: number
  /** 작성자를 가리키는 열이라 읽지 않은 열의 이름 */
  dropped: string[]
}

// '시술일' 열을 '시술' 열보다 먼저 찾는다('시술일'이 '시술'로 읽히지 않게).
const COLUMN_HINTS: Record<string, RegExp[]> = {
  treated: [/시술\s?일|시술\s?시기|시술\s?날짜|방문일|내원일/],
  platform: [/^플랫폼$|^채널$|^출처$/],
  date: [/작성일|등록일|리뷰일|후기일/, /^날짜$|^일자$|^일시$|^date$/i],
  time: [/작성\s?시각|작성\s?시간|^시각$|^시간$/],
  rating: [/별점|평점|rating|score/i, /^점수$/],
  treatment: [/시술|상품|진료\s?항목|이벤트/],
  reply: [/답글|답변|댓글|reply/i],
  url: [/원문|주소|url|링크/i],
  content: [/^(?:후기|리뷰)\s?(?:내용|본문)?$/, /후기|리뷰|review/i, /내용|본문|content/i],
}
/** 작성자를 가리키는 열. 읽지 않는다. */
const AUTHOR = /닉네임|작성자|아이디|^id$|프로필|사진|이름|연락처|전화/i

const normPlatform = (s: string): ReviewPlatform | null => {
  const t = s.replace(/\s/g, '')
  if (!t) return null
  if (/네이버|naver|플레이스/i.test(t)) return '네이버 플레이스'
  if (/카카오|kakao/i.test(t)) return '카카오맵'
  if (/구글|google/i.test(t)) return '구글 지도'
  if (/강남언니/.test(t)) return '강남언니'
  if (/바비톡/.test(t)) return '바비톡'
  if (/여신/.test(t)) return '여신티켓'
  if (/기타/.test(t)) return '기타'
  return null
}

/** '병원 답글' 칸에 이 말만 있으면 답글을 달지 않은 것으로 본다. 다른 글이 있으면 단 것이다. */
const NO_REPLY = /^(아니오|아니요|n|no|x|false|없음|0|-)$/i

/**
 * 표(첫 줄은 열 이름)를 후기로 바꾼다. 붙여 넣은 글(탭으로 나뉜 줄)과 파일이 같은 함수를 쓴다.
 * 작성자 열(닉네임, 작성자, 아이디, 프로필, 연락처)은 읽지 않는다. 본문의 번호는 가린다.
 * 작성일이 오늘보다 뒤이거나, 본문이 비었거나, 플랫폼을 알 수 없거나, 병원 설정의 '쓰는 플랫폼'에 없으면 그 줄을 넣지 않고 까닭을 돌려준다.
 */
export function parseReviewTable(table: readonly (readonly string[])[], opts: { platform: ReviewPlatform | null; today: string; platforms?: readonly string[] }): ReviewImport {
  const out: ReviewImport = { rows: [], problems: [], duplicates: 0, dropped: [] }
  if (table.length === 0) return { ...out, problems: [{ line: 1, why: '줄이 없어요.' }] }
  if (table.length - 1 > REVIEW_IMPORT_MAX) return { ...out, problems: [{ line: 1, why: `한 번에 ${REVIEW_IMPORT_MAX}건까지 넣을 수 있어요. 나눠서 넣어 주세요.` }] }
  const header = table[0].map((h) => String(h ?? '').trim())
  const at: Record<string, number> = {}
  const used = new Set<number>()
  header.forEach((h, i) => {
    if (h && AUTHOR.test(h) && !/후기|리뷰|내용|본문/.test(h)) {
      out.dropped.push(h)
      used.add(i)
    }
  })
  for (const key of Object.keys(COLUMN_HINTS)) {
    at[key] = -1
    for (const re of COLUMN_HINTS[key]) {
      const i = header.findIndex((h, j) => !used.has(j) && re.test(h))
      if (i >= 0) {
        at[key] = i
        used.add(i)
        break
      }
    }
  }
  if (at.date < 0) return { ...out, problems: [{ line: 1, why: "'작성일' 열을 찾지 못했어요. 열 이름을 확인해 주세요." }] }
  if (at.content < 0) return { ...out, problems: [{ line: 1, why: "'후기 내용' 열을 찾지 못했어요. 열 이름을 확인해 주세요." }] }
  if (at.platform < 0 && !opts.platform) return { ...out, problems: [{ line: 1, why: "'플랫폼' 열이 없어요. 어느 플랫폼의 후기인지 골라 주세요." }] }

  const cell = (row: readonly string[], key: string) => (at[key] >= 0 ? String(row[at[key]] ?? '').trim() : '')
  const seen = new Set<string>()
  for (let i = 1; i < table.length; i++) {
    const row = table[i]
    if (row.every((c) => String(c ?? '').trim() === '')) continue
    const line = i + 1
    const platform = at.platform >= 0 ? normPlatform(cell(row, 'platform')) ?? (cell(row, 'platform') ? null : opts.platform) : opts.platform
    if (!platform) {
      out.problems.push({ line, why: `'${cell(row, 'platform')}'은(는) 플랫폼 목록에 없어요.` })
      continue
    }
    if (opts.platforms && !opts.platforms.includes(platform)) {
      out.problems.push({ line, why: `${platform}은(는) 병원 설정의 '쓰는 플랫폼'에 없어요.` })
      continue
    }
    const date = parseDate(cell(row, 'date'))
    if (!date) {
      out.problems.push({ line, why: '작성일을 읽지 못했어요.' })
      continue
    }
    if (date > opts.today) {
      out.problems.push({ line, why: '작성일이 오늘보다 뒤예요.' })
      continue
    }
    const content = scrubReview(cell(row, 'content')).slice(0, 5000)
    if (!content) {
      out.problems.push({ line, why: '후기 내용이 비어 있어요.' })
      continue
    }
    const treatedText = cell(row, 'treated')
    const treated = treatedText ? parseDate(treatedText) : null
    if (treatedText && (!treated || treated > date || diffDays(treated, date) > 730)) {
      out.problems.push({ line, why: '시술일은 작성일과 그 앞 2년 사이여야 해요.' })
      continue
    }
    const urlText = cell(row, 'url')
    const url = /^https:\/\/\S+$/.test(urlText) && urlText.length <= 500 ? urlText : null
    const key = `${platform}/${url ?? `${date}/${content}`}`
    if (seen.has(key)) {
      out.duplicates += 1
      continue
    }
    seen.add(key)
    const rating = at.rating >= 0 ? parseRating(cell(row, 'rating')) : null
    const timeText = cell(row, 'time') || (/\d{1,2}:\d{2}/.test(cell(row, 'date')) ? cell(row, 'date') : '')
    const treatment = scrubReview(cell(row, 'treatment')).slice(0, 40) || null
    const replyText = cell(row, 'reply')
    out.rows.push({
      platform,
      written_on: date,
      written_time: timeText ? parseTime(timeText) : null,
      rating,
      treatment,
      content,
      replied: replyText !== '' && !NO_REPLY.test(replyText),
      source_url: url,
      treated_on: treated,
      ...classifyReview(content, rating),
    })
  }
  return out
}

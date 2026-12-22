// 병원 설정의 '고객 후기' 칸(후기관리 스킬). DB의 병원 설정 한 줄(hospital_settings.data)의 reviews 칸에 저장한다.
// 바탕의 src/domain/settings.ts는 모르는 칸을 그대로 두므로, 이 칸은 이 파일이 읽고 채운다.
import { DEFAULT_TREATMENTS, type TreatmentRule } from './reviewExtract'
import { REVIEW_ALERT_RATING, REVIEW_PLATFORMS, type ReviewPlatform } from './reviews'

export interface ReviewSettings {
  /** 쓰는 플랫폼. 여기 없는 플랫폼의 후기는 넣지 않는다 */
  platforms: ReviewPlatform[]
  /** 별점이 이 점수 이하면 '확인할 후기'로 올린다. 0이면 별점으로는 올리지 않고 불만 후기만 올린다 */
  alert_rating: number
  /** 시술 목록과 다른 이름. 뽑기 규칙(src/domain/reviewExtract.ts)이 쓴다 */
  treatments: TreatmentRule[]
}

export const DEFAULT_REVIEW_SETTINGS: ReviewSettings = {
  platforms: [...REVIEW_PLATFORMS],
  alert_rating: REVIEW_ALERT_RATING,
  treatments: DEFAULT_TREATMENTS,
}

export const ALERT_RATING_OPTIONS = [0, 1, 2, 3, 4]
/** 시술 이름은 40자, 다른 이름은 20자까지. 다른 이름은 두 글자부터(한 글자는 다른 말 안에서 너무 자주 걸린다) */
export const TREATMENT_NAME_MAX = 40
export const ALIAS_MIN = 2
export const ALIAS_MAX = 20
export const TREATMENT_MAX = 50

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** 병원 설정(읽은 값 전체)에서 고객 후기 칸을 읽는다. 빠진 칸은 처음 값으로 채운다. */
export function readReviewSettings(settings: unknown): ReviewSettings {
  const raw = isObj(settings) && isObj(settings.reviews) ? settings.reviews : {}
  const platforms = Array.isArray(raw.platforms) ? REVIEW_PLATFORMS.filter((p) => (raw.platforms as unknown[]).includes(p)) : DEFAULT_REVIEW_SETTINGS.platforms
  const alert = Number(raw.alert_rating)
  const treatments = Array.isArray(raw.treatments)
    ? cleanTreatments(
        (raw.treatments as unknown[]).filter(isObj).map((t) => ({ name: String(t.name ?? ''), aliases: Array.isArray(t.aliases) ? t.aliases.map(String) : [] })),
      ).list
    : DEFAULT_REVIEW_SETTINGS.treatments
  return {
    platforms: platforms.length ? platforms : DEFAULT_REVIEW_SETTINGS.platforms,
    alert_rating: ALERT_RATING_OPTIONS.includes(alert) ? alert : DEFAULT_REVIEW_SETTINGS.alert_rating,
    treatments,
  }
}

/** 시술 목록을 다듬는다: 빈 이름과 겹치는 이름을 빼고, 길이를 확인한다. 고칠 곳이 있으면 problems에 적는다. */
export function cleanTreatments(list: readonly TreatmentRule[]): { list: TreatmentRule[]; problems: string[] } {
  const out: TreatmentRule[] = []
  const problems: string[] = []
  for (const t of list) {
    const name = t.name.trim()
    if (!name) continue
    if (name.length > TREATMENT_NAME_MAX) {
      problems.push(`'${name.slice(0, 10)}…'은(는) 시술 이름이 너무 길어요(${TREATMENT_NAME_MAX}자까지).`)
      continue
    }
    if (out.some((x) => x.name === name)) {
      problems.push(`'${name}'이(가) 두 번 적혀 있어요.`)
      continue
    }
    const aliases: string[] = []
    for (const a0 of t.aliases) {
      const a = a0.trim()
      if (!a || aliases.includes(a)) continue
      if (a.length < ALIAS_MIN || a.length > ALIAS_MAX) {
        problems.push(`'${name}'의 다른 이름 '${a}'은(는) ${ALIAS_MIN}~${ALIAS_MAX}자로 적어 주세요.`)
        continue
      }
      aliases.push(a)
    }
    out.push({ name, aliases })
  }
  if (out.length > TREATMENT_MAX) problems.push(`시술은 ${TREATMENT_MAX}개까지 적을 수 있어요.`)
  return { list: out.slice(0, TREATMENT_MAX), problems }
}

/** 시술 목록 → 글: 한 줄에 '시술 이름: 다른 이름, 다른 이름' */
export function treatmentsToText(list: readonly TreatmentRule[]): string {
  return list.map((t) => (t.aliases.length ? `${t.name}: ${t.aliases.join(', ')}` : t.name)).join('\n')
}

/** 글 → 시술 목록. 줄마다 '시술 이름: 다른 이름, 다른 이름'. 쌍점이 없으면 다른 이름 없이 이름만 */
export function treatmentsFromText(text: string): { list: TreatmentRule[]; problems: string[] } {
  const rows = String(text ?? '')
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const at = line.search(/[:：]/)
      const name = at >= 0 ? line.slice(0, at) : line
      const rest = at >= 0 ? line.slice(at + 1) : ''
      return { name, aliases: rest.split(/[,，、]/) }
    })
  return cleanTreatments(rows)
}

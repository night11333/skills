// 병원 설정의 모양과 기본값. DB의 hospital_settings 표에 한 줄로 저장한다.
// 뒤 단계가 쓰는 설정(급여 요율, 원가 기준 등)은 그 단계에서 이 파일에 더한다.

export interface HospitalInfo {
  name: string
  ceo: string
  biz_no: string
  address: string
  phone: string
}

/** 재고관리 기준(재고관리 스킬이 더한다). DB 함수(supabase/migrations/stk_01_stock.sql)가 cost_viewer를 같이 읽는다 */
export interface StockSettings {
  /** 품목 분류 목록 */
  categories: string[]
  /** 유효기간이 이 날 수 안으로 들어오면 알린다 */
  expiry_days: number
  /** 단가와 재고 금액을 보는 사람. admin: 총괄실장 이상, owner: 대표원장만. 대표원장만 바꾼다 */
  cost_viewer: 'admin' | 'owner'
}

export interface WorkRules {
  /** 이 분까지 늦게 와도 지각으로 보지 않는다 */
  late_grace_min: number
  /** after_end: 정해진 퇴근 시각 뒤 근무 / over_8h: 하루 8시간을 넘은 근무 */
  ot_basis: 'after_end' | 'over_8h'
  /** 연장근무를 이 분 단위로 끊는다(남는 분은 버림) */
  ot_unit_min: number
  /** 이 분보다 짧은 연장근무는 인정하지 않는다 */
  ot_min_minutes: number
  night_start: string
  night_end: string
  /** 상시 5인 이상 사업장: 연장·야간·휴일 가산수당 적용 */
  five_plus: boolean
  weekly_limit_hours: number
}

export interface Settings {
  hospital: HospitalInfo
  stock: StockSettings
  departments: string[]
  jobs: string[]
  work: WorkRules
  /** 병원이 더한 휴일(임시공휴일, 병원 휴진일) */
  holidays_extra: { date: string; name: string }[]
  /** 관공서 공휴일 가운데 병원이 뺀 날 */
  holidays_removed: string[]
}

export const DEFAULT_SETTINGS: Settings = {
  hospital: { name: '우리병원', ceo: '', biz_no: '', address: '', phone: '' },
  stock: { categories: ['약품', '소모품', '부자재', '판매제품', '사무용품', '기타'], expiry_days: 60, cost_viewer: 'admin' },
  departments: ['진료', '간호', '피부관리', '상담', '데스크', '경영지원'],
  jobs: ['의사', '간호사', '간호조무사', '피부관리사', '코디네이터', '상담실장', '사무·행정'],
  work: {
    late_grace_min: 0,
    ot_basis: 'after_end',
    ot_unit_min: 30,
    ot_min_minutes: 30,
    night_start: '22:00',
    night_end: '06:00',
    five_plus: true,
    weekly_limit_hours: 52,
  },
  holidays_extra: [],
  holidays_removed: [],
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

/** DB에서 읽은 값에 빠진 칸이 있으면 기본값으로 채운다. 모르는 칸은 그대로 둔다. */
export function mergeSettings(raw: unknown): Settings {
  const r = isObj(raw) ? raw : {}
  return {
    ...r,
    hospital: { ...DEFAULT_SETTINGS.hospital, ...(isObj(r.hospital) ? r.hospital : {}) },
    stock: {
      ...DEFAULT_SETTINGS.stock,
      ...(isObj(r.stock) ? r.stock : {}),
      categories: isObj(r.stock) && Array.isArray(r.stock.categories) ? (r.stock.categories as string[]) : DEFAULT_SETTINGS.stock.categories,
      cost_viewer: isObj(r.stock) && r.stock.cost_viewer === 'owner' ? 'owner' : 'admin',
    },
    departments: Array.isArray(r.departments) ? (r.departments as string[]) : DEFAULT_SETTINGS.departments,
    jobs: Array.isArray(r.jobs) ? (r.jobs as string[]) : DEFAULT_SETTINGS.jobs,
    work: { ...DEFAULT_SETTINGS.work, ...(isObj(r.work) ? r.work : {}) },
    holidays_extra: Array.isArray(r.holidays_extra) ? (r.holidays_extra as Settings['holidays_extra']) : [],
    holidays_removed: Array.isArray(r.holidays_removed) ? (r.holidays_removed as string[]) : [],
  } as Settings
}

/** 목록에서 빈 줄과 겹치는 이름을 뺀다(부서, 직종). */
export function cleanList(lines: string[]): string[] {
  const out: string[] = []
  for (const line of lines) {
    const v = line.trim()
    if (v && !out.includes(v)) out.push(v)
  }
  return out
}

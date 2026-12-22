// 역할 다섯 가지와 업무 권한. DB의 accounts 표와 RLS(supabase/migrations)가 같은 이름을 쓴다.

export type Role = 'owner' | 'admin' | 'manager' | 'staff' | 'kiosk'

export const ROLES: Role[] = ['owner', 'admin', 'manager', 'staff', 'kiosk']

export const ROLE_RANK: Record<Role, number> = { kiosk: 0, staff: 1, manager: 2, admin: 3, owner: 4 }

export const ROLE_LABEL: Record<Role, string> = {
  owner: '대표원장',
  admin: '총괄실장',
  manager: '실장·팀장',
  staff: '직원',
  kiosk: '출퇴근 단말기',
}

export const ROLE_HELP: Record<Role, string> = {
  owner: '모든 메뉴와 자료를 봐요.',
  admin: '모든 메뉴와 자료를 보고 계정을 관리해요. 대표원장 계정은 바꾸지 못해요.',
  manager: '근태, 매출 같은 관리 메뉴를 보고 써요. 급여와 원가는 보지 못해요.',
  staff: '내 화면과 자기 자료만 봐요.',
  kiosk: '출퇴근 화면 하나만 써요.',
}

/** 직원 역할에 더해 주는 업무 권한. 그 업무 자료를 실장처럼 읽고 쓴다(해당 단계에서 RLS에 반영한다). */
export type PermTag = 'sales' | 'stock' | 'marketing'
export const PERM_TAGS: PermTag[] = ['sales', 'stock', 'marketing']
export const PERM_TAG_LABEL: Record<PermTag, string> = {
  sales: '매출·수납 입력',
  stock: '재고 입출고',
  marketing: '광고·마케팅',
}

export const roleAtLeast = (role: Role | null | undefined, min: Role): boolean => !!role && ROLE_RANK[role] >= ROLE_RANK[min]

/**
 * actor 가 target 계정의 역할을 next 로 바꿀 수 있는지. DB 트리거(accounts_guard)와 같은 규칙이다.
 * - 총괄실장 이상만 바꾼다
 * - 자기 역할은 바꾸지 못한다
 * - 대표원장 계정을 바꾸거나 대표원장으로 올리는 일은 대표원장만 한다
 */
export function canChangeRole(actor: { role: Role; isSelf: boolean }, targetRole: Role, next: Role): boolean {
  if (!roleAtLeast(actor.role, 'admin')) return false
  if (actor.isSelf) return false
  if ((targetRole === 'owner' || next === 'owner') && actor.role !== 'owner') return false
  return true
}

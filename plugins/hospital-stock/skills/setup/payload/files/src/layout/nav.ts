// 왼쪽 메뉴. 전체판 13카테고리, 하위 메뉴 53개와 홈, 설정을 모두 적어 둔다.
// 아직 만들지 않은 메뉴(ready 가 없는 줄)는 화면에 보이지 않는다. 단계를 만들 때 ready: true 를 붙인다.
// 메뉴를 숨기는 것은 보조이고, 자료는 DB의 RLS가 막는다.
import {
  Bell,
  Calculator,
  ChartColumn,
  ClipboardList,
  Clock,
  FileText,
  HeartHandshake,
  House,
  LayoutDashboard,
  Megaphone,
  Package,
  Receipt,
  Settings,
  ShoppingCart,
  Sparkles,
  UserRound,
  Wallet,
  Wrench,
  type LucideIcon,
} from 'lucide-react'
import { roleAtLeast, type Role } from '@/domain/roles'
import type { Me } from '@/lib/types'

export interface NavItem {
  to: string
  label: string
  /** 이 메뉴를 만드는 단계(개발 계획 2-0) */
  stage: string
  /** 화면을 만들었으면 true */
  ready?: boolean
  show: (me: Me) => boolean
  icon?: LucideIcon
}
export interface NavGroup {
  key: string
  label: string
  icon: LucideIcon
  items: NavItem[]
}

const atLeast = (r: Role) => (me: Me) => roleAtLeast(me.role, r)
const everyone = (me: Me) => me.role !== 'kiosk'
// 아직 만들지 않은 메뉴는 보이는 범위를 그 단계에서 정한다. 그때까지는 관리자 메뉴로 둔다.
const later = atLeast('manager')
/** 재고를 적는 사람: 실장·팀장 이상과 '재고 입출고' 표시가 있는 직원(src/domain/stock.ts의 stockRights와 같다) */
const canStock = (me: Me) => roleAtLeast(me.role, 'manager') || (me.role === 'staff' && me.perms.includes('stock'))

export const NAV: NavGroup[] = [
  {
    key: 'home',
    label: '홈',
    icon: House,
    items: [
      { to: '/', label: '통합 대시보드', stage: '①', ready: true, show: atLeast('manager'), icon: LayoutDashboard },
      { to: '/me', label: '내 화면', stage: '①', ready: true, show: everyone, icon: UserRound },
      { to: '/alerts', label: '알림 모아 보기', stage: '③', show: everyone, icon: Bell },
    ],
  },
  {
    key: 'hr',
    label: '인사·근태',
    icon: Clock,
    items: [
      { to: '/hr/today', label: '오늘 출퇴근', stage: '②', show: later },
      { to: '/hr/summary', label: '월 근태·연장근무', stage: '④', show: later },
      { to: '/hr/schedule', label: '근무표·휴무표', stage: '④', show: later },
      { to: '/hr/leave', label: '휴가·연차', stage: '③', show: later },
      { to: '/hr/attendance', label: '출퇴근 기록', stage: '②', show: later },
      { to: '/hr/employees', label: '직원 명부', stage: '①', ready: true, show: atLeast('manager') },
    ],
  },
  {
    key: 'pay',
    label: '급여·인센티브',
    icon: Wallet,
    items: [
      { to: '/pay/payroll', label: '월 급여 정산', stage: '④', show: atLeast('admin') },
      { to: '/pay/incentives', label: '인센티브 계산', stage: '⑥', show: atLeast('admin') },
      { to: '/pay/profiles', label: '직원별 급여 기준', stage: '④', show: atLeast('admin') },
    ],
  },
  {
    key: 'sales',
    label: '매출·결제',
    icon: Receipt,
    items: [
      { to: '/sales/daily', label: '일일 매출·마감', stage: '⑤', show: later },
      { to: '/sales/list', label: '매출 입력·목록', stage: '⑤', show: later },
      { to: '/sales/analysis', label: '매출 분석', stage: 'S5', show: later },
      { to: '/sales/prepaid', label: '선불권·회원권', stage: 'S5', show: later },
      { to: '/sales/targets', label: '월 목표·달성률', stage: 'S5', show: later },
      { to: '/sales/procedures', label: '시술·가격표', stage: '⑤', show: later },
    ],
  },
  {
    key: 'cost',
    label: '원가·손익',
    icon: Calculator,
    items: [
      { to: '/cost/procedures', label: '시술별 원가', stage: '⑧', show: atLeast('admin') },
      { to: '/cost/profit', label: '원장·시술 수익률', stage: '⑧', show: atLeast('admin') },
      { to: '/cost/pl', label: '월 손익·손익분기점', stage: '⑧', show: atLeast('admin') },
      { to: '/cost/fixed', label: '고정비·손익 계획', stage: '⑧', show: atLeast('admin') },
    ],
  },
  {
    key: 'stock',
    label: '재고·발주',
    icon: Package,
    items: [
      { to: '/stock', label: '재고 현황', stage: '⑦', ready: true, show: everyone },
      { to: '/stock/tx', label: '입고·출고 기록', stage: '⑦', ready: true, show: everyone },
      { to: '/stock/reorder', label: '발주 필요 품목', stage: '⑦', ready: true, show: canStock },
      { to: '/stock/count', label: '재고 실사', stage: '⑦', ready: true, show: canStock },
      { to: '/stock/items', label: '품목 관리', stage: '⑦', ready: true, show: atLeast('manager') },
      // 재고관리 스킬이 더함: 매출 없이 쓰는 시술 목록과 시술 1건의 재료. 진료 목록으로 재료를 뺄 때 쓴다.
      { to: '/stock/materials', label: '시술별 재료', stage: '⑦', ready: true, show: atLeast('manager') },
    ],
  },
  {
    key: 'purchase',
    label: '구매·지출',
    icon: ShoppingCart,
    items: [
      { to: '/purchase/requests', label: '구매 요청·승인', stage: 'S1', show: later },
      { to: '/purchase/expenses', label: '지출·증빙', stage: 'S1', show: later },
      { to: '/purchase/budget', label: '예산 대비 지출', stage: 'S1', show: later },
      { to: '/purchase/vendors', label: '거래처·견적', stage: 'S1', show: later },
    ],
  },
  {
    key: 'cs',
    label: '고객·CS',
    icon: HeartHandshake,
    items: [
      { to: '/cs/reservations', label: '예약·내원', stage: 'S6', show: later },
      { to: '/cs/stats', label: '상담 전환·재방문', stage: 'S6', show: later },
      { to: '/cs/complaints', label: '컴플레인·환불', stage: 'S6', show: later },
      { to: '/cs/surveys', label: '만족도 조사', stage: 'S6', show: later },
      { to: '/cs/customers', label: '고객 명부', stage: 'S6', show: later },
    ],
  },
  {
    key: 'work',
    label: '직원·업무',
    icon: ClipboardList,
    items: [
      { to: '/work/tasks', label: '업무 지시·보고', stage: 'S2', show: later },
      { to: '/work/checklists', label: '체크리스트', stage: 'S2', show: later },
      { to: '/work/duties', label: '업무분장', stage: 'S2', show: later },
      { to: '/work/people', label: '교육·숙련도·평가', stage: 'S2', show: later },
      { to: '/work/handovers', label: '인수인계', stage: 'S2', show: later },
    ],
  },
  {
    key: 'facility',
    label: '시설·장비',
    icon: Wrench,
    items: [
      { to: '/facility/equipment', label: '장비·점검 이력', stage: 'S3', show: later },
      { to: '/facility/schedule', label: '점검·교체 일정', stage: 'S3', show: later },
      { to: '/facility/sterilization', label: '멸균·소독 기록', stage: 'S3', show: later },
      { to: '/facility/repairs', label: '고장·수리 요청', stage: 'S3', show: later },
    ],
  },
  {
    key: 'marketing',
    label: '마케팅',
    icon: Megaphone,
    items: [
      { to: '/marketing/ads', label: '광고비·전환율', stage: 'S7', show: later },
      { to: '/marketing/events', label: '이벤트 수익성', stage: 'S7', show: later },
      { to: '/marketing/report', label: '월 마케팅 보고서', stage: 'S7', show: later },
    ],
  },
  {
    key: 'docs',
    label: '계약·문서',
    icon: FileText,
    items: [
      { to: '/docs/contracts', label: '계약 관리', stage: 'S8', show: later },
      { to: '/docs/forms', label: '업무 양식', stage: 'S8', show: later },
      { to: '/docs/meetings', label: '회의록', stage: 'S8', show: later },
      { to: '/docs/notices', label: '공지사항', stage: 'S8', show: later },
      { to: '/docs/audit', label: '수정 이력', stage: 'S8', show: later },
    ],
  },
  {
    key: 'reports',
    label: '보고·경영',
    icon: ChartColumn,
    items: [
      { to: '/reports/daily', label: '일일 결산 보고', stage: '⑨', show: later },
      { to: '/reports/period', label: '주간·월간 보고', stage: 'S9', show: later },
    ],
  },
  {
    key: 'ai',
    label: 'AI 도우미',
    icon: Sparkles,
    items: [{ to: '/ai', label: 'AI 업무 도우미', stage: '⑨', show: later }],
  },
  {
    key: 'settings',
    label: '설정',
    icon: Settings,
    items: [
      { to: '/settings', label: '병원 설정', stage: '①', ready: true, show: atLeast('admin') },
      { to: '/settings/users', label: '계정·권한', stage: '①', ready: true, show: atLeast('admin') },
      { to: '/settings/data', label: '마감·내려받기', stage: '④', show: atLeast('admin') },
      { to: '/settings/password', label: '내 비밀번호', stage: '①', ready: true, show: everyone },
    ],
  },
]

/** 로그인한 사람에게 보이는 메뉴만 추린다. */
export function visibleNav(me: Me): NavGroup[] {
  return NAV.map((g) => ({ ...g, items: g.items.filter((i) => i.ready && i.show(me)) })).filter((g) => g.items.length > 0)
}

/** 전체판의 업무 메뉴 수(홈과 설정은 빼고 센다). 53이어야 한다. */
export const MENU_COUNT = NAV.filter((g) => g.key !== 'home' && g.key !== 'settings').reduce((n, g) => n + g.items.length, 0)

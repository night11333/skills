// 왼쪽 메뉴. 대시보드와 설정은 늘 있고, 그 사이의 메뉴는 설정 파일(src/workroom.config.json)에서 온다.
import {
  CalendarClock,
  FileText,
  Folder,
  Inbox,
  LayoutDashboard,
  Library,
  MessageSquareText,
  PenLine,
  Settings,
  SquareKanban,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react'
import type { Config } from '@/domain/config'

export interface NavItem {
  to: string
  label: string
  icon: LucideIcon
  /** 아직 만들지 않은 메뉴면 true. '나중에' 딱지를 붙인다. */
  later: boolean
  /** 설정 파일의 메뉴면 그 key */
  menuKey?: string
}

/** 메뉴 묶음(block)마다 쓰는 그림. 모르는 묶음은 폴더 그림. */
const BLOCK_ICON: Record<string, LucideIcon> = {
  챙김: CalendarClock,
  진행판: SquareKanban,
  사람: Users,
  '상담 기록': MessageSquareText,
  '문서 만들기': FileText,
  자료실: Library,
  콘텐츠: PenLine,
  돈: Wallet,
  문의함: Inbox,
}

export const blockIcon = (block: string): LucideIcon => BLOCK_ICON[block] ?? Folder

/** 메뉴 화면의 주소 */
export const menuPath = (menuKey: string) => `/m/${encodeURIComponent(menuKey)}`

/** 기록 하나를 바로 여는 주소 */
export const recordPath = (menuKey: string, id: string) => `${menuPath(menuKey)}?open=${encodeURIComponent(id)}`

export function buildNav(config: Config): NavItem[] {
  return [
    { to: '/', label: '대시보드', icon: LayoutDashboard, later: false },
    ...config.menus.map((m) => ({ to: menuPath(m.key), label: m.label, icon: blockIcon(m.block), later: m.when === 'later', menuKey: m.key })),
    { to: '/settings', label: '설정', icon: Settings, later: false },
  ]
}

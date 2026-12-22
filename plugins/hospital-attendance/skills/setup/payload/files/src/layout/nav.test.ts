// 메뉴 정답표: 전체판 53개, 역할마다 보이는 메뉴
import { describe, expect, it } from 'vitest'
import type { Role } from '@/domain/roles'
import type { Me } from '@/lib/types'
import { MENU_COUNT, NAV, visibleNav } from './nav'

const me = (role: Role): Me => ({ userId: 'u', email: 'a@example.com', role, perms: [], employeeId: null, name: '직원A', employee: null })
const paths = (role: Role) => visibleNav(me(role)).flatMap((g) => g.items.map((i) => i.to))

describe('메뉴', () => {
  it('전체판 업무 메뉴는 13카테고리 53개', () => {
    expect(NAV.filter((g) => g.key !== 'home' && g.key !== 'settings')).toHaveLength(13)
    expect(MENU_COUNT).toBe(53)
  })
  it('주소가 겹치지 않는다', () => {
    const all = NAV.flatMap((g) => g.items.map((i) => i.to))
    expect(new Set(all).size).toBe(all.length)
  })
  it('직원은 내 화면, 알림, 휴가·연차(자기 것), 출퇴근 기록(자기 것), 내 비밀번호만 본다', () => {
    expect(paths('staff')).toEqual(['/me', '/alerts', '/hr/schedule', '/hr/leave', '/hr/attendance', '/settings/password'])
  })
  it('실장·팀장은 오늘 출퇴근, 월 근태, 휴가·연차, 출퇴근 기록, 직원 명부까지 보고 설정은 보지 못한다', () => {
    expect(paths('manager')).toEqual(['/', '/me', '/alerts', '/hr/today', '/hr/summary', '/hr/schedule', '/hr/leave', '/hr/attendance', '/hr/employees', '/settings/password'])
  })
  it('총괄실장과 대표원장은 병원 설정과 계정·권한을 본다', () => {
    for (const role of ['admin', 'owner'] as Role[]) {
      expect(paths(role)).toContain('/settings')
      expect(paths(role)).toContain('/settings/users')
    }
  })
  it('출퇴근 단말기는 메뉴를 보지 못한다', () => {
    expect(paths('kiosk')).toEqual([])
  })
})

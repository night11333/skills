// 메뉴 정답표: 전체판 53개, 역할마다 보이는 메뉴
import { describe, expect, it } from 'vitest'
import type { Role } from '@/domain/roles'
import type { Me } from '@/lib/types'
import { MENU_COUNT, NAV, visibleNav } from './nav'

const me = (role: Role): Me => ({ userId: 'u', email: 'a@example.com', role, perms: [], employeeId: null, name: '직원A', employee: null })
const paths = (role: Role) => visibleNav(me(role)).flatMap((g) => g.items.map((i) => i.to))

describe('메뉴', () => {
  it('업무 메뉴는 13카테고리 54개(전체판 53개와 고객 후기)', () => {
    expect(NAV.filter((g) => g.key !== 'home' && g.key !== 'settings')).toHaveLength(13)
    expect(MENU_COUNT).toBe(54)
  })
  it('주소가 겹치지 않는다', () => {
    const all = NAV.flatMap((g) => g.items.map((i) => i.to))
    expect(new Set(all).size).toBe(all.length)
  })
  it('직원은 내 화면과 내 비밀번호만 본다', () => {
    expect(paths('staff')).toEqual(['/me', '/settings/password'])
  })
  it('실장·팀장은 직원 명부까지 보고 설정은 보지 못한다', () => {
    expect(paths('manager')).toEqual(['/', '/me', '/hr/employees', '/marketing/reviews', '/settings/password'])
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
  it("직원 계정에 '마케팅' 표시가 있으면 고객 후기도 본다(후기관리 스킬)", () => {
    const marketer = visibleNav({ ...me('staff'), perms: ['marketing'] }).flatMap((g) => g.items.map((i) => i.to))
    expect(marketer).toContain('/marketing/reviews')
    expect(paths('staff')).not.toContain('/marketing/reviews')
  })
})

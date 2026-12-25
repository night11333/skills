// 왼쪽 메뉴 시험: 대시보드와 설정 사이에 설정 파일의 메뉴가 차례대로 들어간다.
import { describe, expect, it } from 'vitest'
import { readConfig } from '@/domain/config'
import { blockIcon, buildNav, menuPath, recordPath } from './nav'

const config = readConfig({
  menus: [
    { key: 'schedule', label: '일정', block: '챙김', when: 'now', columns: [{ key: 'date', label: '날짜', type: 'date' }] },
    { key: 'contracts', label: '계약', block: '진행판', when: 'later' },
    { key: '상담 기록', label: '상담', block: '처음 보는 묶음', when: 'later' },
  ],
})

describe('왼쪽 메뉴', () => {
  it('대시보드로 시작해 설정으로 끝난다', () => {
    const nav = buildNav(config)
    expect(nav.map((n) => n.label)).toEqual(['대시보드', '일정', '계약', '상담', '설정'])
    expect(nav.map((n) => n.to)).toEqual(['/', '/m/schedule', '/m/contracts', `/m/${encodeURIComponent('상담 기록')}`, '/settings'])
  })

  it("아직 만들지 않은 메뉴에만 '나중에' 표시를 한다", () => {
    expect(buildNav(config).map((n) => n.later)).toEqual([false, false, true, true, false])
  })

  it('메뉴가 없어도 대시보드와 설정은 있다', () => {
    expect(buildNav(readConfig(null)).map((n) => n.label)).toEqual(['대시보드', '설정'])
  })

  it('모르는 묶음에도 그림을 준다', () => {
    expect(blockIcon('처음 보는 묶음')).toBeDefined()
    expect(blockIcon('챙김')).not.toBe(blockIcon('처음 보는 묶음'))
  })

  it('기록을 바로 여는 주소를 만든다', () => {
    expect(menuPath('schedule')).toBe('/m/schedule')
    expect(recordPath('schedule', 'abc-123')).toBe('/m/schedule?open=abc-123')
  })
})

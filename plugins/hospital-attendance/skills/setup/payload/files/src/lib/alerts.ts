// 알림 모아 보기에 쓸 자료를 읽어 한 줄씩 만든다. 알림을 따로 저장하지 않고, 이미 있는 표의 지금 상태에서 만든다.
// 줄을 만드는 규칙은 src/domain/alerts.ts에 있다. 뒤 단계는 여기에 읽을 자료와 줄을 더한다.
import { useMemo } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { attendanceAlerts, badgeCount, leaveAlerts, sortAlerts } from '@/domain/alerts'
import { addDays } from '@/domain/dates'
import { roleAtLeast } from '@/domain/roles'
import { useAttendanceRequests, useCorrections, useFixable } from './attendance'
import { useMe } from './auth'
import { useLeaveDecidable, useLeaves } from './leave'
import { useToday } from './today'

/** 소식은 최근 14일 것만 보여 준다. */
export const NEWS_DAYS = 14

const seenKey = (userId: string) => `alerts-seen:${userId}`

export function useAlerts() {
  const me = useMe()
  const today = useToday()
  const qc = useQueryClient()
  const isManager = roleAtLeast(me.role, 'manager')
  const since = `${addDays(today, -NEWS_DAYS)}T00:00:00`
  const from = addDays(today, -31)

  const leaves = useLeaves(null)
  const decidable = useLeaveDecidable(isManager)
  const requests = useAttendanceRequests(from, today)
  const fixable = useFixable(isManager)
  const corrections = useCorrections(from, today, me.employeeId, Boolean(me.employeeId))

  // 마지막으로 알림 화면을 연 때. 이 브라우저에만 적어 둔다.
  const seen = useQuery({
    queryKey: ['alerts-seen', me.userId],
    staleTime: Infinity,
    queryFn: () => {
      try {
        return localStorage.getItem(seenKey(me.userId)) ?? ''
      } catch {
        return ''
      }
    },
  })

  const items = useMemo(
    () =>
      sortAlerts([
        ...leaveAlerts(leaves.data ?? [], me.employeeId, decidable.data ?? new Set(), today, since),
        ...attendanceAlerts(requests.data ?? [], corrections.data ?? [], me.employeeId, fixable.data ?? new Set(), since),
      ]),
    [leaves.data, decidable.data, requests.data, corrections.data, fixable.data, me.employeeId, today, since],
  )

  const lastSeen = seen.data ?? ''
  const markSeen = () => {
    const now = new Date().toISOString()
    try {
      localStorage.setItem(seenKey(me.userId), now)
    } catch {
      // 적지 못해도 알림은 그대로 보인다
    }
    qc.setQueryData(['alerts-seen', me.userId], now)
  }

  return {
    items,
    lastSeen,
    count: badgeCount(items, lastSeen),
    markSeen,
    isLoading: leaves.isLoading || requests.isLoading,
    error: leaves.error ?? requests.error ?? corrections.error,
  }
}

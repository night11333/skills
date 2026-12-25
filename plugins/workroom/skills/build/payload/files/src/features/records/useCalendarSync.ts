// 캘린더에 올리는 메뉴(calendar: true)의 기록을 구글 캘린더와 맞춘다.
// 기록을 저장하는 일과는 따로 간다. 캘린더에 올리지 못해도 저장은 그대로 된 것이다.
import { useQueryClient } from '@tanstack/react-query'
import { useMemo } from 'react'
import { useToast } from '@/components/ui'
import type { NowMenu } from '@/domain/config'
import { calendarFields, pushToast } from '@/domain/google'
import { EVENTS_KEY, pushAllRecords, pushRecord, removeRecord, type GoogleResult, type PushAllOutcome } from '@/lib/google'

export function useCalendarSync(menu: NowMenu) {
  const toast = useToast()
  const qc = useQueryClient()
  return useMemo(() => {
    const fields = calendarFields(menu)
    // 캘린더가 바뀌었으면 대시보드의 캘린더 카드가 다음에 새로 읽게 한다.
    const changed = () => void qc.invalidateQueries({ queryKey: EVENTS_KEY })
    return {
      /** 이 메뉴가 캘린더에 올리는 메뉴인지 */
      on: fields !== null,

      /** 기록을 저장한 뒤에 부른다. 기다리지 않고 바로 돌아오며, 결과는 알림으로만 알린다. */
      push(id: string): void {
        if (!fields) return
        void pushRecord(id, fields).then((result) => {
          const note = pushToast(result)
          if (note) toast[note.tone](note.text)
          if (result.state === 'ok') changed()
        })
      },

      /** 기록을 지우기 전에 부른다. 캘린더에 올리지 않는 메뉴면 null. 실패해도 던지지 않는다. */
      async remove(id: string): Promise<GoogleResult<{ removed: boolean }> | null> {
        if (!fields) return null
        const result = await removeRecord(id)
        if (result.state === 'ok' && result.data.removed) changed()
        return result
      },

      /** 이 메뉴의 확인한 기록을 모두 올린다. 캘린더에 올리지 않는 메뉴면 null. */
      async pushAll(): Promise<GoogleResult<PushAllOutcome> | null> {
        if (!fields) return null
        const result = await pushAllRecords(menu.key, fields)
        if (result.state === 'ok') changed()
        return result
      },
    }
  }, [menu, qc, toast])
}

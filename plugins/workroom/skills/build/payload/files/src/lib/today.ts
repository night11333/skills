// 한국 시간 기준 오늘. 화면을 켜 둔 채 날이 바뀌어도 따라간다.
import { useEffect, useState } from 'react'
import { todayKST } from '@/domain/dates'

export function useToday(intervalMs = 60_000) {
  const [today, setToday] = useState(() => todayKST())
  useEffect(() => {
    const t = setInterval(() => setToday(todayKST()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return today
}

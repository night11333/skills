// 한국 시간 기준 오늘·지금. 화면을 켜 둔 채 날이 바뀌어도 따라간다.
import { useEffect, useState } from 'react'
import { nowKST } from '@/domain/dates'

export function useNow(intervalMs = 20_000) {
  const [now, setNow] = useState(() => nowKST())
  useEffect(() => {
    const t = setInterval(() => setNow(nowKST()), intervalMs)
    return () => clearInterval(t)
  }, [intervalMs])
  return now
}

export function useToday() {
  return useNow(60_000).date
}

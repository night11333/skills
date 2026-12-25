// Supabase 연결. 주소와 공개 키는 .env.local(노트북)과 Vercel 환경 변수(배포)에서 읽는다.
// 공개 키만 쓴다. Secret key는 화면 코드에 두지 않는다.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** 주소와 공개 키가 모두 있는지. 없으면 화면이 넣는 방법을 안내한다. */
export const supabaseReady = Boolean(url && key)

// 표는 public 구역에 있다(records 하나).
export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key')

/** Supabase가 돌려준 오류를 화면에 보여 줄 말로 바꾼다. */
export function explain(error: unknown): string {
  const e = error as { message?: string; code?: string } | null
  const msg = e?.message ?? String(error ?? '')
  if (/Invalid login credentials/i.test(msg)) return '아이디나 비밀번호가 맞지 않아요.'
  if (/banned/i.test(msg)) return '로그인이 막힌 계정이에요.'
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'
  if (/JWT expired|invalid JWT|session.*(missing|not found)/i.test(msg)) return '로그인이 풀렸어요. 로그아웃한 뒤 다시 로그인해 주세요.'
  if (e?.code === 'PGRST205' || e?.code === '42P01') return '기록을 담을 표(records)를 찾지 못했어요. Claude 에게 이 글을 보여 주세요.'
  if (e?.code === '42501' || /row-level security|permission denied/i.test(msg)) return '권한이 없어요. 로그아웃한 뒤 다시 로그인해 주세요.'
  if (e?.code === 'PGRST116') return '기록을 찾지 못했어요. 이미 지운 기록일 수 있어요.'
  if (e?.code === '23514' || e?.code === '23502') return '입력한 값을 확인해 주세요.'
  if (/same password|different from the old/i.test(msg)) return '지금 쓰는 비밀번호와 다른 비밀번호로 정해요.'
  return msg || '문제가 생겼어요.'
}

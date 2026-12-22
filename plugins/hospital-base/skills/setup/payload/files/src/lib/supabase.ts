// Supabase 연결. 주소와 공개 키는 .env.local(노트북)과 Vercel 환경 변수(배포)에서 읽는다.
// 공개 키만 쓴다. Secret key는 화면 코드에 두지 않는다.
import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined

/** 주소와 공개 키가 모두 있는지. 없으면 화면이 넣는 방법을 안내한다. */
export const supabaseReady = Boolean(url && key)

/**
 * 이 프로그램의 표가 있는 DB 구역. Supabase 프로젝트를 다른 프로그램과 같이 써서 public이 아닌 전용 구역에 둔다.
 * Supabase의 API 설정에서 이 구역을 '노출하는 구역(Exposed schemas)'에 넣어야 화면이 읽을 수 있다.
 */
export const DB_SCHEMA = 'medipeople'

export const supabase = createClient(url || 'http://localhost:54321', key || 'missing-key', { db: { schema: DB_SCHEMA } })

/** Supabase가 돌려준 오류를 화면에 보여 줄 말로 바꾼다. */
export function explain(error: unknown): string {
  const e = error as { message?: string; code?: string } | null
  const msg = e?.message ?? String(error ?? '')
  if (/Invalid login credentials/i.test(msg)) return '아이디나 비밀번호가 맞지 않아요.'
  if (/banned/i.test(msg)) return '로그인이 막힌 계정이에요. 총괄실장에게 물어봐 주세요.'
  if (/Failed to fetch|NetworkError|network/i.test(msg)) return '서버에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.'
  if (e?.code === '23505') return '같은 값이 이미 있어요(사번이 겹치지 않는지 확인해 주세요).'
  if (e?.code === '42501' && /[가-힣]/.test(msg)) return msg
  if (e?.code === '42501' || /row-level security|permission denied/i.test(msg)) return '권한이 없어요.'
  if (e?.code === '23514') return '입력한 값을 확인해 주세요(퇴사일은 입사일보다 빠를 수 없어요).'
  if (/same password|different from the old/i.test(msg)) return '지금 쓰는 비밀번호와 다른 비밀번호로 정해요.'
  return msg || '문제가 생겼어요.'
}

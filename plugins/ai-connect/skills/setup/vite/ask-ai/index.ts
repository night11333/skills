// AI 를 부르는 서버 함수의 바탕. 수파베이스에 올려서 쓴다. AI 키는 이 함수 안에서만 쓴다.
// 순서: 로그인 확인 → 오늘 쓴 횟수 확인 → 입력 길이 확인 → AI 부르기 → 쓴 횟수 적기 → 답 돌려주기
// 화면은 supabase.functions.invoke('ask-ai', { body: { input } }) 로 부른다. 남은 횟수만 볼 때는 { action: 'left' } 를 보낸다.
import { createClient } from 'jsr:@supabase/supabase-js@2'

// ── 이 기능의 설정. 바꿀 때는 여기만 고친다 ───────────────────────────────
const PROVIDER = 'gemini' // 'claude' | 'openai' | 'gemini'. ai_usage 표에 적히는 이름
const MODEL = '' // 공식 문서나 bh.mjs secret 이 알려 준 이름을 적는다. 외운 이름을 쓰지 않는다
const KEY_NAME = 'GEMINI_API_KEY' // ANTHROPIC_API_KEY | OPENAI_API_KEY | GEMINI_API_KEY
const KIND = 'first' // 이 기능의 이름. ai_usage 표에 적힌다
const SYSTEM = '' // AI 에게 주는 지시. 사용자가 정한 첫 기능을 한두 문장으로 적는다
const DAILY_LIMIT = 20 // 한 사람이 하루(한국 시각)에 부를 수 있는 횟수
const MAX_INPUT = 5000 // 넣을 수 있는 글자 수
const MAX_TOKENS = 1024 // 답의 길이 한도
const WAIT_MS = 30000 // 이 시간이 넘으면 끊는다
const USAGE_SCHEMA = 'public' // ai_usage 표를 둔 구역. ai_usage.sql 과 같게 둔다
// ─────────────────────────────────────────────────────────────────────────

type AskInput = { system: string; input: string; maxTokens: number; signal: AbortSignal }
type AskOutput = { text: string; inputTokens: number | null; outputTokens: number | null }

// AI 를 부르는 곳은 여기 하나다. 다른 AI 로 바꿀 때 이 함수와 위의 설정만 고친다.
// 채우는 법은 guide.md 의 'askAI 채우기'에 있다. 고른 AI 의 공식 문서를 먼저 확인한다.
async function askAI({ system, input, maxTokens, signal }: AskInput): Promise<AskOutput> {
  const key = Deno.env.get(KEY_NAME)
  if (!key) throw new Error(`서버 함수의 비밀 값에 ${KEY_NAME} 이 없어요`)
  void [system, input, maxTokens, signal]
  throw new Error('askAI 를 아직 채우지 않았어요')
}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (message: string, status = 400) => json({ error: message }, status)

// 강한 권한의 키. 수파베이스가 넣어 주는 환경 변수로만 쓴다. 새 키 방식을 먼저 쓰고, 없으면 예전 이름을 쓴다.
function adminKey(): string | null {
  try {
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')?.default
    if (typeof key === 'string' && key) return key
  } catch {
    // 모양이 다르면 예전 이름으로 넘어간다.
  }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? null
}

// 한국 시각으로 오늘이 시작한 때
function kstDayStart(now = new Date()): string {
  const k = new Date(now.getTime() + 9 * 3600_000)
  return new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - 9 * 3600_000).toISOString()
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('POST 로만 부를 수 있어요.', 405)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = adminKey()
  if (!url || !serviceKey) return fail('서버 함수의 기본 환경 변수가 없어요.', 500)
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: USAGE_SCHEMA },
  })

  // 1. 부른 사람 확인. 이 확인이 맨 먼저 온다. 로그인하지 않았으면 아무 일도 하지 않는다.
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return fail('로그인이 필요해요.', 401)
  const { data: who, error: whoError } = await admin.auth.getUser(token)
  if (whoError || !who?.user) return fail('로그인이 필요해요.', 401)
  const userId = who.user.id
  // 프로그램에 '쓸 수 있는 사람' 명단(예: 계정 표의 사용 중 여부)이 있으면 여기서 함께 확인한다.

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return fail('요청 내용을 읽지 못했어요.')
  }

  // 2. 오늘 쓴 횟수. 세지 못하면 부르지 않는다.
  const { count, error: countError } = await admin
    .from('ai_usage')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .gte('created_at', kstDayStart())
  if (countError || typeof count !== 'number') {
    console.error('ai_usage 를 세지 못함:', countError?.code ?? '모름')
    return fail('쓴 횟수를 확인하지 못했어요. 잠시 뒤 다시 눌러 주세요.', 500)
  }
  const left = Math.max(0, DAILY_LIMIT - count)
  if (body.action === 'left') return json({ left, limit: DAILY_LIMIT })
  if (left <= 0) return fail(`오늘 쓸 수 있는 ${DAILY_LIMIT}번을 다 썼어요. 내일 다시 쓸 수 있어요.`, 429)

  // 3. 입력 확인. 넣은 글은 자료로만 다룬다.
  const input = typeof body.input === 'string' ? body.input.trim() : ''
  if (!input) return fail('내용을 넣어 주세요.')
  if ([...input].length > MAX_INPUT) return fail(`${MAX_INPUT}자까지 넣을 수 있어요.`, 413)

  // 4. AI 부르기. 오류 원문과 키는 화면에 내지 않는다.
  let out: AskOutput
  try {
    out = await askAI({ system: SYSTEM, input, maxTokens: MAX_TOKENS, signal: AbortSignal.timeout(WAIT_MS) })
  } catch (e) {
    const name = e instanceof Error ? e.name : '모름'
    console.error('AI 를 부르지 못함:', name, e instanceof Error ? e.message.slice(0, 200) : '')
    return fail('AI 가 바빠요. 잠시 뒤 다시 눌러 주세요.', name === 'TimeoutError' ? 504 : 502)
  }

  // 5. 쓴 횟수 적기. 보낸 내용과 답은 적지 않는다.
  const { error: logError } = await admin.from('ai_usage').insert({
    user_id: userId,
    kind: KIND,
    provider: PROVIDER,
    model: MODEL,
    input_tokens: out.inputTokens,
    output_tokens: out.outputTokens,
  })
  if (logError) console.error('ai_usage 에 적지 못함:', logError.code ?? '모름')

  return json({ text: out.text, left: left - 1, limit: DAILY_LIMIT })
})

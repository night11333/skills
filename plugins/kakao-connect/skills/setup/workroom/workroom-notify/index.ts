// 카톡 아침 알림. 업무 프로그램(workroom)의 수파베이스에 올려서 쓴다.
// 정한 시각에 DB 의 예약(cron)이 이 함수를 부르면, 오늘 챙길 건수를 세어 내 카카오톡 '나와의 채팅'으로 보낸다.
// 순서: 부른 곳 확인 → 기록 세기 → 카카오 토큰 읽기(끝나 가면 새로 받기) → 나에게 보내기 → 기록 남기기
// 메시지에는 건수만 넣는다. 기록의 제목, 이름, 연락처는 넣지 않는다.

const TOKEN_URL = 'https://kauth.kakao.com/oauth/token'
const MEMO_URL = 'https://kapi.kakao.com/v2/api/talk/memo/default/send'
const FALLBACK_LINK = 'https://developers.kakao.com' // 프로그램을 인터넷에 올리지 않았을 때 넣는 주소
const WAIT_MS = 5000
const MAX_ROWS = 5000

type Menu = { key: string; label: string; dateField?: string | null }
type Tokens = {
  rest_api_key: string | null
  client_secret: string | null
  access_token: string | null
  access_expires_at: string | null
  refresh_token: string | null
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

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

// 글자 수가 달라도 걸리는 시간이 같게 비교한다.
function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

// 한국 시각의 오늘 날짜 (YYYY-MM-DD)
const kstToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)

const form = (data: Record<string, string>) => new URLSearchParams(data).toString()
const FORM = { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8' }

Deno.serve(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'POST 로만 부를 수 있어요.' }, 405)

  // 1. 부른 곳 확인. 이 확인이 맨 먼저 온다. 약속한 비밀 값이 없으면 아무 일도 하지 않는다.
  const secret = Deno.env.get('WORKROOM_HOOK_SECRET') ?? ''
  const given = req.headers.get('x-workroom-secret') ?? ''
  if (!secret || !given || !same(secret, given)) return json({ error: '부를 수 없어요.' }, 401)

  const url = Deno.env.get('SUPABASE_URL')
  const key = adminKey()
  if (!url || !key) return json({ error: '서버 함수의 기본 환경 변수가 없어요.' }, 500)
  const db = (path: string, init: RequestInit = {}) =>
    fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(WAIT_MS),
    })
  // 기록은 짧게만 남긴다. 이름, 연락처, 토큰을 넣지 않는다.
  const log = async (ok: boolean, detail: string) => {
    try {
      await db('notify_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ kind: 'kakao', ok, detail: detail.slice(0, 80) }) })
    } catch {
      // 기록을 남기지 못해도 알림은 그대로 둔다.
    }
  }
  const done = async (ok: boolean, detail: string, extra: Record<string, unknown> = {}) => {
    await log(ok, detail)
    return json({ ok, detail, ...extra })
  }

  let body: { menus?: Menu[]; site?: string | null; test?: boolean }
  try {
    body = await req.json()
  } catch {
    body = {}
  }
  const menus = (Array.isArray(body.menus) ? body.menus : []).filter((m) => m && typeof m.key === 'string' && typeof m.label === 'string')
  const site = typeof body.site === 'string' && /^https:\/\//.test(body.site) ? body.site : null

  try {
    // 2. 기록 세기. 건수만 센다.
    const res = await db(`records?select=menu,data,confirmed&limit=${MAX_ROWS}`)
    if (!res.ok) return await done(false, `records ${res.status}`)
    const rows = (await res.json()) as { menu: string; data: Record<string, unknown> | null; confirmed: boolean }[]
    const today = kstToday()
    const parts: string[] = []
    for (const m of menus) {
      if (!m.dateField) continue
      const n = rows.filter((r) => r.menu === m.key && r.data?.[m.dateField as string] === today).length
      if (n) parts.push(`오늘 ${m.label} ${n}건`)
    }
    const waiting = rows.filter((r) => !r.confirmed).length
    if (waiting) parts.push(`확인을 기다리는 기록 ${waiting}건`)
    if (!parts.length && !body.test) return await done(true, 'nothing')
    const text = body.test && !parts.length ? '업무 프로그램의 아침 알림이 연결됐어요. 오늘은 챙길 것이 없어요.' : `${parts.join(', ')}이 있어요.`

    // 3. 카카오 토큰. 표에 없으면 보내지 않는다.
    const tr = await db('kakao_tokens?id=eq.1&select=rest_api_key,client_secret,access_token,access_expires_at,refresh_token')
    if (!tr.ok) return await done(false, `tokens ${tr.status}`)
    const tok = ((await tr.json()) as Tokens[])[0]
    if (!tok?.rest_api_key || !tok.refresh_token) return await done(false, 'no tokens')
    let access = tok.access_token
    const left = tok.access_expires_at ? Date.parse(tok.access_expires_at) - Date.now() : 0
    if (!access || !(left > 10 * 60_000)) {
      const data: Record<string, string> = { grant_type: 'refresh_token', client_id: tok.rest_api_key, refresh_token: tok.refresh_token }
      if (tok.client_secret) data.client_secret = tok.client_secret
      const rr = await fetch(TOKEN_URL, { method: 'POST', headers: FORM, body: form(data), signal: AbortSignal.timeout(WAIT_MS) })
      const rj = (await rr.json().catch(() => null)) as Record<string, unknown> | null
      if (!rr.ok || typeof rj?.access_token !== 'string') return await done(false, `refresh ${rr.status}`)
      access = rj.access_token
      const now = Date.now()
      const up: Record<string, unknown> = {
        access_token: access,
        access_expires_at: new Date(now + Number(rj.expires_in ?? 0) * 1000).toISOString(),
        updated_at: new Date(now).toISOString(),
      }
      // 카카오는 다시 받기용 토큰이 끝나 갈 때만 새것을 함께 준다. 없으면 있던 것을 둔다.
      if (typeof rj.refresh_token === 'string' && rj.refresh_token) {
        up.refresh_token = rj.refresh_token
        if (rj.refresh_token_expires_in) up.refresh_expires_at = new Date(now + Number(rj.refresh_token_expires_in) * 1000).toISOString()
      }
      const ur = await db('kakao_tokens?id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(up) })
      if (!ur.ok) return await done(false, `save ${ur.status}`)
    }

    // 4. 나에게 보내기
    const link = site ?? FALLBACK_LINK
    const template: Record<string, unknown> = { object_type: 'text', text: text.slice(0, 200), link: { web_url: link, mobile_web_url: link } }
    if (site) template.button_title = '프로그램 열기'
    const sr = await fetch(MEMO_URL, {
      method: 'POST',
      headers: { ...FORM, Authorization: `Bearer ${access}` },
      body: form({ template_object: JSON.stringify(template) }),
      signal: AbortSignal.timeout(WAIT_MS),
    })
    const sj = (await sr.json().catch(() => null)) as Record<string, unknown> | null
    if (sr.status === 200 && sj?.result_code === 0) return await done(true, 'sent', { sent: true })
    return await done(false, `send ${sr.status} ${typeof sj?.code === 'number' ? sj.code : ''}`.trim())
  } catch (e) {
    return await done(false, `error ${e instanceof Error ? e.name : 'unknown'}`)
  }
})

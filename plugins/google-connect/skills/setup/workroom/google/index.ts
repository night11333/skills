// 구글 캘린더와 지메일을 잇는 서버 함수. 업무 프로그램(workroom)의 수파베이스에 올려서 쓴다.
// 구글 값(클라이언트 ID, 시크릿, 토큰)은 잠긴 표 google_tokens 에만 있고, 이 함수만 읽는다. 화면에는 내려가지 않는다.
// 부르는 길은 둘이다.
//   화면: supabase.functions.invoke('google', { body: { action, ... } }). 로그인한 사람만 된다.
//     status   연결 상태
//     today    오늘부터 며칠 동안의 캘린더 일정 (보기만 한다)
//     push     확인한 기록 하나를 캘린더에 종일 일정으로 올린다
//     remove   기록에 짝지은 캘린더 일정을 지운다
//     push-all 한 메뉴의 확인한 기록을 모두 올린다
//     inbox    받은 메일 목록 (보낸 사람, 제목, 첫 줄. 저장하지 않는다)
//   도구: 머리말 x-workroom-secret 으로 부른다(tools/workroom.mjs call).
//     draft    지메일 임시보관함에 초안을 넣는다. 보내지 않는다

const TOKEN_URL = 'https://oauth2.googleapis.com/token'
const CAL = 'https://www.googleapis.com/calendar/v3/calendars/primary/events'
const GMAIL = 'https://gmail.googleapis.com/gmail/v1/users/me'
const SCOPE_CAL = 'https://www.googleapis.com/auth/calendar.events'
const SCOPE_READ = 'https://www.googleapis.com/auth/gmail.readonly'
const SCOPE_COMPOSE = 'https://www.googleapis.com/auth/gmail.compose'
const WAIT_MS = 8000
const MAX_PUSH_ALL = 200
const MAX_DRAFT = 20000

type Rec = { id: string; owner: string; menu: string; data: Record<string, unknown> | null; confirmed: boolean }
type Tokens = { client_id: string | null; client_secret: string | null; refresh_token: string | null; access_token: string | null; access_expires_at: string | null; scopes: string | null }
class NotConnected extends Error {}

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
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

function same(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a)
  const y = new TextEncoder().encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const DATE = /^\d{4}-\d{2}-\d{2}$/
const KEY = /^[a-z][a-z0-9_]{1,23}$/
const kstToday = (now = new Date()) => new Date(now.getTime() + 9 * 3600_000).toISOString().slice(0, 10)
const nextDay = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86400_000).toISOString().slice(0, 10)
const b64 = (bytes: Uint8Array) => {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}
const b64utf8 = (text: string) => b64(new TextEncoder().encode(text))
const b64url = (text: string) => b64utf8(text).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('POST 로만 부를 수 있어요.', 405)

  const url = Deno.env.get('SUPABASE_URL')
  const key = adminKey()
  if (!url || !key) return fail('서버 함수의 기본 환경 변수가 없어요.', 500)
  const db = (path: string, init: RequestInit = {}) =>
    fetch(`${url}/rest/v1/${path}`, {
      ...init,
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
      signal: AbortSignal.timeout(WAIT_MS),
    })
  const log = async (kind: string, ok: boolean, detail: string) => {
    try {
      await db('notify_log', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ kind, ok, detail: detail.slice(0, 80) }) })
    } catch {
      // 기록을 남기지 못해도 하던 일은 그대로 둔다.
    }
  }

  // 1. 부른 사람 확인. 이 확인이 맨 먼저 온다.
  const secret = Deno.env.get('WORKROOM_HOOK_SECRET') ?? ''
  const given = req.headers.get('x-workroom-secret') ?? ''
  const byTool = Boolean(secret && given && same(secret, given))
  let userId = ''
  if (!byTool) {
    const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
    if (!token) return fail('로그인이 필요해요.', 401)
    const who = await fetch(`${url}/auth/v1/user`, { headers: { apikey: key, Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null)
    const user = who?.ok ? ((await who.json().catch(() => null)) as { id?: string } | null) : null
    if (!user?.id) return fail('로그인이 필요해요.', 401)
    userId = user.id
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return fail('요청 내용을 읽지 못했어요.')
  }
  const action = String(body.action ?? '')

  // 2. 구글 토큰. 표에 없으면 '연결하지 않음'으로 답한다. 끝나 가면 새로 받아 표에 적는다.
  let tokens: Tokens | null = null
  const loadTokens = async () => {
    if (tokens) return tokens
    const r = await db('google_tokens?id=eq.1&select=client_id,client_secret,refresh_token,access_token,access_expires_at,scopes')
    tokens = r.ok ? (((await r.json()) as Tokens[])[0] ?? null) : null
    return tokens
  }
  const has = (t: Tokens | null, scope: string) => Boolean(t?.client_id && t.refresh_token && (t.scopes ?? '').split(/\s+/).includes(scope))
  const access = async (scope: string): Promise<string> => {
    const t = await loadTokens()
    if (!has(t, scope) || !t) throw new NotConnected('not_connected')
    const left = t.access_expires_at ? Date.parse(t.access_expires_at) - Date.now() : 0
    if (t.access_token && left > 5 * 60_000) return t.access_token
    const data: Record<string, string> = { grant_type: 'refresh_token', client_id: t.client_id as string, refresh_token: t.refresh_token as string }
    if (t.client_secret) data.client_secret = t.client_secret
    const r = await fetch(TOKEN_URL, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(data).toString(), signal: AbortSignal.timeout(WAIT_MS) })
    const j = (await r.json().catch(() => null)) as Record<string, unknown> | null
    if (!r.ok || typeof j?.access_token !== 'string') {
      await log('google', false, `refresh ${r.status} ${typeof j?.error === 'string' ? j.error : ''}`.trim())
      // 허락이 끝났거나 거둬진 경우다. 다시 연결해야 한다.
      throw new NotConnected(j?.error === 'invalid_grant' ? 'expired' : 'refresh_failed')
    }
    t.access_token = j.access_token
    t.access_expires_at = new Date(Date.now() + Number(j.expires_in ?? 0) * 1000).toISOString()
    await db('google_tokens?id=eq.1', { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ access_token: t.access_token, access_expires_at: t.access_expires_at, updated_at: new Date().toISOString() }) })
    return t.access_token
  }
  const google = async (scope: string, target: string, init: RequestInit = {}) =>
    fetch(target, { ...init, headers: { Authorization: `Bearer ${await access(scope)}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) }, signal: AbortSignal.timeout(WAIT_MS) })

  // 기록 하나를 캘린더에 올린다. 확인한 기록만, 날짜가 있을 때만 올린다.
  const linkOf = async (id: string) => {
    const r = await db(`gcal_links?record_id=eq.${id}&select=event_id,owner`)
    return r.ok ? (((await r.json()) as { event_id: string; owner: string }[])[0] ?? null) : null
  }
  const dropEvent = async (id: string) => {
    const link = await linkOf(id)
    if (!link) return false
    const r = await google(SCOPE_CAL, `${CAL}/${encodeURIComponent(link.event_id)}`, { method: 'DELETE' })
    if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(`delete ${r.status}`)
    await db(`gcal_links?record_id=eq.${id}`, { method: 'DELETE', headers: { Prefer: 'return=minimal' } })
    return true
  }
  const pushOne = async (rec: Rec, dateField: string, titleField: string | null, label: string): Promise<{ ok: boolean; why?: string; eventId?: string }> => {
    if (!rec.confirmed) return { ok: false, why: 'unconfirmed' }
    const date = rec.data?.[dateField]
    if (typeof date !== 'string' || !DATE.test(date)) {
      await dropEvent(rec.id)
      return { ok: false, why: 'no_date' }
    }
    const title = titleField && typeof rec.data?.[titleField] === 'string' ? String(rec.data[titleField]).trim() : ''
    const event = { summary: (title ? `${label}: ${title}` : label).slice(0, 200), start: { date }, end: { date: nextDay(date) }, description: '업무 프로그램에서 올린 일정이에요.' }
    const link = await linkOf(rec.id)
    let r: Response | null = null
    if (link) {
      r = await google(SCOPE_CAL, `${CAL}/${encodeURIComponent(link.event_id)}`, { method: 'PATCH', body: JSON.stringify(event) })
      if (r.status === 404 || r.status === 410) r = null // 구글에서 지운 일정이면 새로 만든다
    }
    if (!r) r = await google(SCOPE_CAL, CAL, { method: 'POST', body: JSON.stringify(event) })
    const j = (await r.json().catch(() => null)) as { id?: string } | null
    if (!r.ok || !j?.id) throw new Error(`event ${r.status}`)
    const saved = await db('gcal_links?on_conflict=record_id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify({ record_id: rec.id, owner: rec.owner, event_id: j.id, updated_at: new Date().toISOString() }),
    })
    if (!saved.ok) throw new Error(`link ${saved.status}`)
    return { ok: true, eventId: j.id }
  }
  const fields = () => {
    const dateField = String(body.dateField ?? '')
    const titleField = body.titleField ? String(body.titleField) : null
    const label = String(body.label ?? '일정').slice(0, 40) || '일정'
    return KEY.test(dateField) && (!titleField || KEY.test(titleField)) ? { dateField, titleField, label } : null
  }

  try {
    // ── 도구가 부르는 일 ──────────────────────────────────────────────
    if (byTool) {
      if (action !== 'draft') return fail('도구로는 초안 넣기(draft)만 할 수 있어요.', 403)
      const to = String(body.to ?? '').trim()
      const subject = String(body.subject ?? '').replace(/[\r\n]+/g, ' ').trim()
      const text = String(body.body ?? '')
      if (to && !/^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/.test(to)) return fail('받는 사람 주소가 메일 주소 꼴이 아니에요.')
      if (!subject) return fail('제목이 비어 있어요.')
      if (!text.trim()) return fail('본문이 비어 있어요.')
      if ([...text].length > MAX_DRAFT) return fail(`본문은 ${MAX_DRAFT}자까지 넣을 수 있어요.`, 413)
      const lines = ['MIME-Version: 1.0', `Subject: =?UTF-8?B?${b64utf8(subject)}?=`, 'Content-Type: text/plain; charset=UTF-8', 'Content-Transfer-Encoding: base64']
      if (to) lines.unshift(`To: ${to}`)
      const raw = b64url(`${lines.join('\r\n')}\r\n\r\n${(b64utf8(text).match(/.{1,76}/g) ?? []).join('\r\n')}`)
      const r = await google(SCOPE_COMPOSE, `${GMAIL}/drafts`, { method: 'POST', body: JSON.stringify({ message: { raw } }) })
      await log('gmail-draft', r.ok, r.ok ? 'saved' : `draft ${r.status}`)
      if (!r.ok) return fail('지메일에 초안을 넣지 못했어요.', 502)
      return json({ ok: true, link: 'https://mail.google.com/mail/#drafts' })
    }

    // ── 화면이 부르는 일 ──────────────────────────────────────────────
    if (action === 'status') {
      const t = await loadTokens()
      return json({ calendar: has(t, SCOPE_CAL), mail: has(t, SCOPE_READ) })
    }

    if (action === 'today') {
      const days = Math.min(14, Math.max(1, Number(body.days) || 1))
      const from = kstToday()
      const q = new URLSearchParams({
        timeMin: `${from}T00:00:00+09:00`,
        timeMax: `${new Date(Date.parse(`${from}T00:00:00Z`) + days * 86400_000).toISOString().slice(0, 10)}T00:00:00+09:00`,
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '20',
        timeZone: 'Asia/Seoul',
      })
      const r = await google(SCOPE_CAL, `${CAL}?${q}`)
      if (!r.ok) return fail('캘린더를 읽지 못했어요.', 502)
      const j = (await r.json()) as { items?: Record<string, any>[] }
      const events = (j.items ?? []).map((e) => ({
        id: String(e.id ?? ''),
        title: typeof e.summary === 'string' && e.summary ? e.summary : '(제목 없음)',
        start: e.start?.dateTime ?? e.start?.date ?? null,
        end: e.end?.dateTime ?? e.end?.date ?? null,
        allDay: Boolean(e.start?.date),
        link: typeof e.htmlLink === 'string' ? e.htmlLink : null,
      }))
      return json({ connected: true, events })
    }

    if (action === 'push' || action === 'remove') {
      const id = String(body.id ?? '')
      if (!UUID.test(id)) return fail('기록 번호가 없어요.')
      if (action === 'remove') {
        const link = await linkOf(id)
        if (link && link.owner !== userId) return fail('내 기록이 아니에요.', 403)
        return json({ ok: true, removed: await dropEvent(id) })
      }
      const f = fields()
      if (!f) return fail('날짜 칸 이름이 없어요.')
      const r = await db(`records?id=eq.${id}&select=id,owner,menu,data,confirmed`)
      const rec = r.ok ? ((await r.json()) as Rec[])[0] : null
      if (!rec || rec.owner !== userId) return fail('내 기록이 아니에요.', 403)
      return json(await pushOne(rec, f.dateField, f.titleField, f.label))
    }

    if (action === 'push-all') {
      const menu = String(body.menu ?? '')
      const f = fields()
      if (!KEY.test(menu) || !f) return fail('메뉴와 날짜 칸 이름이 없어요.')
      const r = await db(`records?menu=eq.${menu}&owner=eq.${userId}&confirmed=eq.true&select=id,owner,menu,data,confirmed&order=created_at.desc&limit=${MAX_PUSH_ALL}`)
      if (!r.ok) return fail('기록을 읽지 못했어요.', 502)
      let pushed = 0
      let skipped = 0
      for (const rec of (await r.json()) as Rec[]) {
        const out = await pushOne(rec, f.dateField, f.titleField, f.label)
        if (out.ok) pushed++
        else skipped++
      }
      await log('gcal', true, `push-all ${pushed}`)
      return json({ ok: true, pushed, skipped })
    }

    if (action === 'inbox') {
      const max = Math.min(10, Math.max(1, Number(body.max) || 5))
      const r = await google(SCOPE_READ, `${GMAIL}/messages?${new URLSearchParams({ q: 'in:inbox', maxResults: String(max) })}`)
      if (!r.ok) return fail('받은 메일을 읽지 못했어요.', 502)
      const ids = (((await r.json()) as { messages?: { id: string }[] }).messages ?? []).map((m) => m.id)
      const messages = []
      for (const id of ids) {
        const mr = await google(SCOPE_READ, `${GMAIL}/messages/${encodeURIComponent(id)}?format=metadata&metadataHeaders=From&metadataHeaders=Subject&metadataHeaders=Date`)
        if (!mr.ok) continue
        const m = (await mr.json()) as { id: string; threadId?: string; snippet?: string; labelIds?: string[]; internalDate?: string; payload?: { headers?: { name: string; value: string }[] } }
        const head = (name: string) => m.payload?.headers?.find((h) => h.name.toLowerCase() === name)?.value ?? ''
        messages.push({
          id: m.id,
          from: head('from').replace(/\s*<[^>]*>\s*$/, '').replace(/^"|"$/g, '') || head('from'),
          subject: head('subject') || '(제목 없음)',
          date: m.internalDate ? new Date(Number(m.internalDate)).toISOString() : null,
          snippet: (m.snippet ?? '').slice(0, 140),
          unread: (m.labelIds ?? []).includes('UNREAD'),
          link: `https://mail.google.com/mail/#inbox/${m.threadId ?? m.id}`,
        })
      }
      return json({ connected: true, messages })
    }

    return fail('모르는 요청이에요.')
  } catch (e) {
    if (e instanceof NotConnected) return json({ connected: false, ok: false, why: e.message })
    await log('google', false, `${action} ${e instanceof Error ? e.message.slice(0, 40) : 'error'}`)
    return fail('구글에 닿지 못했어요. 잠시 뒤 다시 해 주세요.', 502)
  }
})

// 로그인 계정을 만들고, 막고, 비밀번호를 초기화하는 서버 함수.
// 강한 권한(service role)이 필요한 일은 여기서만 한다. 키는 Supabase가 넣어 주는 환경 변수로만 쓴다.
// 부른 사람이 총괄실장 이상인지 먼저 확인한다. 규칙은 DB 트리거(accounts_guard)와 같다.
// 이 Supabase 프로젝트는 다른 프로그램과 같이 쓴다. 표는 medipeople 구역에 있고, 로그인 계정 목록(auth)은 함께 쓴다.
import { createClient } from 'jsr:@supabase/supabase-js@2'

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}

const ROLES = ['owner', 'admin', 'manager', 'staff', 'kiosk']
const PERMS = ['sales', 'stock', 'marketing']
const RANK: Record<string, number> = { owner: 4, admin: 3, manager: 2, staff: 1, kiosk: 0 }

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } })
const fail = (message: string, status = 400) => json({ error: message }, status)

// src/domain/password.ts 와 같은 규칙. 고치면 두 곳을 함께 고친다.
function passwordProblem(pw: unknown): string | null {
  if (typeof pw !== 'string' || pw.length < 8) return '비밀번호는 8자 이상으로 정해요.'
  if (!/[0-9]/.test(pw)) return '비밀번호에 숫자를 하나 이상 넣어요.'
  if (!/[^0-9\s]/.test(pw)) return '비밀번호에 글자를 하나 이상 넣어요.'
  if (/\s/.test(pw)) return '비밀번호에는 빈칸을 넣을 수 없어요.'
  return null
}

// 강한 권한의 키를 고른다. 새 키 방식(SUPABASE_SECRET_KEYS의 default)을 먼저 쓰고, 없으면 예전 이름을 쓴다.
// 예전 키(service_role)는 2026년 말까지만 쓸 수 있다고 Supabase가 알렸다. 키 값은 어디에도 적거나 내보내지 않는다.
function adminKey(): { key: string; source: string } | null {
  try {
    const key = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}')?.default
    if (typeof key === 'string' && key) return { key, source: 'SUPABASE_SECRET_KEYS' }
  } catch {
    // 모양이 다르면 예전 이름으로 넘어간다.
  }
  const legacy = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  return legacy ? { key: legacy, source: 'SUPABASE_SERVICE_ROLE_KEY' } : null
}
// 어느 이름의 키를 썼는지만 기록에 남긴다(값은 남기지 않는다).
console.log('medipeople-admin-users 키 이름:', adminKey()?.source ?? '없음')

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
  if (req.method !== 'POST') return fail('POST로만 부를 수 있어요.', 405)

  const url = Deno.env.get('SUPABASE_URL')
  const serviceKey = adminKey()?.key
  if (!url || !serviceKey) return fail('서버 함수의 기본 환경 변수가 없어요.', 500)
  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    db: { schema: 'medipeople' },
  })

  // 1. 부른 사람 확인: 로그인 토큰 → 계정 → 역할
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!token) return fail('로그인이 필요해요.', 401)
  const { data: who, error: whoError } = await admin.auth.getUser(token)
  if (whoError || !who?.user) return fail('로그인이 필요해요.', 401)
  const actorId = who.user.id

  const { data: actor } = await admin
    .from('accounts')
    .select('role, active, employee:employees!accounts_employee_id_fkey(status)')
    .eq('user_id', actorId)
    .maybeSingle()
  const actorLeft = (actor?.employee as { status?: string } | null)?.status === '퇴사'
  if (!actor || !actor.active || actorLeft || RANK[actor.role] < RANK.admin) {
    return fail('계정을 관리할 권한이 없어요.', 403)
  }

  let body: Record<string, unknown>
  try {
    body = await req.json()
  } catch {
    return fail('요청 내용을 읽지 못했어요.')
  }
  const action = body.action

  // 대상 계정을 읽고, 부른 사람이 그 계정을 다뤄도 되는지 본다.
  async function loadTarget(userId: unknown) {
    if (typeof userId !== 'string') return { error: fail('대상 계정이 없어요.') }
    const { data: target } = await admin.from('accounts').select('user_id, role').eq('user_id', userId).maybeSingle()
    if (!target) return { error: fail('대상 계정을 찾지 못했어요.', 404) }
    if (target.role === 'owner' && actor!.role !== 'owner') {
      return { error: fail('대표원장 계정은 대표원장만 바꿀 수 있어요.', 403) }
    }
    return { target }
  }

  // 2. 계정 만들기
  if (action === 'create') {
    // 화면은 아이디 뒤에 '@medipeople.test'를 붙인 이메일 꼴로 보낸다(src/domain/loginId.ts).
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    const role = typeof body.role === 'string' ? body.role : 'staff'
    const perms = Array.isArray(body.perms) ? body.perms.filter((p): p is string => typeof p === 'string') : []
    const employeeId = typeof body.employee_id === 'string' ? body.employee_id : null
    const displayName = typeof body.display_name === 'string' ? body.display_name.trim() : null

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return fail('아이디를 확인해 주세요.')
    if (!ROLES.includes(role)) return fail('역할을 확인해 주세요.')
    if (perms.some((p) => !PERMS.includes(p))) return fail('업무 권한을 확인해 주세요.')
    if (role === 'owner' && actor.role !== 'owner') return fail('대표원장 계정은 대표원장만 만들 수 있어요.', 403)
    const pwProblem = passwordProblem(body.password)
    if (pwProblem) return fail(pwProblem)

    if (employeeId) {
      const { data: taken } = await admin.from('accounts').select('user_id').eq('employee_id', employeeId).maybeSingle()
      if (taken) return fail('이 직원에게는 이미 로그인 계정이 있어요.')
    }

    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email,
      password: body.password as string,
      email_confirm: true,
    })
    if (createError || !created?.user) {
      const dup = /already|registered|exists/i.test(createError?.message ?? '')
      return fail(dup ? '이미 쓰고 있는 아이디예요. 다른 아이디로 정해 주세요.' : '로그인 계정을 만들지 못했어요.')
    }

    const { error: insertError } = await admin.from('accounts').insert({
      user_id: created.user.id,
      employee_id: employeeId,
      role,
      perms,
      email,
      display_name: displayName,
      updated_by: actorId,
    })
    if (insertError) {
      // 계정 줄을 만들지 못했으면 로그인 정보도 지운다(반쪽 계정이 남지 않게).
      await admin.auth.admin.deleteUser(created.user.id)
      return fail('계정을 직원 명부와 잇지 못했어요.')
    }
    return json({ ok: true, user_id: created.user.id })
  }

  // 3. 로그인 막기와 풀기
  if (action === 'set_active') {
    const active = body.active === true
    const { target, error } = await loadTarget(body.user_id)
    if (error) return error
    if (target.user_id === actorId) return fail('자기 계정은 스스로 막을 수 없어요.', 403)

    const { error: updateError } = await admin
      .from('accounts')
      .update({ active, updated_by: actorId })
      .eq('user_id', target.user_id)
    if (updateError) return fail('계정 상태를 바꾸지 못했어요.')
    // 로그인 계정 자체(auth)는 막지 않는다. 같은 계정을 다른 프로그램도 쓸 수 있어서다.
    // 이 프로그램에서는 accounts.active가 꺼지면 역할이 없어져 아무 자료도 읽지 못하고, 화면이 바로 내보낸다.
    return json({ ok: true })
  }

  // 4. 비밀번호 초기화
  if (action === 'reset_password') {
    const { target, error } = await loadTarget(body.user_id)
    if (error) return error
    const pwProblem = passwordProblem(body.password)
    if (pwProblem) return fail(pwProblem)
    const { error: updateError } = await admin.auth.admin.updateUserById(target.user_id, {
      password: body.password as string,
    })
    if (updateError) return fail('비밀번호를 바꾸지 못했어요.')
    return json({ ok: true })
  }

  return fail('알 수 없는 요청이에요.')
})

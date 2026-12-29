// 근태관리 스킬 설치 도구. 노드(Node.js 18 이상)만 있으면 돈다. 다른 패키지를 쓰지 않는다.
// 쓰는 법: node install.mjs <명령> <프로젝트 폴더> [더 받는 값]
//   check <폴더>            프로젝트가 '바탕'인지, 파일마다 새로 넣을지/바꿀지/합칠지 보여 준다
//   copy <폴더>             새 파일을 넣고, 손대지 않은 파일을 바꾼다. 고친 파일은 합칠 자료를 .skill-merge/에 둔다
//   sql <폴더> [--dry]      DB 변경 파일을 차례로 넣는다(.env의 SUPABASE_ACCESS_TOKEN으로). 넣은 것은 다시 넣지 않는다
//   rules <폴더> <json 파일> 병원 규정(출퇴근 방법, 연차, 필수 인원)을 병원 설정에 적는다
// 키 값은 화면에 내지 않는다. .env는 이름만 확인한다.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PAYLOAD = resolve(HERE, '..', 'payload')
const manifest = JSON.parse(readFileSync(join(PAYLOAD, 'manifest.json'), 'utf8'))
const [cmd, projectArg, extra] = process.argv.slice(2)

const lf = (buf) => buf.toString('utf8').replace(/\r\n/g, '\n')
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const fail = (msg) => {
  console.error(`❌ ${msg}`)
  process.exit(1)
}

if (!cmd || !projectArg) fail('쓰는 법: node install.mjs <check|copy|sql|rules> <프로젝트 폴더> [값]')
const project = resolve(projectArg)
if (!existsSync(join(project, 'package.json'))) fail(`${project}에 package.json이 없어요. 병원 프로그램 폴더가 맞는지 확인해 주세요.`)
if (!existsSync(join(project, 'src/domain/loginId.ts'))) fail('병원 프로그램의 바탕(hospital-base)이 아닌 것 같아요. src/domain/loginId.ts가 없어요.')
for (const r of manifest.requires ?? []) if (!existsSync(join(project, r))) fail(`먼저 근태관리 기본(/hospital-attendance:setup)을 넣어야 해요. ${r}가 없어요.`)

/** 파일마다 지금 상태: add(새로 넣음), same(이미 넣음), replace(손대지 않아 바꿈), merge(병원이 고쳐 합쳐야 함), exists(새 파일인데 다른 내용이 있음) */
function states() {
  return manifest.files.map((f) => {
    const p = join(project, f.path)
    if (!existsSync(p)) return { ...f, state: f.kind === 'new' ? 'add' : 'missing' }
    const now = hash(lf(readFileSync(p)))
    if (now === f.next) return { ...f, state: 'same' }
    if (f.kind === 'new') return { ...f, state: 'exists' }
    return { ...f, state: now === f.base ? 'replace' : 'merge' }
  })
}

const LABEL = {
  add: '새로 넣음',
  replace: '바꿈(병원이 손대지 않은 파일)',
  merge: '합쳐야 함(병원이 고친 파일)',
  exists: '합쳐야 함(같은 이름의 다른 파일이 있음)',
  missing: '없음(바탕에 있어야 하는 파일)',
  same: '이미 넣음',
}

function readEnv() {
  const out = {}
  for (const name of ['.env', '.env.local']) {
    const p = join(project, name)
    if (!existsSync(p)) continue
    for (const line of lf(readFileSync(p)).split('\n')) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
      if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
  }
  return out
}

function projectRef(env) {
  if (env.SUPABASE_PROJECT_REF) return env.SUPABASE_PROJECT_REF
  const m = (env.VITE_SUPABASE_URL ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)
  return m ? m[1] : null
}

async function query(env, ref, sql) {
  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: sql }),
  })
  const text = await res.text()
  if (!res.ok) throw new Error(`(${res.status}) ${text.slice(0, 600)}`)
  return text ? JSON.parse(text) : []
}

function connect() {
  const env = readEnv()
  if (!env.SUPABASE_ACCESS_TOKEN) fail('.env에 SUPABASE_ACCESS_TOKEN이 없어요. /keys:setup 을 보내 수파베이스 키를 넣어 주세요(채팅에 붙여 넣지 않아요).')
  const ref = projectRef(env)
  if (!ref) fail('.env.local의 VITE_SUPABASE_URL에서 수파베이스 프로젝트를 찾지 못했어요.')
  return { env, ref }
}

const q = (s) => `'${String(s).replace(/'/g, "''")}'`

if (cmd === 'check') {
  const list = states()
  for (const k of Object.keys(LABEL)) {
    const these = list.filter((f) => f.state === k)
    if (these.length === 0) continue
    console.log(`\n${LABEL[k]} ${these.length}개`)
    for (const f of these) console.log(`  ${f.path}`)
  }
  const pkg = JSON.parse(readFileSync(join(project, 'package.json'), 'utf8'))
  const need = Object.keys(manifest.dependencies).filter((d) => !pkg.dependencies?.[d])
  console.log(`\n더할 프로그램 부품(의존성): ${need.length ? need.join(', ') : '없음'}`)
  console.log(`DB 변경 파일: ${manifest.sql.map((s) => s.name).join(', ')}`)
  const env = readEnv()
  console.log(`.env 수파베이스 키: ${env.SUPABASE_ACCESS_TOKEN ? '있음' : '없음'}, 프로젝트: ${projectRef(env) ?? '못 찾음'}`)
} else if (cmd === 'copy') {
  const list = states()
  if (list.some((f) => f.state === 'missing')) fail(`바탕 파일이 없어요: ${list.filter((f) => f.state === 'missing').map((f) => f.path).join(', ')}`)
  const mergeDir = join(project, '.skill-merge', manifest.skill)
  let added = 0
  let replaced = 0
  const merges = []
  for (const f of list) {
    const src = join(PAYLOAD, 'files', f.path)
    const dst = join(project, f.path)
    if (f.state === 'add' || f.state === 'replace') {
      mkdirSync(dirname(dst), { recursive: true })
      copyFileSync(src, dst)
      f.state === 'add' ? added++ : replaced++
    } else if (f.state === 'merge' || f.state === 'exists') {
      // 합칠 자료: 스킬의 새 파일(next)과 스킬이 기준으로 삼은 바탕 파일(base). 병원이 고친 파일은 그대로 둔다.
      const to = join(mergeDir, f.path)
      mkdirSync(dirname(to), { recursive: true })
      // 프로젝트 파일이 CRLF(윈도우 줄바꿈)면 합칠 자료도 CRLF로 둔다. 줄바꿈이 달라 git merge-file이 파일 전체를 충돌로 보지 않게 한다.
      const crlf = readFileSync(dst, 'utf8').includes('\r\n')
      const eol = (p) => (crlf ? lf(readFileSync(p)).replace(/\n/g, '\r\n') : lf(readFileSync(p)))
      writeFileSync(`${to}.next`, eol(src))
      if (f.kind === 'change') writeFileSync(`${to}.base`, eol(join(PAYLOAD, 'base', f.path)))
      merges.push(f.path)
    }
  }
  const pkgPath = join(project, 'package.json')
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'))
  const need = Object.entries(manifest.dependencies).filter(([d]) => !pkg.dependencies?.[d])
  if (need.length) {
    pkg.dependencies = { ...pkg.dependencies, ...Object.fromEntries(need) }
    pkg.dependencies = Object.fromEntries(Object.entries(pkg.dependencies).sort(([a], [b]) => a.localeCompare(b)))
    writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
  }
  console.log(`✅ 새 파일 ${added}개, 바꾼 파일 ${replaced}개${need.length ? `, package.json에 ${need.map(([d]) => d).join(', ')} 더함(npm install 필요)` : ''}`)
  if (merges.length) {
    console.log(`⚠️ 합쳐야 하는 파일 ${merges.length}개. 자료는 .skill-merge/${manifest.skill}/에 있어요(.next = 스킬의 새 파일, .base = 스킬이 기준으로 삼은 바탕 파일).`)
    for (const m of merges) console.log(`  ${m}`)
  }
} else if (cmd === 'sql') {
  const dry = extra === '--dry'
  const { env, ref } = connect()
  if (!dry) await query(env, ref, 'create schema if not exists medipeople_private; create table if not exists medipeople_private.skill_sql (name text primary key, hash text not null, applied_at timestamptz not null default now()); revoke all on medipeople_private.skill_sql from public;')
  // 보여 주기만 할 때는 DB에 아무것도 만들지 않는다. 기록 표가 아직 없으면 넣은 것이 없는 것이다
  const has = !dry || (await query(env, ref, "select to_regclass('medipeople_private.skill_sql') is not null as ok"))[0]?.ok
  const done = new Set(has ? (await query(env, ref, 'select name from medipeople_private.skill_sql')).map((r) => r.name) : [])
  const todo = manifest.sql.filter((s) => !done.has(s.name))
  if (todo.length === 0) {
    console.log('✅ DB 변경 파일을 모두 넣었어요(새로 넣을 것 없음).')
    process.exit(0)
  }
  for (const s of todo) {
    if (dry) {
      console.log(`넣을 것: ${s.name}`)
      continue
    }
    const sql = lf(readFileSync(join(PAYLOAD, 'files', 'supabase/migrations', s.name)))
    // 파일 하나와 기록 한 줄을 한 묶음으로 넣는다. 중간에 실패하면 그 파일은 하나도 들어가지 않는다.
    try {
      await query(env, ref, `begin;\n${sql}\ninsert into medipeople_private.skill_sql (name, hash) values (${q(s.name)}, ${q(s.hash)});\ncommit;`)
    } catch (e) {
      fail(`${s.name}을 넣지 못했어요. 이 파일과 그 뒤 파일은 넣지 않았어요.\n${e.message}`)
    }
    console.log(`✅ ${s.name}`)
  }
  // 수파베이스가 새 함수를 바로 알아보게 한다
  if (!dry) await query(env, ref, "notify pgrst, 'reload schema';")
} else if (cmd === 'rules') {
  if (!extra || !existsSync(extra)) fail('병원 규정 파일(json)을 주세요. 예: node install.mjs rules . hospital-rules.json')
  const r = JSON.parse(readFileSync(extra, 'utf8'))
  const clock = r.clock ?? {}
  const leave = r.leave ?? {}
  const pick = (v, ok, name) => {
    if (v === undefined) return undefined
    if (!ok.includes(v)) fail(`${name}은 ${ok.join(', ')} 가운데 하나여야 해요(지금 ${JSON.stringify(v)}).`)
    return v
  }
  const clockOut = {}
  for (const k of ['kiosk', 'self', 'file']) if (typeof clock[k] === 'boolean') clockOut[k] = clock[k]
  if (Object.keys(clockOut).length && !Object.values({ kiosk: true, self: true, file: true, ...clockOut }).some(Boolean)) fail('출퇴근 방법을 하나 이상 켜 주세요.')
  const leaveOut = {}
  const set = (k, v) => v !== undefined && (leaveOut[k] = v)
  set('accrual', pick(leave.accrual, ['auto', 'manual'], '연차 자동 계산(accrual)'))
  set('staff_short', pick(leave.staff_short, ['ask', 'block'], '필수 인원 부족 승인(staff_short)'))
  set('basis', pick(leave.basis, ['hire', 'fiscal'], '연차 기준(basis)'))
  set('approver', pick(leave.approver, ['admin', 'manager'], '휴가 승인하는 사람(approver)'))
  if (leave.types_off !== undefined) {
    if (!Array.isArray(leave.types_off)) fail('끌 휴가 종류(types_off)는 목록이어야 해요.')
    leaveOut.types_off = leave.types_off.filter((t) => t !== '연차' && t !== '대체휴무')
  }
  let staffing
  if (r.staffing !== undefined) {
    staffing = {}
    for (const [dept, row] of Object.entries(r.staffing)) {
      if (!Array.isArray(row) || row.length !== 7 || row.some((n) => !Number.isInteger(n) || n < 0)) fail(`${dept}의 필수 인원은 월~일 일곱 개의 0 이상 정수여야 해요.`)
      if (row.some((n) => n > 0)) staffing[dept] = row
    }
  }
  const { env, ref } = connect()
  const parts = []
  if (Object.keys(clockOut).length) parts.push(`'clock', coalesce(data->'clock', '{}'::jsonb) || ${q(JSON.stringify(clockOut))}::jsonb`)
  if (Object.keys(leaveOut).length) parts.push(`'leave', coalesce(data->'leave', '{}'::jsonb) || ${q(JSON.stringify(leaveOut))}::jsonb`)
  if (staffing) parts.push(`'staffing', ${q(JSON.stringify(staffing))}::jsonb`)
  if (parts.length === 0) fail('적을 규정이 없어요.')
  await query(env, ref, `update medipeople.hospital_settings set data = data || jsonb_build_object(${parts.join(', ')}) where id = 1;`)
  const now = await query(env, ref, "select data->'clock' as clock, data->'leave' as leave, data->'staffing' as staffing from medipeople.hospital_settings where id = 1")
  console.log('✅ 병원 설정에 적었어요.')
  console.log(JSON.stringify(now[0] ?? {}, null, 2))
} else {
  fail(`모르는 명령: ${cmd}`)
}

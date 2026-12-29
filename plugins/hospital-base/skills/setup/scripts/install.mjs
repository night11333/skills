// 바탕 스킬 설치 도구. 노드(Node.js 20.19 이상)만 있으면 돈다. 다른 패키지를 쓰지 않는다.
// 쓰는 법: node install.mjs <명령> <hospital 폴더> [값] [--dry]
//   check <폴더>                 폴더, .env 키 이름, 노드·깃, 넣을 파일을 본다(키 값은 보지 않는다)
//   copy <폴더>                  바탕 프로그램 파일을 넣는다. 이미 있는 파일은 덮어쓰지 않는다
//   supabase <폴더> [--reuse]    수파베이스 프로젝트 hospital 을 서울 지역에 만들고 .env.local 에 주소와 공개 키를 적는다
//   sql <폴더>                   DB 바탕(표, 권한 함수, RLS)을 넣고, 화면이 medipeople 구역을 읽게 연다
//   function <폴더>              계정을 만드는 서버 함수(medipeople-admin-users)를 올린다
//   signup-off <폴더>            새 가입을 끈다
//   name <폴더> <병원 이름>      병원 설정에 병원 이름을 적는다
//   owner <폴더>                 비밀번호 입력 창을 띄워 첫 대표원장 계정 owner 를 만든다
//   github <폴더>                깃허브 비공개 저장소 hospital 을 만들고 저장(커밋)해서 올린다(.env 는 올리지 않는다)
//   vercel <폴더>                버셀 프로젝트 hospital 을 만들고 환경 변수를 넣고 배포한 뒤 주소를 알려 준다
//   verify <폴더>                확인 다섯 줄(저장소, 지역, 새 가입, 로그인 화면, owner)을 맞음/다름으로 보여 준다
// --dry 를 붙이면 밖으로 요청을 보내지 않고, 보낼 요청만 보여 준다.
// 키와 비밀번호는 화면에 내지 않는다. .env 는 이름만 확인한다.
import { createHash, randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PAYLOAD = resolve(HERE, '..', 'payload')
const manifest = JSON.parse(readFileSync(join(PAYLOAD, 'manifest.json'), 'utf8'))

const argv = process.argv.slice(2)
const DRY = argv.includes('--dry')
const REUSE = argv.includes('--reuse')
const [cmd, projectArg, ...rest] = argv.filter((a) => !a.startsWith('--'))

// 정해진 이름. 키 연결 스킬(keys)과 수업의 확인 프롬프트와 같아야 한다.
const NAME = 'hospital'
const REGION = 'ap-northeast-2' // 서울
const SCHEMA = 'medipeople'
const OWNER_ID = 'owner'
const LOGIN_DOMAIN = 'medipeople.test' // src/domain/loginId.ts 와 같다
const ENV_NAMES = ['GITHUB_TOKEN', 'VERCEL_TOKEN', 'SUPABASE_ACCESS_TOKEN'] // 키 연결 스킬(keys)이 적는 이름과 같다

const lf = (buf) => buf.toString('utf8').replace(/\r\n/g, '\n')
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const q = (s) => `'${String(s).replace(/'/g, "''")}'`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fail = (msg) => {
  console.error(`❌ ${msg}`)
  process.exit(1)
}

if (!cmd || !projectArg) fail('쓰는 법: node install.mjs <check|copy|supabase|sql|function|signup-off|name|owner|github|vercel|verify> <hospital 폴더> [값] [--dry]')
const project = resolve(projectArg)
if (!existsSync(project) || !statSync(project).isDirectory()) fail(`${project} 폴더가 없어요.`)

// ---------------------------------------------------------------------------
// .env 와 .env.local 읽기(값은 화면에 내지 않는다)
// ---------------------------------------------------------------------------

function readEnvFile(name) {
  const out = {}
  const p = join(project, name)
  if (!existsSync(p)) return out
  for (const line of lf(readFileSync(p)).split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  return out
}
const readEnv = () => ({ ...readEnvFile('.env'), ...readEnvFile('.env.local') })

/** 키 하나의 상태: ok, missing(줄이 없음), template(양식 그대로), space(가운데 빈칸) */
function keyState(env, name) {
  const v = env[name]
  if (v === undefined || v === '') return 'missing'
  if (/[[\]]/.test(v) || /API$/.test(v) || /[가-힣]/.test(v)) return 'template'
  if (/\s/.test(v)) return 'space'
  return 'ok'
}
const KEY_LABEL = { ok: '있음', missing: '없음', template: '양식 그대로(대괄호 자리에 키를 넣지 않음)', space: '키 가운데에 빈칸이 있음' }

function needKeys(...names) {
  if (DRY) return readEnv()
  const env = readEnv()
  const bad = names.filter((n) => keyState(env, n) !== 'ok')
  if (bad.length) fail(`.env 의 ${bad.map((n) => `${n}(${KEY_LABEL[keyState(env, n)]})`).join(', ')}. /keys:setup 을 보내 키를 넣어 주세요.`)
  return env
}

/** .env.local 에 값을 적는다. 다른 줄은 그대로 둔다. 화면에는 이름만 낸다. */
function writeEnvLocal(values) {
  const p = join(project, '.env.local')
  const lines = existsSync(p) ? lf(readFileSync(p)).split('\n') : ['# 수파베이스 주소와 공개 키. 바탕 스킬이 적었어요. 깃허브에 올라가지 않아요.']
  for (const [k, v] of Object.entries(values)) {
    const i = lines.findIndex((l) => l.startsWith(`${k}=`))
    if (i >= 0) lines[i] = `${k}=${v}`
    else lines.splice(lines.length && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length, 0, `${k}=${v}`)
  }
  writeFileSync(p, lines.join('\n').replace(/\n*$/, '\n'))
}

function projectRef(env) {
  if (env.SUPABASE_PROJECT_REF) return env.SUPABASE_PROJECT_REF
  const m = (env.VITE_SUPABASE_URL ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)
  return m ? m[1] : null
}

// ---------------------------------------------------------------------------
// 밖으로 보내는 요청. --dry 이면 보낼 요청만 보여 주고 fake 를 돌려준다.
// ---------------------------------------------------------------------------

const SECRET_FIELDS = new Set(['db_pass', 'password', 'value', 'query'])
function showBody(body) {
  if (body === undefined) return ''
  if (typeof body === 'string') return ` (${body.length}바이트)`
  if (Array.isArray(body)) return body.length > 5 ? ` <${body.length}개>` : ` [${body.map((b) => showBody(b).trim()).join(', ')}]`
  const out = {}
  for (const [k, v] of Object.entries(body)) out[k] = SECRET_FIELDS.has(k) ? (k === 'query' ? `<SQL ${String(v).length}자>` : '<숨김>') : Array.isArray(v) && v.length > 5 ? `<${v.length}개>` : v
  return ` ${JSON.stringify(out)}`
}

async function http(service, method, url, { token, body, headers = {}, raw, fake, ok = [] } = {}) {
  if (DRY) {
    console.log(`[dry] ${service} ${method} ${url}${raw ? ` <${raw.label}>` : showBody(body)}`)
    return { status: 200, data: typeof fake === 'function' ? fake() : fake }
  }
  const h = { ...headers }
  if (token) h.Authorization = `Bearer ${token}`
  let payload
  if (raw) payload = raw.body
  else if (body !== undefined) {
    h['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  let res
  try {
    res = await fetch(url, { method, headers: h, body: payload })
  } catch (e) {
    throw new Error(`${service}에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. (${e.message})`)
  }
  const text = await res.text()
  let data = text
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    // 글로 둔다
  }
  if (!res.ok && !ok.includes(res.status)) {
    const msg = typeof data === 'string' ? data : JSON.stringify(data)
    const err = new Error(`${service} (${res.status}) ${msg.slice(0, 600)}`)
    err.status = res.status
    err.data = data
    throw err
  }
  return { status: res.status, data }
}

const SB = 'https://api.supabase.com'
const sbApi = (env, method, path, opts = {}) => http('수파베이스', method, `${SB}${path}`, { token: env.SUPABASE_ACCESS_TOKEN, ...opts })
async function sql(env, ref, query, fake = []) {
  const { data } = await sbApi(env, 'POST', `/v1/projects/${ref}/database/query`, { body: { query }, fake })
  return data ?? []
}

const GH = 'https://api.github.com'
const ghApi = (env, method, path, opts = {}) =>
  http('깃허브', method, `${GH}${path}`, {
    token: env.GITHUB_TOKEN,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'hospital-base-skill', 'X-GitHub-Api-Version': '2022-11-28' },
    ...opts,
  })

const VC = 'https://api.vercel.com'
const vcApi = (env, method, path, opts = {}) => http('버셀', method, `${VC}${path}`, { token: env.VERCEL_TOKEN, ...opts })

function connectSupabase() {
  const env = needKeys('SUPABASE_ACCESS_TOKEN')
  const ref = projectRef(env) ?? (DRY ? '<ref>' : null)
  if (!ref) fail('.env.local 에 수파베이스 주소(VITE_SUPABASE_URL)가 없어요. 먼저 supabase 명령으로 프로젝트를 만들어 주세요.')
  return { env, ref }
}

/** 프로젝트의 키. publishable(공개), secret(서버용). 새 키가 없으면 만든다. 예전 키(anon, service_role)는 마지막에 쓴다. */
async function projectKeys(env, ref) {
  const list = async () => (await sbApi(env, 'GET', `/v1/projects/${ref}/api-keys?reveal=true`, { fake: [{ type: 'publishable', api_key: 'sb_publishable_dry' }, { type: 'secret', api_key: 'sb_secret_dry' }] })).data ?? []
  let keys = await list()
  for (const type of ['publishable', 'secret']) {
    if (keys.some((k) => k.type === type)) continue
    try {
      await sbApi(env, 'POST', `/v1/projects/${ref}/api-keys${type === 'secret' ? '?reveal=true' : ''}`, { body: { type, name: 'default' } })
    } catch {
      // 만들지 못하면 예전 키를 쓴다
    }
    keys = await list()
  }
  const pick = (type, legacy) => keys.find((k) => k.type === type)?.api_key ?? keys.find((k) => k.name === legacy)?.api_key
  const publishable = pick('publishable', 'anon')
  const secret = pick('secret', 'service_role')
  if (!publishable || !secret) fail('수파베이스 프로젝트의 키를 읽지 못했어요. 프로젝트가 다 켜질 때까지 1분쯤 기다렸다가 다시 해 주세요.')
  return { publishable, secret }
}

// ---------------------------------------------------------------------------
// 파일
// ---------------------------------------------------------------------------

/** 파일마다 지금 상태: add(새로 넣음), same(이미 넣음), exists(같은 이름의 다른 파일이 있음) */
function states() {
  return manifest.files.map((f) => {
    const p = join(project, f.path)
    if (!existsSync(p)) return { ...f, state: 'add' }
    return { ...f, state: hash(lf(readFileSync(p))) === f.next ? 'same' : 'exists' }
  })
}

/** .gitignore 는 합친다: 바탕의 줄 가운데 없는 것만 끝에 더한다. */
function mergeGitignore() {
  const p = join(project, '.gitignore')
  const mine = lf(readFileSync(p))
  const have = new Set(mine.split('\n').map((l) => l.trim()))
  const more = lf(readFileSync(join(PAYLOAD, 'files', '.gitignore')))
    .split('\n')
    .filter((l) => l.trim() && !l.trim().startsWith('#') && !have.has(l.trim()))
  if (more.length) writeFileSync(p, `${mine.replace(/\n*$/, '\n')}\n# 바탕 스킬이 더한 줄\n${more.join('\n')}\n`)
  return more.length
}

function run(command, args, opts = {}) {
  const r = spawnSync(command, args, { cwd: project, encoding: 'utf8', shell: false, ...opts })
  return { code: r.status ?? (r.error ? -1 : 0), out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim(), error: r.error }
}
const git = (...args) => run('git', args, { env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' } })

function versionOk(v, min) {
  const a = v.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < min.length; i++) {
    if ((a[i] ?? 0) > min[i]) return true
    if ((a[i] ?? 0) < min[i]) return false
  }
  return true
}

// ---------------------------------------------------------------------------
// 명령
// ---------------------------------------------------------------------------

async function check() {
  const node = process.version
  const nodeOk = versionOk(node, [22, 12]) || (versionOk(node, [20, 19]) && !versionOk(node, [21]))
  console.log(`노드(Node.js): ${node}${nodeOk ? '' : ' → 20.19 이상(권장 22 LTS)이 필요해요'}`)
  const g = run('git', ['--version'])
  console.log(`깃(Git): ${g.code === 0 ? g.out.replace('git version ', '') : '없음 → 키 연결 스킬(/keys:setup)로 설치해요'}`)
  if (/onedrive|google drive|구글 드라이브/i.test(project)) console.log(`⚠️ 폴더가 원드라이브·구글 드라이브 안에 있어요(${project}). 파일이 잠겨 설치가 실패하기 쉬워요. C:\\hospital 처럼 밖에 두는 게 좋아요.`)

  const env = readEnvFile('.env')
  console.log(`\n.env: ${existsSync(join(project, '.env')) ? '있음' : '없음'}${existsSync(join(project, '.env.txt')) ? ' (.env.txt 가 있어요. 이름을 .env 로 바꿔야 해요)' : ''}`)
  for (const n of ENV_NAMES) console.log(`  ${n}: ${KEY_LABEL[keyState(env, n)]}`)
  console.log(`CLAUDE.md: ${existsSync(join(project, 'CLAUDE.md')) ? '있음' : '없음'}`)

  const list = states()
  for (const [k, label] of [['add', '새로 넣을 파일'], ['same', '이미 넣은 파일'], ['exists', '같은 이름의 다른 파일이 있음']]) {
    const these = list.filter((f) => f.state === k)
    if (!these.length) continue
    console.log(`\n${label} ${these.length}개`)
    if (k !== 'add' && k !== 'same') for (const f of these) console.log(`  ${f.path}${f.path === '.gitignore' ? ' (copy 가 줄을 합쳐요)' : ''}`)
  }

  const local = readEnvFile('.env.local')
  console.log('\n지금까지 한 것')
  console.log(`  부품 설치(node_modules): ${existsSync(join(project, 'node_modules')) ? '함' : '아직'}`)
  console.log(`  수파베이스 연결(.env.local): ${local.VITE_SUPABASE_URL ? `함 (프로젝트 ${projectRef(local)})` : '아직'}`)
  const isRepo = existsSync(join(project, '.git'))
  const origin = isRepo ? git('remote', 'get-url', 'origin') : { code: 1 }
  console.log(`  깃 저장소: ${isRepo ? `있음${origin.code === 0 ? `, 올리는 곳 ${origin.out}` : ', 올리는 곳 없음'}` : '아직'}`)
  console.log(`  버셀 연결(.vercel/project.json): ${existsSync(join(project, '.vercel', 'project.json')) ? '함' : '아직'}`)
}

function copy() {
  const list = states()
  const mergeDir = join(project, '.skill-merge', manifest.skill)
  let added = 0
  const merges = []
  let gitignoreLines = -1
  for (const f of list) {
    const src = join(PAYLOAD, 'files', f.path)
    const dst = join(project, f.path)
    if (f.state === 'add') {
      mkdirSync(dirname(dst), { recursive: true })
      copyFileSync(src, dst)
      added++
    } else if (f.state === 'exists') {
      if (f.path === '.gitignore') {
        gitignoreLines = mergeGitignore()
        continue
      }
      const to = join(mergeDir, f.path)
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(src, `${to}.next`)
      merges.push(f.path)
    }
  }
  console.log(`✅ 새 파일 ${added}개를 넣었어요. CLAUDE.md 와 .env 는 건드리지 않았어요.`)
  if (gitignoreLines > 0) console.log(`✅ 이미 있던 .gitignore 에 ${gitignoreLines}줄을 더했어요(.env 가 깃허브에 올라가지 않게).`)
  if (merges.length) {
    console.log(`⚠️ 같은 이름의 다른 파일이 있어 넣지 않은 파일 ${merges.length}개. 바탕 파일은 .skill-merge/${manifest.skill}/<파일>.next 에 있어요.`)
    for (const m of merges) console.log(`  ${m}`)
  }
  const ig = existsSync(join(project, '.gitignore')) ? lf(readFileSync(join(project, '.gitignore'))) : ''
  if (!/^\.env$/m.test(ig)) console.log('⚠️ .gitignore 에 .env 줄이 없어요. github 명령 전에 꼭 더해야 해요.')
}

async function supabase() {
  const env = needKeys('SUPABASE_ACCESS_TOKEN')
  const local = readEnvFile('.env.local')
  if (local.VITE_SUPABASE_URL && local.VITE_SUPABASE_PUBLISHABLE_KEY && !DRY) {
    console.log(`✅ 이미 수파베이스 프로젝트(${projectRef(local)})와 이어져 있어요. 새로 만들지 않았어요.`)
    return
  }
  const orgs = (await sbApi(env, 'GET', '/v1/organizations', { fake: [{ id: '<org>', slug: '<org>', name: '내 조직' }] })).data ?? []
  if (orgs.length === 0) fail('수파베이스에 조직(Organization)이 없어요. https://supabase.com/dashboard/new 에서 조직을 하나 만들고(이름은 아무거나, 요금제는 Free) 다시 해 주세요.')
  const orgArg = rest[0]
  const org = orgArg ? orgs.find((o) => o.slug === orgArg || o.id === orgArg || o.name === orgArg) : orgs.length === 1 ? orgs[0] : null
  if (!org) fail(`수파베이스 조직이 ${orgs.length}개예요. 어느 조직에 만들지 골라서 이름을 붙여 다시 실행해 주세요: ${orgs.map((o) => o.name).join(', ')}`)

  const projects = (await sbApi(env, 'GET', '/v1/projects', { fake: [] })).data ?? []
  let p = projects.find((x) => x.name === NAME)
  if (p && !REUSE) fail(`EXISTS 이미 '${NAME}' 이라는 수파베이스 프로젝트가 있어요(지역 ${p.region}, 상태 ${p.status}). 그 프로젝트를 쓰려면 --reuse 를 붙여 다시 실행해요.`)
  if (!p) {
    const active = projects.filter((x) => (x.organization_id === org.id || x.organization_slug === org.slug) && /ACTIVE|COMING_UP/.test(x.status ?? ''))
    if (active.length >= 2) console.log(`⚠️ 이 조직에 켜 둔 프로젝트가 ${active.length}개예요. 무료 요금제는 두 개까지라 만들기가 실패할 수 있어요: ${active.map((x) => x.name).join(', ')}`)
    const dbPass = randomBytes(24).toString('base64url')
    try {
      p = (await sbApi(env, 'POST', '/v1/projects', { body: { name: NAME, organization_slug: org.slug ?? org.id, region: REGION, db_pass: dbPass }, fake: { id: '<ref>', ref: '<ref>', region: REGION, status: 'COMING_UP' } })).data
    } catch (e) {
      if (/limit|maximum|free/i.test(e.message)) fail(`수파베이스 프로젝트를 만들지 못했어요. 무료 요금제는 켜 둔 프로젝트가 두 개까지예요. 수파베이스 화면에서 쓰지 않는 프로젝트를 멈추고(Pause) 다시 해 주세요.\n${e.message}`)
      throw e
    }
    // DB 비밀번호는 이 프로그램이 쓰지 않아 적어 두지 않는다. 필요하면 수파베이스 화면(Database > Settings)에서 새로 정한다.
    console.log(`✅ 수파베이스 프로젝트 '${NAME}' 을 서울 지역에 만들었어요. 켜지는 데 1~3분 걸려요.`)
  } else console.log(`이미 있는 수파베이스 프로젝트 '${NAME}' 을 써요(지역 ${p.region}).`)
  const ref = p.ref ?? p.id
  if (p.region && p.region !== REGION) console.log(`⚠️ 이 프로젝트는 서울(${REGION})이 아니라 ${p.region} 에 있어요.`)

  // 켜질 때까지 기다린다(최대 10분)
  for (let i = 0; i < 120; i++) {
    const now = (await sbApi(env, 'GET', `/v1/projects/${ref}`, { fake: { status: 'ACTIVE_HEALTHY' } })).data
    if (now?.status === 'ACTIVE_HEALTHY') break
    if (/INACTIVE|PAUSED/.test(now?.status ?? '')) fail(`수파베이스 프로젝트가 멈춰 있어요(${now.status}). 수파베이스 화면에서 프로젝트를 다시 켜고(Restore) 다시 해 주세요.`)
    if (i === 119) fail('수파베이스 프로젝트가 10분 안에 켜지지 않았어요. 조금 뒤에 같은 명령을 --reuse 를 붙여 다시 실행해요.')
    if (i % 6 === 0) console.log(`  켜지는 중… (${now?.status ?? '모름'})`)
    await sleep(5000)
  }
  for (let i = 0; i < 60; i++) {
    let h = []
    try {
      h = (await sbApi(env, 'GET', `/v1/projects/${ref}/health?services=auth,rest,db`, { fake: [{ name: 'auth', status: 'ACTIVE_HEALTHY' }] })).data ?? []
    } catch {
      break // 상태를 못 읽으면 기다리지 않고 넘어간다(키를 읽을 때 다시 걸러진다)
    }
    if (h.length && h.every((s) => s.status === 'ACTIVE_HEALTHY')) break
    await sleep(5000)
  }
  const keys = await projectKeys(env, ref)
  if (DRY) {
    console.log('[dry] .env.local 에 VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY 를 적어요(값은 보여 주지 않아요).')
    return
  }
  writeEnvLocal({ VITE_SUPABASE_URL: `https://${ref}.supabase.co`, VITE_SUPABASE_PUBLISHABLE_KEY: keys.publishable })
  console.log(`✅ .env.local 에 수파베이스 주소와 공개 키를 적었어요(값은 보여 주지 않아요). 프로젝트: ${ref}`)
}

const TRACK = 'create table if not exists medipeople_private.skill_sql (name text primary key, hash text not null, applied_at timestamptz not null default now()); revoke all on medipeople_private.skill_sql from public;'

async function applySql() {
  const { env, ref } = connectSupabase()
  const [state] = await sql(env, ref, "select exists(select 1 from pg_namespace where nspname = 'medipeople') as base, to_regclass('medipeople_private.skill_sql') is not null as track", [{ base: false, track: false }])
  let done = new Set()
  if (state?.track) done = new Set((await sql(env, ref, 'select name from medipeople_private.skill_sql')).map((r) => r.name))
  if (state?.base && !done.has(manifest.sql[0].name)) fail(`이 수파베이스 프로젝트에 '${SCHEMA}' 구역이 이미 있는데, 바탕 스킬이 넣은 기록이 없어요. 다른 프로그램이 쓰는 프로젝트일 수 있어요. 바탕 스킬로 만든 '${NAME}' 프로젝트인지 확인해 주세요.`)
  const todo = manifest.sql.filter((s) => !done.has(s.name))
  if (todo.length === 0) console.log('✅ DB 바탕은 이미 넣었어요(새로 넣을 것 없음).')
  for (const s of todo) {
    const text = lf(readFileSync(join(PAYLOAD, 'files', 'supabase/migrations', s.name)))
    try {
      // 파일 하나와 기록 한 줄을 한 묶음으로 넣는다. 중간에 실패하면 하나도 들어가지 않는다.
      await sql(env, ref, `begin;\n${text}\n${TRACK}\ninsert into medipeople_private.skill_sql (name, hash) values (${q(s.name)}, ${q(s.hash)});\ncommit;`)
    } catch (e) {
      fail(`${s.name} 을 넣지 못했어요. 이 파일은 하나도 들어가지 않았어요.\n${e.message}`)
    }
    console.log(`✅ ${s.name} (직원 명부, 계정, 병원 설정, 권한)`)
  }
  // 화면(PostgREST)이 medipeople 구역을 읽게 연다. medipeople_private 은 열지 않는다.
  const pg = (await sbApi(env, 'GET', `/v1/projects/${ref}/postgrest`, { fake: { db_schema: 'public, graphql_public' } })).data ?? {}
  const schemas = String(pg.db_schema ?? 'public, graphql_public').split(',').map((s) => s.trim()).filter(Boolean)
  if (!schemas.includes(SCHEMA)) {
    await sbApi(env, 'PATCH', `/v1/projects/${ref}/postgrest`, { body: { db_schema: [...schemas, SCHEMA].join(', ') } })
    console.log(`✅ 화면이 '${SCHEMA}' 구역을 읽게 열었어요(Exposed schemas).`)
  } else console.log(`✅ '${SCHEMA}' 구역은 이미 열려 있어요.`)
  await sql(env, ref, "notify pgrst, 'reload schema';")
}

async function deployFunction() {
  const { env, ref } = connectSupabase()
  for (const fn of manifest.functions) {
    const dir = join(PAYLOAD, 'files', 'supabase/functions', fn.name)
    const form = new FormData()
    form.append('metadata', JSON.stringify({ name: fn.name, entrypoint_path: 'index.ts', verify_jwt: fn.verify_jwt }))
    const files = readdirSync(dir)
    for (const f of files) form.append('file', new Blob([readFileSync(join(dir, f))], { type: 'application/typescript' }), f)
    // verify_jwt 는 끈다. 함수가 코드 안에서 부른 사람의 토큰과 역할을 직접 확인한다(새 키 방식의 안내).
    await sbApi(env, 'POST', `/v1/projects/${ref}/functions/deploy?slug=${fn.name}`, { raw: { body: form, label: `multipart: metadata(verify_jwt=${fn.verify_jwt}), file ${files.join(', ')}` }, fake: { slug: fn.name, status: 'ACTIVE' } })
    const got = (await sbApi(env, 'GET', `/v1/projects/${ref}/functions/${fn.name}`, { fake: { status: 'ACTIVE' } })).data
    console.log(`✅ 서버 함수 ${fn.name} 를 올렸어요(상태 ${got?.status ?? '모름'}).`)
  }
}

async function authConfig(env, ref, site) {
  const body = { disable_signup: true }
  if (site) {
    const now = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { uri_allow_list: '' } })).data ?? {}
    const allow = String(now.uri_allow_list ?? '').split(',').map((s) => s.trim()).filter(Boolean)
    for (const u of [site, `${site}/**`]) if (!allow.includes(u)) allow.push(u)
    body.site_url = site
    body.uri_allow_list = allow.join(',')
  }
  await sbApi(env, 'PATCH', `/v1/projects/${ref}/config/auth`, { body })
  const after = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { disable_signup: true, site_url: site } })).data ?? {}
  return after
}

async function signupOff() {
  const { env, ref } = connectSupabase()
  const after = await authConfig(env, ref, null)
  if (after.disable_signup !== true) fail('새 가입을 끄지 못했어요. 수파베이스 화면 Authentication > Sign In / Providers 에서 Allow new users to sign up 을 끄고 저장해 주세요.')
  console.log('✅ 새 가입을 껐어요. 계정은 대표원장과 총괄실장이 [설정 > 계정·권한]에서만 만들어요.')
}

async function setName() {
  const name = rest.join(' ').trim()
  if (!name) fail('병원 이름을 주세요. 예: node install.mjs name . "하늘피부과"')
  if (name.length > 40) fail('병원 이름은 40자까지 적어요.')
  const { env, ref } = connectSupabase()
  await sql(env, ref, `update medipeople.hospital_settings set data = jsonb_set(coalesce(data, '{}'::jsonb), '{hospital}', coalesce(data->'hospital', '{}'::jsonb) || jsonb_build_object('name', ${q(name)}::text)) where id = 1;`)
  const [row] = await sql(env, ref, "select data->'hospital'->>'name' as name from medipeople.hospital_settings where id = 1", [{ name }])
  console.log(`✅ 병원 설정에 병원 이름을 적었어요: ${row?.name ?? name}. [설정 > 병원 설정]에서 바꿀 수 있어요.`)
}

// src/domain/password.ts 와 같은 규칙
function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return '비밀번호는 8자 이상으로 정해요.'
  if (!/[0-9]/.test(pw)) return '비밀번호에 숫자를 하나 이상 넣어요.'
  if (!/[^0-9\s]/.test(pw)) return '비밀번호에 글자를 하나 이상 넣어요.'
  if (/\s/.test(pw)) return '비밀번호에는 빈칸을 넣을 수 없어요.'
  if (pw.length > 72) return '비밀번호는 72자까지 정해요.'
  return null
}

const PAGE = (token) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>대표원장 비밀번호 정하기</title><style>
body{font-family:system-ui,'Malgun Gothic',sans-serif;background:#f4f7fb;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{background:#fff;border-radius:16px;box-shadow:0 4px 24px #0001;padding:32px;width:min(420px,90vw)}
h1{font-size:20px;margin:0 0 8px;color:#0b4f8a}p{color:#444;line-height:1.6;margin:0 0 16px}label{display:block;font-weight:600;margin:12px 0 6px}
input{width:100%;box-sizing:border-box;font-size:16px;padding:10px;border:1px solid #ccd;border-radius:8px}
button{margin-top:20px;width:100%;font-size:16px;padding:12px;border:0;border-radius:8px;background:#0b6bcb;color:#fff;font-weight:700;cursor:pointer}
button:disabled{background:#99b}.msg{margin-top:14px;font-weight:600}.bad{color:#c62828}.good{color:#1b7f3b}
</style></head><body><main>
<h1>첫 대표원장 계정 만들기</h1>
<p>아이디는 <b>${OWNER_ID}</b> 예요. 비밀번호를 정해 주세요.<br>8자 이상, 글자와 숫자를 섞어요. 다른 서비스와 다른 비밀번호로 정해요.<br>이 창에 넣은 비밀번호는 채팅에 나오지 않아요.</p>
<form id="f"><label for="a">비밀번호</label><input id="a" type="password" autocomplete="new-password" required>
<label for="b">비밀번호 한 번 더</label><input id="b" type="password" autocomplete="new-password" required>
<button id="go">계정 만들기</button><div id="m" class="msg"></div></form>
<script>
const f=document.getElementById('f'),m=document.getElementById('m'),go=document.getElementById('go');
f.addEventListener('submit',async(e)=>{e.preventDefault();const a=document.getElementById('a').value,b=document.getElementById('b').value;
if(a!==b){m.className='msg bad';m.textContent='두 비밀번호가 달라요.';return}
go.disabled=true;m.className='msg';m.textContent='만드는 중이에요…';
try{const r=await fetch('/${token}/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:a})});const j=await r.json();
if(j.ok){m.className='msg good';m.textContent=j.message;f.querySelectorAll('input').forEach(i=>i.value='');}else{m.className='msg bad';m.textContent=j.message;go.disabled=false}}
catch(err){m.className='msg bad';m.textContent='연결이 끊겼어요. 클로드 코드에 알려 주세요.';go.disabled=false}});
</script></main></body></html>`

function openBrowser(url) {
  if (process.env.HOSPITAL_BASE_NO_BROWSER) return
  const opts = { detached: true, stdio: 'ignore' }
  try {
    if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '""', url], { ...opts, windowsVerbatimArguments: true }).unref()
    else if (process.platform === 'darwin') spawn('open', [url], opts).unref()
    else spawn('xdg-open', [url], opts).unref()
  } catch {
    // 주소를 화면에 내 두었으니 직접 열면 된다
  }
}

async function makeOwner(env, ref, password) {
  const email = `${OWNER_ID}@${LOGIN_DOMAIN}`
  const keys = await projectKeys(env, ref)
  const authUrl = `https://${ref}.supabase.co/auth/v1`
  const adminHeaders = { apikey: keys.secret, Authorization: `Bearer ${keys.secret}` }
  let userId
  try {
    const { data } = await http('수파베이스 로그인', 'POST', `${authUrl}/admin/users`, { headers: adminHeaders, body: { email, password, email_confirm: true }, fake: { id: '<user-id>' } })
    userId = data.id
  } catch (e) {
    if (!/already|registered|exists/i.test(e.message)) throw e
    // 지난번에 로그인 계정만 만들고 멈춘 경우: 계정 줄(owner)이 없음을 앞에서 확인했으니, 그 로그인 계정의 비밀번호를 새로 정하고 잇는다
    const [found] = await sql(env, ref, `select id from auth.users where lower(email) = ${q(email)}`)
    if (!found?.id) throw new Error(`아이디 ${OWNER_ID} 의 로그인 계정을 만들지 못했어요.\n${e.message}`)
    userId = found.id
    await http('수파베이스 로그인', 'PUT', `${authUrl}/admin/users/${userId}`, { headers: adminHeaders, body: { password, email_confirm: true } })
  }
  try {
    // 직원 명부에 '대표원장' 한 줄을 만들고 계정과 잇는다. 이름과 입사일은 직원 명부에서 고친다.
    await sql(env, ref, `with e as (insert into medipeople.employees (name, position, hire_date, memo) values ('대표원장', '대표원장', (now() at time zone 'Asia/Seoul')::date, '바탕 스킬이 만든 줄이에요. 이름과 입사일을 고쳐 주세요.') returning id)
insert into medipeople.accounts (user_id, employee_id, role, email, display_name) select ${q(userId)}::uuid, e.id, 'owner', ${q(email)}, '대표원장' from e;`)
  } catch (e) {
    // 계정 줄을 만들지 못했으면 로그인 정보도 지운다(반쪽 계정이 남지 않게)
    await http('수파베이스 로그인', 'DELETE', `${authUrl}/admin/users/${userId}`, { headers: adminHeaders }).catch(() => {})
    throw e
  }
  // 만든 아이디와 비밀번호로 실제로 들어가 본다
  const { data: session } = await http('수파베이스 로그인', 'POST', `${authUrl}/token?grant_type=password`, { headers: { apikey: keys.publishable }, body: { email, password }, fake: { access_token: '<token>' } })
  const { data: status } = await http('수파베이스 화면 API', 'POST', `https://${ref}.supabase.co/rest/v1/rpc/my_status`, {
    headers: { apikey: keys.publishable, Authorization: `Bearer ${session.access_token}`, 'Content-Profile': SCHEMA, 'Accept-Profile': SCHEMA },
    body: {},
    fake: 'ok',
  })
  return status
}

async function owner() {
  const { env, ref } = connectSupabase()
  const [have] = await sql(env, ref, "select count(*)::int as n from medipeople.accounts where role = 'owner'", [{ n: 0 }])
  if (have?.n > 0) {
    console.log('✅ 대표원장 계정이 이미 있어요. 새로 만들지 않았어요. 비밀번호를 잊었으면 수파베이스 화면 Authentication > Users 에서 바꿔요.')
    return
  }
  const token = randomBytes(12).toString('hex')
  let finished = false
  const server = createServer((req, res) => {
    const send = (code, type, body) => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' })
      res.end(body)
    }
    if (req.method === 'GET' && req.url === `/${token}`) return send(200, 'text/html; charset=utf-8', PAGE(token))
    if (req.method === 'POST' && req.url === `/${token}/submit`) {
      let raw = ''
      req.on('data', (c) => {
        raw += c
        if (raw.length > 10000) req.destroy()
      })
      req.on('end', async () => {
        const reply = (ok, message) => send(200, 'application/json; charset=utf-8', JSON.stringify({ ok, message }))
        if (finished) return reply(false, '이미 만들었어요. 이 창을 닫아 주세요.')
        let pw
        try {
          pw = JSON.parse(raw).password
        } catch {
          return reply(false, '요청을 읽지 못했어요.')
        }
        const problem = passwordProblem(pw)
        if (problem) return reply(false, problem)
        try {
          const status = await makeOwner(env, ref, pw)
          finished = true
          reply(true, `다 됐어요. 아이디 ${OWNER_ID} 로 로그인할 수 있어요. 이 창을 닫고 클로드 코드로 돌아가요.`)
          console.log(`✅ 첫 대표원장 계정을 만들었어요. 아이디 ${OWNER_ID}, 역할 대표원장, 로그인 확인: ${status === 'ok' ? '됨' : `안 됨(${status})`}. 비밀번호는 어디에도 적지 않았어요.`)
          setTimeout(() => process.exit(status === 'ok' ? 0 : 1), 300)
        } catch (e) {
          console.error(`❌ 계정을 만들지 못했어요.\n${e.message}`)
          reply(false, '계정을 만들지 못했어요. 클로드 코드 화면의 오류를 봐 주세요.')
          if (/이미 있어요/.test(e.message)) setTimeout(() => process.exit(1), 300)
        }
      })
      return
    }
    send(404, 'text/plain; charset=utf-8', '없는 주소예요.')
  })
  server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/${token}`
    console.log(`비밀번호 입력 창을 열었어요. 브라우저에 창이 뜨지 않으면 이 주소를 직접 여세요: ${url}`)
    console.log('입력을 기다려요(15분까지).')
    openBrowser(url)
  })
  setTimeout(() => {
    if (!finished) fail('15분 동안 비밀번호를 받지 못해 창을 닫았어요. owner 명령을 다시 실행하면 새 창이 떠요.')
  }, 15 * 60 * 1000).unref?.()
  await new Promise(() => {})
}

/** 저장소에 올라가면 안 되는 파일인지 */
const isSecretFile = (p) => /(^|\/)\.env(\.(?!example$)[^/]*)?$/.test(p) || /(^|\/)\.env\.txt$/.test(p)

async function github() {
  const env = needKeys('GITHUB_TOKEN')
  const v = git('--version')
  if (v.code !== 0) fail('깃(Git)이 없어요. 키 연결 스킬(/keys:setup)로 깃을 설치한 뒤 다시 해 주세요.')
  const ig = existsSync(join(project, '.gitignore')) ? lf(readFileSync(join(project, '.gitignore'))) : ''
  if (!/^\.env$/m.test(ig) || !/^\.env\.\*$/m.test(ig)) fail('.gitignore 에 .env 와 .env.* 줄이 없어요. 키가 깃허브에 올라갈 수 있어 멈췄어요. copy 명령을 먼저 실행해 주세요.')

  const me = (await ghApi(env, 'GET', '/user', { fake: { login: '<login>', id: 0, name: null } })).data
  const repoPath = `/repos/${me.login}/${NAME}`
  let repo = (await ghApi(env, 'GET', repoPath, { ok: [404], fake: null })).data
  if (repo && repo.message === 'Not Found') repo = null
  if (repo && !repo.private) fail(`깃허브에 공개 저장소 '${NAME}' 이 이미 있어요. 병원 프로그램은 비공개 저장소에 둬요. 그 저장소를 비공개로 바꾸거나(Settings > Change visibility) 이름을 바꾼 뒤 다시 해 주세요.`)
  if (!repo) {
    repo = (await ghApi(env, 'POST', '/user/repos', { body: { name: NAME, private: true, description: '우리 병원 업무 프로그램', auto_init: false }, fake: { private: true, clone_url: `https://github.com/<login>/${NAME}.git`, html_url: `https://github.com/<login>/${NAME}` } })).data
    console.log(`✅ 깃허브 비공개 저장소 '${NAME}' 을 만들었어요.`)
  } else console.log(`이미 있는 비공개 저장소 '${NAME}' 에 올려요.`)

  const remoteUrl = `https://github.com/${me.login}/${NAME}.git`
  const steps = []
  if (!existsSync(join(project, '.git'))) steps.push(['init', '-b', 'main'])
  if (DRY) {
    for (const s of steps) console.log(`[dry] git ${s.join(' ')}`)
    console.log('[dry] git add -A → .env 가 담기지 않았는지 확인 → git commit -m "바탕 프로그램 넣음" → git remote add origin ' + remoteUrl + ' → git push -u origin main (키는 GIT_CONFIG 환경 변수로만 넘김)')
    return
  }
  for (const s of steps) {
    const r = git(...s)
    if (r.code !== 0) fail(`git ${s[0]} 이 실패했어요.\n${r.err}`)
  }
  if (!git('config', 'user.name').out) git('config', 'user.name', me.name || me.login)
  if (!git('config', 'user.email').out) git('config', 'user.email', `${me.id}+${me.login}@users.noreply.github.com`)

  git('add', '-A')
  const staged = git('ls-files', '--cached').out.split('\n').filter(Boolean)
  const leaked = staged.filter(isSecretFile)
  if (leaked.length) {
    git('rm', '--cached', '--quiet', ...leaked)
    fail(`올리면 안 되는 파일이 담겨 있어 빼고 멈췄어요: ${leaked.join(', ')}. .gitignore 를 확인한 뒤 다시 해 주세요.`)
  }
  const diff = git('diff', '--cached', '--quiet')
  if (diff.code !== 0) {
    const c = git('commit', '-m', '바탕 프로그램 넣음(로그인, 역할, 직원 명부, 병원 설정, 계정·권한)')
    if (c.code !== 0) fail(`저장(커밋)하지 못했어요.\n${c.err || c.out}`)
    console.log('✅ 지금 상태를 저장(커밋)했어요.')
  } else console.log('저장할 새 변경이 없어요.')
  const branch = git('rev-parse', '--abbrev-ref', 'HEAD').out || 'main'

  const origin = git('remote', 'get-url', 'origin')
  if (origin.code !== 0) git('remote', 'add', 'origin', remoteUrl)
  else if (origin.out.replace(/\.git$/, '').toLowerCase() !== remoteUrl.replace(/\.git$/, '').toLowerCase()) fail(`이 폴더는 이미 다른 저장소(${origin.out})로 올리게 되어 있어요. 어느 저장소에 올릴지 정한 뒤 다시 해 주세요.`)

  // 키는 명령줄이나 .git/config 에 남기지 않고, 이번 push 의 환경 변수로만 넘긴다.
  const basic = Buffer.from(`x-access-token:${env.GITHUB_TOKEN}`).toString('base64')
  const push = run('git', ['push', '-u', 'origin', branch], {
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}` },
  })
  if (push.code !== 0) fail(`깃허브에 올리지 못했어요. 깃허브 키에 repo 권한이 있는지 봐 주세요.\n${push.err.replaceAll(env.GITHUB_TOKEN, '<키>').replaceAll(basic, '<키>')}`)
  const envOnline = (await ghApi(env, 'GET', `${repoPath}/contents/.env`, { ok: [404] })).status
  console.log(`✅ 깃허브에 올렸어요: ${repo.html_url ?? `https://github.com/${me.login}/${NAME}`} (비공개, 가지 ${branch}, .env ${envOnline === 404 ? '안 올라감' : '올라감 ⚠️'})`)
  if (envOnline !== 404) fail('.env 가 깃허브에 있어요. 키 세 개를 모두 새로 받고, 저장소에서 .env 를 지워야 해요.')
}

/** 버셀에 올릴 파일 목록: 깃이 아는 파일(무시 목록 제외)에서 .vercelignore 와 키 파일을 뺀다 */
function deployFiles() {
  let list
  const r = git('ls-files', '-co', '--exclude-standard')
  if (existsSync(join(project, '.git')) && r.code === 0) list = r.out.split('\n').filter(Boolean)
  else {
    list = []
    const skip = new Set(['node_modules', 'dist', '.git', '.vercel', '.skill-merge'])
    const walk = (d) => {
      for (const n of readdirSync(d)) {
        const p = join(d, n)
        const rel = relative(project, p).replace(/\\/g, '/')
        if (skip.has(rel)) continue
        if (statSync(p).isDirectory()) walk(p)
        else list.push(rel)
      }
    }
    walk(project)
  }
  const vi = existsSync(join(project, '.vercelignore'))
    ? lf(readFileSync(join(project, '.vercelignore'))).split('\n').map((l) => l.trim().replace(/^\/|\/$/g, '')).filter((l) => l && !l.startsWith('#'))
    : []
  return list.filter((p) => !isSecretFile(p) && !vi.some((i) => p === i || p.startsWith(`${i}/`)) && existsSync(join(project, p)))
}

async function vercel() {
  const env = needKeys('VERCEL_TOKEN', 'SUPABASE_ACCESS_TOKEN')
  const local = readEnvFile('.env.local')
  if (!DRY && (!local.VITE_SUPABASE_URL || !local.VITE_SUPABASE_PUBLISHABLE_KEY)) fail('.env.local 에 수파베이스 주소와 공개 키가 없어요. supabase 명령을 먼저 해 주세요.')
  const user = (await vcApi(env, 'GET', '/v2/user', { fake: { user: { id: '<user>', defaultTeamId: '<team>' } } })).data.user
  const teamId = user.defaultTeamId ?? null
  const scope = teamId ? `teamId=${teamId}` : ''
  const withScope = (path) => `${path}${scope ? (path.includes('?') ? '&' : '?') + scope : ''}`

  const origin = git('remote', 'get-url', 'origin')
  const ghRepo = origin.code === 0 ? (origin.out.match(/github\.com[/:]([^/]+\/[^/.]+)/) ?? [])[1] : null

  let proj = (await vcApi(env, 'GET', withScope(`/v9/projects/${NAME}`), { ok: [404], fake: null })).data
  if (proj?.error) proj = null
  let linked = Boolean(proj?.link)
  if (!proj) {
    const base = { name: NAME, framework: 'vite' }
    try {
      proj = (await vcApi(env, 'POST', withScope('/v11/projects'), { body: ghRepo ? { ...base, gitRepository: { type: 'github', repo: ghRepo } } : base, fake: { id: '<project>', name: NAME, link: ghRepo ? {} : undefined } })).data
      linked = Boolean(ghRepo)
    } catch (e) {
      if (!ghRepo) throw e
      // 버셀이 깃허브 저장소를 볼 권한이 없으면 저장소 연결 없이 만든다
      console.log(`⚠️ 버셀이 깃허브 저장소 ${ghRepo} 를 열지 못했어요. 저장소 연결 없이 만들어요. (${e.message.slice(0, 160)})`)
      proj = (await vcApi(env, 'POST', withScope('/v11/projects'), { body: base })).data
      linked = false
    }
    console.log(`✅ 버셀 프로젝트 '${NAME}' 을 만들었어요${linked ? `(깃허브 ${ghRepo} 와 이음)` : ''}.`)
  } else {
    console.log(`이미 있는 버셀 프로젝트 '${NAME}' 을 써요.`)
    if (!linked && ghRepo) {
      try {
        await vcApi(env, 'POST', withScope(`/v9/projects/${proj.id}/link`), { body: { type: 'github', repo: ghRepo } })
        linked = true
        console.log(`✅ 깃허브 ${ghRepo} 와 이었어요.`)
      } catch {
        // 아래 안내로 넘어간다
      }
    }
  }
  if (!DRY) {
    mkdirSync(join(project, '.vercel'), { recursive: true })
    writeFileSync(join(project, '.vercel', 'project.json'), JSON.stringify({ projectId: proj.id, orgId: teamId ?? user.id, projectName: NAME }, null, 2) + '\n')
  }

  // 환경 변수: 수파베이스 주소와 공개 키 두 개만 넣는다(비밀 키는 넣지 않는다)
  const vars = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY'].map((key) => ({ key, value: local[key] ?? '<값>', type: 'encrypted', target: ['production', 'preview', 'development'] }))
  await vcApi(env, 'POST', withScope(`/v10/projects/${proj.id}/env?upsert=true`), { body: vars })
  console.log('✅ 버셀 환경 변수 VITE_SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY 를 넣었어요(값은 보여 주지 않아요).')

  // 파일을 올리고 배포한다(깃허브 연결과 상관없이 지금 폴더의 상태로)
  const files = deployFiles()
  if (DRY) console.log(`[dry] 올릴 파일 ${files.length}개: ${files.slice(0, 8).join(', ')}${files.length > 8 ? ' …' : ''}`)
  const entries = []
  for (const f of files) {
    const buf = readFileSync(join(project, f))
    const sha = createHash('sha1').update(buf).digest('hex')
    entries.push({ file: f, sha, size: buf.length })
    if (DRY) continue
    await vcApi(env, 'POST', withScope('/v2/files'), { headers: { 'Content-Type': 'application/octet-stream', 'x-vercel-digest': sha }, raw: { body: buf, label: f } })
  }
  if (DRY) console.log(`[dry] 버셀 POST ${VC}/v2/files 를 파일마다 한 번씩(${files.length}번)`)
  const dep = (await vcApi(env, 'POST', withScope('/v13/deployments?skipAutoDetectionConfirmation=1'), { body: { name: NAME, project: proj.id, target: 'production', files: entries, projectSettings: { framework: 'vite' } }, fake: { id: '<deployment>', readyState: 'READY', alias: [`${NAME}.vercel.app`] } })).data
  console.log('배포를 시작했어요. 2~5분 걸려요.')
  let d = dep
  for (let i = 0; i < 120 && !['READY', 'ERROR', 'CANCELED'].includes(d.readyState); i++) {
    await sleep(5000)
    d = (await vcApi(env, 'GET', withScope(`/v13/deployments/${dep.id}`))).data
    if (i % 6 === 5) console.log(`  배포 중… (${d.readyState})`)
  }
  if (d.readyState !== 'READY') fail(`배포가 끝나지 않았어요(${d.readyState}). 버셀 화면의 배포 기록에서 오류를 볼 수 있어요: ${d.inspectorUrl ?? 'https://vercel.com/dashboard'}`)

  const p2 = (await vcApi(env, 'GET', withScope(`/v9/projects/${proj.id}`), { fake: { targets: { production: { alias: [`${NAME}.vercel.app`] } } } })).data
  const aliases = [...(p2?.targets?.production?.alias ?? []), ...(d.alias ?? [])].filter((a) => a.endsWith('.vercel.app'))
  aliases.sort((a, b) => a.length - b.length)
  const url = aliases[0] ? `https://${aliases[0]}` : `https://${d.url}`

  // 로그인 주소(Site URL)를 버셀 주소로 맞추고, 새 가입이 꺼져 있는지 한 번 더 본다
  const { ref } = connectSupabase()
  const auth = await authConfig(env, ref, url)
  if (DRY) {
    console.log(`[dry] 주소를 열어 로그인 화면인지 확인: GET ${url}`)
    return
  }
  const page = await fetch(url).then(async (r) => ({ status: r.status, text: await r.text() })).catch(() => ({ status: 0, text: '' }))
  console.log(`✅ 배포했어요. 주소: ${url}`)
  console.log(`   주소 열기: ${page.status === 200 && page.text.includes('id="root"') ? '됨' : `안 됨(${page.status}) → 1~2분 뒤 다시 열어 봐요`}`)
  console.log(`   수파베이스 로그인 주소(Site URL): ${auth.site_url ?? '모름'}, 새 가입: ${auth.disable_signup ? '꺼짐' : '켜짐 ⚠️'}`)
  if (!linked) console.log(`⚠️ 버셀이 깃허브 저장소와 이어지지 않았어요. 지금 주소는 열리지만, 깃허브에 올릴 때 자동으로 다시 배포되지 않아요. https://github.com/apps/vercel/installations/new 에서 버셀이 '${NAME}' 저장소를 볼 수 있게 허락한 뒤 vercel 명령을 다시 실행해요.`)
}

async function verify() {
  const env = needKeys(...ENV_NAMES)
  const lines = []
  const say = (n, ok, text, why) => lines.push(`${n}) ${ok ? '맞음' : '다름'}  ${text}${!ok && why ? `\n   → ${why}` : ''}`)

  // 1 깃허브
  try {
    const me = (await ghApi(env, 'GET', '/user', { fake: { login: '<login>' } })).data
    const repo = (await ghApi(env, 'GET', `/repos/${me.login}/${NAME}`, { ok: [404], fake: { private: true, default_branch: 'main' } }))
    const envFile = await ghApi(env, 'GET', `/repos/${me.login}/${NAME}/contents/.env`, { ok: [404], fake: null })
    const envLocal = await ghApi(env, 'GET', `/repos/${me.login}/${NAME}/contents/.env.local`, { ok: [404], fake: null })
    const commits = repo.status === 200 ? await ghApi(env, 'GET', `/repos/${me.login}/${NAME}/commits?per_page=1`, { ok: [409], fake: [{}] }) : { status: 404 }
    const ok = repo.status === 200 && repo.data.private === true && commits.status === 200 && (DRY || (envFile.status === 404 && envLocal.status === 404))
    say(1, ok, '깃허브 비공개 저장소 hospital 에 저장됐고, .env 는 올라가지 않았어요.', repo.status !== 200 ? '저장소가 없어요. github 명령을 실행해요.' : !repo.data.private ? '공개 저장소예요. 비공개로 바꿔요.' : commits.status !== 200 ? '저장소가 비어 있어요. github 명령을 실행해요.' : '.env 가 올라가 있어요. 키 세 개를 새로 받고 저장소에서 지워요.')
  } catch (e) {
    say(1, false, '깃허브 저장소', e.message)
  }
  // 2, 3, 5 수파베이스
  const local = readEnvFile('.env.local')
  const ref = projectRef(local) ?? (DRY ? '<ref>' : null)
  try {
    const list = (await sbApi(env, 'GET', '/v1/projects', { fake: [{ ref: '<ref>', name: NAME, region: REGION }] })).data ?? []
    const p = list.find((x) => (x.ref ?? x.id) === ref) ?? list.find((x) => x.name === NAME)
    say(2, p?.name === NAME && p?.region === REGION && (p.ref ?? p.id) === ref, '수파베이스 프로젝트 hospital 이 서울 지역에 있어요.', !p ? '프로젝트가 없어요.' : p.name !== NAME ? `연결된 프로젝트 이름이 '${p.name}' 이에요.` : p.region !== REGION ? `지역이 ${p.region} 이에요(서울은 ${REGION}).` : '.env.local 의 주소가 hospital 프로젝트와 달라요.')
  } catch (e) {
    say(2, false, '수파베이스 프로젝트', e.message)
  }
  try {
    const a = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { disable_signup: true } })).data
    say(3, a?.disable_signup === true, '수파베이스에서 새 가입이 꺼져 있어요.', 'signup-off 명령을 실행해요.')
  } catch (e) {
    say(3, false, '새 가입', e.message)
  }
  // 4 버셀
  try {
    const user = (await vcApi(env, 'GET', '/v2/user', { fake: { user: { defaultTeamId: null } } })).data.user
    const scope = user.defaultTeamId ? `?teamId=${user.defaultTeamId}` : ''
    const proj = await vcApi(env, 'GET', `/v9/projects/${NAME}${scope}`, { ok: [404], fake: { targets: { production: { alias: [`${NAME}.vercel.app`] } } } })
    const aliases = (proj.data?.targets?.production?.alias ?? []).filter((x) => x.endsWith('.vercel.app')).sort((x, y) => x.length - y.length)
    let ok = false
    let why = proj.status === 404 ? '버셀 프로젝트가 없어요. vercel 명령을 실행해요.' : '아직 배포하지 않았어요. vercel 명령을 실행해요.'
    if (aliases[0]) {
      const url = `https://${aliases[0]}`
      if (DRY) {
        console.log(`[dry] GET ${url} 와 그 안의 화면 파일(assets/*.js)에서 '아이디' 로그인 문구와 수파베이스 주소를 찾아요.`)
        ok = true
      } else {
        const html = await fetch(url).then((r) => (r.ok ? r.text() : ''))
        const js = (html.match(/\/assets\/[^"']+\.js/) ?? [])[0]
        const code = js ? await fetch(new URL(js, url)).then((r) => r.text()) : ''
        ok = html.includes('id="root"') && code.includes('아이디') && Boolean(ref) && code.includes(`${ref}.supabase.co`)
        why = !html ? `${url} 이 열리지 않아요.` : !code.includes(`${ref}.supabase.co`) ? '배포에 수파베이스 주소가 들어 있지 않아요. 버셀 환경 변수를 넣은 뒤 다시 배포해요(vercel 명령).' : '로그인 화면이 아니에요.'
        if (ok) lines.push(`   주소: ${url}`)
      }
    }
    say(4, ok, '버셀 프로젝트 hospital 의 주소를 열면 로그인 화면이 나와요.', why)
  } catch (e) {
    say(4, false, '버셀', e.message)
  }
  try {
    const [r] = await sql(env, ref, `select count(*)::int as n from medipeople.accounts a left join medipeople.employees e on e.id = a.employee_id where a.email = ${q(`${OWNER_ID}@${LOGIN_DOMAIN}`)} and a.role = 'owner' and a.active and coalesce(e.status, '재직') <> '퇴사'`, [{ n: 1 }])
    say(5, r?.n === 1, 'owner 계정이 대표원장 역할로 있어요.', 'owner 명령으로 대표원장 계정을 만들어요.')
  } catch (e) {
    say(5, false, 'owner 계정', e.message)
  }
  console.log(lines.join('\n'))
}

const COMMANDS = { check, copy, supabase, sql: applySql, function: deployFunction, 'signup-off': signupOff, name: setName, owner, github, vercel, verify }
if (!COMMANDS[cmd]) fail(`모르는 명령: ${cmd}`)
try {
  await COMMANDS[cmd]()
  if (DRY) console.log('(--dry: 밖으로 보낸 요청은 없어요. 위 ✅ 는 보냈다면 나올 말이에요.)')
} catch (e) {
  fail(e.message)
}

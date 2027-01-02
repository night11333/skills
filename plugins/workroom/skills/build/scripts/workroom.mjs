// 업무 프로그램(workroom) 도구. 노드(Node.js 20.19 이상)만 있으면 돈다. 다른 패키지를 쓰지 않는다.
// 스킬 안(scripts/workroom.mjs)에서도, 프로그램 폴더 안(tools/workroom.mjs)에서도 같은 파일이 돈다.
// 쓰는 법: node workroom.mjs <명령> <프로그램 폴더> [값] [--dry]
//   check <폴더>                 폴더, .env 키 이름, 노드·깃, 지도 파일, 넣을 파일, 지금까지 한 단계를 본다(키 값은 보지 않는다)
//   copy <폴더>                  바탕 프로그램 파일과 이 도구를 넣고, CLAUDE.md 에 안내 한 토막을 더한다(스킬 안에서만)
//   config <폴더> [파일.json]    메뉴 설정을 검사하고 보여 준다. 파일을 주면 검사한 뒤 src/workroom.config.json 으로 넣는다
//   supabase <폴더> [--reuse]    수파베이스 프로젝트 workroom 을 서울 지역에 만들고 .env.local 에 주소와 공개 키를 적는다
//   sql <폴더>                   supabase/migrations 의 SQL 가운데 아직 넣지 않은 것을 넣고, 기록 표의 잠금을 확인한다
//   signup-off <폴더>            새 가입을 끈다
//   owner <폴더> [--reset]       아이디와 비밀번호를 정하는 입력 창을 띄워 내 계정을 만든다. --reset 은 잊은 비밀번호를 새로 정한다
//   add <폴더> <메뉴> 칸=값 …    기록 한 줄을 '아직 확인하지 않음'으로 넣는다(클로드가 말로 받은 것을 넣는 길)
//   list <폴더> [메뉴] [--unconfirmed]   기록을 최근 것부터 30줄까지 보여 준다
//   github <폴더>                깃허브 비공개 저장소 workroom 을 만들고 저장(커밋)해서 올린다(.env 는 올리지 않는다)
//   vercel <폴더>                버셀에 올리고 주소를 알려 준다. 주소에는 이름이 들어가지 않는다(wr-글자 6개). deploy 도 같은 명령이다
//   verify <폴더>                잠금, 새 가입, 계정, 검색 막기를 맞음/다름으로 보여 준다
// 바깥 연결(카톡 알림, 구글 연결, 텔레그램 봇 스킬이 쓴다)
//   fn <폴더> <함수 이름>        supabase/functions/<함수 이름> 을 수파베이스에 올린다
//   cron <폴더> <함수 이름> <HH:MM|off>   매일 그 시각(한국 시각)에 서버 함수를 부르게 한다
//   call <폴더> <함수 이름> [JSON|@파일]  서버 함수를 지금 한 번 불러 본다
//   tokens <폴더> <kakao|google|telegram> [--check] [--force]   .env 의 연결 값을 서버의 잠긴 표로 옮긴다. --check 는 날짜만 본다
//   log <폴더> [줄 수]           알림 기록을 새것부터 보여 준다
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
const HAS_PAYLOAD = existsSync(join(PAYLOAD, 'files', 'package.json')) // 스킬 안에서 도는지

const argv = process.argv.slice(2)
const DRY = argv.includes('--dry')
const REUSE = argv.includes('--reuse')
const RESET = argv.includes('--reset')
const [cmd, projectArg, ...rest] = argv.filter((a) => !a.startsWith('--'))

const SKILL = 'workroom'
const NAME = 'workroom' // 수파베이스 프로젝트와 깃허브 저장소의 이름
const REGION = 'ap-northeast-2' // 서울
const DEFAULT_ID = 'owner' // 입력 창의 아이디 칸에 미리 적어 두는 값
const LOGIN_DOMAIN = 'workroom.test' // src/domain/loginId.ts 와 같다
const toEmail = (id) => `${id}@${LOGIN_DOMAIN}`
const toId = (email) => String(email ?? '').toLowerCase().replace(`@${LOGIN_DOMAIN}`, '')
// 이 프로그램의 계정은 하나다. 아이디는 사람마다 달라서 이름이 아니라 '이 도구가 만든 첫 계정'으로 찾는다.
// 아이디가 owner 로 정해져 있던 때에 만든 프로그램은 그 계정을 먼저 본다. 텔레그램 스킬의 telegram_bot.sql 과 같은 규칙이다.
const OWNER_FROM = `from auth.users where lower(email) like '%@${LOGIN_DOMAIN}' order by (lower(email) = '${toEmail(DEFAULT_ID)}') desc, created_at, id limit 1`
const MAP_FILE = '내-일-AI-지도.md'
const CONFIG_PATH = 'src/workroom.config.json'

const lf = (buf) => buf.toString('utf8').replace(/\r\n/g, '\n')
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const q = (s) => `'${String(s).replace(/'/g, "''")}'`
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const fail = (msg) => {
  console.error(`❌ ${msg}`)
  process.exit(1)
}

/** 시험할 때만 쓰는 주소 바꾸기. 내 컴퓨터 주소만 받는다. */
function localOr(name, real) {
  const v = process.env[name]
  if (!v) return real
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(v)) fail(`${name} 은 시험용이에요. 내 컴퓨터 주소(http://127.0.0.1:포트)만 받아요.`)
  return v
}
const TEST_PROJECT_BASE = localOr('WR_PROJECT_BASE', null)
/** 프로젝트의 로그인·화면 API 주소 */
const projectBase = (ref) => TEST_PROJECT_BASE ?? `https://${ref}.supabase.co`

if (!cmd || !projectArg) fail('쓰는 법: node workroom.mjs <check|copy|config|supabase|sql|signup-off|owner|add|list|github|vercel|verify|fn|cron|call|tokens|log> <프로그램 폴더> [값] [--dry]')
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
  if (bad.length) fail(`.env 의 ${bad.map((n) => `${n}(${KEY_LABEL[keyState(env, n)]})`).join(', ')}. .env 파일에 그 키를 넣은 뒤 다시 해 주세요.`)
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

const SB = localOr('WR_SUPABASE_API', 'https://api.supabase.com')
const sbApi = (env, method, path, opts = {}) => http('수파베이스', method, `${SB}${path}`, { token: env.SUPABASE_ACCESS_TOKEN, ...opts })
async function sql(env, ref, query, fake = []) {
  const { data } = await sbApi(env, 'POST', `/v1/projects/${ref}/database/query`, { body: { query }, fake })
  return data ?? []
}

const GH = localOr('WR_GITHUB_API', 'https://api.github.com')
const ghApi = (env, method, path, opts = {}) =>
  http('깃허브', method, `${GH}${path}`, {
    token: env.GITHUB_TOKEN,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'workroom-skill', 'X-GitHub-Api-Version': '2022-11-28' },
    ...opts,
  })

const VC = localOr('WR_VERCEL_API', 'https://api.vercel.com')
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



/** 입력 창에 넣은 아이디를 다듬는다. { id } 또는 { problem } */
function checkId(input) {
  const id = String(input ?? '').trim().toLowerCase()
  if (!id) return { problem: '아이디를 넣어 주세요.' }
  if (id.includes('@')) return { problem: '이메일 말고 짧은 아이디로 정해요. 예: kim01' }
  if (!/^[a-z0-9]{3,20}$/.test(id)) return { problem: '아이디는 영어와 숫자로 3~20자예요. 한글, 빈칸, 기호는 넣을 수 없어요.' }
  return { id }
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

/** have 는 이미 있는 계정의 아이디. 있으면 비밀번호만 새로 정한다. */
const PAGE = (token, have) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${have ? '비밀번호 정하기' : '내 계정 만들기'}</title><style>
body{font-family:system-ui,'Malgun Gothic',sans-serif;background:#f4f7fb;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{background:#fff;border-radius:16px;box-shadow:0 4px 24px #0001;padding:32px;width:min(420px,90vw)}
h1{font-size:20px;margin:0 0 8px;color:#0b4f8a}p{color:#444;line-height:1.6;margin:0 0 16px}label{display:block;font-weight:600;margin:12px 0 6px}
input{width:100%;box-sizing:border-box;font-size:16px;padding:10px;border:1px solid #ccd;border-radius:8px}
button{margin-top:20px;width:100%;font-size:16px;padding:12px;border:0;border-radius:8px;background:#0b6bcb;color:#fff;font-weight:700;cursor:pointer}
button:disabled{background:#99b}.msg{margin-top:14px;font-weight:600}.bad{color:#c62828}.good{color:#1b7f3b}
</style></head><body><main>
<h1>${have ? '비밀번호 새로 정하기' : '내 계정 만들기'}</h1>
<p>${have ? `내 아이디는 <b>${have}</b> 예요. 새 비밀번호를 정해 주세요.` : '로그인할 때 쓸 아이디와 비밀번호를 정해 주세요.<br>아이디는 영어와 숫자로 3~20자예요.'}<br>비밀번호는 8자 이상, 글자와 숫자를 섞어요. 다른 서비스와 다른 비밀번호로 정해요.<br>이 창에 넣은 비밀번호는 채팅에 나오지 않아요.</p>
<form id="f">${have ? '' : `<label for="i">아이디</label><input id="i" value="${DEFAULT_ID}" maxlength="40" autocomplete="username" autocapitalize="none" spellcheck="false" required>`}<label for="a">비밀번호</label><input id="a" type="password" autocomplete="new-password" required>
<label for="b">비밀번호 한 번 더</label><input id="b" type="password" autocomplete="new-password" required>
<button id="go">${have ? '비밀번호 바꾸기' : '계정 만들기'}</button><div id="m" class="msg"></div></form>
<script>
const f=document.getElementById('f'),m=document.getElementById('m'),go=document.getElementById('go'),i=document.getElementById('i');
f.addEventListener('submit',async(e)=>{e.preventDefault();const a=document.getElementById('a').value,b=document.getElementById('b').value;
if(a!==b){m.className='msg bad';m.textContent='두 비밀번호가 달라요.';return}
go.disabled=true;m.className='msg';m.textContent='만드는 중이에요…';
try{const r=await fetch('/${token}/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:i?i.value:undefined,password:a})});const j=await r.json();
if(j.ok){m.className='msg good';m.textContent=j.message;f.querySelectorAll('input[type=password]').forEach(x=>x.value='');}else{m.className='msg bad';m.textContent=j.message;go.disabled=false}}
catch(err){m.className='msg bad';m.textContent='연결이 끊겼어요. 클로드 코드에 알려 주세요.';go.disabled=false}});
</script></main></body></html>`

function openBrowser(url) {
  if (process.env.WR_NO_BROWSER) return
  const opts = { detached: true, stdio: 'ignore' }
  try {
    if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '""', url], { ...opts, windowsVerbatimArguments: true }).unref()
    else if (process.platform === 'darwin') spawn('open', [url], opts).unref()
    else spawn('xdg-open', [url], opts).unref()
  } catch {
    // 주소를 화면에 내 두었으니 직접 열면 된다
  }
}


async function owner() {
  const { env, ref } = connectSupabase()
  const [row] = await sql(env, ref, `select email ${OWNER_FROM}`, [])
  let have = row?.email ? toId(row.email) : null
  if (have && !RESET) {
    console.log(`✅ 내 계정이 이미 있어요. 아이디 ${have}. 새로 만들지 않았어요. 비밀번호를 잊었으면 owner 명령에 --reset 을 붙여 새로 정해요.`)
    return
  }
  const changing = Boolean(have)
  if (DRY) {
    console.log(`[dry] 127.0.0.1 의 빈 포트에 입력 창을 열고 ${changing ? '새 비밀번호' : '아이디와 비밀번호'}를 받아 ${changing ? '바꿔요' : '내 계정을 만들어요'}.`)
    return
  }
  let busy = false
  const token = randomBytes(12).toString('hex')
  let finished = false
  const server = createServer((req, res) => {
    const send = (code, type, body) => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store' })
      res.end(body)
    }
    if (req.method === 'GET' && req.url === `/${token}`) return send(200, 'text/html; charset=utf-8', PAGE(token, changing ? have : null))
    if (req.method === 'POST' && req.url === `/${token}/submit`) {
      let raw = ''
      req.on('data', (c) => {
        raw += c
        if (raw.length > 10000) req.destroy()
      })
      req.on('end', async () => {
        const reply = (ok, message) => send(200, 'application/json; charset=utf-8', JSON.stringify({ ok, message }))
        if (finished) return reply(false, '이미 만들었어요. 이 창을 닫아 주세요.')
        if (busy) return reply(false, '앞에 넣은 것으로 만드는 중이에요. 잠깐 뒤에 다시 눌러 주세요.')
        let pw, typed
        try {
          ;({ password: pw, id: typed } = JSON.parse(raw))
        } catch {
          return reply(false, '요청을 읽지 못했어요.')
        }
        const named = changing ? { id: have } : checkId(typed)
        const problem = named.problem ?? passwordProblem(pw)
        if (problem) return reply(false, problem)
        const id = named.id
        // 계정은 만들었는데 그 뒤가 실패해 다시 누른 때. 다른 아이디로 계정이 하나 더 생기지 않게 막는다.
        if (have && id !== have) return reply(false, `아이디 ${have} 로 계정이 이미 만들어졌어요. 아이디 칸을 ${have} 로 두고 다시 눌러 주세요.`)
        busy = true
        try {
          const status = await makeOwner(env, ref, id, pw, () => (have = id))
          finished = true
          reply(true, `다 됐어요. 아이디 ${id} 로 로그인할 수 있어요. 이 창을 닫고 클로드 코드로 돌아가요.`)
          console.log(`✅ ${changing ? '비밀번호를 새로 정했어요' : '내 계정을 만들었어요'}. 아이디 ${id}, 로그인 확인: ${status === 'ok' ? '됨' : `안 됨(${status})`}. 비밀번호는 어디에도 적지 않았어요.`)
          setTimeout(() => process.exit(status === 'ok' ? 0 : 1), 300)
        } catch (e) {
          console.error(`❌ 계정을 만들지 못했어요.\n${e.message}`)
          reply(false, "계정을 만들지 못했어요. 채팅에 '입력 창 오류를 봐 줘'라고 보내 주세요.")
          if (/이미 있어요/.test(e.message)) setTimeout(() => process.exit(1), 300)
        } finally {
          busy = false
        }
      })
      return
    }
    send(404, 'text/plain; charset=utf-8', '없는 주소예요.')
  })
  server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/${token}`
    console.log(`${changing ? '비밀번호' : '아이디와 비밀번호'} 입력 창을 열었어요. 브라우저에 창이 뜨지 않으면 이 주소를 직접 여세요: ${url}`)
    console.log('입력을 기다려요(15분까지).')
    openBrowser(url)
  })
  setTimeout(() => {
    if (!finished) fail('15분 동안 입력을 받지 못해 창을 닫았어요. owner 명령을 다시 실행하면 새 창이 떠요.')
  }, 15 * 60 * 1000).unref?.()
  await new Promise(() => {})
}

/** 저장소에 올라가면 안 되는 파일인지 */
const isSecretFile = (p) => /(^|\/)\.env(\.(?!example$)[^/]*)?$/.test(p) || /(^|\/)\.env\.txt$/.test(p)

async function github() {
  const env = needKeys('GITHUB_TOKEN')
  const v = git('--version')
  if (v.code !== 0) fail('깃(Git)이 없어요. https://git-scm.com 에서 깃을 설치한 뒤 다시 해 주세요.')
  const ig = existsSync(join(project, '.gitignore')) ? lf(readFileSync(join(project, '.gitignore'))) : ''
  if (!/^\.env$/m.test(ig) || !/^\.env\.\*$/m.test(ig)) fail('.gitignore 에 .env 와 .env.* 줄이 없어요. 키가 깃허브에 올라갈 수 있어 멈췄어요. copy 명령을 먼저 실행해 주세요.')

  const me = (await ghApi(env, 'GET', '/user', { fake: { login: '<login>', id: 0, name: null } })).data
  const repoPath = `/repos/${me.login}/${NAME}`
  let repo = (await ghApi(env, 'GET', repoPath, { ok: [404], fake: null })).data
  if (repo && repo.message === 'Not Found') repo = null
  if (repo && !repo.private) fail(`깃허브에 공개 저장소 '${NAME}' 이 이미 있어요. 업무 프로그램은 비공개 저장소에 둬요. 그 저장소를 비공개로 바꾸거나(Settings > Change visibility) 이름을 바꾼 뒤 다시 해 주세요.`)
  if (!repo) {
    repo = (await ghApi(env, 'POST', '/user/repos', { body: { name: NAME, private: true, description: '업무 프로그램', auto_init: false }, fake: { private: true, clone_url: `https://github.com/<login>/${NAME}.git`, html_url: `https://github.com/<login>/${NAME}` } })).data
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
    const c = git('commit', '-m', '업무 프로그램 저장')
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
  if (push.code !== 0) fail(`깃허브에 올리지 못했어요. ${/rejected|fetch first|non-fast-forward/i.test(push.err) ? '깃허브에 이 폴더에 없는 내용이 먼저 올라가 있어요. 다른 컴퓨터에서 고친 것일 수 있어요. 컴퓨터 옮기기 스킬(move-computer)로 최신 코드를 받아 합쳐 주세요.' : '깃허브 키에 repo 권한이 있는지 봐 주세요.'}\n${push.err.replaceAll(env.GITHUB_TOKEN, '<키>').replaceAll(basic, '<키>')}`)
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
  const vcName = vercelName()
  const env = needKeys('VERCEL_TOKEN', 'SUPABASE_ACCESS_TOKEN')
  const local = readEnvFile('.env.local')
  if (!DRY && (!local.VITE_SUPABASE_URL || !local.VITE_SUPABASE_PUBLISHABLE_KEY)) fail('.env.local 에 수파베이스 주소와 공개 키가 없어요. supabase 명령을 먼저 해 주세요.')
  const user = (await vcApi(env, 'GET', '/v2/user', { fake: { user: { id: '<user>', defaultTeamId: '<team>' } } })).data.user
  const teamId = user.defaultTeamId ?? null
  const scope = teamId ? `teamId=${teamId}` : ''
  const withScope = (path) => `${path}${scope ? (path.includes('?') ? '&' : '?') + scope : ''}`

  const origin = git('remote', 'get-url', 'origin')
  const ghRepo = origin.code === 0 ? (origin.out.match(/github\.com[/:]([^/]+\/[^/.]+)/) ?? [])[1] : null

  let proj = (await vcApi(env, 'GET', withScope(`/v9/projects/${vcName}`), { ok: [404], fake: null })).data
  if (proj?.error) proj = null
  let linked = Boolean(proj?.link)
  if (!proj) {
    const base = { name: vcName, framework: 'vite' }
    try {
      proj = (await vcApi(env, 'POST', withScope('/v11/projects'), { body: ghRepo ? { ...base, gitRepository: { type: 'github', repo: ghRepo } } : base, fake: { id: '<project>', name: vcName, link: ghRepo ? {} : undefined } })).data
      linked = Boolean(ghRepo)
    } catch (e) {
      if (!ghRepo) throw e
      // 버셀이 깃허브 저장소를 볼 권한이 없으면 저장소 연결 없이 만든다
      console.log(`⚠️ 버셀이 깃허브 저장소 ${ghRepo} 를 열지 못했어요. 저장소 연결 없이 만들어요. (${e.message.slice(0, 160)})`)
      proj = (await vcApi(env, 'POST', withScope('/v11/projects'), { body: base })).data
      linked = false
    }
    console.log(`✅ 버셀 프로젝트 '${vcName}' 을 만들었어요${linked ? `(깃허브 ${ghRepo} 와 이음)` : ''}.`)
  } else {
    console.log(`이미 있는 버셀 프로젝트 '${vcName}' 을 써요.`)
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
    writeFileSync(join(project, '.vercel', 'project.json'), JSON.stringify({ projectId: proj.id, orgId: teamId ?? user.id, projectName: vcName }, null, 2) + '\n')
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
  const dep = (await vcApi(env, 'POST', withScope('/v13/deployments?skipAutoDetectionConfirmation=1'), { body: { name: vcName, project: proj.id, target: 'production', files: entries, projectSettings: { framework: 'vite' } }, fake: { id: '<deployment>', readyState: 'READY', alias: [`${vcName}.vercel.app`] } })).data
  console.log('배포를 시작했어요. 2~5분 걸려요.')
  let d = dep
  for (let i = 0; i < 120 && !['READY', 'ERROR', 'CANCELED'].includes(d.readyState); i++) {
    await sleep(5000)
    d = (await vcApi(env, 'GET', withScope(`/v13/deployments/${dep.id}`))).data
    if (i % 6 === 5) console.log(`  배포 중… (${d.readyState})`)
  }
  if (d.readyState !== 'READY') fail(`배포가 끝나지 않았어요(${d.readyState}). 버셀 화면의 배포 기록에서 오류를 볼 수 있어요: ${d.inspectorUrl ?? 'https://vercel.com/dashboard'}`)

  const p2 = (await vcApi(env, 'GET', withScope(`/v9/projects/${proj.id}`), { fake: { targets: { production: { alias: [`${vcName}.vercel.app`] } } } })).data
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
  if (!linked) console.log(`⚠️ 버셀이 깃허브 저장소와 이어지지 않았어요. 지금 주소는 열리지만, 깃허브에 올릴 때 자동으로 다시 배포되지 않아요. https://github.com/apps/vercel/installations/new 에서 버셀이 '${vcName}' 저장소를 볼 수 있게 허락한 뒤 vercel 명령을 다시 실행해요.`)
}

// ---------------------------------------------------------------------------
// 파일
// ---------------------------------------------------------------------------

function needPayload() {
  if (!HAS_PAYLOAD) fail('이 명령은 바탕을 만드는 스킬(/workroom:build) 안에서만 돌아요.')
}

function payloadFiles() {
  const root = join(PAYLOAD, 'files')
  const out = []
  const walk = (d) => {
    for (const n of readdirSync(d).sort()) {
      const p = join(d, n)
      if (statSync(p).isDirectory()) walk(p)
      else out.push(relative(root, p).replace(/\\/g, '/'))
    }
  }
  walk(root)
  return out
}

/** 파일마다 지금 상태: add(새로 넣음), same(이미 넣음), exists(같은 이름의 다른 파일이 있음) */
function states() {
  return payloadFiles().map((path) => {
    const p = join(project, path)
    if (!existsSync(p)) return { path, state: 'add' }
    return { path, state: lf(readFileSync(p)) === lf(readFileSync(join(PAYLOAD, 'files', path))) ? 'same' : 'exists' }
  })
}

const BLOCK_START = '<!-- workroom:start -->'
const BLOCK_END = '<!-- workroom:end -->'

/** CLAUDE.md 에 안내 한 토막을 넣는다. 이미 있는 다른 글은 건드리지 않는다. */
function writeClaudeBlock() {
  const block = `${BLOCK_START}\n${lf(readFileSync(join(PAYLOAD, 'CLAUDE.block.md'))).trim()}\n${BLOCK_END}`
  const p = join(project, 'CLAUDE.md')
  if (!existsSync(p)) {
    writeFileSync(p, `${block}\n`)
    return 'new'
  }
  const now = lf(readFileSync(p))
  const s = now.indexOf(BLOCK_START)
  const e = now.indexOf(BLOCK_END)
  if (s >= 0 && e > s) {
    const next = now.slice(0, s) + block + now.slice(e + BLOCK_END.length)
    if (next === now) return 'same'
    writeFileSync(p, next)
    return 'updated'
  }
  writeFileSync(p, `${now.replace(/\n*$/, '\n')}\n${block}\n`)
  return 'added'
}

// ---------------------------------------------------------------------------
// 메뉴 설정(src/workroom.config.json)
// ---------------------------------------------------------------------------

const COLUMN_TYPES = ['text', 'longtext', 'date', 'select', 'check']
const TYPE_LABEL = { text: '짧은 글', longtext: '긴 글', date: '날짜(YYYY-MM-DD)', select: '고르기', check: '예/아니오' }
const CARD_TYPES = ['unconfirmed', 'upcoming', 'recent', 'later', 'calendar', 'mail']
const RESERVED = new Set(['dashboard', 'settings', 'login', 'new', 'later'])
const KEY_RE = /^[a-z][a-z0-9_]{1,23}$/
const WEEK = ['일', '월', '화', '수', '목', '금', '토']
const todayKst = () => new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10)
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s
const weekday = (ymd) => WEEK[new Date(`${ymd}T00:00:00Z`).getUTCDay()]

/** 설정이 약속과 다른 곳을 글로 돌려준다. 없으면 빈 목록. */
function configProblems(cfg) {
  const out = []
  const str = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max
  if (!cfg || typeof cfg !== 'object' || Array.isArray(cfg)) return ['설정 파일이 { } 로 시작하는 JSON 이 아니에요.']
  if (!str(cfg.title, 30)) out.push('title: 프로그램 이름을 30자 안으로 적어요.')
  if (!Array.isArray(cfg.menus) || cfg.menus.length < 1 || cfg.menus.length > 8) return [...out, 'menus: 메뉴를 1개에서 8개까지 적어요.']
  const keys = new Set()
  const labels = new Set()
  cfg.menus.forEach((m, i) => {
    const at = `menus[${i}]${typeof m?.label === 'string' ? `(${m.label})` : ''}`
    if (!m || typeof m !== 'object') return out.push(`${at}: 메뉴가 { } 꼴이 아니에요.`)
    if (!KEY_RE.test(m.key ?? '')) out.push(`${at}.key: 영어 소문자로 시작하는 2~24자(소문자, 숫자, _)로 적어요.`)
    else if (RESERVED.has(m.key)) out.push(`${at}.key: '${m.key}' 는 프로그램이 이미 쓰는 이름이에요. 다른 이름으로 적어요.`)
    else if (keys.has(m.key)) out.push(`${at}.key: '${m.key}' 가 두 번 나와요.`)
    keys.add(m.key)
    if (!str(m.label, 12)) out.push(`${at}.label: 메뉴 이름을 12자 안으로 적어요.`)
    else if (labels.has(m.label)) out.push(`${at}.label: '${m.label}' 이 두 번 나와요.`)
    labels.add(m.label)
    if (m.when === 'later') {
      if (m.say !== undefined && !str(m.say, 200)) out.push(`${at}.say: 클로드에게 보낼 말을 200자 안으로 적어요.`)
      return
    }
    if (m.when !== 'now') return out.push(`${at}.when: 'now'(지금 만드는 메뉴)나 'later'(나중에) 가운데 하나예요.`)
    if (!Array.isArray(m.columns) || m.columns.length < 1 || m.columns.length > 8) return out.push(`${at}.columns: 칸을 1개에서 8개까지 적어요.`)
    const ck = new Set()
    const cl = new Set()
    m.columns.forEach((c, j) => {
      const cat = `${at}.columns[${j}]${typeof c?.label === 'string' ? `(${c.label})` : ''}`
      if (!c || typeof c !== 'object') return out.push(`${cat}: 칸이 { } 꼴이 아니에요.`)
      if (!KEY_RE.test(c.key ?? '')) out.push(`${cat}.key: 영어 소문자로 시작하는 2~24자로 적어요.`)
      else if (ck.has(c.key)) out.push(`${cat}.key: '${c.key}' 가 두 번 나와요.`)
      ck.add(c.key)
      if (!str(c.label, 12)) out.push(`${cat}.label: 칸 이름을 12자 안으로 적어요.`)
      else if (cl.has(c.label)) out.push(`${cat}.label: '${c.label}' 이 두 번 나와요.`)
      cl.add(c.label)
      if (!COLUMN_TYPES.includes(c.type)) out.push(`${cat}.type: ${COLUMN_TYPES.join(', ')} 가운데 하나예요.`)
      if (c.type === 'select' && !(Array.isArray(c.options) && c.options.length >= 2 && c.options.length <= 12 && c.options.every((o) => str(o, 20)) && new Set(c.options).size === c.options.length)) out.push(`${cat}.options: 고를 것을 2개에서 12개까지, 겹치지 않게 적어요.`)
      if (c.required !== undefined && typeof c.required !== 'boolean') out.push(`${cat}.required: true 나 false 예요.`)
    })
    for (const f of ['titleField', 'dateField']) if (m[f] !== undefined && !ck.has(m[f])) out.push(`${at}.${f}: '${m[f]}' 라는 칸이 없어요.`)
    if (m.dateField !== undefined && m.columns.find((c) => c?.key === m.dateField)?.type !== 'date') out.push(`${at}.dateField: 날짜 칸을 가리켜야 해요.`)
    if (m.calendar !== undefined && typeof m.calendar !== 'boolean') out.push(`${at}.calendar: true 나 false 예요.`)
    else if (m.calendar === true && m.dateField === undefined) out.push(`${at}.calendar: 구글 캘린더에 올리려면 dateField 가 있어야 해요.`)
  })
  const nowMenus = cfg.menus.filter((m) => m?.when === 'now')
  if (!nowMenus.length) out.push("menus: 'now' 메뉴가 하나는 있어야 해요.")
  if (cfg.cards !== undefined && !(Array.isArray(cfg.cards) && cfg.cards.length <= 6)) return [...out, 'cards: 대시보드 카드는 6개까지 적어요.']
  ;(cfg.cards ?? []).forEach((c, i) => {
    const at = `cards[${i}]${typeof c?.title === 'string' ? `(${c.title})` : ''}`
    if (!c || typeof c !== 'object') return out.push(`${at}: 카드가 { } 꼴이 아니에요.`)
    if (!CARD_TYPES.includes(c.type)) return out.push(`${at}.type: ${CARD_TYPES.join(', ')} 가운데 하나예요.`)
    if (!str(c.title, 20)) out.push(`${at}.title: 카드 이름을 20자 안으로 적어요.`)
    if (c.type === 'upcoming' || c.type === 'recent') {
      const m = nowMenus.find((x) => x.key === c.menu)
      if (!m) out.push(`${at}.menu: 'now' 메뉴의 key 를 적어요.`)
      else if (c.type === 'upcoming' && !m.dateField) out.push(`${at}.menu: '${m.label}' 메뉴에 dateField 가 있어야 다가오는 것을 고를 수 있어요.`)
    }
    if (c.type === 'upcoming' && !(Number.isInteger(c.days) && c.days >= 1 && c.days <= 60)) out.push(`${at}.days: 1에서 60 사이의 숫자예요.`)
    if (c.type === 'later' && c.note !== undefined && !str(c.note, 60)) out.push(`${at}.note: 60자 안으로 적어요.`)
    if (c.type === 'calendar' && c.days !== undefined && !(Number.isInteger(c.days) && c.days >= 1 && c.days <= 14)) out.push(`${at}.days: 1에서 14 사이의 숫자예요.`)
    if (c.type === 'mail' && c.max !== undefined && !(Number.isInteger(c.max) && c.max >= 1 && c.max <= 10)) out.push(`${at}.max: 1에서 10 사이의 숫자예요.`)
  })
  return out
}

function parseConfig(path) {
  if (!existsSync(path)) fail(`${path} 가 없어요.`)
  let cfg
  try {
    cfg = JSON.parse(lf(readFileSync(path)).replace(/^\uFEFF/, ''))
  } catch (e) {
    fail(`${path} 를 JSON 으로 읽지 못했어요. 쉼표나 따옴표가 빠졌는지 봐 주세요. (${e.message})`)
  }
  const problems = configProblems(cfg)
  if (problems.length) fail(`메뉴 설정에 고칠 곳이 ${problems.length}군데 있어요. 넣지 않았어요.\n${problems.map((p) => `  - ${p}`).join('\n')}`)
  return cfg
}
const readConfig = () => parseConfig(join(project, CONFIG_PATH))

function showConfig(cfg) {
  const today = todayKst()
  console.log(`프로그램 이름: ${cfg.title}`)
  console.log(`오늘(한국 시각): ${today} (${weekday(today)})`)
  console.log('메뉴 [부를 이름]')
  for (const m of cfg.menus) {
    console.log(`- ${m.label} [${m.key}] ${m.when === 'now' ? '지금' : '나중에'}`)
    if (m.when !== 'now') continue
    for (const c of m.columns) console.log(`    ${c.label} [${c.key}] ${TYPE_LABEL[c.type]}${c.type === 'select' ? `: ${c.options.join(', ')}` : ''}${c.required ? ' (꼭 넣음)' : ''}`)
  }
  console.log(`대시보드 카드: ${(cfg.cards ?? []).map((c) => c.title).join(' / ') || '없음'}`)
}

function config() {
  const file = rest[0]
  if (!file) return showConfig(readConfig())
  const src = existsSync(resolve(file)) ? resolve(file) : resolve(project, file)
  const cfg = parseConfig(src)
  const dst = join(project, CONFIG_PATH)
  if (DRY) console.log(`[dry] 검사를 통과했어요. ${CONFIG_PATH} 에 넣지는 않았어요.`)
  else {
    mkdirSync(dirname(dst), { recursive: true })
    writeFileSync(dst, `${JSON.stringify(cfg, null, 2)}\n`)
    console.log(`✅ 메뉴 설정을 검사하고 ${CONFIG_PATH} 에 넣었어요.`)
  }
  showConfig(cfg)
}

// ---------------------------------------------------------------------------
// 명령
// ---------------------------------------------------------------------------

function check() {
  const node = process.version
  const nodeOk = versionOk(node, [22, 12]) || (versionOk(node, [20, 19]) && !versionOk(node, [21]))
  console.log(`노드(Node.js): ${node}${nodeOk ? '' : ' → 20.19 이상(권장 22 LTS)이 필요해요'}`)
  const g = run('git', ['--version'])
  console.log(`깃(Git): ${g.code === 0 ? g.out.replace('git version ', '') : '없음 (깃허브에 저장할 때만 필요해요)'}`)
  if (/onedrive|google drive|구글 드라이브/i.test(project)) console.log(`⚠️ 폴더가 원드라이브·구글 드라이브 안에 있어요(${project}). 파일이 잠겨 설치가 실패하기 쉬워요. C:\\workroom 처럼 밖에 있는 폴더를 권해요.`)
  console.log(`지도 파일(${MAP_FILE}): ${existsSync(join(project, MAP_FILE)) ? '있음' : '없음 → /workroom:interview 를 먼저 해요'}`)

  const env = readEnvFile('.env')
  console.log(`\n.env: ${existsSync(join(project, '.env')) ? '있음' : '없음'}${existsSync(join(project, '.env.txt')) ? ' (.env.txt 가 있어요. 이름을 .env 로 바꿔야 해요)' : ''}`)
  console.log(`  SUPABASE_ACCESS_TOKEN: ${KEY_LABEL[keyState(env, 'SUPABASE_ACCESS_TOKEN')]} (꼭 필요해요. 자료를 두는 곳이에요)`)
  console.log(`  VERCEL_TOKEN: ${KEY_LABEL[keyState(env, 'VERCEL_TOKEN')]} (있으면 인터넷에 올려 휴대폰에서도 열어요)`)
  console.log(`  GITHUB_TOKEN: ${KEY_LABEL[keyState(env, 'GITHUB_TOKEN')]} (있으면 깃허브 비공개 저장소에 저장해요)`)
  console.log(`CLAUDE.md: ${existsSync(join(project, 'CLAUDE.md')) ? (lf(readFileSync(join(project, 'CLAUDE.md'))).includes(BLOCK_START) ? '있음(업무 프로그램 안내가 들어 있음)' : '있음') : '없음'}`)

  if (HAS_PAYLOAD) {
    const list = states()
    for (const [k, label] of [['add', '새로 넣을 파일'], ['same', '이미 넣은 파일'], ['exists', '넣은 뒤에 바뀌었거나 같은 이름의 다른 파일']]) {
      const these = list.filter((f) => f.state === k)
      if (these.length) console.log(`${k === 'add' ? '\n' : ''}${label} ${these.length}개`)
    }
  }

  const local = readEnvFile('.env.local')
  console.log('\n지금까지 한 것')
  console.log(`  바탕 파일: ${existsSync(join(project, 'package.json')) && existsSync(join(project, 'tools', 'workroom.mjs')) ? '넣음' : '아직'}`)
  console.log(`  부품 설치(node_modules): ${existsSync(join(project, 'node_modules')) ? '함' : '아직'}`)
  let cfgLine = '아직'
  if (existsSync(join(project, CONFIG_PATH))) {
    try {
      const cfg = JSON.parse(lf(readFileSync(join(project, CONFIG_PATH))))
      const n = configProblems(cfg).length
      cfgLine = n ? `고칠 곳 ${n}군데 (config 명령으로 봐요)` : `있음 (${cfg.menus.map((m) => m.label).join(', ')})`
    } catch {
      cfgLine = 'JSON 으로 읽지 못함'
    }
  }
  console.log(`  메뉴 설정(${CONFIG_PATH}): ${cfgLine}`)
  console.log(`  수파베이스 연결(.env.local): ${local.VITE_SUPABASE_URL ? `함 (프로젝트 ${projectRef(local)})` : '아직'}`)
  const isRepo = existsSync(join(project, '.git'))
  const origin = isRepo ? git('remote', 'get-url', 'origin') : { code: 1 }
  console.log(`  깃 저장소: ${isRepo ? `있음${origin.code === 0 ? `, 올리는 곳 ${origin.out}` : ', 올리는 곳 없음'}` : '아직'}`)
  console.log(`  버셀 연결(.vercel/project.json): ${existsSync(join(project, '.vercel', 'project.json')) ? '함' : '아직'}`)
}

function copy() {
  needPayload()
  const list = states()
  const mergeDir = join(project, '.skill-merge', SKILL)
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
      if (f.path === CONFIG_PATH) continue // 내 메뉴 설정은 덮지 않는다
      const to = join(mergeDir, f.path)
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(src, `${to}.next`)
      merges.push(f.path)
    }
  }
  // 이 도구를 프로그램 폴더에도 둔다. 나중에 클로드가 기록을 넣고 다시 올릴 때 쓴다.
  mkdirSync(join(project, 'tools'), { recursive: true })
  copyFileSync(fileURLToPath(import.meta.url), join(project, 'tools', 'workroom.mjs'))
  const claude = writeClaudeBlock()
  console.log(`✅ 새 파일 ${added}개를 넣었어요. 도구는 tools/workroom.mjs 에 뒀어요. .env 는 건드리지 않았어요.`)
  console.log(`✅ CLAUDE.md: ${{ new: '새로 만들었어요', added: '끝에 업무 프로그램 안내를 더했어요(있던 글은 그대로예요)', updated: '업무 프로그램 안내만 새 것으로 바꿨어요', same: '이미 들어 있어요' }[claude]}.`)
  if (gitignoreLines > 0) console.log(`✅ 이미 있던 .gitignore 에 ${gitignoreLines}줄을 더했어요(.env 가 깃허브에 올라가지 않게).`)
  if (merges.length) {
    console.log(`⚠️ 넣은 뒤에 바뀌었거나 같은 이름의 다른 파일이 있어 덮지 않은 파일 ${merges.length}개. 바탕 파일은 .skill-merge/${SKILL}/<파일>.next 에 있어요.`)
    for (const m of merges) console.log(`  ${m}`)
  }
  const ig = existsSync(join(project, '.gitignore')) ? lf(readFileSync(join(project, '.gitignore'))) : ''
  if (!/^\.env$/m.test(ig)) console.log('⚠️ .gitignore 에 .env 줄이 없어요. github 명령 전에 꼭 더해야 해요.')
}

const BASE_SQL = '0001_workroom.sql'
const TRACK = 'create schema if not exists workroom_private; revoke all on schema workroom_private from public, anon, authenticated; create table if not exists workroom_private.skill_sql (name text primary key, hash text not null, applied_at timestamptz not null default now());'
const LOCK_SQL = "select c.relrowsecurity as rls, has_table_privilege('anon', 'public.records', 'select') as anon_read, (select count(*)::int from pg_policies p where p.schemaname = 'public' and p.tablename = 'records') as policies from pg_class c where c.oid = 'public.records'::regclass"

async function applySql() {
  const { env, ref } = connectSupabase()
  const dir = join(project, 'supabase', 'migrations')
  if (!existsSync(dir)) fail('supabase/migrations 폴더가 없어요. copy 명령을 먼저 해 주세요.')
  const files = readdirSync(dir).filter((f) => /^[\w.-]+\.sql$/.test(f)).sort()
  if (!files.length) fail('supabase/migrations 폴더에 SQL 파일이 없어요.')
  const [state] = await sql(env, ref, "select to_regclass('public.records') is not null as base, to_regclass('workroom_private.skill_sql') is not null as track", [{ base: false, track: false }])
  const done = new Map()
  if (state?.track) for (const r of await sql(env, ref, 'select name, hash from workroom_private.skill_sql')) done.set(r.name, r.hash)
  if (state?.base && !done.size) fail("이 수파베이스 프로젝트에 'records' 표가 이미 있는데, 이 도구가 넣은 기록이 없어요. 다른 프로그램이 쓰는 프로젝트일 수 있어요. 넣지 않았어요. 업무 프로그램만 쓰는 프로젝트를 새로 만들어 주세요.")
  let n = 0
  for (const name of files) {
    const text = lf(readFileSync(join(dir, name)))
    const h = hash(text)
    if (done.has(name)) {
      if (done.get(name) !== h) console.log(`⚠️ ${name} 은 이미 넣은 뒤에 내용이 바뀌었어요. 다시 넣지 않았어요. 바꿀 것은 새 번호의 파일로 만들어요.`)
      continue
    }
    try {
      // 파일 하나와 기록 한 줄을 한 묶음으로 넣는다. 중간에 실패하면 하나도 들어가지 않는다.
      await sql(env, ref, `begin;\n${text}\n${TRACK}\ninsert into workroom_private.skill_sql (name, hash) values (${q(name)}, ${q(h)});\ncommit;`)
    } catch (e) {
      fail(`${name} 을 넣지 못했어요. 이 파일은 하나도 들어가지 않았어요.\n${e.message}`)
    }
    console.log(`✅ ${name} 을 넣었어요.`)
    n++
  }
  if (!n) console.log('✅ DB 에 새로 넣을 것이 없어요(이미 넣었어요).')
  await sql(env, ref, "notify pgrst, 'reload schema';")
  const locked = (l) => Boolean(l?.rls) && !l.anon_read && l.policies > 0
  let [lock] = await sql(env, ref, LOCK_SQL, [{ rls: true, anon_read: false, policies: 4 }])
  if (!locked(lock) && files.includes(BASE_SQL)) {
    // 바탕 SQL 은 여러 번 넣어도 되게 쓰여 있다. 다시 넣으면 잠금과 권한이 처음대로 돌아온다.
    console.log('⚠️ 기록 표의 잠금이 풀려 있어요. 바탕 SQL 을 다시 넣어 잠글게요.')
    await sql(env, ref, `begin;\n${lf(readFileSync(join(dir, BASE_SQL)))}\ncommit;`)
    ;[lock] = await sql(env, ref, LOCK_SQL, [{ rls: true, anon_read: false, policies: 4 }])
  }
  if (!locked(lock)) fail('기록 표(records)의 잠금이 풀려 있어요. 로그인하지 않은 사람이 읽을 수 있을지 몰라요. 프로그램을 올리지 말고 SQL 파일의 잠금 줄(row level security, revoke)을 확인해 주세요.')
  console.log('✅ 기록 표에 잠금이 걸려 있어요. 로그인한 내가 내 기록만 읽고 고쳐요.')
}

async function signupOff() {
  const { env, ref } = connectSupabase()
  const after = await authConfig(env, ref, null)
  if (after.disable_signup !== true) fail('새 가입을 끄지 못했어요. 수파베이스 화면 Authentication > Sign In / Providers 에서 Allow new users to sign up 을 끄고 저장해 주세요.')
  console.log('✅ 새 가입을 껐어요. 이 프로그램에는 내 계정 하나만 있어요.')
}

/** made 는 계정이 생긴 것을 확인한 바로 그때 부른다. */
async function makeOwner(env, ref, id, password, made) {
  const email = toEmail(id)
  const keys = await projectKeys(env, ref)
  const base = projectBase(ref)
  const adminHeaders = { apikey: keys.secret, Authorization: `Bearer ${keys.secret}` }
  try {
    await http('수파베이스 로그인', 'POST', `${base}/auth/v1/admin/users`, { headers: adminHeaders, body: { email, password, email_confirm: true }, fake: { id: '<user-id>' } })
  } catch (e) {
    if (!/already|registered|exists/i.test(e.message)) throw e
    // 이미 있는 계정이면(--reset) 비밀번호만 새로 정한다
    const [found] = await sql(env, ref, `select id from auth.users where lower(email) = ${q(email)}`)
    if (!found?.id) throw e
    await http('수파베이스 로그인', 'PUT', `${base}/auth/v1/admin/users/${found.id}`, { headers: adminHeaders, body: { password, email_confirm: true } })
  }
  made()
  // 만든 아이디와 비밀번호로 실제로 들어가서 기록 표를 읽어 본다
  const { data: session } = await http('수파베이스 로그인', 'POST', `${base}/auth/v1/token?grant_type=password`, { headers: { apikey: keys.publishable }, body: { email, password }, fake: { access_token: '<token>' } })
  const read = await http('수파베이스 화면 API', 'GET', `${base}/rest/v1/records?select=id&limit=1`, { headers: { apikey: keys.publishable, Authorization: `Bearer ${session.access_token}` }, ok: [400, 401, 403, 404], fake: [] })
  return read.status === 200 ? 'ok' : `기록 표를 읽지 못함 ${read.status}`
}

// ---------------------------------------------------------------------------
// 말로 받은 기록 넣기와 보기
// ---------------------------------------------------------------------------

function findMenu(cfg, word) {
  const m = cfg.menus.find((x) => x.key === word || x.label === word)
  if (!m) fail(`'${word}' 메뉴가 없어요. 있는 메뉴: ${cfg.menus.map((x) => `${x.label}[${x.key}]`).join(', ')}`)
  if (m.when !== 'now') fail(`'${m.label}' 메뉴는 아직 만들지 않았어요. 메뉴 설정에서 'now' 로 바꾸고 칸을 정한 뒤에 넣을 수 있어요.`)
  return m
}

function parseValue(c, raw) {
  if (c.type === 'date') {
    if (!isDate(raw)) fail(`'${c.label}' 칸은 날짜예요. 2026-03-09 꼴로 적어요. 받은 값: ${raw}`)
    return raw
  }
  if (c.type === 'select') {
    if (!c.options.includes(raw)) fail(`'${c.label}' 칸은 ${c.options.join(', ')} 가운데 하나예요. 받은 값: ${raw}`)
    return raw
  }
  if (c.type === 'check') {
    if (/^(예|네|true|yes|y|1)$/i.test(raw)) return true
    if (/^(아니오|아니요|false|no|n|0)$/i.test(raw)) return false
    fail(`'${c.label}' 칸은 예나 아니오로 적어요. 받은 값: ${raw}`)
  }
  const max = c.type === 'longtext' ? 5000 : 200
  if (raw.length > max) fail(`'${c.label}' 칸은 ${max}자까지예요. 지금 ${raw.length}자예요.`)
  return raw
}

function describe(menu, data) {
  const parts = []
  for (const c of menu.columns) {
    const v = data?.[c.key]
    if (v === undefined || v === null || v === '') continue
    let text = String(v)
    if (c.type === 'date' && isDate(text)) text = `${text}(${weekday(text)})`
    else if (c.type === 'check') text = v === true ? '예' : '아니오'
    else if (text.length > 60) text = `${text.slice(0, 60)}…`
    parts.push(`${c.label} ${text}`)
  }
  return parts.join(', ') || '(빈 기록)'
}

/** 기록 표에 보내는 SQL. 표가 아직 없으면 쉬운 말로 알린다. */
async function recordsSql(env, ref, query, fake) {
  try {
    return await sql(env, ref, query, fake)
  } catch (e) {
    if (/relation .*records.* does not exist|42P01/.test(e.message)) fail('기록 표가 아직 없어요. sql 명령을 먼저 해 주세요.')
    throw e
  }
}

async function add() {
  const cfg = readConfig()
  if (!rest[0]) fail('쓰는 법: node workroom.mjs add <폴더> <메뉴> 칸=값 칸=값 …  (칸과 메뉴는 config 명령으로 봐요)')
  const menu = findMenu(cfg, rest[0])
  const data = {}
  for (const pair of rest.slice(1)) {
    const i = pair.indexOf('=')
    if (i < 1) fail(`'${pair}' 는 칸=값 꼴로 적어요. 예: date=2026-03-09`)
    const name = pair.slice(0, i).trim()
    const raw = pair.slice(i + 1).trim()
    const c = menu.columns.find((x) => x.key === name || x.label === name)
    if (!c) fail(`'${menu.label}' 메뉴에 '${name}' 칸이 없어요. 있는 칸: ${menu.columns.map((x) => `${x.label}[${x.key}]`).join(', ')}`)
    if (raw !== '') data[c.key] = parseValue(c, raw)
  }
  const missing = menu.columns.filter((c) => c.required && data[c.key] === undefined)
  if (missing.length) fail(`꼭 넣어야 하는 칸이 빠졌어요: ${missing.map((c) => c.label).join(', ')}. 지어내지 말고 사용자에게 물어봐 주세요.`)
  if (!Object.keys(data).length) fail('넣을 값이 없어요.')
  const { env, ref } = connectSupabase()
  const rows = await recordsSql(env, ref, `insert into public.records (owner, menu, data, confirmed, source) select u.id, ${q(menu.key)}, ${q(JSON.stringify(data))}::jsonb, false, 'claude' from (select id ${OWNER_FROM}) u returning id`, [{ id: '<id>' }])
  if (!rows.length) fail('내 계정이 없어요. owner 명령으로 먼저 계정을 만들어 주세요.')
  console.log(`✅ '${menu.label}'에 넣었어요: ${describe(menu, data)}`)
  console.log("   '아직 확인하지 않음'으로 들어갔어요. 프로그램에서 읽어 보고 [확인]을 눌러요.")
}

async function list() {
  const cfg = readConfig()
  const menu = rest[0] ? findMenu(cfg, rest[0]) : null
  const only = argv.includes('--unconfirmed')
  const { env, ref } = connectSupabase()
  const rows = await recordsSql(env, ref, `select menu, data, confirmed, source, created_at from public.records where owner = (select id ${OWNER_FROM})${menu ? ` and menu = ${q(menu.key)}` : ''}${only ? ' and not confirmed' : ''} order by created_at desc limit 30`, [])
  const today = todayKst()
  console.log(`오늘(한국 시각): ${today} (${weekday(today)})`)
  if (!rows.length) return console.log(`${menu ? `'${menu.label}'에 ` : ''}${only ? '확인을 기다리는 ' : ''}기록이 없어요.`)
  for (const r of rows) {
    const m = cfg.menus.find((x) => x.key === r.menu)
    const body = m?.columns ? describe(m, r.data) : JSON.stringify(r.data)
    console.log(`- [${m?.label ?? r.menu}] ${body}${r.confirmed ? '' : ' (아직 확인하지 않음)'}${r.source === 'claude' ? ' (클로드가 넣음)' : ''}`)
  }
  if (rows.length === 30) console.log('최근 30줄까지만 보여 줬어요.')
}

// ---------------------------------------------------------------------------
// 확인
// ---------------------------------------------------------------------------

async function verify() {
  const env = needKeys('SUPABASE_ACCESS_TOKEN')
  const lines = []
  let n = 0
  let bad = 0
  /** ok: true 맞음, false 다름, null 건너뜀 */
  const say = (ok, text, why) => {
    n++
    if (ok === false) bad++
    lines.push(`${n}) ${ok === null ? '건너뜀' : ok ? '맞음' : '다름'}  ${text}${ok !== true && why ? `\n   → ${why}` : ''}`)
  }
  const local = readEnvFile('.env.local')
  const ref = projectRef(local) ?? (DRY ? '<ref>' : null)
  if (!ref) fail('.env.local 에 수파베이스 주소가 없어요. supabase 명령을 먼저 해 주세요.')

  try {
    const all = (await sbApi(env, 'GET', '/v1/projects', { fake: [{ ref, name: NAME, region: REGION }] })).data ?? []
    const p = all.find((x) => (x.ref ?? x.id) === ref)
    say(Boolean(p) && p.region === REGION, '수파베이스 프로젝트가 서울 지역에 있어요.', !p ? '이 계정에서 연결된 프로젝트를 찾지 못했어요.' : `지역이 ${p.region} 이에요.`)
  } catch (e) {
    say(false, '수파베이스 프로젝트', e.message)
  }
  try {
    const [lock] = await sql(env, ref, LOCK_SQL, [{ rls: true, anon_read: false, policies: 4 }])
    const keys = await projectKeys(env, ref)
    const anon = await http('수파베이스 화면 API', 'GET', `${projectBase(ref)}/rest/v1/records?select=id&limit=1`, { headers: { apikey: keys.publishable }, ok: [400, 401, 403, 404], fake: [] })
    const leaked = anon.status === 200 && Array.isArray(anon.data) && anon.data.length > 0
    say(Boolean(lock?.rls) && !lock.anon_read && lock.policies > 0 && !leaked, '기록 표에 잠금이 걸려 있고, 로그인하지 않으면 기록을 읽을 수 없어요.', leaked ? '로그인 없이 기록이 읽혀요. 프로그램을 쓰지 말고 잠금을 다시 걸어야 해요(sql 명령).' : '잠금(RLS)이 꺼져 있거나 규칙이 없어요. sql 명령을 실행해요.')
  } catch (e) {
    say(false, '기록 표의 잠금', /records|42P01/.test(e.message) ? '기록 표가 없어요. sql 명령을 실행해요.' : e.message)
  }
  try {
    const a = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { disable_signup: true } })).data
    say(a?.disable_signup === true, '새 가입이 꺼져 있어요.', 'signup-off 명령을 실행해요.')
  } catch (e) {
    say(false, '새 가입', e.message)
  }
  try {
    const [r] = await sql(env, ref, `select email ${OWNER_FROM}`, [{ email: toEmail('<아이디>') }])
    say(Boolean(r?.email), r?.email ? `내 계정이 있어요. 아이디 ${toId(r.email)}.` : '내 계정이 없어요.', 'owner 명령으로 계정을 만들어요.')
  } catch (e) {
    say(false, '내 계정', e.message)
  }

  // 인터넷에 올린 것(버셀 키가 있을 때)
  const vp = join(project, '.vercel', 'project.json')
  if (keyState(env, 'VERCEL_TOKEN') !== 'ok') say(null, '인터넷 주소와 검색 막기', '버셀 키가 없어 인터넷에 올리지 않았어요. 내 컴퓨터에서만 열려요.')
  else if (!existsSync(vp) && !DRY) say(false, '인터넷 주소를 열면 로그인 화면이 나오고, 검색에 잡히지 않게 막혀 있어요.', '아직 올리지 않았어요. vercel 명령을 실행해요.')
  else {
    try {
      const name = DRY ? 'wr-dryrun' : JSON.parse(lf(readFileSync(vp))).projectName
      const user = (await vcApi(env, 'GET', '/v2/user', { fake: { user: { defaultTeamId: null } } })).data.user
      const scope = user.defaultTeamId ? `?teamId=${user.defaultTeamId}` : ''
      const proj = await vcApi(env, 'GET', `/v9/projects/${name}${scope}`, { ok: [404], fake: { targets: { production: { alias: [`${name}.vercel.app`] } } } })
      const aliases = (proj.data?.targets?.production?.alias ?? []).filter((x) => x.endsWith('.vercel.app')).sort((x, y) => x.length - y.length)
      let ok = false
      let why = proj.status === 404 ? '버셀 프로젝트가 없어요. vercel 명령을 실행해요.' : '아직 배포하지 않았어요. vercel 명령을 실행해요.'
      if (aliases[0]) {
        const url = `https://${aliases[0]}`
        if (DRY) {
          console.log(`[dry] GET ${url} 를 열어 로그인 화면인지, 검색 막기 표시(noindex)가 머리글과 페이지에 있는지 봐요.`)
          ok = true
        } else {
          const res = await fetch(url).catch(() => null)
          const html = res?.ok ? await res.text() : ''
          const js = (html.match(/\/assets\/[^"']+\.js/) ?? [])[0]
          const code = js ? await fetch(new URL(js, url)).then((r) => r.text()).catch(() => '') : ''
          const robotsHeader = /noindex/i.test(res?.headers.get('x-robots-tag') ?? '')
          const robotsMeta = /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html)
          const login = html.includes('id="root"') && code.includes('아이디') && code.includes(`${ref}.supabase.co`)
          ok = login && robotsHeader && robotsMeta
          why = !html ? `${url} 이 열리지 않아요.` : !login ? '로그인 화면이 아니거나 수파베이스 주소가 들어 있지 않아요. vercel 명령으로 다시 올려요.' : `검색 막기 표시가 빠졌어요(머리글 ${robotsHeader ? '있음' : '없음'}, 페이지 ${robotsMeta ? '있음' : '없음'}). vercel.json 과 index.html 을 확인해요.`
          lines.push(`   주소: ${url}`)
        }
      }
      say(ok, '인터넷 주소를 열면 로그인 화면이 나오고, 검색에 잡히지 않게 막혀 있어요.', why)
    } catch (e) {
      say(false, '인터넷 주소', e.message)
    }
  }
  // 깃허브(깃허브 키가 있을 때)
  if (keyState(env, 'GITHUB_TOKEN') !== 'ok') say(null, '깃허브 저장', '깃허브 키가 없어 저장소에 올리지 않았어요. 파일은 내 컴퓨터에만 있어요.')
  else {
    try {
      const me = (await ghApi(env, 'GET', '/user', { fake: { login: '<login>' } })).data
      const repo = await ghApi(env, 'GET', `/repos/${me.login}/${NAME}`, { ok: [404], fake: { private: true } })
      const envFile = await ghApi(env, 'GET', `/repos/${me.login}/${NAME}/contents/.env`, { ok: [404], fake: null })
      const envLocal = await ghApi(env, 'GET', `/repos/${me.login}/${NAME}/contents/.env.local`, { ok: [404], fake: null })
      const ok = repo.status === 200 && repo.data.private === true && (DRY || (envFile.status === 404 && envLocal.status === 404))
      say(ok, `깃허브 비공개 저장소 ${NAME} 에 저장됐고, .env 는 올라가지 않았어요.`, repo.status !== 200 ? '저장소가 없어요. github 명령을 실행해요.' : !repo.data.private ? '공개 저장소예요. 비공개로 바꿔야 해요.' : '.env 가 저장소에 있어요. 키를 모두 새로 받고 저장소에서 지워야 해요.')
    } catch (e) {
      say(false, '깃허브 저장소', e.message)
    }
  }
  console.log(lines.join('\n'))
  if (bad) process.exitCode = 4
}

/** 버셀 프로젝트 이름. 주소에 내 이름이나 하는 일이 드러나지 않게 뜻 없는 글자로 정한다. */
function vercelName() {
  const p = join(project, '.vercel', 'project.json')
  if (existsSync(p)) {
    try {
      const n = JSON.parse(lf(readFileSync(p))).projectName
      if (typeof n === 'string' && /^[a-z0-9-]{3,40}$/.test(n)) return n
    } catch {
      // 새로 정한다
    }
  }
  if (DRY) return 'wr-dryrun'
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789'
  return `wr-${[...randomBytes(6)].map((b) => chars[b % chars.length]).join('')}`
}

// ---------------------------------------------------------------------------
// 바깥 연결: 서버 함수 올리기, 정한 시각에 부르기, 지금 불러 보기, 연결 값 옮기기, 알림 기록
// 카톡 알림과 구글 연결 스킬이 이 명령들을 쓴다.
// ---------------------------------------------------------------------------

const FN_RE = /^[a-z][a-z0-9-]{1,40}$/
const HOOK_SQL = 'create schema if not exists workroom_private; revoke all on schema workroom_private from public, anon, authenticated; create table if not exists workroom_private.hook (id integer primary key default 1 check (id = 1), secret text not null);'

function fnName() {
  const name = String(rest[0] ?? '')
  if (!FN_RE.test(name)) fail('서버 함수 이름을 주세요. 영어 소문자, 숫자, 붙임표만 써요. 예: node tools/workroom.mjs fn . google')
  return name
}

/** 오류 글에 우리가 보낸 값이 섞여 나오지 않게 가린다. */
async function hiding(values, work) {
  try {
    return await work()
  } catch (e) {
    let msg = String(e.message)
    for (const v of values) if (v && String(v).length >= 8) msg = msg.split(String(v)).join('<가림>')
    fail(msg)
  }
}

/** 서버 함수와 DB 예약이 함께 아는 비밀 값. create 면 없을 때 만든다. 화면에 내지 않는다. */
async function hookSecret(env, ref, create = false) {
  if (DRY) return '<비밀 값>'
  if (create) {
    const fresh = randomBytes(32).toString('hex')
    await hiding([fresh], () => sql(env, ref, `${HOOK_SQL} insert into workroom_private.hook (id, secret) values (1, ${q(fresh)}) on conflict (id) do nothing;`))
  }
  let rows = []
  try {
    rows = await sql(env, ref, 'select secret from workroom_private.hook where id = 1')
  } catch {
    // 표가 없으면 아직 올린 함수가 없는 것이다
  }
  if (!rows[0]?.secret) fail('서버 함수를 아직 올리지 않았어요. fn 명령을 먼저 해 주세요.')
  return rows[0].secret
}

/** 서버 함수에 함께 보내는 프로그램 정보: 메뉴와 칸, 올린 주소. 기록 내용은 넣지 않는다. */
async function programContext(env, ref) {
  const cfg = readConfig()
  let site = null
  try {
    const auth = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { site_url: null } })).data
    if (/^https:\/\//.test(auth?.site_url ?? '')) site = auth.site_url
  } catch {
    // 주소를 모르면 비워 둔다
  }
  const column = (c) => ({ key: c.key, label: c.label, type: c.type, required: Boolean(c.required), ...(c.options ? { options: c.options } : {}) })
  const menus = cfg.menus.filter((m) => m.when === 'now').map((m) => ({ key: m.key, label: m.label, dateField: m.dateField ?? null, titleField: m.titleField ?? null, columns: (m.columns ?? []).map(column) }))
  return { title: cfg.title, site, menus }
}

async function fn() {
  const name = fnName()
  const dir = join(project, 'supabase', 'functions', name)
  if (!existsSync(join(dir, 'index.ts'))) fail(`supabase/functions/${name}/index.ts 가 없어요. 연결 스킬의 함수 파일을 먼저 이 자리에 복사해 주세요.`)
  const entries = readdirSync(dir)
  if (entries.some((n) => statSync(join(dir, n)).isDirectory())) fail(`supabase/functions/${name} 안에 폴더가 있어요. 이 도구는 파일만 올려요.`)
  const texts = entries.map((n) => ({ n, text: lf(readFileSync(join(dir, n))) }))
  // 올리기 전에 두 가지를 본다. 걸리면 올리지 않는다.
  if (!texts.some((t) => /x-workroom-secret|auth\.getUser\s*\(|\/auth\/v1\/user/.test(t.text))) fail('이 함수에는 부른 사람을 확인하는 코드가 없어요. 아무나 부를 수 있는 함수는 올리지 않아요.')
  for (const [k, v] of Object.entries(readEnvFile('.env'))) if (v.length >= 16 && texts.some((t) => t.text.includes(v))) fail(`함수 파일에 .env 의 ${k} 값이 그대로 적혀 있어요. 값을 지워 주세요. 값은 잠긴 표나 서버 함수의 비밀 값에만 둬요.`)
  const { env, ref } = connectSupabase()
  const secret = await hookSecret(env, ref, true)
  await sbApi(env, 'POST', `/v1/projects/${ref}/secrets`, { body: [{ name: 'WORKROOM_HOOK_SECRET', value: secret }] })
  const form = new FormData()
  // verify_jwt 는 끈다. 함수가 코드 안에서 부른 사람을 직접 확인한다(수파베이스의 새 키 방식에서는 이렇게 한다).
  form.append('metadata', JSON.stringify({ name, entrypoint_path: 'index.ts', verify_jwt: false }))
  for (const n of entries) form.append('file', new Blob([readFileSync(join(dir, n))], { type: 'application/typescript' }), n)
  await sbApi(env, 'POST', `/v1/projects/${ref}/functions/deploy?slug=${name}`, { raw: { body: form, label: `multipart: metadata(verify_jwt=false), file ${entries.join(', ')}` }, fake: { slug: name, status: 'ACTIVE' } })
  const got = (await sbApi(env, 'GET', `/v1/projects/${ref}/functions/${name}`, { fake: { status: 'ACTIVE' } })).data
  console.log(`✅ 서버 함수 ${name} 을 올렸어요(상태 ${got?.status ?? '모름'}). 도구와 예약이 부를 때 쓰는 비밀 값도 넣었어요(값은 보여 주지 않아요).`)
}

async function cron() {
  const name = fnName()
  const when = String(rest[1] ?? '')
  const job = `workroom-${name}`
  const { env, ref } = connectSupabase()
  if (when === 'off') {
    const [has] = await sql(env, ref, "select to_regclass('cron.job') is not null as cron", [{ cron: true }])
    if (has?.cron) await sql(env, ref, `select cron.unschedule(jobid) from cron.job where jobname = ${q(job)};`)
    console.log(`✅ ${name} 을 정한 시각에 부르던 예약을 껐어요.`)
    return
  }
  const m = when.match(/^([01]?\d|2[0-3]):([0-5]\d)$/)
  if (!m) fail('부를 시각을 한국 시각으로 주세요. 예: node tools/workroom.mjs cron . workroom-notify 08:00 (끄려면 off)')
  const [hh, mm] = [Number(m[1]), Number(m[2])]
  await hookSecret(env, ref)
  const ctx = JSON.stringify(await programContext(env, ref))
  const TAG = '$workroom_cron$'
  if (ctx.includes(TAG)) fail('메뉴 설정에 예약에 넣을 수 없는 글자가 있어요.')
  // 예약은 세계 표준시(UTC)로 적는다. 한국 시각에서 9시간을 뺀다.
  const schedule = `${mm} ${(hh + 15) % 24} * * *`
  const url = `${projectBase(ref)}/functions/v1/${name}`
  const command = `select net.http_post(url := ${q(url)}, headers := jsonb_build_object('Content-Type', 'application/json', 'x-workroom-secret', (select secret from workroom_private.hook where id = 1)), body := ${q(ctx)}::jsonb, timeout_milliseconds := 30000)`
  await sql(
    env,
    ref,
    `create extension if not exists pg_cron; create extension if not exists pg_net; select cron.unschedule(jobid) from cron.job where jobname = ${q(job)}; select cron.schedule(${q(job)}, ${q(schedule)}, ${TAG} ${command} ${TAG});`,
  )
  const [row] = await sql(env, ref, `select schedule from cron.job where jobname = ${q(job)}`, [{ schedule }])
  if (row?.schedule !== schedule) fail('예약을 넣었다고 했는데 목록에 보이지 않아요. 수파베이스 화면의 Integrations > Cron 을 확인해 주세요.')
  console.log(`✅ 매일 ${String(hh).padStart(2, '0')}:${m[2]}(한국 시각)에 서버 함수 ${name} 을 부르게 했어요. 노트북이 꺼져 있어도 수파베이스가 불러요.`)
  console.log('   메뉴나 날짜 칸을 바꾸면 이 명령을 한 번 더 해 주세요. 예약에 메뉴 정보가 함께 들어가요.')
}

async function call() {
  const name = fnName()
  let extra = {}
  if (rest[1]) {
    const text = rest[1].startsWith('@') ? lf(readFileSync(resolve(project, rest[1].slice(1)))).replace(/^\uFEFF/, '') : rest[1]
    try {
      extra = JSON.parse(text)
    } catch (e) {
      fail(`함께 보낼 내용을 JSON 으로 읽지 못했어요. 파일로 줄 때는 @파일이름 으로 적어요. (${e.message})`)
    }
    if (!extra || typeof extra !== 'object' || Array.isArray(extra)) fail('함께 보낼 내용은 { } 꼴이어야 해요.')
  }
  const { env, ref } = connectSupabase()
  const secret = await hookSecret(env, ref)
  const body = { ...(await programContext(env, ref)), ...extra }
  const res = await http('서버 함수', 'POST', `${projectBase(ref)}/functions/v1/${name}`, { headers: { 'x-workroom-secret': secret }, body, ok: [400, 401, 403, 404, 413, 429, 500, 502, 504], fake: { ok: true } })
  const text = typeof res.data === 'string' ? res.data : JSON.stringify(res.data)
  console.log(`${res.status < 400 ? '✅' : '❌'} 서버 함수 ${name} 의 답(${res.status}): ${text.split(secret).join('<가림>').slice(0, 600)}`)
  if (res.status === 404) console.log('   함수가 아직 올라가지 않았어요. fn 명령을 먼저 해 주세요.')
  if (res.status >= 400 && !DRY) process.exit(4)
}

const TOKEN_SETS = {
  kakao: {
    label: '카카오',
    table: 'kakao_tokens',
    need: ['KAKAO_REST_API_KEY', 'KAKAO_REFRESH_TOKEN'],
    map: { rest_api_key: 'KAKAO_REST_API_KEY', client_secret: 'KAKAO_CLIENT_SECRET', access_token: 'KAKAO_ACCESS_TOKEN', access_expires_at: 'KAKAO_ACCESS_TOKEN_EXPIRES_AT', refresh_token: 'KAKAO_REFRESH_TOKEN', refresh_expires_at: 'KAKAO_REFRESH_TOKEN_EXPIRES_AT' },
    newer: 'refresh_expires_at',
    again: '/kakao-connect:setup',
  },
  google: {
    label: '구글',
    table: 'google_tokens',
    need: ['GOOGLE_CLIENT_ID', 'GOOGLE_REFRESH_TOKEN'],
    map: { client_id: 'GOOGLE_CLIENT_ID', client_secret: 'GOOGLE_CLIENT_SECRET', refresh_token: 'GOOGLE_REFRESH_TOKEN', access_token: 'GOOGLE_ACCESS_TOKEN', access_expires_at: 'GOOGLE_ACCESS_TOKEN_EXPIRES_AT', scopes: 'GOOGLE_SCOPES' },
    newer: null,
    again: '/google-connect:setup',
  },
  telegram: {
    label: '텔레그램',
    table: 'telegram_bot',
    need: ['TELEGRAM_BOT_TOKEN', 'TELEGRAM_CHAT_ID'],
    map: { bot_token: 'TELEGRAM_BOT_TOKEN', chat_id: 'TELEGRAM_CHAT_ID', bot_username: 'TELEGRAM_BOT_USERNAME' },
    newer: null,
    again: '/telegram-connect:setup',
  },
}
const kstStamp = (t) => (t ? `${new Date(new Date(t).getTime() + 9 * 3600_000).toISOString().slice(0, 16).replace('T', ' ')}(한국 시각)` : '없음')

async function tokens() {
  const set = TOKEN_SETS[rest[0]]
  if (!set) fail('무엇의 연결 값인지 주세요. 예: node tools/workroom.mjs tokens . kakao (kakao, google, telegram 가운데 하나. --check 는 보기만 해요)')
  const { env, ref } = connectSupabase()
  const table = `public.${set.table}`
  const [state] = await sql(env, ref, `select to_regclass(${q(table)}) is not null as there`, [{ there: true }])
  if (!state?.there) fail(`${set.table} 표가 아직 없어요. 연결 스킬의 SQL 파일을 supabase/migrations 에 넣고 sql 명령을 먼저 해 주세요.`)
  const timeCols = Object.keys(set.map).filter((c) => c.endsWith('_at'))
  const secretCols = Object.keys(set.map).filter((c) => !c.endsWith('_at') && c !== 'scopes')
  const readState = async () => {
    const cols = [
      ...secretCols.map((c) => `(coalesce(${c}, '') <> '') as has_${c}`),
      ...timeCols,
      ...(set.map.scopes ? ['scopes'] : []),
      'updated_at',
      `(select relrowsecurity from pg_class where oid = ${q(table)}::regclass) as rls`,
      `has_table_privilege('anon', ${q(table)}, 'select') as anon_read`,
      `has_table_privilege('authenticated', ${q(table)}, 'select') as user_read`,
    ]
    const fake = { rls: true, anon_read: false, user_read: false, updated_at: null }
    return (await sql(env, ref, `select ${cols.join(', ')} from (select 1) one left join ${table} t on t.id = 1`, [fake]))[0] ?? null
  }
  const show = (row) => {
    const locked = Boolean(row?.rls) && !row.anon_read && !row.user_read
    console.log(`${set.label} 값이 서버의 잠긴 표(${set.table})에 ${row?.updated_at ? '있어요' : '아직 없어요'}.`)
    if (row?.updated_at) {
      for (const c of secretCols) console.log(`  ${c}: ${row[`has_${c}`] ? '있음' : '없음'}`)
      for (const c of timeCols) console.log(`  ${c}: ${kstStamp(row[c])}`)
      if (set.map.scopes) console.log(`  허락받은 범위: ${String(row.scopes ?? '').split(/\s+/).filter(Boolean).map((s) => s.split('/').pop()).join(', ') || '없음'}`)
      console.log(`  마지막으로 바뀐 때: ${kstStamp(row.updated_at)}`)
    }
    console.log(`  잠금: ${locked ? '걸려 있어요(화면에서 읽지 못해요)' : '⚠️ 풀려 있어요. 연결 스킬의 SQL 파일을 다시 넣어 주세요'}`)
    return locked
  }
  if (argv.includes('--check')) {
    if (!show(await readState()) && !DRY) process.exit(4)
    return
  }
  const dotenv = readEnvFile('.env')
  const missing = set.need.filter((n) => !dotenv[n])
  if (missing.length && !DRY) fail(`.env 에 ${missing.join(', ')} 가 없어요. ${set.again} 으로 ${set.label} 연결을 먼저 해 주세요.`)
  const before = await readState()
  if (before && (!before.rls || before.anon_read || before.user_read) && !DRY) fail(`${set.table} 표의 잠금이 풀려 있어요. 값을 옮기지 않았어요. 연결 스킬의 SQL 파일을 다시 넣어 주세요.`)
  if (set.newer && before?.[set.newer] && dotenv[set.map[set.newer]] && new Date(before[set.newer]) > new Date(dotenv[set.map[set.newer]]) && !argv.includes('--force')) {
    console.log(`✅ 서버에 이미 더 새 ${set.label} 값이 있어서 옮기지 않았어요. 서버가 스스로 새로 받은 값이에요. 그래도 옮기려면 --force 를 붙여요.`)
    return
  }
  const cols = Object.keys(set.map)
  const values = cols.map((c) => {
    const v = dotenv[set.map[c]] ?? ''
    return c.endsWith('_at') ? `nullif(${q(v)}, '')::timestamptz` : `nullif(${q(v)}, '')`
  })
  const used = cols.map((c) => dotenv[set.map[c]])
  await hiding(used, () =>
    sql(env, ref, `insert into ${table} (id, ${cols.join(', ')}, updated_at) values (1, ${values.join(', ')}, now()) on conflict (id) do update set ${cols.map((c) => `${c} = excluded.${c}`).join(', ')}, updated_at = now();`),
  )
  console.log(`✅ .env 의 ${set.label} 값을 서버의 잠긴 표로 옮겼어요(값은 보여 주지 않아요).`)
  show(await readState())
}

async function log() {
  const n = Math.min(50, Math.max(1, Number(rest[0]) || 5))
  const { env, ref } = connectSupabase()
  const [state] = await sql(env, ref, "select to_regclass('public.notify_log') is not null as there", [{ there: true }])
  if (!state?.there) fail('알림 기록 표(notify_log)가 아직 없어요. 연결 스킬의 SQL 파일을 먼저 넣어 주세요.')
  const rows = await sql(env, ref, `select created_at, kind, ok, detail from public.notify_log order by created_at desc limit ${n}`)
  if (!rows.length) return console.log('알림 기록이 아직 없어요.')
  for (const r of rows) console.log(`${kstStamp(r.created_at)} | ${r.kind} | ${r.ok ? '됨' : '안 됨'} | ${r.detail ?? ''}`)
}

const COMMANDS = { check, copy, config, supabase, sql: applySql, 'signup-off': signupOff, owner, add, list, github, vercel, deploy: vercel, verify, fn, cron, call, tokens, log }
if (!COMMANDS[cmd]) fail(`모르는 명령: ${cmd}`)
try {
  await COMMANDS[cmd]()
  if (DRY) console.log('(--dry: 밖으로 보낸 요청은 없어요. 위 ✅ 는 보냈다면 나올 말이에요.)')
} catch (e) {
  fail(e.message)
}

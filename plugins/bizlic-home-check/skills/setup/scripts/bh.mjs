// 비즐릭 홈 도구. 노드(Node.js 20.19 이상)만 있으면 돈다. 다른 패키지를 쓰지 않는다.
// 쓰는 법: node bh.mjs <명령> <홈페이지 폴더> [값] [--dry] [--json]
//   scan <폴더>                         살펴보기. 폴더에 무엇이 있는지 사실만 보여 준다(키 값은 보지 않는다)
//   state <폴더> get                    메모(.bizlic-home/state.json)를 보여 준다
//   state <폴더> set 이름=값 [...]      메모를 고친다. 값은 JSON 으로 읽히면 JSON, 아니면 글자
//   state <폴더> done <단계>            끝낸 단계를 적는다
//   features [차시]                     기능 목록을 표로 보여 준다
//   gitignore <폴더>                    .gitignore 에 빠진 줄만 더한다
//   github <폴더> [저장소 이름]         깃허브 비공개 저장소를 만들고 저장(커밋)해서 올린다(.env 는 올리지 않는다)
//   vercel <폴더> [--reuse]             버셀 프로젝트를 만들고 환경 변수를 넣고 배포한 뒤 주소를 알려 준다
//   supabase <폴더> [조직] [--reuse]    수파베이스 프로젝트 homepage 를 서울 지역에 만들고 .env.local 에 주소와 키를 적는다
//   sql <폴더> <파일.sql> [--again]     SQL 파일 하나를 DB 에 넣는다. 같은 파일은 두 번 넣지 않는다
//   schema <폴더>                       DB 구조(표, 칸, 권한, 규칙, 함수, 보관함)를 보여 준다. 줄 내용은 읽지 않는다
//   signup-off <폴더>                   새 가입을 끈다
//   admin-user <폴더> [이메일] [--reset] 이메일과 비밀번호를 정하는 입력 창을 띄워 관리자 계정을 만들고 명단(admins)에 넣는다. --reset 은 잊은 비밀번호를 새로 정한다
//   admin-user-clean <폴더>             전에 쓰던 임시 비밀번호 줄이 .env.local 에 남아 있으면 지운다
//   secret <폴더> <이름> [--again]      키 입력 창을 띄워 ANTHROPIC_API_KEY, OPENAI_API_KEY, GEMINI_API_KEY 가운데 하나를 받아 .env 에 적는다
//   secret-push <폴더>                  .env 의 AI 키를 이 폴더와 이어진 버셀 프로젝트의 비밀 값 칸에 넣는다(배포는 하지 않는다)
//   inquiry-open <폴더> on|off          상담 접수를 켜거나 끈다. 켜기는 잠금 점검을 통과한 뒤에만 된다
//   import-content <폴더> [--again]     content 폴더의 사이트 정보와 글을 DB 로 옮긴다
//   backup <폴더>                       사이트 정보, 글, 상담을 .bizlic-home/backups 에 내려받는다
//   writer-seed <폴더> <seed.json> [--replace]  글쓰기 설정과 주제를 넣는다. 이미 있는 값은 두고 빈 칸만 채운다. --replace 는 말투, 지침, 쓰지 않는 말을 파일의 값으로 바꾼다(앞의 값은 파일로 남긴다)
//   writer-add <폴더> <add.json>        글쓰기 설정에 규칙, 내 사업 이야기, 쓰지 않는 말, 바꿔 쓴 예를 더하거나 뺀다(앞의 값은 파일로 남긴다)
//   writer-next <폴더> [--scheduled] [--peek]  다음에 쓸 주제와 설정을 JSON 으로 보여 주고 그 주제를 잡아 둔다. --scheduled 는 일꾼이 부를 때(오늘 쓸지도 알려 준다). --check 를 더하면 주제를 잡지 않고 쓸 때인지만 본다
//   writer-note <폴더> <한 줄>          일꾼이 확인한 시각과 결과를 관리 화면이 볼 수 있게 적는다
//   writer-release <폴더> <주제 번호>   글을 시작하지 못했을 때 잡아 둔 주제와 오늘 시작한 횟수를 되돌린다
//   writer-alert <폴더> <한 줄>         카톡 알림이 연결돼 있으면 나에게 한 줄을 보낸다
//   writer-mode <폴더> [off|laptop|server] [--ack]  글쓰기 방식을 보거나 바꾼다. server 는 요금 안내를 확인한 뒤 --ack 를 붙인다
//   writer-cron <폴더> status|on|off    홈페이지 자동 글쓰기(서버가 씀) 예약을 수파베이스에 걸거나 푼다
//   writer-check <폴더> <초안.md>       저장하지 않고 자동 검사만 한다. 걸린 것이 있으면 끝나는 번호가 4 다
//   writer-save <폴더> <초안.md> [--topic <번호>] [--post <글 번호>]  초안을 자동 검사한 뒤 저장한다. --post 는 숨긴 글을 고친 내용으로 바꾼다
//   writer-open <폴더> [글 번호]        숨긴 글을 고칠 수 있게 파일로 꺼낸다. 번호가 없으면 숨긴 글 목록을 보여 준다
//   image-key <폴더>                    노트북이 홈페이지의 그림 만들기를 부를 때 쓰는 전용 열쇠를 만든다(값은 보여 주지 않는다)
//   writer-image <폴더> <글 번호> [--text]  홈페이지에 그 글의 표지와 썸네일을 만들게 한다. 있는 그림은 두고 빈 칸만 채운다. --text 는 썸네일 글자만 다시 얹는다
//   writer-image <폴더> --missing       그림이 빠진 새 글 한 편을 찾아 그림을 만든다(일꾼이 부른다)
//   writer-unfixed <폴더> [review|drop]  고치지 못한 내용이 있을 때 할 일을 보거나 바꾼다(review: 내가 확인, drop: 빼고 올리기)
//   check <폴더> ..., restore <폴더> ...  점검과 되돌리기. bh-check.mjs 가 맡는다
// --dry 를 붙이면 밖으로 요청을 보내지 않고 파일도 고치지 않는다. 보낼 요청만 보여 준다.
// 키와 비밀번호는 화면에 내지 않는다. .env 와 .env.local 은 이름만 확인한다.
import { createHash, randomBytes } from 'node:crypto'
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { basename, dirname, extname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const REFS = resolve(HERE, '..', 'references')

// ---------------------------------------------------------------------------
// 명령줄 읽기
// ---------------------------------------------------------------------------

const argv = process.argv.slice(2)
const VALUE_FLAGS = new Set(['--topic', '--post'])
const NO_FOLDER = new Set(['features'])
const flags = new Set()
const flagValues = {}
const positional = []
const positionalAt = []
for (let i = 0; i < argv.length; i++) {
  const a = argv[i]
  if (a.startsWith('--')) {
    const eq = a.indexOf('=')
    const name = eq > 0 ? a.slice(0, eq) : a
    flags.add(name)
    if (VALUE_FLAGS.has(name)) flagValues[name] = eq > 0 ? a.slice(eq + 1) : argv[++i]
  } else {
    positional.push(a)
    positionalAt.push(i)
  }
}
const DRY = flags.has('--dry')
const JSON_OUT = flags.has('--json')
const cmd = positional[0]

const COMMAND_NAMES = 'scan|state|features|gitignore|github|vercel|supabase|sql|schema|signup-off|admin-user|admin-user-clean|secret|secret-push|inquiry-open|import-content|backup|writer-seed|writer-add|writer-next|writer-note|writer-release|writer-alert|writer-open|writer-check|writer-save|writer-unfixed|writer-image|image-key|writer-mode|writer-cron|check|restore'
const USAGE = `쓰는 법: node bh.mjs <${COMMAND_NAMES}> <홈페이지 폴더> [값] [--dry] [--json]`

// 정해진 이름. references/contract.md 와 같아야 한다.
const SB_NAME = 'homepage'
const REGION = 'ap-northeast-2' // 서울
const ENV_KNOWN = ['GITHUB_TOKEN', 'VERCEL_TOKEN', 'SUPABASE_ACCESS_TOKEN', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']
const LOCAL_KNOWN = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY', 'NEXT_PUBLIC_SITE_URL', 'ADMIN_TEMP_PASSWORD']
const LOCAL_SUPABASE = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY']
const PUBLIC_ALLOWED = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'NEXT_PUBLIC_SITE_URL']
const GITIGNORE_LINES = ['.env', '.env.local', '.env*.local', '.bizlic-home/backups/', '.bizlic-home/state.json', '.bizlic-home/last-check.json', '.vercel', 'node_modules', '.next']
const SITE_COLUMNS = ['brand_name', 'tagline', 'owner_name', 'biz_no', 'address', 'phone', 'email', 'kakao_channel_url', 'hours', 'privacy_officer', 'industry', 'inquiry_retention_months']
const BACKUP_TABLES = [
  { name: 'site_info', must: true },
  { name: 'post_categories', must: true },
  { name: 'posts', must: true },
  { name: 'inquiries', must: true },
  { name: 'writer_settings', must: false },
  { name: 'writer_topics', must: false },
]
const SECRET_KINDS = {
  ANTHROPIC_API_KEY: { label: 'Claude API 키', prefix: 'sk-ant-' },
  OPENAI_API_KEY: { label: 'OpenAI API 키', prefix: 'sk-' },
  GEMINI_API_KEY: { label: '제미나이 API 키', prefix: '' }, // 구글이 앞머리를 정해 알리지 않는다
}

// 시험할 때만 쓰는 주소 바꾸기. 내 컴퓨터(127.0.0.1, localhost) 주소만 받는다.
function testBase(name, real) {
  const v = process.env[name]
  if (!v) return real
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(v)) {
    console.error(`❌ ${name} 은 시험용이에요. http://127.0.0.1:<포트> 꼴만 받아요.`)
    process.exit(1)
  }
  return v
}
const SB = testBase('BH_SUPABASE_API', 'https://api.supabase.com')
const GH = testBase('BH_GITHUB_API', 'https://api.github.com')
const VC = testBase('BH_VERCEL_API', 'https://api.vercel.com')
const ANTHROPIC = testBase('BH_ANTHROPIC_API', 'https://api.anthropic.com')
const OPENAI = testBase('BH_OPENAI_API', 'https://api.openai.com')
const GEMINI = testBase('BH_GEMINI_API', 'https://generativelanguage.googleapis.com')
// 시험할 때만: 올릴 곳을 내 컴퓨터의 폴더(file://)로 바꾼다
const GH_GIT = /^file:\/\//.test(process.env.BH_GITHUB_GIT ?? '') ? process.env.BH_GITHUB_GIT.replace(/\/+$/, '') : 'https://github.com'

// ---------------------------------------------------------------------------
// 작은 도구
// ---------------------------------------------------------------------------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const sha256 = (text) => createHash('sha256').update(text).digest('hex')
const pad = (n, l = 2) => String(n).padStart(l, '0')
const chars = (s) => [...String(s ?? '')].length
const EM_DASH = '\u2014'

/** 화면에 내면 안 되는 값. .env 를 읽을 때마다 모아 두고, 내보내는 글에서 지운다. */
const secretValues = new Set()
function remember(env) {
  for (const [k, v] of Object.entries(env)) if (typeof v === 'string' && v.length > 8 && !/_URL$|_REF$/.test(k)) secretValues.add(v)
}
function scrub(text) {
  let s = String(text)
  for (const v of [...secretValues].sort((a, b) => b.length - a.length)) s = s.split(v).join('<숨김>')
  return s
}

function log(msg = '') {
  console.log(typeof msg === 'string' ? scrub(msg) : msg)
}
function fail(msg) {
  console.error(`❌ ${scrub(msg)}`)
  process.exit(1)
}

/** 지금 시각. 2026-12-24T10:00:00+09:00 꼴(이 컴퓨터의 시간대) */
function isoLocal(d = new Date()) {
  const off = -d.getTimezoneOffset()
  const a = Math.abs(off)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}${off >= 0 ? '+' : '-'}${pad(Math.trunc(a / 60))}:${pad(a % 60)}`
}
const KST = 9 * 3600 * 1000
/** 한국 시각으로 적은 시각. 2026-12-24T09:00:00+09:00 */
function isoKst(d) {
  const k = new Date(d.getTime() + KST)
  return `${k.getUTCFullYear()}-${pad(k.getUTCMonth() + 1)}-${pad(k.getUTCDate())}T${pad(k.getUTCHours())}:${pad(k.getUTCMinutes())}:${pad(k.getUTCSeconds())}+09:00`
}

/** 글 파일 읽기. 메모장이 붙이는 BOM 과 UTF-16 을 걸러 내고 줄바꿈을 \n 으로 맞춘다. */
function readText(p) {
  const buf = readFileSync(p)
  if (buf[0] === 0xff && buf[1] === 0xfe) return buf.subarray(2).toString('utf16le').replace(/\r\n/g, '\n')
  return buf.toString('utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
}
function readJsonFile(p) {
  try {
    return JSON.parse(readText(p))
  } catch {
    return null
  }
}

function versionOk(v, min) {
  const a = String(v).replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0)
  for (let i = 0; i < min.length; i++) {
    if ((a[i] ?? 0) > min[i]) return true
    if ((a[i] ?? 0) < min[i]) return false
  }
  return true
}

/** 저장소와 프로젝트 이름: 소문자, 숫자, 붙임표만 */
const safeName = (s) => String(s).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)
const defaultName = (project) => safeName(basename(project)) || 'homepage'
const slugify = (s) => String(s).trim().toLowerCase().replace(/[^a-z0-9가-힣]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80)

/** 글자, 묶음, "a, b" 를 모두 묶음으로 */
function toList(v) {
  if (v === undefined || v === null || v === '') return []
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean)
  const s = String(v).trim()
  if (/^\[.*\]$/s.test(s)) {
    try {
      const j = JSON.parse(s)
      if (Array.isArray(j)) return j.map((x) => String(x).trim()).filter(Boolean)
    } catch {
      // 아래에서 쉼표로 나눈다
    }
  }
  return s.replace(/^[[{]|[\]}]$/g, '').split(/[,\n]/).map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean)
}

// ---------------------------------------------------------------------------
// .env 와 .env.local (값은 화면에 내지 않는다)
// ---------------------------------------------------------------------------

function readEnvFile(project, name) {
  const out = {}
  const p = join(project, name)
  if (!existsSync(p)) return out
  for (const line of readText(p).split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  remember(out)
  return out
}
const readEnv = (project) => ({ ...readEnvFile(project, '.env'), ...readEnvFile(project, '.env.local') })

/** 키 하나의 상태: ok, missing(줄이 없음), template(양식 그대로), space(가운데 빈칸) */
function keyState(env, name) {
  const v = env[name]
  if (v === undefined || v === '') return 'missing'
  if (/[[\]<>]/.test(v) || /^(your|my)[-_]/i.test(v) || /\.{3}|…|x{6,}/i.test(v) || (!/_URL$/.test(name) && /[가-힣]/.test(v))) return 'template'
  if (/\s/.test(v)) return 'space'
  return 'ok'
}
const KEY_LABEL = { ok: '있음', missing: '없음', template: '양식 그대로(키를 넣지 않음)', space: '키 가운데에 빈칸이 있음' }

function needKeys(project, ...names) {
  const env = readEnv(project)
  if (DRY) return env
  const bad = names.filter((n) => keyState(env, n) !== 'ok')
  if (bad.length) {
    const list = bad.map((n) => `${n}(${KEY_LABEL[keyState(env, n)]})`).join(', ')
    if (bad.every((n) => LOCAL_SUPABASE.includes(n))) fail(`.env.local 에 수파베이스 값이 없어요: ${list}. 먼저 supabase 명령으로 수파베이스를 이어 주세요.`)
    fail(`.env 를 확인해 주세요: ${list}. 키를 넣고 저장한 뒤 다시 해 주세요.`)
  }
  return env
}

/** .env 나 .env.local 에 값을 적는다. 다른 줄은 그대로 둔다. 값이 null 이면 그 줄을 지운다. 화면에는 이름만 낸다. */
function writeEnvFile(project, name, values, header) {
  if (DRY) {
    log(`[dry] ${name} 에 ${Object.keys(values).join(', ')} 를 적어요(값은 보여 주지 않아요).`)
    return
  }
  ensureGitignore(project)
  const p = join(project, name)
  const had = existsSync(p)
  const eol = had && readFileSync(p).includes('\r\n') ? '\r\n' : '\n'
  let lines = had ? readText(p).split('\n') : [header ?? '# bh.mjs 가 적었어요. 깃허브에 올라가지 않아요.']
  for (const [k, v] of Object.entries(values)) {
    const re = new RegExp(`^\\s*(?:export\\s+)?${k}\\s*=`)
    const i = lines.findIndex((l) => re.test(l))
    if (v === null) {
      if (i >= 0) lines = lines.filter((l) => !re.test(l))
      continue
    }
    remember({ [k]: v })
    if (i >= 0) lines[i] = `${k}=${v}`
    else lines.splice(lines.length && lines[lines.length - 1] === '' ? lines.length - 1 : lines.length, 0, `${k}=${v}`)
  }
  writeFileSync(p, lines.join('\n').replace(/\n*$/, '\n').replace(/\n/g, eol))
}

function supabaseRef(env) {
  const m = String(env.NEXT_PUBLIC_SUPABASE_URL ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)
  if (m) return m[1]
  return env.SUPABASE_PROJECT_REF || null
}

// ---------------------------------------------------------------------------
// 메모(.bizlic-home/state.json). 키와 고객 정보는 적지 않는다.
// ---------------------------------------------------------------------------

const statePath = (project) => join(project, '.bizlic-home', 'state.json')
function readState(project) {
  const base = { version: 1, steps: {}, map: { routes: {}, tables: {}, columns: {} } }
  const p = statePath(project)
  if (!existsSync(p)) return base
  let s
  try {
    s = JSON.parse(readText(p))
  } catch {
    fail('.bizlic-home/state.json 을 읽지 못했어요(JSON 모양이 깨졌어요). 파일을 고치거나 이름을 바꿔 둔 뒤 다시 해 주세요.')
  }
  if (!s || typeof s !== 'object' || Array.isArray(s)) return base
  return { ...base, ...s, steps: { ...(s.steps ?? {}) }, map: { ...base.map, ...(s.map ?? {}) } }
}
function writeState(project, patch) {
  const cur = readState(project)
  const next = { ...cur, ...patch, steps: { ...cur.steps, ...(patch.steps ?? {}) }, map: { ...cur.map, ...(patch.map ?? {}) } }
  if (!DRY) {
    mkdirSync(dirname(statePath(project)), { recursive: true })
    writeFileSync(statePath(project), `${JSON.stringify(next, null, 2)}\n`)
  }
  return next
}
function markStep(project, step) {
  writeState(project, { steps: { [step]: isoLocal() } })
}
function siteUrl(project) {
  const s = readState(project).siteUrl
  if (s) return s
  return readEnvFile(project, '.env.local').NEXT_PUBLIC_SITE_URL || null
}
/** 약속과 이름이 다른 표는 state.json 의 map.tables 에 적힌 이름을 쓴다 */
function tableName(project, name) {
  const mapped = readState(project).map?.tables?.[name]
  return typeof mapped === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(mapped) ? mapped : name
}

function loadRef(name) {
  const p = join(REFS, name)
  if (!existsSync(p)) fail(`${name} 파일이 없어요(${p}). 스킬을 다시 설치해 주세요.`)
  const text = readText(p)
  if (!name.endsWith('.json')) return text
  try {
    return JSON.parse(text)
  } catch {
    fail(`${name} 을 읽지 못했어요(JSON 모양이 깨졌어요).`)
  }
}

// ---------------------------------------------------------------------------
// 밖으로 보내는 요청. --dry 이면 보낼 요청만 보여 주고 fake 를 돌려준다.
// ---------------------------------------------------------------------------

const SECRET_FIELDS = new Set(['db_pass', 'password', 'value', 'query', 'access_token', 'refresh_token'])
function showBody(body) {
  if (body === undefined) return ''
  if (typeof body === 'string') return ` (${body.length}바이트)`
  if (Array.isArray(body)) return body.length > 5 ? ` <${body.length}개>` : ` [${body.map((b) => showBody(b).trim()).join(', ')}]`
  if (body === null || typeof body !== 'object') return ` ${JSON.stringify(body)}`
  const out = {}
  for (const [k, v] of Object.entries(body)) {
    if (SECRET_FIELDS.has(k)) out[k] = k === 'query' ? `<SQL ${String(v).length}자>` : '<숨김>'
    else if (Array.isArray(v) && v.length > 5) out[k] = `<${v.length}개>`
    else if (typeof v === 'string' && v.length > 60) out[k] = `<글 ${v.length}자>`
    else out[k] = v
  }
  return ` ${JSON.stringify(out)}`
}

/** 응답 머리말. h['content-range'] 로도, h.get('Content-Range') 로도 읽힌다. */
function makeHeaders(h) {
  const o = {}
  if (h) h.forEach((v, k) => (o[k.toLowerCase()] = v))
  Object.defineProperty(o, 'get', { value: (n) => o[String(n).toLowerCase()] ?? null, enumerable: false })
  return o
}

async function http(service, method, url, { token, body, headers = {}, raw, fake, ok = [], retry, timeout } = {}) {
  if (DRY) {
    log(`[dry] ${service} ${method} ${url}${raw ? ` <${raw.label}>` : showBody(body)}`)
    return { status: 200, data: typeof fake === 'function' ? fake() : fake, headers: makeHeaders() }
  }
  const h = { ...headers }
  if (token) h.Authorization = `Bearer ${token}`
  let payload
  if (raw) payload = raw.body
  else if (body !== undefined) {
    h['Content-Type'] = 'application/json'
    payload = JSON.stringify(body)
  }
  const tries = retry ?? (method === 'GET' ? 3 : 1)
  let res
  for (let n = 1; ; n++) {
    try {
      res = await fetch(url, { method, headers: h, body: payload, signal: AbortSignal.timeout(timeout ?? (raw ? 300000 : 120000)) })
    } catch (e) {
      if (n < tries) {
        await sleep(1500 * n)
        continue
      }
      throw new Error(scrub(`${service}에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. (${e.cause?.code ?? e.name ?? e.message})`))
    }
    if (n < tries && [429, 502, 503, 504].includes(res.status) && !ok.includes(res.status)) {
      await res.arrayBuffer().catch(() => {})
      await sleep(2000 * n)
      continue
    }
    break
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
    const err = new Error(scrub(`${service} (${res.status}) ${String(msg).slice(0, 600)}`))
    err.status = res.status
    err.data = data
    throw err
  }
  return { status: res.status, data, headers: makeHeaders(res.headers) }
}

const sbApi = (env, method, path, opts = {}) => http('수파베이스', method, `${SB}${path}`, { token: env.SUPABASE_ACCESS_TOKEN, ...opts })
async function sbSql(env, ref, query, fake = []) {
  const { data } = await sbApi(env, 'POST', `/v1/projects/${ref}/database/query`, { body: { query }, fake })
  return data ?? []
}

const ghApi = (env, method, path, opts = {}) =>
  http('깃허브', method, `${GH}${path}`, {
    token: env.GITHUB_TOKEN,
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'bizlic-home-skill', 'X-GitHub-Api-Version': '2022-11-28' },
    ...opts,
  })

const vcApi = (env, method, path, opts = {}) => http('버셀', method, `${VC}${path}`, { token: env.VERCEL_TOKEN, ...opts })

/** 홈페이지가 쓰는 수파베이스 주소로 보내는 요청. key: 'secret', 'publishable', 또는 로그인한 사람의 JWT */
async function rest(env, method, path, { key = 'secret', body, headers = {}, ok, fake } = {}) {
  let base = String(env.NEXT_PUBLIC_SUPABASE_URL ?? '').replace(/\/+$/, '')
  if (!base && DRY) base = 'https://<ref>.supabase.co'
  if (!/^https:\/\/[^/\s]+$/.test(base) && !/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(base)) throw new Error('.env.local 의 NEXT_PUBLIC_SUPABASE_URL 이 없거나 주소 모양이 아니에요. 먼저 supabase 명령으로 수파베이스를 이어 주세요.')
  if (!/^\/(rest|auth|storage)\/v1(\/|\?|$)/.test(path)) throw new Error(`rest() 는 /rest/v1, /auth/v1, /storage/v1 로 시작하는 주소만 받아요: ${path}`)
  const pub = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  let apikey
  let bearer
  if (key === 'secret') apikey = bearer = env.SUPABASE_SECRET_KEY
  else if (key === 'publishable') apikey = bearer = pub
  else {
    apikey = pub
    bearer = key
  }
  if (!DRY && (!apikey || !bearer)) throw new Error(`.env.local 에 ${key === 'secret' ? 'SUPABASE_SECRET_KEY' : 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY'} 가 없어요. 먼저 supabase 명령으로 수파베이스를 이어 주세요.`)
  return http('수파베이스', method, `${base}${path}`, { headers: { apikey, Authorization: `Bearer ${bearer}`, ...headers }, body, ok, fake })
}

/** 표를 처음부터 끝까지 읽는다(한 번에 1000줄씩). 표가 없으면 status 404 */
async function restAll(env, path, { fake = [] } = {}) {
  const rows = []
  for (let offset = 0; offset < 1000000; ) {
    const r = await rest(env, 'GET', `${path}${path.includes('?') ? '&' : '?'}limit=1000&offset=${offset}`, { fake, ok: [404] })
    if (r.status === 404) return { status: 404, rows }
    const page = Array.isArray(r.data) ? r.data : []
    rows.push(...page)
    if (page.length === 0 || DRY) break
    offset += page.length
  }
  return { status: 200, rows }
}

/** 오류에 쉬운 설명을 붙인다 */
function explain(e) {
  let msg = e?.message ?? String(e)
  const code = e?.data?.code
  if (code === '42501') msg += '\n→ 이 표나 함수를 쓸 권한(grant)이 없어요. SQL 파일에 service_role 에게 주는 grant 줄이 빠졌는지 봐 주세요.'
  else if (code === 'PGRST205' || code === '42P01') msg += '\n→ DB 에 이 표가 아직 없어요. sql 명령으로 설계 파일을 먼저 넣어 주세요.'
  else if (code === 'PGRST204' || code === '42703') msg += '\n→ 표에 이 칸이 없어요. schema 명령으로 칸 이름을 확인해 주세요.'
  else if (e?.status === 401 && /수파베이스/.test(msg)) msg += '\n→ 키가 맞지 않아요. .env 와 .env.local 의 수파베이스 키를 확인해 주세요.'
  return scrub(msg)
}

function connectSupabase(project) {
  const env = needKeys(project, 'SUPABASE_ACCESS_TOKEN')
  const ref = supabaseRef(env) ?? (DRY ? '<ref>' : null)
  if (!ref) fail('.env.local 에 수파베이스 주소(NEXT_PUBLIC_SUPABASE_URL)가 없어요. 먼저 supabase 명령으로 프로젝트를 만들어 주세요.')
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
  remember({ publishable, secret })
  return { publishable, secret }
}

// ---------------------------------------------------------------------------
// 프로그램 돌리기, 깃, 파일
// ---------------------------------------------------------------------------

const winQuote = (a) => (/^[\w./:=@\\-]+$/.test(a) ? a : `"${String(a).replace(/"/g, '\\"')}"`)
function run(project, command, args = [], opts = {}) {
  let file = command
  let list = args
  let extra = {}
  // 윈도우의 npm, npx 는 .cmd 라서 그대로는 돌지 않는다. 노드로 직접 돌린다.
  if (process.platform === 'win32' && /^(npm|npx)$/i.test(command)) {
    const cli = join(dirname(process.execPath), 'node_modules', 'npm', 'bin', `${command.toLowerCase()}-cli.js`)
    if (existsSync(cli)) {
      file = process.execPath
      list = [cli, ...args]
    } else {
      file = `${command}.cmd`
      list = args.map(winQuote)
      extra = { shell: true }
    }
  }
  const r = spawnSync(file, list, { cwd: project, encoding: 'utf8', shell: false, windowsHide: true, maxBuffer: 64 * 1024 * 1024, ...extra, ...opts })
  return { code: r.status ?? (r.error ? -1 : 0), out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() || (r.error ? String(r.error.message) : '') }
}
const GIT_ENV = { GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
const git = (project, ...args) => run(project, 'git', ['-c', 'core.quotepath=false', ...args], { env: { ...process.env, ...GIT_ENV } })

/** 저장소에 올라가면 안 되는 파일인지(.env, .env.local, .env.txt 같은 것. .env.example 은 괜찮다) */
const isSecretFile = (p) => /(^|\/)\.env(\.(?!example$|sample$|template$)[^/]*)?$/.test(p)
const stripCred = (url) => String(url).replace(/^(\w+:\/\/)[^/@]*@/, '$1')
const normRemote = (url) => stripCred(url).trim().replace(/^git@([^:]+):/, 'https://$1/').replace(/^\w+:\/+/, '').replace(/\.git$/, '').replace(/\/+$/, '').toLowerCase()

const ignoreNorm = (l) => l.trim().replace(/^\//, '').replace(/\/$/, '')
function gitignoreMissing(project) {
  const p = join(project, '.gitignore')
  const raw = existsSync(p) ? readFileSync(p, 'utf8') : ''
  const have = new Set(raw.split(/\r?\n/).map(ignoreNorm))
  return GITIGNORE_LINES.filter((l) => !have.has(ignoreNorm(l)))
}
/** .gitignore 에 꼭 있어야 하는 줄 가운데 빠진 것만 끝에 더한다. 있는 줄은 건드리지 않는다. 더한 줄을 돌려준다. */
function ensureGitignore(project) {
  const more = gitignoreMissing(project)
  if (!more.length || DRY) return more
  const p = join(project, '.gitignore')
  const raw = existsSync(p) ? readFileSync(p, 'utf8') : ''
  const eol = raw.includes('\r\n') ? '\r\n' : '\n'
  const head = raw.trim() ? `${raw.replace(/(\r?\n)*$/, '')}${eol}${eol}` : ''
  writeFileSync(p, `${head}# 비즐릭 홈이 더한 줄(키와 백업이 깃허브에 올라가지 않게)${eol}${more.join(eol)}${eol}`)
  return more
}

const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.vercel'])
/** 폴더 안의 파일 목록(폴더 기준 주소, / 로 나눔). 부품, 빌드 결과, 깃, 백업 폴더는 건너뛴다. */
function walk(project, max = 20000) {
  const out = []
  const go = (dir) => {
    let names
    try {
      names = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const d of names) {
      if (out.length >= max) return
      const p = join(dir, d.name)
      const rel = relative(project, p).replace(/\\/g, '/')
      if (d.isDirectory()) {
        if (SKIP_DIRS.has(d.name) || rel === '.bizlic-home/backups') continue
        go(p)
      } else if (d.isFile()) out.push(rel)
    }
  }
  go(project)
  return out
}

/** 머리말(--- 사이)이 있는 마크다운을 읽는다. 쓰는 모양: 이름: 값, 이름: [a, b], 이름: 아래에 - 항목, 이름: | 아래에 여러 줄 */
function parseFrontMatter(text) {
  const m = text.match(/^\uFEFF?---[ \t]*\n(?:([\s\S]*?)\n)?---[ \t]*(?:\n|$)/)
  if (!m) return { data: {}, body: text.trim() }
  const unquote = (s) => s.replace(/^"(.*)"$/s, '$1').replace(/^'(.*)'$/s, '$1')
  const data = {}
  const lines = (m[1] ?? '').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const kv = lines[i].match(/^([A-Za-z_][\w-]*)\s*:\s*(.*)$/)
    if (!kv) continue
    const key = kv[1]
    const v = kv[2].trim()
    if (/^[|>][+-]?$/.test(v)) {
      const block = []
      while (i + 1 < lines.length && (/^\s+/.test(lines[i + 1]) || lines[i + 1] === '')) block.push(lines[++i].replace(/^\s{1,4}/, ''))
      data[key] = block.join(v[0] === '|' ? '\n' : ' ').trim()
    } else if (v === '') {
      const items = []
      while (i + 1 < lines.length && /^\s*-\s+/.test(lines[i + 1])) items.push(unquote(lines[++i].replace(/^\s*-\s+/, '').trim()))
      data[key] = items.length ? items : ''
    } else if (/^\[.*\]$/.test(v)) data[key] = v.slice(1, -1).split(',').map((x) => unquote(x.trim())).filter(Boolean)
    else if (v === 'true' || v === 'false') data[key] = v === 'true'
    else data[key] = unquote(v)
  }
  return { data, body: text.slice(m[0].length).trim() }
}

// ---------------------------------------------------------------------------
// scan: 살펴보기
// ---------------------------------------------------------------------------

function toRoute(dir) {
  const out = []
  for (const s of dir.split('/').filter(Boolean)) {
    if (/^\(.*\)$/.test(s) || s.startsWith('@')) continue
    if (s.startsWith('_')) return null
    out.push(s)
  }
  return `/${out.join('/')}`
}

function scanFacts(project) {
  const files = walk(project)
  const has = (rel) => existsSync(join(project, rel))
  const g = run(project, 'git', ['--version'])
  const facts = {
    folder: project,
    node: { version: process.version, ok: versionOk(process.version, [20, 19]) },
    git: g.code === 0 ? g.out.replace('git version ', '') : null,
    cloudFolder: (project.match(/onedrive|google ?drive|googledrive|구글 드라이브|내 드라이브|my drive|dropbox|icloud|mobile documents|cloudstorage/i) ?? [null])[0],
  }

  const pkg = has('package.json') ? readJsonFile(join(project, 'package.json')) : null
  const deps = { ...(pkg?.devDependencies ?? {}), ...(pkg?.dependencies ?? {}) }
  facts.package = { exists: has('package.json'), readable: !has('package.json') || pkg !== null, versions: {}, scripts: Object.keys(pkg?.scripts ?? {}) }
  for (const n of ['next', 'react', '@supabase/supabase-js', '@supabase/ssr', 'tailwindcss']) facts.package.versions[n] = deps[n] ?? null
  facts.nodeModules = has('node_modules')

  const appDir = has('src/app') ? 'src/app' : has('app') ? 'app' : null
  facts.appDir = appDir
  facts.routes = []
  facts.routeHandlers = []
  if (appDir) {
    for (const f of files) {
      if (!f.startsWith(`${appDir}/`)) continue
      const inner = f.slice(appDir.length + 1)
      const dir = inner.includes('/') ? inner.slice(0, inner.lastIndexOf('/')) : ''
      const base = inner.slice(inner.lastIndexOf('/') + 1)
      const route = toRoute(dir)
      if (route === null) continue
      if (/^page\.(tsx|jsx|ts|js)$/.test(base)) facts.routes.push(route)
      else if (/^route\.(ts|js)$/.test(base)) facts.routeHandlers.push(route)
      else if (dir === '' && /^sitemap\.(ts|js|xml)$/.test(base)) facts.routeHandlers.push('/sitemap.xml')
      else if (dir === '' && /^robots\.(ts|js|txt)$/.test(base)) facts.routeHandlers.push('/robots.txt')
    }
    facts.routes = [...new Set(facts.routes)].sort()
    facts.routeHandlers = [...new Set(facts.routeHandlers)].sort()
  }

  // 소스 안의 양식, 전화 링크, 카카오 링크. .env 로 시작하는 파일은 열지 않는다.
  facts.forms = []
  facts.telLinks = []
  facts.kakaoLinks = []
  for (const f of files) {
    const name = f.slice(f.lastIndexOf('/') + 1)
    if (name.startsWith('.env')) continue
    const ext = extname(name).toLowerCase()
    const code = ['.tsx', '.jsx', '.ts', '.js', '.mjs', '.mdx'].includes(ext)
    const content = f.startsWith('content/') && ['.json', '.md'].includes(ext)
    if (!code && !content) continue
    let text
    try {
      if (statSync(join(project, f)).size > 512 * 1024) continue
      text = readFileSync(join(project, f), 'utf8')
    } catch {
      continue
    }
    if (code && /<form[\s>]/.test(text) && facts.forms.length < 20) facts.forms.push(f)
    for (const m of text.matchAll(/tel:[^"'`\s)<>,]*/g)) if (facts.telLinks.length < 20) facts.telLinks.push({ file: f, href: m[0] })
    for (const m of text.matchAll(/https?:\/\/(?:pf|open)\.kakao\.com[^"'`\s)<>,]*/g)) if (facts.kakaoLinks.length < 20) facts.kakaoLinks.push({ file: f, href: m[0] })
  }

  facts.exists = {}
  for (const rel of ['content/site.json', 'content/posts', 'content/services.json', 'src/lib/data', 'src/lib/supabase/admin.ts', 'supabase/migrations', '브랜드-소개.md', 'CLAUDE.md']) facts.exists[rel] = has(rel)
  facts.posts = files.filter((f) => /^content\/posts\/[^/]+\.mdx?$/.test(f)).length
  facts.migrations = files.filter((f) => /^supabase\/migrations\/[^/]+\.sql$/.test(f)).map((f) => f.slice('supabase/migrations/'.length)).sort()

  facts.env = {}
  const publicNames = []
  for (const [file, known] of [['.env', ENV_KNOWN], ['.env.local', LOCAL_KNOWN]]) {
    const env = readEnvFile(project, file)
    const names = {}
    for (const n of known) names[n] = KEY_LABEL[keyState(env, n)]
    facts.env[file] = { exists: has(file), names, others: Object.keys(env).filter((n) => !known.includes(n)) }
    publicNames.push(...Object.keys(env).filter((n) => n.startsWith('NEXT_PUBLIC_') && !PUBLIC_ALLOWED.includes(n)))
  }
  facts.env.envTxt = has('.env.txt') || has('.env.local.txt')
  facts.env.publicNamesToCheck = [...new Set(publicNames)]

  facts.gitignore = { exists: has('.gitignore'), missing: gitignoreMissing(project) }

  const top = facts.git ? git(project, 'rev-parse', '--show-toplevel') : { code: 1, out: '' }
  const isRepo = top.code === 0
  facts.repo = { isRepo, ownRepo: isRepo && has('.git'), origin: null, branch: null, dirty: null, lastCommit: null, envTracked: [] }
  if (isRepo) {
    const origin = git(project, 'remote', 'get-url', 'origin')
    facts.repo.origin = origin.code === 0 ? stripCred(origin.out) : null
    const branch = git(project, 'rev-parse', '--abbrev-ref', 'HEAD')
    facts.repo.branch = branch.code === 0 ? branch.out : null
    const st = git(project, 'status', '--porcelain', '--', '.')
    facts.repo.dirty = st.code === 0 ? st.out.split('\n').filter(Boolean).length : null
    const last = git(project, 'log', '-1', '--format=%s')
    facts.repo.lastCommit = last.code === 0 ? last.out : null
    const tracked = git(project, 'ls-files', '-z', '--cached')
    facts.repo.envTracked = tracked.code === 0 ? tracked.out.split('\0').filter(Boolean).filter(isSecretFile) : []
  }
  facts.vercelLinked = has('.vercel/project.json')
  facts.state = readState(project)
  return facts
}

function scan(project) {
  const f = scanFacts(project)
  if (JSON_OUT) return log(JSON.stringify(f, null, 2))
  const yn = (b) => (b ? '있음' : '없음')
  log(`살펴본 폴더: ${f.folder}`)
  log(`노드(Node.js): ${f.node.version}${f.node.ok ? '' : ' → 20.19 이상(권장 22 LTS)이 필요해요'}`)
  log(`깃(Git): ${f.git ?? '없음 → 깃을 먼저 설치해야 해요'}`)
  if (f.cloudFolder) log(`⚠️ 폴더가 자동으로 올라가는 저장 공간(${f.cloudFolder}) 안에 있어요. 파일이 잠겨 설치가 실패하기 쉽고, 백업 파일도 함께 올라가요. C:\\homepage 처럼 밖에 두는 게 좋아요.`)

  log('\n프로그램')
  log(`  package.json: ${f.package.exists ? (f.package.readable ? '있음' : '있지만 읽지 못함(JSON 모양이 깨짐)') : '없음'}`)
  if (f.package.exists) for (const [n, v] of Object.entries(f.package.versions)) log(`    ${n}: ${v ?? '없음'}`)
  log(`  부품 설치(node_modules): ${f.nodeModules ? '함' : '아직'}`)
  log(`  화면 폴더: ${f.appDir ?? '없음(src/app 도 app 도 없어요)'}`)
  log(`  페이지 ${f.routes.length}개${f.routes.length ? `: ${f.routes.join(', ')}` : ''}`)
  log(`  서버 주소(route) ${f.routeHandlers.length}개${f.routeHandlers.length ? `: ${f.routeHandlers.join(', ')}` : ''}`)
  log(`  양식(<form>)이 있는 파일 ${f.forms.length}개${f.forms.length ? `: ${f.forms.join(', ')}` : ''}`)
  log(`  전화 링크(tel:) ${f.telLinks.length}개`)
  for (const t of f.telLinks) log(`    ${t.file}: ${t.href}`)
  log(`  카카오톡 링크 ${f.kakaoLinks.length}개`)
  for (const t of f.kakaoLinks) log(`    ${t.file}: ${t.href}`)

  log('\n있는 것')
  for (const [rel, b] of Object.entries(f.exists)) {
    const more = rel === 'content/posts' && b ? ` (글 ${f.posts}개)` : rel === 'supabase/migrations' && b ? ` (${f.migrations.length}개${f.migrations.length ? `: ${f.migrations.join(', ')}` : ''})` : ''
    log(`  ${rel}: ${yn(b)}${more}`)
  }

  log('\n키(값은 보지 않고 이름만 봤어요)')
  for (const file of ['.env', '.env.local']) {
    const e = f.env[file]
    log(`  ${file}: ${yn(e.exists)}`)
    for (const [n, label] of Object.entries(e.names)) log(`    ${n}: ${label}`)
    if (e.others.length) log(`    그 밖의 이름: ${e.others.join(', ')}`)
  }
  if (f.env.envTxt) log('  ⚠️ .env.txt 가 있어요. 이름을 .env 로 바꿔야 읽혀요.')
  if (f.env.publicNamesToCheck.length) log(`  ⚠️ NEXT_PUBLIC_ 으로 시작하는 다른 이름이 있어요: ${f.env.publicNamesToCheck.join(', ')}. 이 이름의 값은 방문자에게 보여요. 비밀 키면 이름을 바꿔야 해요.`)
  log(`  .gitignore: ${f.gitignore.exists ? (f.gitignore.missing.length ? `빠진 줄 ${f.gitignore.missing.join(', ')} → gitignore 명령으로 더해요` : '필요한 줄이 다 있음') : '없음 → gitignore 명령으로 만들어요'}`)

  log('\n저장과 배포')
  if (!f.repo.isRepo) log('  깃 저장소: 아직')
  else {
    log(`  깃 저장소: 있음${f.repo.ownRepo ? '' : ' (이 폴더가 아니라 위 폴더의 저장소 안에 있어요)'}, 가지 ${f.repo.branch ?? '모름'}`)
    log(`    올리는 곳: ${f.repo.origin ?? '없음'}`)
    log(`    저장하지 않은 파일: ${f.repo.dirty ?? '모름'}개`)
    log(`    마지막 저장: ${f.repo.lastCommit ?? '없음'}`)
    if (f.repo.envTracked.length) log(`    ⚠️ 키 파일이 저장소에 담겨 있어요: ${f.repo.envTracked.join(', ')}`)
  }
  log(`  버셀 연결(.vercel/project.json): ${f.vercelLinked ? '함' : '아직'}`)

  log('\n메모(.bizlic-home/state.json)')
  log(JSON.stringify(f.state, null, 2))
}

// ---------------------------------------------------------------------------
// state, features, gitignore
// ---------------------------------------------------------------------------

/** 깃 배시는 /contact 같은 값을 C:/Program Files/Git/contact 로 바꿔서 넘긴다. 그 앞부분을 떼어 원래 값으로 돌린다. */
function unMsys(v) {
  if (process.platform !== 'win32' || !process.env.MSYSTEM || !process.env.EXEPATH) return v
  const root = process.env.EXEPATH.replace(/\\/g, '/').replace(/(\/usr)?\/bin\/?$/, '').replace(/\/+$/, '')
  return root && v.toLowerCase().startsWith(`${root.toLowerCase()}/`) ? v.slice(root.length) : v
}

/** 값 읽기: JSON 이면 JSON, [A11, A12] 처럼 따옴표가 빠진 묶음도 받는다(파워셸이 따옴표를 떼어 낼 때가 있다) */
function parseValue(raw0) {
  const raw = unMsys(raw0)
  try {
    return JSON.parse(raw)
  } catch {
    // 아래로
  }
  if (/^\[.*\]$/.test(raw)) return raw.slice(1, -1).split(',').map((x) => x.trim().replace(/^["']|["']$/g, '')).filter(Boolean).map((x) => (/^-?\d+(\.\d+)?$/.test(x) ? Number(x) : x))
  return raw
}
const looksSecret = (v) => typeof v === 'string' && (/^(sk-|sb_secret_|sbp_|ghp_|gho_|github_pat_|xox[bp]-)/.test(v) || /^eyJ[\w-]{10,}\.[\w-]{10,}\./.test(v) || secretValues.has(v))

function stateCmd(project, rest_) {
  const [sub, ...args] = rest_
  if (!sub || sub === 'get') return log(JSON.stringify(readState(project), null, 2))
  if (sub === 'done') {
    if (!args[0]) fail('끝낸 단계 이름을 주세요. 예: node bh.mjs state . done front.build')
    markStep(project, args[0])
    return log(`${DRY ? '[dry] ' : '✅ '}단계 '${args[0]}' 을 끝냈다고 적었어요.`)
  }
  if (sub !== 'set') fail('state 뒤에는 get, set, done 가운데 하나를 써요.')
  if (!args.length) fail('고칠 값을 주세요. 예: node bh.mjs state . set industry=pro retentionMonths=12')
  readEnv(project) // 키 값이 메모에 들어가지 않게, 지금 있는 값을 알아 둔다
  const cur = readState(project)
  const patch = {}
  const names = []
  // 파워셸은 optional=["A11","A12"] 를 'optional=[A11,A12' 와 ']' 로 쪼개서 넘긴다. 묶음이 닫히지 않은 값은 다시 붙인다.
  const pairs = []
  for (const a of args) {
    const last = pairs[pairs.length - 1]
    const open = last !== undefined && (last.split('[').length > last.split(']').length || last.split('{').length > last.split('}').length)
    if (open) pairs[pairs.length - 1] = last + (/^[\]},]/.test(a) || /[[{,]$/.test(last) ? '' : ',') + a
    else pairs.push(a)
  }
  for (const a of pairs) {
    const eq = a.indexOf('=')
    if (eq < 1) fail(`'${a}' 는 이름=값 모양이 아니에요.`)
    const key = a.slice(0, eq)
    const value = parseValue(a.slice(eq + 1))
    const parts = key.split('.')
    const isMap = parts[0] === 'map' && parts.length >= 3
    if (!isMap && /key|token|secret|password/i.test(key)) fail(`'${key}' 는 키나 비밀번호처럼 보여서 메모에 적지 않아요. 메모는 깃허브에 올라가요.`)
    if (looksSecret(value) || (Array.isArray(value) && value.some(looksSecret))) fail(`'${key}' 의 값이 키처럼 보여서 메모에 적지 않아요. 메모는 깃허브에 올라가요.`)
    if (parts[0] === 'locksPassedAt') fail('locksPassedAt 은 잠금 점검이 통과했을 때만 적혀요. 직접 고치지 않아요.')
    if (isMap) {
      const kind = parts[1]
      const name = parts.slice(2).join('.')
      patch.map = patch.map ?? {}
      patch.map[kind] = { ...(cur.map[kind] ?? {}), ...(patch.map[kind] ?? {}), [name]: value }
    } else if (parts[0] === 'steps' && parts.length >= 2) {
      patch.steps = { ...(patch.steps ?? {}), [parts.slice(1).join('.')]: value }
    } else patch[key] = value
    names.push(key)
  }
  const next = writeState(project, patch)
  log(`${DRY ? '[dry] ' : '✅ '}메모에 적었어요: ${names.join(', ')}`)
  log(JSON.stringify(next, null, 2))
}

function features(rest_) {
  const all = loadRef('features.json').features ?? []
  const stage = rest_[0] === undefined ? null : Number(rest_[0])
  if (stage !== null && !Number.isInteger(stage)) fail('차시는 숫자로 주세요. 예: node bh.mjs features 1')
  const list = stage === null ? all : all.filter((f) => f.stage <= stage)
  if (JSON_OUT) return log(JSON.stringify(list, null, 2))
  const KIND = { must: '필수', optional: '선택', industry: '업종에 따라 필수' }
  log(`기능 목록${stage === null ? '' : ` (${stage}차시까지)`}: ${list.length}개`)
  log('| 번호 | 기능 | 구분 | 차시 | 다 됐다는 기준 |')
  log('|---|---|---|---|---|')
  for (const f of list) log(`| ${f.id} | ${f.name} | ${KIND[f.kind] ?? f.kind} | ${f.stage} | ${f.done} |`)
}

function gitignoreCmd(project) {
  const more = ensureGitignore(project)
  if (!more.length) return log('✅ .gitignore 에 필요한 줄이 이미 다 있어요. 바꾸지 않았어요.')
  log(`${DRY ? '[dry] ' : '✅ '}.gitignore 에 ${more.length}줄을 더했어요: ${more.join(', ')}`)
}

// ---------------------------------------------------------------------------
// github
// ---------------------------------------------------------------------------

async function github(project, rest_) {
  const env = needKeys(project, 'GITHUB_TOKEN')
  if (git(project, '--version').code !== 0) fail('깃(Git)이 없어요. 깃을 설치한 뒤 다시 해 주세요.')
  const state = readState(project)
  const hasGit = existsSync(join(project, '.git'))

  const added = ensureGitignore(project)
  if (added.length) log(`${DRY ? '[dry] ' : '✅ '}.gitignore 에 ${added.length}줄을 더했어요: ${added.join(', ')}`)

  if (hasGit) {
    const tracked = git(project, 'ls-files', '-z', '--cached').out.split('\0').filter(Boolean).filter(isSecretFile)
    if (tracked.length) fail(`키 파일이 저장소에 담겨 있어서 멈췄어요: ${tracked.join(', ')}. Claude 에게 "이 파일을 저장소에서 빼 줘(git rm --cached)"라고 말한 뒤 다시 해 주세요. 이미 깃허브에 올린 적이 있으면 그 안의 키를 모두 새로 받아야 해요.`)
    const past = git(project, 'log', '--all', '--format=', '--name-only', '--diff-filter=A')
    const old = past.code === 0 ? [...new Set(past.out.split('\n').map((l) => l.trim()).filter(Boolean).filter(isSecretFile))] : []
    if (old.length) fail(`예전에 저장(커밋)한 기록 안에 키 파일이 있어서 멈췄어요: ${old.join(', ')}. 이대로 올리면 키가 깃허브에 함께 올라가요. Claude 에게 "저장 기록에서 이 파일을 지워 줘"라고 말하고, 그 안의 키는 새로 받아 주세요.`)
  }

  const me = (await ghApi(env, 'GET', '/user', { fake: { login: '<login>', id: 0, name: null } })).data
  const saved = typeof state.repo === 'string' ? state.repo.split('/') : null
  let name
  if (rest_[0]) {
    name = safeName(rest_[0])
    if (!name) fail('저장소 이름은 영어 소문자, 숫자, 붙임표(-)로 지어 주세요.')
  } else if (saved?.length === 2 && saved[0].toLowerCase() === String(me.login).toLowerCase()) name = saved[1]
  else name = defaultName(project)

  const remoteUrl = `${GH_GIT}/${me.login}/${name}.git`
  const origin = hasGit ? git(project, 'remote', 'get-url', 'origin') : { code: 1, out: '' }
  if (!DRY && origin.code === 0 && normRemote(origin.out) !== normRemote(remoteUrl)) fail(`이 폴더는 이미 다른 저장소(${stripCred(origin.out)})로 올리게 되어 있어요. 어느 저장소에 올릴지 정한 뒤 다시 해 주세요.`)

  const repoPath = `/repos/${me.login}/${name}`
  let repo = (await ghApi(env, 'GET', repoPath, { ok: [404], fake: null })).data
  if (repo && repo.message === 'Not Found') repo = null
  if (repo && !repo.private) fail(`깃허브에 공개 저장소 '${name}' 이 이미 있어요. 홈페이지 코드는 비공개 저장소에 둬요. 그 저장소를 비공개로 바꾸거나(Settings > Change visibility) 다른 이름을 붙여 다시 해 주세요. 예: node bh.mjs github . ${name}-home`)
  if (!repo) {
    repo = (await ghApi(env, 'POST', '/user/repos', { body: { name, private: true, description: '내 홈페이지', auto_init: false }, fake: { private: true, html_url: `https://github.com/<login>/${name}` } })).data
    log(`✅ 깃허브 비공개 저장소 '${name}' 을 만들었어요.`)
  } else log(`이미 있는 비공개 저장소 '${name}' 에 올려요.`)

  if (DRY) {
    if (!hasGit) log('[dry] git init -b main')
    log(`[dry] git add -A → 키 파일이 담기지 않았는지 확인 → git commit → git remote add origin ${remoteUrl} → git push -u origin <가지> (키는 이번 push 의 환경 변수로만 넘김)`)
    log(`[dry] 메모에 repo=${me.login}/${name} 을 적어요.`)
    return
  }

  if (!hasGit) {
    let r = git(project, 'init', '-b', 'main')
    if (r.code !== 0) {
      r = git(project, 'init')
      if (r.code === 0) git(project, 'symbolic-ref', 'HEAD', 'refs/heads/main')
    }
    if (r.code !== 0) fail(`git init 이 실패했어요.\n${r.err}`)
  }
  // 메모(저장소 이름)는 올리기 전에 적어서 함께 올린다. 그래야 다시 실행해도 새로 저장할 것이 생기지 않는다.
  if (state.repo !== `${me.login}/${name}`) writeState(project, { repo: `${me.login}/${name}` })
  if (!git(project, 'config', 'user.name').out) git(project, 'config', 'user.name', me.name || me.login)
  if (!git(project, 'config', 'user.email').out) git(project, 'config', 'user.email', `${me.id}+${me.login}@users.noreply.github.com`)

  const add = git(project, 'add', '-A')
  if (add.code !== 0) fail(`파일을 담지 못했어요(git add).\n${add.err}`)
  const leaked = git(project, 'ls-files', '-z', '--cached').out.split('\0').filter(Boolean).filter(isSecretFile)
  if (leaked.length) {
    git(project, 'rm', '--cached', '--quiet', '--', ...leaked)
    fail(`올리면 안 되는 파일이 담겨 있어 빼고 멈췄어요: ${leaked.join(', ')}. .gitignore 를 확인한 뒤 다시 해 주세요.`)
  }
  const hasHead = git(project, 'rev-parse', '--verify', '--quiet', 'HEAD').code === 0
  if (!hasHead || git(project, 'diff', '--cached', '--quiet').code !== 0) {
    const d = new Date()
    const c = git(project, 'commit', '-m', `홈페이지 저장 (${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())})`)
    if (c.code !== 0) fail(`저장(커밋)하지 못했어요.\n${c.err || c.out}`)
    log('✅ 지금 상태를 저장(커밋)했어요.')
  } else log('저장할 새 변경이 없어요.')
  const branch = git(project, 'rev-parse', '--abbrev-ref', 'HEAD').out || 'main'

  if (origin.code !== 0) {
    const r = git(project, 'remote', 'add', 'origin', remoteUrl)
    if (r.code !== 0) fail(`올리는 곳을 적지 못했어요(git remote add).\n${r.err}`)
  }

  // 키는 명령줄이나 .git/config 에 남기지 않고, 이번 push 의 환경 변수로만 넘긴다.
  const basic = Buffer.from(`x-access-token:${env.GITHUB_TOKEN}`).toString('base64')
  secretValues.add(basic)
  const auth = GH_GIT.startsWith('https://') ? { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: `http.${GH_GIT}/.extraheader`, GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}` } : {}
  const pushNow = () => run(project, 'git', ['push', '-u', 'origin', branch], { env: { ...process.env, ...GIT_ENV, ...auth } })
  let push = pushNow()
  if (push.code === 0 && !state.steps.github) {
    // 처음 올린 시각을 메모에 적고, 그 한 줄도 마저 올린다
    markStep(project, 'github')
    git(project, 'add', '--', '.bizlic-home/state.json')
    if (git(project, 'diff', '--cached', '--quiet').code !== 0 && git(project, 'commit', '-m', '메모 저장(깃허브에 처음 올림)').code === 0) push = pushNow()
  }
  if (push.code !== 0) {
    const why = /rejected|fetch first|non-fast-forward/i.test(push.err) ? '깃허브 저장소에 이 폴더에 없는 내용이 먼저 올라가 있어요. 다른 컴퓨터에서 고친 것일 수 있어요. 새 저장소를 만들지 말고, 컴퓨터 옮기기 스킬(move-computer)로 최신 코드를 받아 합쳐 주세요.' : '깃허브 키에 저장소 권한(repo)이 있는지 봐 주세요.'
    fail(`깃허브에 올리지 못했어요. ${why}\n${push.err}`)
  }
  const online = []
  for (const f of ['.env', '.env.local']) if ((await ghApi(env, 'GET', `${repoPath}/contents/${f}`, { ok: [404] })).status !== 404) online.push(f)
  log(`✅ 깃허브에 올렸어요: ${repo.html_url ?? `https://github.com/${me.login}/${name}`} (비공개, 가지 ${branch}, 키 파일 ${online.length ? '올라감 ⚠️' : '안 올라감'})`)
  if (online.length) fail(`${online.join(', ')} 가 깃허브에 있어요. 그 안의 키를 모두 새로 받고, 저장소에서 파일을 지워야 해요.`)
}

// ---------------------------------------------------------------------------
// vercel
// ---------------------------------------------------------------------------

/** 버셀에 올릴 파일 목록: 깃이 아는 파일(무시 목록 제외)에서 키 파일, 백업, .vercelignore 를 뺀다 */
function deployFiles(project) {
  let list
  const r = git(project, 'ls-files', '-z', '-co', '--exclude-standard')
  if (r.code === 0 && git(project, 'rev-parse', '--is-inside-work-tree').out === 'true') list = r.out.split('\0').filter(Boolean)
  else list = walk(project)
  const vi = existsSync(join(project, '.vercelignore'))
    ? readText(join(project, '.vercelignore')).split('\n').map((l) => l.trim().replace(/^\/|\/$/g, '')).filter((l) => l && !l.startsWith('#'))
    : []
  const never = ['.git/', 'node_modules/', '.next/', '.vercel/', '.bizlic-home/backups/']
  return [...new Set(list.map((p) => p.replace(/\\/g, '/')))].filter((p) => {
    if (isSecretFile(p) || never.some((n) => p.startsWith(n) || p.includes(`/${n}`))) return false
    if (vi.some((i) => p === i || p.startsWith(`${i}/`))) return false
    try {
      return statSync(join(project, p)).isFile()
    } catch {
      return false
    }
  })
}

async function inPool(items, n, fn) {
  let i = 0
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) await fn(items[i++])
  }))
}

/** 수파베이스 로그인 설정에 사이트 주소를 맞춘다. 새 가입 설정은 건드리지 않는다. */
async function authSite(env, ref, site) {
  const now = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { uri_allow_list: '' } })).data ?? {}
  const allow = String(now.uri_allow_list ?? '').split(',').map((s) => s.trim()).filter(Boolean)
  const before = allow.length
  for (const u of [site, `${site}/**`]) if (!allow.includes(u)) allow.push(u)
  if (now.site_url !== site || allow.length !== before) await sbApi(env, 'PATCH', `/v1/projects/${ref}/config/auth`, { body: { site_url: site, uri_allow_list: allow.join(',') } })
  return (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { disable_signup: true, site_url: site } })).data ?? {}
}

async function vercel(project) {
  const env = needKeys(project, 'VERCEL_TOKEN')
  const local = readEnvFile(project, '.env.local')
  const dotenv = readEnvFile(project, '.env')
  const pkg = readJsonFile(join(project, 'package.json'))
  if (!DRY && !pkg) fail('이 폴더에 package.json 이 없거나 읽지 못했어요. 홈페이지(Next.js)를 먼저 만든 뒤 배포해요.')
  if (!DRY && !({ ...(pkg.dependencies ?? {}), ...(pkg.devDependencies ?? {}) }).next) fail('package.json 에 next 가 없어요. 이 명령은 Next.js 홈페이지만 배포해요.')
  const state = readState(project)

  const user = (await vcApi(env, 'GET', '/v2/user', { fake: { user: { id: '<user>', defaultTeamId: '<team>' } } })).data.user
  const teamId = user.defaultTeamId ?? null
  const scope = teamId ? `teamId=${teamId}` : ''
  const withScope = (path) => `${path}${scope ? (path.includes('?') ? '&' : '?') + scope : ''}`

  const origin = git(project, 'remote', 'get-url', 'origin')
  const ghRepo = typeof state.repo === 'string' && state.repo.includes('/') ? state.repo : origin.code === 0 ? ((origin.out.match(/github\.com[/:]([^/]+\/[^/]+?)(?:\.git)?$/) ?? [])[1] ?? null) : null
  const savedLink = readJsonFile(join(project, '.vercel', 'project.json'))
  const name = safeName(savedLink?.projectName ?? (ghRepo ? ghRepo.split('/')[1] : '')) || defaultName(project)

  let proj = null
  if (savedLink?.projectId) proj = (await vcApi(env, 'GET', withScope(`/v9/projects/${savedLink.projectId}`), { ok: [404], fake: null })).data
  if (!proj || proj.error) proj = (await vcApi(env, 'GET', withScope(`/v9/projects/${name}`), { ok: [404], fake: null })).data
  if (proj?.error) proj = null
  if (proj && savedLink?.projectId !== proj.id && proj.link?.repo && ghRepo && `${proj.link.org}/${proj.link.repo}`.toLowerCase() !== ghRepo.toLowerCase()) fail(`버셀에 '${name}' 이라는 프로젝트가 이미 있는데 다른 깃허브 저장소(${proj.link.org}/${proj.link.repo})와 이어져 있어요. 다른 홈페이지일 수 있어서 멈췄어요. 버셀 화면에서 그 프로젝트 이름을 바꾸거나 지운 뒤 다시 해 주세요.`)
  // 이 폴더와 이어진 적이 없는데 같은 이름으로 이미 배포된 프로젝트가 있으면, 다른 홈페이지를 덮어쓰지 않게 먼저 묻는다
  const sameRepo = Boolean(proj?.link?.repo && ghRepo && `${proj.link.org}/${proj.link.repo}`.toLowerCase() === ghRepo.toLowerCase())
  if (proj && savedLink?.projectId !== proj.id && proj.targets?.production && !sameRepo && !flags.has('--reuse')) fail(`EXISTS 버셀에 '${proj.name ?? name}' 이라는 프로젝트가 이미 있고 배포도 되어 있어요. 이 홈페이지의 프로젝트가 맞으면 --reuse 를 붙여 다시 실행해요. 다른 홈페이지라면 버셀 화면에서 그 프로젝트의 이름을 바꾼 뒤 다시 해 주세요.`)
  let linked = Boolean(proj?.link)
  let linkProblem = ''
  if (!proj) {
    const base = { name, framework: 'nextjs' }
    try {
      proj = (await vcApi(env, 'POST', withScope('/v11/projects'), { body: ghRepo ? { ...base, gitRepository: { type: 'github', repo: ghRepo } } : base, fake: { id: '<project>', name, link: ghRepo ? {} : undefined } })).data
      linked = Boolean(ghRepo)
    } catch (e) {
      if (!ghRepo) throw e
      // 버셀이 깃허브 저장소를 볼 권한이 없으면 저장소 연결 없이 만든다
      linkProblem = e.message.slice(0, 160)
      proj = (await vcApi(env, 'POST', withScope('/v11/projects'), { body: base })).data
      linked = false
    }
    log(`✅ 버셀 프로젝트 '${name}' 을 만들었어요${linked ? `(깃허브 ${ghRepo} 와 이음)` : ''}.`)
  } else {
    log(`이미 있는 버셀 프로젝트 '${proj.name ?? name}' 을 써요.`)
    if (!linked && ghRepo) {
      try {
        await vcApi(env, 'POST', withScope(`/v9/projects/${proj.id}/link`), { body: { type: 'github', repo: ghRepo } })
        linked = true
        log(`✅ 깃허브 ${ghRepo} 와 이었어요.`)
      } catch (e) {
        linkProblem = e.message.slice(0, 160)
      }
    }
  }
  if (!DRY) {
    mkdirSync(join(project, '.vercel'), { recursive: true })
    writeFileSync(join(project, '.vercel', 'project.json'), `${JSON.stringify({ projectId: proj.id, orgId: teamId ?? user.id, projectName: proj.name ?? name }, null, 2)}\n`)
    ensureGitignore(project)
  }

  // 환경 변수. 공개해도 되는 값(NEXT_PUBLIC_)과 서버만 쓰는 값을 나눠 넣는다. 계정 키, 임시 비밀번호, 카카오 값은 넣지 않는다.
  const target = ['production', 'preview']
  const isLocalUrl = (v) => /^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])/i.test(v ?? '')
  const siteBefore = keyState(local, 'NEXT_PUBLIC_SITE_URL') === 'ok' && /^https?:\/\//.test(local.NEXT_PUBLIC_SITE_URL) && !isLocalUrl(local.NEXT_PUBLIC_SITE_URL) ? local.NEXT_PUBLIC_SITE_URL.replace(/\/+$/, '') : null
  const publicNames = Object.keys(local).filter((k) => k.startsWith('NEXT_PUBLIC_') && keyState(local, k) === 'ok' && (k !== 'NEXT_PUBLIC_SITE_URL' || siteBefore))
  const risky = publicNames.filter((k) => /SECRET|SERVICE_ROLE|TOKEN|PASSWORD|ANTHROPIC|OPENAI|GEMINI|KAKAO_(REST|CLIENT|ACCESS|REFRESH)/i.test(k))
  if (risky.length) log(`⚠️ 이름이 NEXT_PUBLIC_ 인데 비밀 값처럼 보여서 버셀에 넣지 않았어요: ${risky.join(', ')}. NEXT_PUBLIC_ 값은 방문자에게 보여요.`)
  const publicVars = publicNames.filter((k) => !risky.includes(k)).map((key) => ({ key, value: local[key], type: 'encrypted', target }))
  if (DRY && !publicVars.length) publicVars.push({ key: 'NEXT_PUBLIC_SUPABASE_URL', value: '<값>', type: 'encrypted', target })
  const secretVars = []
  for (const [key, from] of [['SUPABASE_SECRET_KEY', local], ['WRITER_CRON_SECRET', local], ['WRITER_IMAGE_SECRET', local], ...Object.keys(SECRET_KINDS).map((k) => [k, dotenv])]) if (keyState(from, key) === 'ok') secretVars.push({ key, value: from[key], type: 'sensitive', target })
  const envUrl = withScope(`/v10/projects/${proj.id}/env?upsert=true`)
  if (publicVars.length) await vcApi(env, 'POST', envUrl, { body: publicVars })
  if (secretVars.length) {
    try {
      await vcApi(env, 'POST', envUrl, { body: secretVars })
    } catch (e) {
      if (![400, 403, 409, 422].includes(e.status)) throw e
      await vcApi(env, 'POST', envUrl, { body: secretVars.map((v) => ({ ...v, type: 'encrypted' })) })
    }
  }
  const put = [...publicVars, ...secretVars].map((v) => v.key)
  log(put.length ? `✅ 버셀 환경 변수 ${put.length}개를 넣었어요(값은 보여 주지 않아요): ${put.join(', ')}` : '버셀에 넣을 환경 변수가 아직 없어요(수파베이스를 잇기 전이면 괜찮아요).')

  // 파일을 올리고 배포한다(깃허브 연결과 상관없이 지금 폴더의 상태로)
  const files = deployFiles(project)
  if (!files.includes('package.json') && !DRY) fail('올릴 파일에 package.json 이 없어요. .gitignore 나 .vercelignore 가 막고 있는지 봐 주세요.')
  const entries = files.map((f) => {
    const buf = readFileSync(join(project, f))
    return { file: f, sha: createHash('sha1').update(buf).digest('hex'), size: buf.length }
  })
  if (DRY) {
    log(`[dry] 올릴 파일 ${files.length}개: ${files.slice(0, 8).join(', ')}${files.length > 8 ? ' …' : ''}`)
    log(`[dry] 버셀 POST ${VC}/v2/files 를 파일마다 한 번씩(${files.length}번)`)
  } else {
    log(`파일 ${files.length}개를 올려요.`)
    const once = new Map(entries.map((e) => [e.sha, e]))
    await inPool([...once.values()], 6, (e) => vcApi(env, 'POST', withScope('/v2/files'), { headers: { 'Content-Type': 'application/octet-stream', 'x-vercel-digest': e.sha }, raw: { body: readFileSync(join(project, e.file)), label: e.file }, retry: 3 }))
  }
  const dep = (await vcApi(env, 'POST', withScope('/v13/deployments?skipAutoDetectionConfirmation=1'), { body: { name: proj.name ?? name, project: proj.id, target: 'production', files: entries, projectSettings: { framework: 'nextjs' } }, fake: { id: '<deployment>', readyState: 'READY', url: `${name}-dry.vercel.app`, alias: [`${name}.vercel.app`] } })).data
  log('배포를 시작했어요. 2~5분 걸려요.')
  let d = dep
  const stateOf = (x) => x?.readyState ?? x?.status
  for (let i = 0; i < 180 && !['READY', 'ERROR', 'CANCELED'].includes(stateOf(d)); i++) {
    await sleep(Number(process.env.BH_POLL_MS) || 5000)
    d = (await vcApi(env, 'GET', withScope(`/v13/deployments/${dep.id}`))).data
    if (i % 6 === 5) log(`  배포 중… (${stateOf(d)})`)
  }
  if (stateOf(d) !== 'READY') {
    let tail = ''
    try {
      const ev = (await vcApi(env, 'GET', withScope(`/v3/deployments/${dep.id}/events?builds=1&limit=-1`))).data
      const lines = (Array.isArray(ev) ? ev : []).map((x) => x?.text ?? x?.payload?.text).filter((t) => typeof t === 'string' && t.trim())
      if (lines.length) tail = `\n배포 기록의 마지막 줄:\n${lines.slice(-30).join('\n')}`
    } catch {
      // 기록을 못 읽으면 주소만 알려 준다
    }
    fail(`배포가 끝나지 않았어요(${stateOf(d)}${d?.errorMessage ? `: ${d.errorMessage}` : ''}). 버셀 화면의 배포 기록: ${d?.inspectorUrl ?? 'https://vercel.com/dashboard'}${tail}`)
  }

  const p2 = (await vcApi(env, 'GET', withScope(`/v9/projects/${proj.id}`), { fake: { targets: { production: { alias: [`${name}.vercel.app`] } } } })).data
  const aliases = [...new Set([...(p2?.targets?.production?.alias ?? []), ...(d.alias ?? [])])]
  const short = aliases.filter((a) => a.endsWith('.vercel.app')).sort((a, b) => a.length - b.length)
  let url = short[0] ? `https://${short[0]}` : `https://${d.url}`
  // 내 도메인을 이미 이어 두었고 .env.local 에 그 주소가 있으면 그 주소를 그대로 쓴다
  if (siteBefore && aliases.includes(siteBefore.replace(/^https?:\/\//, ''))) url = siteBefore

  writeEnvFile(project, '.env.local', { NEXT_PUBLIC_SITE_URL: url }, '# 프로젝트 값. bh.mjs 가 적었어요. 깃허브에 올라가지 않아요.')
  writeState(project, { siteUrl: url })
  let needAgain = false
  if (siteBefore !== url) {
    await vcApi(env, 'POST', envUrl, { body: [{ key: 'NEXT_PUBLIC_SITE_URL', value: url, type: 'encrypted', target }] })
    needAgain = walk(project).some((f) => {
      if (!/\.(tsx?|jsx?|mjs)$/.test(f) || f.slice(f.lastIndexOf('/') + 1).startsWith('.env')) return false
      try {
        return readFileSync(join(project, f), 'utf8').includes('NEXT_PUBLIC_SITE_URL')
      } catch {
        return false
      }
    })
  }

  // 수파베이스를 이어 두었으면 로그인 주소(Site URL)를 홈페이지 주소로 맞춘다
  let auth = null
  const ref = supabaseRef(readEnv(project))
  if (DRY || (ref && keyState(dotenv, 'SUPABASE_ACCESS_TOKEN') === 'ok')) {
    try {
      auth = await authSite(dotenv, ref ?? '<ref>', url)
    } catch (e) {
      log(`⚠️ 수파베이스 로그인 주소를 맞추지 못했어요. (${e.message.slice(0, 200)})`)
    }
  }

  // 시험용 주소(BH_VERCEL_API)를 쓸 때는 진짜 주소를 열어 보지 않는다
  const page = VC.startsWith('http://') ? { status: -1 } : await http('홈페이지', 'GET', url, { ok: [401, 403, 404, 500, 502, 503], fake: '' }).catch(() => ({ status: 0 }))
  markStep(project, 'deploy')
  log('✅ 배포했어요.')
  log(`주소: ${url}`)
  log(`   주소 열기: ${page.status === 200 ? '됨' : page.status === -1 ? '건너뜀(시험)' : `안 됨(${page.status}) → 1~2분 뒤 다시 열어 봐요`}`)
  if (auth) log(`   수파베이스 로그인 주소(Site URL): ${auth.site_url ?? '모름'}, 새 가입: ${auth.disable_signup ? '꺼짐' : '켜짐'}`)
  if (needAgain) log('   코드가 NEXT_PUBLIC_SITE_URL 을 읽어요. 이 값은 방금 정해졌으니 vercel 명령을 한 번 더 실행하면 주소가 화면에 반영돼요.')
  if (ghRepo && linked) log(`   깃허브 연결: 이어짐(${ghRepo}). 깃허브에 올리면 저절로 배포돼요.`)
  if (ghRepo && !linked) {
    log(`⚠️ 버셀이 깃허브 저장소 ${ghRepo} 와 이어지지 않았어요${linkProblem ? ` (${linkProblem})` : ''}. 지금 주소는 열려요. 깃허브에 올릴 때마다 저절로 배포되게 하려면:`)
    log('   1. https://github.com/apps/vercel/installations/new 를 열어요.')
    log(`   2. 내 계정(${ghRepo.split('/')[0]})을 고르고 저장소를 허락해요. All repositories(전체)를 고르면 나중에 만드는 저장소도 다시 허락할 필요가 없어요. 이 저장소만 허락하려면 Only select repositories 에서 '${ghRepo.split('/')[1]}' 을 골라요. 그다음 Install(이미 설치했으면 Save)을 눌러요.`)
    log('   3. vercel 명령을 다시 실행해요.')
  }
}

// ---------------------------------------------------------------------------
// supabase, sql, schema, signup-off
// ---------------------------------------------------------------------------

async function supabase(project, rest_) {
  const env = needKeys(project, 'SUPABASE_ACCESS_TOKEN')
  const local = readEnvFile(project, '.env.local')
  const header = '# 수파베이스 주소와 키. bh.mjs 가 적었어요. 깃허브에 올라가지 않아요.'
  if (!DRY && LOCAL_SUPABASE.every((n) => keyState(local, n) === 'ok')) {
    log(`✅ 이미 수파베이스 프로젝트(${supabaseRef(local) ?? '주소 있음'})와 이어져 있어요. 새로 만들지 않았어요.`)
    return
  }
  // 주소는 있는데 키가 빠졌으면 그 프로젝트의 키만 다시 적는다
  const knownRef = supabaseRef(local)
  if (!DRY && knownRef && keyState(local, 'NEXT_PUBLIC_SUPABASE_URL') === 'ok') {
    const keys = await projectKeys(env, knownRef)
    writeEnvFile(project, '.env.local', { NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: keys.publishable, SUPABASE_SECRET_KEY: keys.secret }, header)
    markStep(project, 'supabase')
    log(`✅ .env.local 에 빠져 있던 수파베이스 키를 적었어요(값은 보여 주지 않아요). 프로젝트: ${knownRef}`)
    return
  }

  const orgs = (await sbApi(env, 'GET', '/v1/organizations', { fake: [{ id: '<org>', slug: '<org>', name: '내 조직' }] })).data ?? []
  if (orgs.length === 0) fail('수파베이스에 조직(Organization)이 없어요. https://supabase.com/dashboard/new 에서 조직을 하나 만들고(이름은 아무거나, 요금제는 Free) 다시 해 주세요.')
  const orgArg = rest_[0]
  const org = orgArg ? orgs.find((o) => o.slug === orgArg || o.id === orgArg || o.name === orgArg) : orgs.length === 1 ? orgs[0] : null
  if (!org) fail(`수파베이스 조직이 ${orgs.length}개예요. 어느 조직에 만들지 골라서 이름을 붙여 다시 실행해 주세요: ${orgs.map((o) => o.name).join(', ')}`)

  const projects = (await sbApi(env, 'GET', '/v1/projects', { fake: [] })).data ?? []
  let p = projects.find((x) => x.name === SB_NAME)
  if (p && !flags.has('--reuse')) fail(`EXISTS 이미 '${SB_NAME}' 이라는 수파베이스 프로젝트가 있어요(지역 ${p.region}, 상태 ${p.status}). 그 프로젝트를 쓰려면 --reuse 를 붙여 다시 실행해요.`)
  if (!p) {
    const active = projects.filter((x) => (x.organization_id === org.id || x.organization_slug === org.slug) && /ACTIVE|COMING_UP/.test(x.status ?? ''))
    if (active.length >= 2) log(`⚠️ 이 조직에 켜 둔 프로젝트가 ${active.length}개예요. 무료 요금제는 두 개까지라 만들기가 실패할 수 있어요: ${active.map((x) => x.name).join(', ')}`)
    const dbPass = randomBytes(24).toString('base64url')
    try {
      p = (await sbApi(env, 'POST', '/v1/projects', { body: { name: SB_NAME, organization_slug: org.slug ?? org.id, region: REGION, db_pass: dbPass }, fake: { id: '<ref>', ref: '<ref>', region: REGION, status: 'COMING_UP' } })).data
    } catch (e) {
      if (/limit|maximum|free/i.test(e.message)) fail(`수파베이스 프로젝트를 만들지 못했어요. 무료 요금제는 켜 둔 프로젝트가 두 개까지예요. 수파베이스 화면에서 쓰지 않는 프로젝트를 멈추고(Pause) 다시 해 주세요.\n${e.message}`)
      throw e
    }
    // DB 비밀번호는 이 프로그램이 쓰지 않아 적어 두지 않는다. 필요하면 수파베이스 화면(Database > Settings)에서 새로 정한다.
    log(`✅ 수파베이스 프로젝트 '${SB_NAME}' 을 서울 지역에 만들었어요. 켜지는 데 1~3분 걸려요.`)
  } else log(`이미 있는 수파베이스 프로젝트 '${SB_NAME}' 을 써요(지역 ${p.region}).`)
  const ref = p.ref ?? p.id
  if (p.region && p.region !== REGION) log(`⚠️ 이 프로젝트는 서울(${REGION})이 아니라 ${p.region} 에 있어요.`)

  // 켜질 때까지 기다린다(최대 10분)
  const wait = Number(process.env.BH_POLL_MS) || 5000
  for (let i = 0; i < 120; i++) {
    const now = (await sbApi(env, 'GET', `/v1/projects/${ref}`, { fake: { status: 'ACTIVE_HEALTHY' } })).data
    if (now?.status === 'ACTIVE_HEALTHY') break
    if (/INACTIVE|PAUSED/.test(now?.status ?? '')) fail(`수파베이스 프로젝트가 멈춰 있어요(${now.status}). 수파베이스 화면에서 프로젝트를 다시 켜고(Restore) 다시 해 주세요.`)
    if (i === 119) fail('수파베이스 프로젝트가 10분 안에 켜지지 않았어요. 조금 뒤에 같은 명령을 --reuse 를 붙여 다시 실행해요.')
    if (i % 6 === 0) log(`  켜지는 중… (${now?.status ?? '모름'})`)
    await sleep(wait)
  }
  for (let i = 0; i < 60; i++) {
    let h = []
    try {
      h = (await sbApi(env, 'GET', `/v1/projects/${ref}/health?services=auth,rest,db`, { fake: [{ name: 'auth', status: 'ACTIVE_HEALTHY' }] })).data ?? []
    } catch {
      break // 상태를 못 읽으면 기다리지 않고 넘어간다(키를 읽을 때 다시 걸러진다)
    }
    if (h.length && h.every((s) => s.status === 'ACTIVE_HEALTHY')) break
    await sleep(wait)
  }
  const keys = await projectKeys(env, ref)
  writeEnvFile(project, '.env.local', { NEXT_PUBLIC_SUPABASE_URL: `https://${ref}.supabase.co`, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: keys.publishable, SUPABASE_SECRET_KEY: keys.secret }, header)
  markStep(project, 'supabase')
  if (!DRY) log(`✅ .env.local 에 수파베이스 주소, 공개 키, 비밀 키를 적었어요(값은 보여 주지 않아요). 프로젝트: ${ref}`)
}

async function applySql(project, rest_) {
  const arg = rest_[0]
  if (!arg) fail('넣을 SQL 파일을 주세요. 예: node bh.mjs sql . supabase/migrations/0001_base.sql')
  const file = [resolve(arg), join(project, arg), join(project, 'supabase', 'migrations', arg)].find((p) => existsSync(p) && statSync(p).isFile())
  if (!file) fail(`${arg} 파일이 없어요.`)
  const name = basename(file)
  const text = readText(file)
  if (!text.trim()) fail(`${name} 이 비어 있어요.`)
  const hash = sha256(text)
  const state = readState(project)
  const applied = state.applied && typeof state.applied === 'object' ? state.applied : {}
  if (applied[name] === hash && !flags.has('--again')) {
    log(`✅ ${name} 은 이미 넣었어요(내용이 같아요). 다시 넣으려면 --again 을 붙여요.`)
    return
  }
  if (applied[name] && applied[name] !== hash) log(`${name} 의 내용이 지난번과 달라요. 다시 넣어요.`)
  const { env, ref } = connectSupabase(project)
  // 파일 하나를 한 묶음으로 넣는다. 중간에 실패하면 하나도 들어가지 않는다. 파일이 스스로 묶음을 나누면 그대로 둔다.
  const own = /^\s*(begin(\s+(transaction|work))?|commit|start\s+transaction)\s*;/im.test(text) || /\bconcurrently\b/i.test(text)
  try {
    await sbSql(env, ref, own ? text : `begin;\n${text}\n;commit;`)
  } catch (e) {
    const db = e?.data?.message ?? e.message
    fail(`${name} 을 넣지 못했어요.${own ? '' : ' 이 파일은 하나도 들어가지 않았어요.'}\n${db}`)
  }
  try {
    await sbSql(env, ref, "notify pgrst, 'reload schema';")
  } catch {
    // 화면 API 가 새 표를 알아채는 데 1분쯤 더 걸릴 뿐이다
  }
  writeState(project, { applied: { ...applied, [name]: hash } })
  log(`${DRY ? '[dry] ' : '✅ '}${name} 을 DB 에 넣었어요.`)
  if (state.locksPassedAt) log('⚠️ 잠금 점검을 통과한 뒤에 DB 가 바뀌었어요. 잠금 점검을 다시 돌려 주세요.')
}

const PRIVS = (role) => `array_remove(array[${['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE'].map((p) => `case when has_table_privilege('${role}', c.oid, '${p}') then '${p}' end`).join(', ')}], null)`
const SCHEMA_SQL = {
  tables: `select c.relname as name, c.relkind as kind, c.relrowsecurity as rls, c.relforcerowsecurity as force_rls,
  coalesce((select json_agg(json_build_object('name', a.attname, 'type', format_type(a.atttypid, a.atttypmod), 'nullable', not a.attnotnull, 'default', pg_get_expr(d.adbin, d.adrelid)) order by a.attnum)
    from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped), '[]'::json) as columns,
  ${PRIVS('anon')} as anon,
  ${PRIVS('authenticated')} as authenticated
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
order by c.relname`,
  policies: `select schemaname as schema, tablename as "table", policyname as name, cmd, permissive, roles::text[] as roles, qual as "using", with_check
from pg_policies where schemaname in ('public', 'storage') order by schemaname, tablename, policyname`,
  functions: `select p.proname as name, pg_get_function_identity_arguments(p.oid) as args, pg_get_function_result(p.oid) as returns, p.prosecdef as security_definer, p.proconfig::text[] as config,
  array_remove(array[case when has_function_privilege('anon', p.oid, 'EXECUTE') then 'anon' end, case when has_function_privilege('authenticated', p.oid, 'EXECUTE') then 'authenticated' end, case when has_function_privilege('service_role', p.oid, 'EXECUTE') then 'service_role' end], null) as can_execute
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind in ('f', 'p') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e')
order by p.proname, 2`,
  buckets: 'select id, name, public from storage.buckets order by id',
  extensions: "select e.extname as name, e.extversion as version, n.nspname as schema from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname <> 'plpgsql' order by e.extname",
}

const pgList = (v) => (Array.isArray(v) ? v : typeof v === 'string' ? v.replace(/^\{|\}$/g, '').split(',').map((s) => s.trim().replace(/^"|"$/g, '')).filter(Boolean) : [])
function pgJson(v) {
  if (typeof v !== 'string') return v ?? []
  try {
    return JSON.parse(v)
  } catch {
    return []
  }
}

async function schema(project) {
  const { env, ref } = connectSupabase(project)
  const out = { ref, rowsRead: false, tables: [], storagePolicies: [], functions: [], buckets: [], extensions: [] }
  const tables = await sbSql(env, ref, SCHEMA_SQL.tables, [])
  const policies = await sbSql(env, ref, SCHEMA_SQL.policies, [])
  const fns = await sbSql(env, ref, SCHEMA_SQL.functions, [])
  let buckets = []
  try {
    buckets = await sbSql(env, ref, SCHEMA_SQL.buckets, [])
  } catch {
    // 보관함 기능을 쓰지 않는 프로젝트
  }
  const exts = await sbSql(env, ref, SCHEMA_SQL.extensions, [])
  const pol = (p) => ({ name: p.name, cmd: p.cmd, permissive: p.permissive, roles: pgList(p.roles), using: p.using ?? null, with_check: p.with_check ?? null })
  const KIND = { r: 'table', p: 'table', v: 'view', m: 'materialized view' }
  for (const t of tables) out.tables.push({ name: t.name, kind: KIND[t.kind] ?? t.kind, rls: t.rls === true, force_rls: t.force_rls === true, columns: pgJson(t.columns), privileges: { anon: pgList(t.anon), authenticated: pgList(t.authenticated) }, policies: policies.filter((p) => p.schema === 'public' && p.table === t.name).map(pol) })
  out.storagePolicies = policies.filter((p) => p.schema === 'storage').map((p) => ({ table: p.table, ...pol(p) }))
  out.functions = fns.map((f) => ({ name: f.name, args: f.args ?? '', returns: f.returns ?? null, security_definer: f.security_definer === true, config: pgList(f.config), can_execute: pgList(f.can_execute) }))
  out.buckets = buckets.map((b) => ({ id: b.id, public: b.public === true }))
  out.extensions = exts.map((e) => ({ name: e.name, version: e.version, schema: e.schema }))
  if (JSON_OUT) return log(JSON.stringify(out, null, 2))

  log(`DB 구조 (프로젝트 ${ref}). 표 안의 줄 내용은 읽지 않았어요.`)
  log(`\n표 ${out.tables.length}개`)
  const polLine = (p) => `    규칙 "${p.name}": ${p.cmd}, 대상 ${p.roles.join(', ') || '모두'}${p.permissive === 'RESTRICTIVE' ? ', 좁히는 규칙' : ''}${p.using ? `, 조건 ${p.using}` : ''}${p.with_check ? `, 넣을 때 조건 ${p.with_check}` : ''}`
  for (const t of out.tables) {
    const isView = t.kind !== 'table'
    log(`\n■ ${t.name}${isView ? ` (${t.kind === 'view' ? '뷰' : '저장된 뷰'})` : ''}  RLS: ${isView ? '해당 없음' : t.rls ? '켜짐' : '꺼짐 ⚠️'}`)
    for (const c of t.columns) log(`    ${c.name}  ${c.type}${c.nullable ? '' : '  비울 수 없음'}${c.default ? `  기본값 ${c.default}` : ''}`)
    log(`    권한: 로그인 안 함(anon) ${t.privileges.anon.join(', ') || '없음'} / 로그인함(authenticated) ${t.privileges.authenticated.join(', ') || '없음'}`)
    if (!t.policies.length && !isView) log('    규칙: 없음(RLS 가 켜져 있으면 비밀 키만 읽고 써요)')
    for (const p of t.policies) log(polLine(p))
  }
  log(`\n함수 ${out.functions.length}개`)
  for (const f of out.functions) log(`    ${f.name}(${f.args})${f.returns ? ` → ${f.returns}` : ''}  ${f.security_definer ? `security definer${f.config.some((c) => /^search_path=/.test(c)) ? '' : ' (search_path 없음 ⚠️)'}` : '부른 사람 권한으로 실행'}  부를 수 있는 역할: ${f.can_execute.join(', ') || '없음'}`)
  log(`\n보관함 ${out.buckets.length}개`)
  for (const b of out.buckets) log(`    ${b.id}  ${b.public ? '공개 읽기' : '비공개'}`)
  for (const p of out.storagePolicies) log(`${polLine(p)}  (storage.${p.table})`)
  log(`\n켜 둔 확장 ${out.extensions.length}개${out.extensions.length ? `: ${out.extensions.map((e) => `${e.name} ${e.version}`).join(', ')}` : ''}`)
}

async function signupOff(project) {
  const { env, ref } = connectSupabase(project)
  const before = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { disable_signup: false } })).data ?? {}
  if (before.disable_signup === true) {
    log('✅ 새 가입은 이미 꺼져 있어요. 바꾸지 않았어요.')
    return
  }
  await sbApi(env, 'PATCH', `/v1/projects/${ref}/config/auth`, { body: { disable_signup: true } })
  const after = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { disable_signup: true } })).data ?? {}
  if (after.disable_signup !== true) fail('새 가입을 끄지 못했어요. 수파베이스 화면 Authentication > Sign In / Providers 에서 Allow new users to sign up 을 끄고 저장해 주세요.')
  markStep(project, 'signup-off')
  log(`${DRY ? '[dry] ' : '✅ '}새 가입을 껐어요. 다시 읽어 확인했어요. 관리자 계정은 admin-user 명령으로만 만들어요.`)
}

// ---------------------------------------------------------------------------
// admin-user, admin-user-clean
// ---------------------------------------------------------------------------

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
/** 채팅에 내는 이메일은 앞 두 글자만 보여 준다. */
const maskEmail = (e) => String(e ?? '').replace(/^(.{1,2})[^@]*/, '$1***')

function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return '비밀번호는 8자 이상으로 정해요.'
  if (/\s/.test(pw)) return '비밀번호에는 빈칸을 넣을 수 없어요.'
  if (!/[0-9]/.test(pw)) return '비밀번호에 숫자를 하나 이상 넣어요.'
  if (!/[^0-9]/.test(pw)) return '비밀번호에 글자를 하나 이상 넣어요.'
  if (Buffer.byteLength(pw) > 72) return '비밀번호가 너무 길어요. 조금 줄여 주세요.'
  return null
}

async function findAuthUser(env, email) {
  for (let page = 1; page <= 50; page++) {
    const { data } = await rest(env, 'GET', `/auth/v1/admin/users?page=${page}&per_page=200`, { fake: { users: [] } })
    const users = Array.isArray(data) ? data : (data?.users ?? [])
    const hit = users.find((u) => String(u.email ?? '').toLowerCase() === email)
    if (hit) return hit
    if (users.length < 200) return null
  }
  return null
}

/** 명단(admins)에 있는 계정들 */
async function listedAdmins(env, admins) {
  const rows = (await rest(env, 'GET', `/rest/v1/${admins}?select=user_id&limit=50`, { fake: [] })).data ?? []
  const users = []
  for (const r of rows) {
    const u = (await rest(env, 'GET', `/auth/v1/admin/users/${r.user_id}`, { ok: [404] })).data
    if (u?.email) users.push(u)
  }
  return users
}

/** 명단에 넣는다. 이미 있으면 그대로 둔다. 들어갔는지 다시 읽어 답한다. */
async function putInAdmins(env, admins, id) {
  const read = async () => (await rest(env, 'GET', `/rest/v1/${admins}?select=user_id&user_id=eq.${id}`, { fake: [{ user_id: id }] })).data ?? []
  if (!(await read()).length) await rest(env, 'POST', `/rest/v1/${admins}?on_conflict=user_id`, { body: { user_id: id }, headers: { Prefer: 'resolution=ignore-duplicates,return=minimal' } })
  return (await read()).length > 0
}

/** 실제로 한 번 들어가 본다. '됨' 또는 '안 됨(…)' */
async function tryLogin(env, email, password) {
  const r = await rest(env, 'POST', '/auth/v1/token?grant_type=password', { key: 'publishable', body: { email, password }, ok: [400, 401, 403, 422, 429], fake: { access_token: '<token>' } })
  return r.status === 200 && r.data?.access_token ? '됨' : `안 됨(${r.status})`
}

const ADMIN_PAGE = (token, { email, fixed }) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${fixed ? '비밀번호 정하기' : '관리자 계정 만들기'}</title><style>${WINDOW_CSS}</style></head><body><main>
<h1>${fixed ? '비밀번호 새로 정하기' : '관리자 계정 만들기'}</h1>
<p>${fixed ? `관리 화면의 아이디는 <b>${escapeHtml(email)}</b> 예요. 새 비밀번호를 정해 주세요.` : '관리 화면에 로그인할 때 쓸 이메일과 비밀번호를 정해 주세요.<br>이메일은 실제로 받는 주소로 적어요.'}<br>비밀번호는 8자 이상, 글자와 숫자를 섞어요. 다른 서비스와 다른 비밀번호로 정해요.<br>이 창에 넣은 비밀번호는 채팅에 나오지 않아요.</p>
<form id="f">${fixed ? '' : `<label for="i">이메일</label><input id="i" type="email" value="${escapeHtml(email)}" autocomplete="username" spellcheck="false" required>`}<label for="a">비밀번호</label><input id="a" type="password" autocomplete="new-password" required>
<label for="b">비밀번호 한 번 더</label><input id="b" type="password" autocomplete="new-password" required>
<button id="go">${fixed ? '비밀번호 바꾸기' : '계정 만들기'}</button><div id="m" class="msg"></div></form>
<script>
const $=(id)=>document.getElementById(id),f=$('f'),m=$('m'),go=$('go');
f.addEventListener('submit',async(e)=>{e.preventDefault();
if($('a').value!==$('b').value){m.className='msg bad';m.textContent='두 비밀번호가 달라요.';return}
go.disabled=true;m.className='msg';m.textContent='만드는 중이에요…';
try{const r=await fetch('/${token}/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:$('i')?$('i').value:undefined,password:$('a').value})});const j=await r.json();
m.textContent=j.message;if(j.ok){m.className='msg good';$('a').value='';$('b').value='';}else{m.className='msg bad';go.disabled=false}}
catch(err){m.className='msg bad';m.textContent='연결이 끊겼어요. Claude 에게 알려 주세요.';go.disabled=false}});
</script></main></body></html>`

async function adminUser(project, rest_) {
  const given = String(rest_[0] ?? '').trim().toLowerCase()
  if (given && !EMAIL_RE.test(given)) fail('이메일 모양이 아니에요. 이메일은 빼고 실행해도 돼요. 입력 창에서 받아요. 예: node bh.mjs admin-user .')
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const admins = tableName(project, 'admins')
  const reset = flags.has('--reset')

  let user = null
  if (given) user = await findAuthUser(env, given)
  else {
    const listed = await listedAdmins(env, admins)
    if (reset && listed.length > 1) fail(`관리자 계정이 ${listed.length}개예요(${listed.map((u) => maskEmail(u.email)).join(', ')}). 어느 계정인지 이메일을 함께 적어 주세요. 예: admin-user <폴더> <이메일> --reset`)
    user = listed[0] ?? null
  }

  // 이미 있는 계정: 비밀번호는 두고 명단에 있는지만 본다
  if (user && !reset) {
    const inAdmins = await putInAdmins(env, admins, user.id)
    log(`관리자 계정: 이미 있었어요 (${maskEmail(user.email)})`)
    log(`명단(${admins})에 있음: ${inAdmins ? '예' : '아니요'}`)
    log('비밀번호: 바꾸지 않았어요. 잊었으면 --reset 을 붙여 입력 창에서 새로 정해요.')
    if (!inAdmins) fail('관리자 계정 준비가 끝나지 않았어요. 위 내용을 고친 뒤 같은 명령을 다시 실행해요.')
    return markStep(project, 'admin.user')
  }

  const fixed = Boolean(user)
  if (DRY) return log(`[dry] 127.0.0.1 의 빈 포트에 입력 창을 열고 ${fixed ? '새 비밀번호' : '이메일과 비밀번호'}를 받아 ${fixed ? '바꿔요' : '관리자 계정을 만들고 명단에 넣어요'}.`)
  await askInWindow({
    title: fixed ? '비밀번호 입력 창' : '관리자 계정 입력 창',
    command: 'admin-user',
    page: (token) => ADMIN_PAGE(token, { email: fixed ? user.email : given, fixed }),
    failText: "계정을 준비하지 못했어요. 채팅에 '입력 창 오류를 봐 줘'라고 보내 주세요.",
    handle: async (body) => {
      const email = fixed ? user.email : String(body.email ?? '').trim().toLowerCase()
      const password = body.password
      if (!EMAIL_RE.test(email)) return { ok: false, message: '이메일을 다시 봐 주세요. 예: me@example.com' }
      const problem = passwordProblem(password)
      if (problem) return { ok: false, message: problem }
      secretValues.add(password)
      const had = fixed ? user : await findAuthUser(env, email)
      let id = had?.id
      if (id) await rest(env, 'PUT', `/auth/v1/admin/users/${id}`, { body: { password, email_confirm: true } })
      else id = (await rest(env, 'POST', '/auth/v1/admin/users', { body: { email, password, email_confirm: true } })).data?.id
      if (!id) throw new Error('계정을 만들었다는 답에 사용자 번호가 없어요. 수파베이스 화면 Authentication > Users 를 확인해 주세요.')
      const inAdmins = await putInAdmins(env, admins, id)
      const login = await tryLogin(env, email, password)
      // 전에 쓰던 임시 비밀번호 줄이 남아 있으면 지운다
      if ('ADMIN_TEMP_PASSWORD' in readEnvFile(project, '.env.local')) writeEnvFile(project, '.env.local', { ADMIN_TEMP_PASSWORD: null })
      log(`관리자 계정: ${had ? '비밀번호를 새로 정했어요' : '새로 만들었어요'} (${maskEmail(email)}). 비밀번호는 어디에도 적지 않았어요.`)
      log(`명단(${admins})에 있음: ${inAdmins ? '예' : '아니요'}`)
      log(`로그인 확인: ${login}`)
      if (!inAdmins || login !== '됨') return { ok: false, done: true, message: '계정은 만들었는데 아직 로그인이 되지 않아요. 이 창을 닫고 Claude 로 돌아가요.' }
      markStep(project, 'admin.user')
      return { ok: true, message: `다 됐어요. ${email} 로 로그인할 수 있어요. 이 창을 닫고 Claude 로 돌아가요.` }
    },
  })
}

function adminUserClean(project) {
  const local = readEnvFile(project, '.env.local')
  if (!('ADMIN_TEMP_PASSWORD' in local)) return log('✅ .env.local 에 임시 비밀번호 줄이 없어요. 바꾸지 않았어요.')
  writeEnvFile(project, '.env.local', { ADMIN_TEMP_PASSWORD: null })
  if (!DRY) log('✅ .env.local 에서 임시 비밀번호(ADMIN_TEMP_PASSWORD) 줄을 지웠어요.')
}

// ---------------------------------------------------------------------------
// 입력 창(askInWindow)과 secret: 키 입력 창
// ---------------------------------------------------------------------------

/** 모양만 본다: 빈칸이 없고 20자 이상. 앞머리(sk-ant- 같은 것)로 거르지 않는다. 맞는 키인지는 실제 요청으로 확인한다. */
function keyShapeProblem(key) {
  if (typeof key !== 'string' || !key) return '키를 붙여 넣어 주세요.'
  if (/\s/.test(key)) return '키 가운데에 빈칸이나 줄바꿈이 있어요. 키만 다시 복사해서 붙여 넣어 주세요.'
  if (key.length < 20) return '키가 너무 짧아요. 끝까지 복사됐는지 봐 주세요.'
  return null
}

const WORKSPACE_HELP = '이 키는 범위(Scope)가 조직 전체(organization)로 만들어진 키예요. Claude 콘솔의 API 키 화면에서 Scope 를 워크스페이스 하나(예: Default 워크스페이스)로 고른 새 키를 만들어 다시 붙여 넣어 주세요.'

/** 키로 해가 없는 읽기 요청을 한 번 보내 본다. { ok, reason, lines } */
async function liveCheck(name, key) {
  remember({ key })
  const bad = (status) =>
    status === 401
      ? '키가 틀렸거나, 기한이 지났거나, 꺼져 있어요(401). 키를 새로 복사하거나 새 키를 만들어 다시 넣어 주세요.'
      : status === 403
        ? '이 키로는 모델 목록을 읽을 권한이 없어요(403). 키의 권한을 확인하거나 새 키를 만들어 주세요.'
        : status === 429
          ? '지금 요청이 너무 많다고 해요(429). 조금 뒤에 다시 해 주세요.'
          : `확인하지 못했어요(${status}). 조금 뒤에 다시 해 주세요.`
  if (name === 'ANTHROPIC_API_KEY') {
    const r = await http('Claude API', 'GET', `${ANTHROPIC}/v1/models`, { headers: { 'x-api-key': key, 'anthropic-version': '2026-10-21' }, ok: [400, 401, 403, 404, 429, 500, 529], fake: { data: [{ id: 'claude-dry' }] } })
    if (r.status === 400 && /workspace/i.test(typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? ''))) return { ok: false, reason: WORKSPACE_HELP }
    if (r.status !== 200) return { ok: false, reason: bad(r.status) }
    const ids = (r.data?.data ?? []).map((m) => m.id).filter(Boolean).slice(0, 5)
    return { ok: true, lines: [`쓸 수 있는 모델: ${ids.join(', ') || '목록이 비어 있어요'}`] }
  }
  if (name === 'GEMINI_API_KEY') {
    const r = await http('제미나이 API', 'GET', `${GEMINI}/v1beta/models?pageSize=1000`, { headers: { 'x-goog-api-key': key }, ok: [400, 401, 403, 404, 429, 500, 503], fake: { models: [{ name: 'models/gemini-dry-flash', supportedGenerationMethods: ['generateContent'] }] } })
    // 틀린 키에 구글은 401 이 아니라 400(API_KEY_INVALID)으로 답한다
    if (r.status === 400 && /API_KEY_INVALID/.test(typeof r.data === 'string' ? r.data : JSON.stringify(r.data ?? ''))) return { ok: false, reason: '키가 틀렸거나 꺼져 있어요. 방금 만든 키면 1분쯤 뒤에 다시 넣어 주세요.' }
    if (r.status !== 200) return { ok: false, reason: bad(r.status) }
    const ids = (r.data?.models ?? []).filter((m) => (m.supportedGenerationMethods ?? []).includes('generateContent')).map((m) => String(m.name ?? '').replace(/^models\//, ''))
    const text = ids.filter((id) => /^gemini-.*flash/.test(id) && !/image|tts|audio|live|preview|exp/.test(id))
    return { ok: true, lines: [`글을 쓰는 모델: ${(text.length ? text : ids).slice(0, 8).join(', ') || '목록이 비어 있어요'}`] }
  }
  const r = await http('OpenAI API', 'GET', `${OPENAI}/v1/models`, { token: key, ok: [400, 401, 403, 404, 429, 500], fake: { data: [{ id: 'gpt-image-dry' }] } })
  if (r.status !== 200) return { ok: false, reason: bad(r.status) }
  const has = (r.data?.data ?? []).some((m) => String(m.id ?? '').startsWith('gpt-image'))
  return { ok: true, lines: [`그림 모델: ${has ? '있음' : '없음'}`] }
}

// 입력 창의 모양. 키 입력 창과 관리자 계정 입력 창이 함께 쓴다.
const WINDOW_CSS = `body{font-family:system-ui,'Malgun Gothic',sans-serif;background:#f4f7fb;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{background:#fff;border-radius:16px;box-shadow:0 4px 24px #0001;padding:32px;width:min(440px,90vw)}
h1{font-size:20px;margin:0 0 8px;color:#0b4f8a}p{color:#444;line-height:1.6;margin:0 0 16px}label{display:block;font-weight:600;margin:12px 0 6px}
input{width:100%;box-sizing:border-box;font-size:16px;padding:10px;border:1px solid #ccd;border-radius:8px}
button{margin-top:20px;width:100%;font-size:16px;padding:12px;border:0;border-radius:8px;background:#0b6bcb;color:#fff;font-weight:700;cursor:pointer}
button:disabled{background:#99b}.msg{margin-top:14px;font-weight:600;line-height:1.5}.bad{color:#c62828}.good{color:#1b7f3b}`

const KEY_PAGE = (token, kind) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>키 입력 창</title><style>${WINDOW_CSS}</style></head><body><main>
<h1>${kind.label} 넣기</h1>
<p>${kind.label}를 아래 칸에 붙여 넣어 주세요.${kind.prefix ? ` 보통 ${kind.prefix} 로 시작해요.` : ''}<br>이 창에 넣은 키는 채팅에 나오지 않아요. 내 컴퓨터의 .env 파일에만 저장돼요.</p>
<form id="f"><label for="a">키</label><input id="a" type="password" autocomplete="off" spellcheck="false" required>
<button id="go">확인하고 저장</button><div id="m" class="msg"></div></form>
<script>
const f=document.getElementById('f'),m=document.getElementById('m'),go=document.getElementById('go');
f.addEventListener('submit',async(e)=>{e.preventDefault();const a=document.getElementById('a').value.trim();
go.disabled=true;m.className='msg';m.textContent='키를 확인하는 중이에요…';
try{const r=await fetch('/${token}/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({key:a})});const j=await r.json();
if(j.ok){m.className='msg good';m.textContent=j.message;document.getElementById('a').value='';}else{m.className='msg bad';m.textContent=j.message;go.disabled=false}}
catch(err){m.className='msg bad';m.textContent='연결이 끊겼어요. Claude 에게 알려 주세요.';go.disabled=false}});
</script></main></body></html>`

function openBrowser(url) {
  if (process.env.BH_NO_BROWSER) return
  const opts = { detached: true, stdio: 'ignore' }
  try {
    if (process.platform === 'win32') spawn('cmd.exe', ['/c', 'start', '""', url], { ...opts, windowsVerbatimArguments: true, windowsHide: true }).unref()
    else if (process.platform === 'darwin') spawn('open', [url], opts).unref()
    else spawn('xdg-open', [url], opts).unref()
  } catch {
    // 주소를 화면에 내 두었으니 직접 열면 된다
  }
}

/** 127.0.0.1 의 빈 포트에서 듣는다. 9330~9339 는 쓰지 않는다. */
function listenLocal(server) {
  return new Promise((done, bad) => {
    server.once('error', bad)
    const tryOnce = (n) => {
      server.listen(0, '127.0.0.1', () => {
        const port = server.address().port
        if (port >= 9330 && port <= 9339 && n < 10) server.close(() => tryOnce(n + 1))
        else done(port)
      })
    }
    tryOnce(0)
  })
}

const escapeHtml = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)

/**
 * 이 컴퓨터에서만 열리는 입력 창을 띄우고, 다 받으면 명령을 끝낸다.
 * handle(body) 은 { ok, message } 를 돌려준다. ok 가 아니면 창을 열어 둔다(done 을 붙이면 닫고 실패로 끝낸다).
 */
async function askInWindow({ title, command, page, handle, failText }) {
  const token = randomBytes(16).toString('hex')
  let finished = false
  let busy = false
  const server = createServer((req, res) => {
    const send = (code, type, body) => {
      res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' })
      res.end(body)
    }
    const host = String(req.headers.host ?? '')
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return send(403, 'text/plain; charset=utf-8', '이 컴퓨터에서만 열 수 있어요.')
    if (req.method === 'GET' && req.url === `/${token}`) return send(200, 'text/html; charset=utf-8', page(token))
    if (req.method === 'POST' && req.url === `/${token}/submit`) {
      let raw = ''
      req.on('data', (c) => {
        raw += c
        if (raw.length > 10000) req.destroy()
      })
      req.on('end', async () => {
        const reply = (ok, message) => send(200, 'application/json; charset=utf-8', JSON.stringify({ ok, message }))
        if (finished) return reply(false, '이미 저장했어요. 이 창을 닫아 주세요.')
        if (busy) return reply(false, '앞에 넣은 것을 확인하는 중이에요. 잠깐 뒤에 다시 눌러 주세요.')
        let body
        try {
          body = JSON.parse(raw) ?? {}
        } catch {
          return reply(false, '요청을 읽지 못했어요.')
        }
        busy = true
        try {
          const r = await handle(body)
          finished = r.ok || Boolean(r.done)
          reply(r.ok, r.message)
          if (finished) setTimeout(() => process.exit(r.ok ? 0 : 1), 300)
        } catch (e) {
          console.error(`⚠️ ${explain(e)}`)
          reply(false, failText)
        } finally {
          busy = false
        }
      })
      return
    }
    send(404, 'text/plain; charset=utf-8', '없는 주소예요.')
  })
  const port = await listenLocal(server)
  const url = `http://127.0.0.1:${port}/${token}`
  log(`${title}을 열었어요. 브라우저에 창이 뜨지 않으면 이 주소를 직접 여세요: ${url}`)
  log('입력을 기다려요(15분까지).')
  openBrowser(url)
  setTimeout(() => {
    if (!finished) fail(`15분 동안 입력을 받지 못해 창을 닫았어요. ${command} 명령을 다시 실행하면 새 창이 떠요.`)
  }, Number(process.env.BH_SECRET_WAIT_MS) || 15 * 60 * 1000)
  await new Promise(() => {})
}

async function secret(project, rest_) {
  const name = String(rest_[0] ?? '').toUpperCase()
  const kind = SECRET_KINDS[name]
  if (!kind) fail(`받을 수 있는 이름은 ${Object.keys(SECRET_KINDS).join(', ')} 예요. 예: node bh.mjs secret . ANTHROPIC_API_KEY`)
  const env = readEnvFile(project, '.env')
  if (DRY) {
    log(`[dry] 127.0.0.1 의 빈 포트에 키 입력 창을 열고 ${kind.label}를 받아요.`)
    const r = await liveCheck(name, '<키>')
    log(`[dry] 확인이 되면 .env 에 ${name} 을 적고 "${r.lines?.[0] ?? ''}" 를 보여 줘요.`)
    return
  }
  if (keyState(env, name) === 'ok' && !flags.has('--again')) {
    const r = await liveCheck(name, env[name])
    if (r.ok) {
      log(`✅ ${name} 은 이미 .env 에 있고, 확인해 보니 쓸 수 있어요. 바꾸지 않았어요. 다른 키로 바꾸려면 --again 을 붙여요.`)
      for (const l of r.lines) log(l)
      return
    }
    log(`.env 에 있는 ${name} 이 통하지 않아요. 새 키를 받을게요. (${r.reason})`)
  }

  await askInWindow({
    title: '키 입력 창',
    command: 'secret',
    page: (token) => KEY_PAGE(token, kind),
    failText: '키를 확인하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.',
    handle: async (body) => {
      const key = String(body.key ?? '').trim()
      const problem = keyShapeProblem(key)
      if (problem) return { ok: false, message: problem }
      const r = await liveCheck(name, key)
      if (!r.ok) {
        const hint = name === 'OPENAI_API_KEY' && key.startsWith('sk-ant-') ? ' 붙여 넣은 것은 Claude API 키처럼 보여요. OpenAI 키를 넣어 주세요.' : key.startsWith(kind.prefix) ? '' : ` ${kind.label}는 보통 ${kind.prefix} 로 시작해요. 다른 곳의 키를 붙여 넣지 않았는지도 봐 주세요.`
        log(`⚠️ 키가 확인되지 않았어요. ${r.reason} (입력 창은 열려 있어요. 다시 넣으면 돼요)`)
        return { ok: false, message: `${r.reason}${hint}` }
      }
      writeEnvFile(project, '.env', { [name]: key }, '# 계정 키와 요금이 드는 키. 깃허브에 올라가지 않아요.')
      log(`✅ ${name} 저장함`)
      for (const l of r.lines) log(l)
      return { ok: true, message: '저장했어요. 이 창을 닫고 Claude 로 돌아가세요.' }
    },
  })
}

// ---------------------------------------------------------------------------
// inquiry-open, import-content, backup
// ---------------------------------------------------------------------------

/** AI 키만 버셀에 넣는다. 홈페이지가 아닌 프로그램에서도 쓴다. 새 값은 다음 배포부터 쓰인다 */
async function secretPush(project) {
  const env = needKeys(project, 'VERCEL_TOKEN')
  const dotenv = readEnvFile(project, '.env')
  const names = Object.keys(SECRET_KINDS).filter((k) => keyState(dotenv, k) === 'ok')
  if (!names.length) fail('.env 에 AI 키가 없어요. secret 명령으로 먼저 받아 주세요.')
  const link = readJsonFile(join(project, '.vercel', 'project.json'))
  if (!link?.projectId) fail('이 폴더가 버셀 프로젝트와 이어져 있지 않아요(.vercel/project.json 이 없어요). 먼저 버셀에 올려 주세요.')
  const team = /^team_/.test(link.orgId ?? '') ? `&teamId=${link.orgId}` : ''
  const put = (type) => vcApi(env, 'POST', `/v10/projects/${link.projectId}/env?upsert=true${team}`, { body: names.map((key) => ({ key, value: dotenv[key], type, target: ['production', 'preview'] })) })
  try {
    await put('sensitive')
  } catch (e) {
    if (![400, 409, 422].includes(e.status)) throw e
    await put('encrypted')
  }
  log(`${DRY ? '[dry] ' : '✅ '}버셀에 AI 키를 넣었어요(값은 보여 주지 않아요): ${names.join(', ')}`)
  log('다음에 배포할 때부터 쓰여요.')
}

async function inquiryOpen(project, rest_) {
  const want = String(rest_[0] ?? '').toLowerCase()
  if (want !== 'on' && want !== 'off') fail('on 또는 off 를 붙여 주세요. 예: node bh.mjs inquiry-open . off')
  const state = readState(project)
  if (want === 'on' && !state.locksPassedAt) fail('상담 접수는 잠금 점검을 통과한 뒤에만 켤 수 있어요. 먼저 점검 스킬(bizlic-home-check)로 잠금 점검을 돌려 주세요. 통과하면 다시 이 명령을 실행해요.')
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const table = tableName(project, 'site_info')
  const value = want === 'on'
  const now = (await rest(env, 'GET', `/rest/v1/${table}?id=eq.1&select=inquiry_open`, { fake: [{ inquiry_open: !value }] })).data ?? []
  if (!now.length) fail(`${table} 표에 줄이 없어요. import-content 명령으로 사이트 정보를 먼저 넣어 주세요.`)
  if (now[0].inquiry_open === value) {
    log(`✅ 상담 접수는 이미 ${value ? '켜져' : '꺼져'} 있어요. 바꾸지 않았어요. (inquiry_open = ${now[0].inquiry_open})`)
    return
  }
  await rest(env, 'PATCH', `/rest/v1/${table}?id=eq.1`, { body: { inquiry_open: value }, headers: { Prefer: 'return=minimal' } })
  const after = (await rest(env, 'GET', `/rest/v1/${table}?id=eq.1&select=inquiry_open`, { fake: [{ inquiry_open: value }] })).data ?? []
  if (after[0]?.inquiry_open !== value) fail(`상담 접수를 바꾸지 못했어요. 다시 읽은 값: inquiry_open = ${after[0]?.inquiry_open}`)
  log(`${DRY ? '[dry] ' : '✅ '}상담 접수를 ${value ? '켰어요' : '껐어요'}. 다시 읽은 값: inquiry_open = ${after[0].inquiry_open}`)
  if (value) log('   홈페이지의 상담 양식에 보내기 버튼이 나와요. 화면에 바로 보이지 않으면 1~2분 뒤에 새로 고쳐요.')
}

/** 날짜 글자를 DB 에 넣을 시각으로. 날짜만 있으면 한국 시각 0시로 본다. */
function toTimestamp(v) {
  if (v === undefined || v === null || v === '') return null
  const s = String(v).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00+09:00`
  const d = new Date(s)
  return Number.isNaN(d.getTime()) ? null : d.toISOString()
}

async function importContent(project) {
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const state = readState(project)
  const T = (n) => tableName(project, n)
  const done = Boolean(state.steps['admin.import'])
  const again = flags.has('--again')

  // 1) 사이트 정보
  let siteLine = 'content/site.json 이 없어서 건너뛰었어요'
  const sitePath = join(project, 'content', 'site.json')
  if (existsSync(sitePath)) {
    const json = readJsonFile(sitePath)
    if (!json || typeof json !== 'object' || Array.isArray(json)) fail('content/site.json 을 읽지 못했어요(JSON 모양이 깨졌어요).')
    const values = {}
    for (const c of SITE_COLUMNS) if (json[c] !== undefined && json[c] !== null) values[c] = json[c]
    if (values.industry === undefined && state.industry) values.industry = state.industry
    if (values.inquiry_retention_months === undefined && Number.isFinite(Number(state.retentionMonths))) values.inquiry_retention_months = Number(state.retentionMonths)
    const ignored = Object.keys(json).filter((k) => !SITE_COLUMNS.includes(k) && k !== 'inquiry_open')
    const have = (await rest(env, 'GET', `/rest/v1/${T('site_info')}?id=eq.1&select=id`, { fake: [] })).data ?? []
    if (!have.length) {
      await rest(env, 'POST', `/rest/v1/${T('site_info')}`, { body: { id: 1, ...values, inquiry_open: false }, headers: { Prefer: 'return=minimal' } })
      siteLine = `새로 넣음(칸 ${Object.keys(values).length}개, 상담 접수는 꺼 둠)`
    } else if (done && !again) siteLine = '이미 옮겼어요. 바꾸지 않았어요(관리 화면에서 고친 내용을 지키려고요. 파일로 다시 덮으려면 --again)'
    else if (Object.keys(values).length) {
      await rest(env, 'PATCH', `/rest/v1/${T('site_info')}?id=eq.1`, { body: values, headers: { Prefer: 'return=minimal' } })
      siteLine = `고침(칸 ${Object.keys(values).length}개, 상담 접수 칸은 건드리지 않음)`
    } else siteLine = '넣을 칸이 없어요'
    if (ignored.length) siteLine += `. 표에 없는 이름이라 넣지 않은 것: ${ignored.join(', ')}`
  }

  // 2) 글
  const postsDir = join(project, 'content', 'posts')
  const files = existsSync(postsDir) ? readdirSync(postsDir).filter((f) => /\.mdx?$/i.test(f)).sort() : []
  const haveSlugs = new Set((await restAll(env, `/rest/v1/${T('posts')}?select=slug&order=slug.asc`)).rows.map((r) => r.slug))
  let added = 0
  let skipped = 0
  const failed = []
  const categories = []
  for (const f of files) {
    const { data, body } = parseFrontMatter(readText(join(postsDir, f)))
    const slug = String(data.slug || '').trim() || slugify(f.replace(/\.mdx?$/i, '')) || `post-${added + skipped + 1}`
    const category = typeof data.category === 'string' ? data.category.trim() : ''
    if (category && !categories.includes(category)) categories.push(category)
    if (haveSlugs.has(slug)) {
      skipped++
      continue
    }
    const draft = data.draft === true || data.draft === 'true'
    const row = { slug, title: String(data.title || slug), body, status: draft ? 'draft' : 'published', source: 'manual' }
    if (data.summary) row.summary = String(data.summary)
    if (category) row.category = category
    if (data.cover) row.cover_url = String(data.cover)
    if (data.cover_alt) row.cover_alt = String(data.cover_alt)
    if (toList(data.keywords).length) row.keywords = toList(data.keywords)
    if (!draft) row.published_at = toTimestamp(data.date) ?? new Date().toISOString()
    try {
      await rest(env, 'POST', `/rest/v1/${T('posts')}`, { body: row, headers: { Prefer: 'return=minimal' } })
      haveSlugs.add(slug)
      added++
    } catch (e) {
      failed.push(`${f}: ${explain(e).slice(0, 300)}`)
    }
  }

  // 3) 글 분류
  let catAdded = 0
  let catFailed = 0
  if (categories.length) {
    const have = (await restAll(env, `/rest/v1/${T('post_categories')}?select=name,slug,sort&order=sort.asc`)).rows
    const names = new Set(have.map((c) => c.name))
    const slugs = new Set(have.map((c) => c.slug))
    let sort = have.reduce((m, c) => Math.max(m, Number(c.sort) || 0), 0)
    for (const name of categories) {
      if (names.has(name)) continue
      let slug = slugify(name) || `category-${sort + 1}`
      for (let n = 2; slugs.has(slug); n++) slug = `${slugify(name) || 'category'}-${n}`
      try {
        await rest(env, 'POST', `/rest/v1/${T('post_categories')}`, { body: { name, slug, sort: ++sort }, headers: { Prefer: 'return=minimal' } })
        slugs.add(slug)
        catAdded++
      } catch (e) {
        catFailed++
        failed.push(`분류 ${name}: ${explain(e).slice(0, 300)}`)
      }
    }
  }

  log(`${DRY ? '[dry] ' : ''}사이트 정보: ${siteLine}`)
  log(`글: 파일 ${files.length}개 가운데 새로 넣음 ${added}개, 이미 있어서 건너뜀 ${skipped}개, 실패 ${failed.length - catFailed}개`)
  log(`글 분류: 새로 넣음 ${catAdded}개(글에 쓰인 분류 ${categories.length}개)`)
  if (failed.length) fail(`넣지 못한 것이 있어요. 고친 뒤 같은 명령을 다시 실행하면 빠진 것만 넣어요.\n${failed.join('\n')}`)
  markStep(project, 'admin.import')
  if (!DRY) log('✅ content 폴더의 내용을 DB 로 옮겼어요.')
}

async function backup(project) {
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const added = ensureGitignore(project)
  if (added.length) log(`${DRY ? '[dry] ' : '✅ '}.gitignore 에 ${added.length}줄을 더했어요: ${added.join(', ')}`)
  const d = new Date()
  const stamp = `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}`
  const dir = join(project, '.bizlic-home', 'backups', stamp)
  const written = []
  const missing = []
  for (const t of BACKUP_TABLES) {
    const table = tableName(project, t.name)
    let r
    try {
      r = await restAll(env, `/rest/v1/${table}?select=*&order=id.asc`)
    } catch (e) {
      if (e.status !== 400) throw e
      r = await restAll(env, `/rest/v1/${table}?select=*`) // id 칸이 없는 표
    }
    if (r.status === 404) {
      if (t.must) missing.push(t.name)
      continue
    }
    if (DRY) continue
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `${t.name}.json`), `${JSON.stringify(r.rows, null, 2)}\n`)
    written.push(t.name)
  }
  if (DRY) return log(`[dry] 내려받은 표를 .bizlic-home/backups/${stamp}/<표 이름>.json 으로 적어요.`)
  if (!written.length) fail(`내려받은 표가 없어요. DB 에 표가 아직 없는 것 같아요(없는 표: ${missing.join(', ')}).`)
  log(`✅ 백업했어요: .bizlic-home/backups/${stamp}/ (깃허브에 올라가지 않아요)`)
  // 적은 파일을 다시 읽어 줄 수만 센다. 내용은 화면에 내지 않는다.
  for (const name of written) {
    const rows = readJsonFile(join(dir, `${name}.json`))
    log(`${name}: ${Array.isArray(rows) ? `${rows.length}줄` : '읽지 못함 ⚠️'}`)
  }
  for (const name of missing) log(`${name}: 표가 없음 ⚠️`)
  writeState(project, { lastBackup: stamp })
  markStep(project, 'backup')
}

// ---------------------------------------------------------------------------
// writer-seed, writer-next, writer-save
// ---------------------------------------------------------------------------

const toMonths = (v) => toList(v).map((x) => parseInt(x, 10)).filter((n) => n >= 1 && n <= 12)
/** 비어 있는 값: 없음, 빈 글자, 빈 묶음, 빈 객체 */
const isEmptyValue = (v) => v === null || v === undefined || (typeof v === 'string' ? v.trim() === '' : Array.isArray(v) ? v.length === 0 : typeof v === 'object' && Object.keys(v).length === 0)
const sqlQuote = (v) => `'${String(v).replace(/'/g, "''")}'`
/** 글쓰기 방식. 칸이 아직 없는 옛 DB 는 legacy(노트북 자동 글쓰기만 있던 때처럼 요일만 본다) */
const scheduleMode = (settings) => (settings?.schedule_mode === undefined ? 'legacy' : ['off', 'laptop', 'server'].includes(settings.schedule_mode) ? settings.schedule_mode : 'off')
const MODE_WORD = { legacy: '노트북 자동 글쓰기(옛 설정)', off: '직접 시키기(예약 없음)', laptop: '노트북 자동 글쓰기', server: '홈페이지 자동 글쓰기(서버가 씀)' }
const CLAIM_MINUTES = 30
/** 노트북이 주제를 잡은 지 이 시간이 안 됐으면 아직 쓰는 중으로 본다. 10분마다 확인하는 일꾼이 쓰는 도중에 한 편을 더 시작하지 않게 한다 */
const BUSY_MINUTES = 50
const CRON_JOB = 'bh-writer-tick'
const KAKAO_AUTH = testBase('BH_KAKAO_AUTH', 'https://kauth.kakao.com')
const KAKAO_API = testBase('BH_KAKAO_API', 'https://kapi.kakao.com')

/** writer-seed --replace 가 바꿀 수 있는 칸 */
const REPLACEABLE = ['tone', 'guide', 'banned_words']

/** 글쓰기 설정을 바꾸기 전에 지금 값을 파일로 남긴다. 이 파일을 writer-seed --replace 에 주면 되돌아간다 */
function keepOldSettings(project, row) {
  const dir = join(project, '.bizlic-home', 'backups')
  const stem = `writer-settings-${new Date(Date.now() + KST).toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}`
  let file = join(dir, `${stem}.json`)
  for (let n = 2; existsSync(file); n++) file = join(dir, `${stem}-${n}.json`) // 앞의 백업을 덮지 않는다
  if (!DRY) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(file, JSON.stringify({ settings: Object.fromEntries(REPLACEABLE.map((k) => [k, row[k]])) }, null, 2))
  }
  log(`${DRY ? '[dry] ' : ''}바꾸기 전 설정을 남김: ${relative(project, file)}`)
}

/** writer-add 파일의 이름과 넣을 자리 */
const ADD_LISTS = { tone_rules: ['tone', 'rules'], examples: ['tone', 'examples'], guide_rules: ['guide', 'rules'], business: ['guide', 'business'] }

async function writerAdd(project, rest_) {
  const arg = rest_[0]
  if (!arg) fail('넣을 파일을 주세요. 예: node bh.mjs writer-add . .bizlic-home/writer-add.json')
  const file = [resolve(arg), join(project, arg)].find((p) => existsSync(p) && statSync(p).isFile())
  if (!file) fail(`${arg} 파일이 없어요.`)
  const add = readJsonFile(file)
  if (!add || typeof add !== 'object' || Array.isArray(add)) fail(`${basename(file)} 을 읽지 못했어요.`)
  const known = [...Object.keys(ADD_LISTS), 'banned_words', 'remove']
  const odd = Object.keys(add).filter((k) => !known.includes(k))
  if (odd.length) fail(`모르는 이름이 있어요: ${odd.join(', ')}. 쓸 수 있는 이름: ${known.join(', ')}`)
  for (const k of Object.keys(add)) if (!Array.isArray(add[k])) fail(`${k} 는 목록([ ])이어야 해요.`)
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const now = await readWriterSettings(project, env)
  const object = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? structuredClone(v) : isEmptyValue(v) ? {} : null)
  const next = { tone: object(now.tone), guide: object(now.guide), banned_words: [...toList(now.banned_words)] }
  if (!DRY && (!next.tone || !next.guide)) fail('말투나 지침이 옛 모양(글 한 덩어리)이에요. /bizlic-home-writer:setup 을 다시 실행해 새 기준으로 바꿔 주세요.')
  next.tone ??= {}
  next.guide ??= {}
  const key = (v) => (typeof v === 'string' ? v : JSON.stringify(v)).replace(/\s+/g, ' ').trim()
  const push = (list, items) => {
    const has = new Set(list.map(key))
    const fresh = items.filter((x) => key(x) && !has.has(key(x)) && has.add(key(x)))
    list.push(...fresh)
    return fresh
  }
  const lines = []
  const gone = new Set((add.remove ?? []).map(key))
  let removed = 0
  const drop = (list) => list.filter((x) => !(gone.has(key(x)) && ++removed))
  for (const [name, [col, field]] of Object.entries(ADD_LISTS)) {
    const list = drop(Array.isArray(next[col][field]) ? next[col][field] : [])
    for (const x of push(list, add[name] ?? [])) lines.push(`더함(${name}): ${key(x).slice(0, 120)}`)
    if (list.length || next[col][field] !== undefined) next[col][field] = list
  }
  next.banned_words = drop(next.banned_words)
  for (const x of push(next.banned_words, add.banned_words ?? [])) lines.push(`더함(banned_words): ${x}`)
  if (removed) lines.push(`뺌: ${removed}개`)
  if (gone.size > removed) lines.push(`빼려던 것 가운데 ${gone.size - removed}개는 지금 설정에 없어요. 적힌 글자와 똑같아야 빠져요`)
  if (!lines.some((l) => /^(더함|뺌)/.test(l))) return log(['바뀐 것이 없어요. 이미 있는 내용이에요.', ...lines].join('\n'))
  keepOldSettings(project, now)
  await rest(env, 'PATCH', `/rest/v1/${tableName(project, 'writer_settings')}?id=eq.1`, { body: { ...next, updated_at: new Date().toISOString() }, headers: { Prefer: 'return=minimal' } })
  for (const l of lines) log(`  - ${l}`)
  log(`${DRY ? '[dry] ' : '✅ '}글쓰기 설정을 바꿨어요. 다음 글부터 반영돼요.`)
}

async function writerSeed(project, rest_) {
  const arg = rest_[0]
  if (!arg) fail('넣을 파일을 주세요. 예: node bh.mjs writer-seed . writer-seed.json')
  const file = [resolve(arg), join(project, arg)].find((p) => existsSync(p) && statSync(p).isFile())
  if (!file) fail(`${arg} 파일이 없어요.`)
  const seed = readJsonFile(file)
  if (!seed || typeof seed !== 'object' || Array.isArray(seed)) fail(`${basename(file)} 을 읽지 못했어요. { "settings": {...}, "topics": [...] } 모양의 JSON 이어야 해요.`)
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const T = (n) => tableName(project, n)
  const src = seed.settings && typeof seed.settings === 'object' ? seed.settings : seed

  const values = {}
  for (const k of ['tone', 'guide', 'schedule', 'banned_words']) if (src[k] !== undefined) values[k] = src[k]
  if (src.button_daily_limit !== undefined && Number.isFinite(Number(src.button_daily_limit))) values.button_daily_limit = Number(src.button_daily_limit)
  const have = (await rest(env, 'GET', `/rest/v1/${T('writer_settings')}?id=eq.1&select=*`, { fake: [] })).data ?? []
  let settingsLine
  if (!have.length) {
    await rest(env, 'POST', `/rest/v1/${T('writer_settings')}`, { body: { id: 1, ...values, auto_publish: false, button_daily_limit: values.button_daily_limit ?? 5 }, headers: { Prefer: 'return=minimal' } })
    settingsLine = `새로 넣음(칸 ${Object.keys(values).length}개, 자동 공개는 꺼 둠)`
  } else {
    // 다시 실행해도 사용자가 관리 화면에서 고친 값을 덮어쓰지 않는다. 비어 있는 칸만 채운다.
    // --replace 는 말투, 지침, 쓰지 않는 말만 바꾼다. 편성과 하루 한도는 그때도 두고, 바꾸기 전 값을 파일로 남긴다.
    const fill = {}
    const kept = []
    const changed = []
    for (const [k, v] of Object.entries(values)) {
      if (isEmptyValue(have[0][k])) fill[k] = v
      else if (flags.has('--replace') && REPLACEABLE.includes(k) && !isEmptyValue(v)) {
        if (JSON.stringify(have[0][k]) !== JSON.stringify(v)) changed.push(k)
      } else kept.push(k)
    }
    if (changed.length) {
      keepOldSettings(project, have[0])
      for (const k of changed) fill[k] = values[k]
    }
    if (Object.keys(fill).length) await rest(env, 'PATCH', `/rest/v1/${T('writer_settings')}?id=eq.1`, { body: fill, headers: { Prefer: 'return=minimal' } })
    const blanks = Object.keys(fill).filter((k) => !changed.includes(k))
    settingsLine = `${changed.length ? `새 값으로 바꿈(${changed.join(', ')}). ` : ''}${blanks.length ? `빈 칸만 채움(${blanks.join(', ')})` : '채울 빈 칸이 없어요'}${kept.length ? `. 이미 있는 값은 그대로 둠(${kept.join(', ')})` : ''}`
  }
  if (src.auto_publish !== undefined) settingsLine += '. 자동 공개는 이 명령으로 바꾸지 않아요(관리 화면에서 직접 정해요)'

  const topics = Array.isArray(seed.topics) ? seed.topics : []
  const old = new Set((await restAll(env, `/rest/v1/${T('writer_topics')}?select=topic&order=id.asc`)).rows.map((r) => String(r.topic ?? '').trim()))
  let added = 0
  let skipped = 0
  let n = 0
  for (const t of topics) {
    n++
    const topic = String((typeof t === 'string' ? t : t?.topic) ?? '').trim()
    if (!topic || old.has(topic)) {
      skipped++
      continue
    }
    const row = { topic, priority: Number.isFinite(Number(t?.priority)) ? Number(t.priority) : n }
    if (t?.field) row.field = String(t.field)
    if (toMonths(t?.good_months).length) row.good_months = toMonths(t.good_months)
    await rest(env, 'POST', `/rest/v1/${T('writer_topics')}`, { body: row, headers: { Prefer: 'return=minimal' } })
    old.add(topic)
    added++
  }
  log(`${DRY ? '[dry] ' : '✅ '}글쓰기 설정: ${settingsLine}`)
  log(`주제: ${topics.length}개 가운데 새로 넣음 ${added}개, 이미 있거나 비어서 건너뜀 ${skipped}개`)
  markStep(project, 'writer.seed')
}

async function readWriterSettings(project, env) {
  const rows = (await rest(env, 'GET', `/rest/v1/${tableName(project, 'writer_settings')}?id=eq.1&select=*`, { fake: [{ tone: '<말투>', guide: null, schedule: null, banned_words: [], auto_publish: false, schedule_mode: 'laptop' }] })).data ?? []
  if (!rows.length) fail('글쓰기 설정(writer_settings)에 줄이 없어요. 먼저 writer-seed 명령으로 설정을 넣어 주세요.')
  return rows[0]
}

const kstDate = () => new Date(Date.now() + KST).toISOString().slice(0, 10)
/** "08:30" 을 분으로. 읽을 수 없으면 null */
function clockMinutes(v) {
  const m = String(v ?? '').match(/^(\d{1,2}):(\d{2})/)
  return !m || Number(m[1]) > 23 || Number(m[2]) > 59 ? null : Number(m[1]) * 60 + Number(m[2])
}
const kstMinutes = () => {
  const k = new Date(Date.now() + KST)
  return k.getUTCHours() * 60 + k.getUTCMinutes()
}

/** 노트북 자동 글쓰기가 확인한 시각과 결과를 관리 화면이 볼 수 있게 적는다. 적지 못해도 글쓰기는 멈추지 않는다 */
async function noteLaptop(project, env, settings, note) {
  if (settings.laptop_checked_at === undefined) return // 칸이 아직 없는 DB
  try {
    await rest(env, 'PATCH', `/rest/v1/${tableName(project, 'writer_settings')}?id=eq.1`, { body: { laptop_checked_at: new Date().toISOString(), laptop_note: note }, headers: { Prefer: 'return=minimal' }, ok: [400, 404] })
  } catch {
    /* 기록은 덤이다 */
  }
}

/** 일꾼이 불렀을 때 지금 쓸지 정한다. 일꾼은 10분마다 돌고, 방식, 요일, 시각, 편수는 모두 관리 화면의 값을 읽는다 */
async function scheduledPlan(project, env, settings) {
  const mode = scheduleMode(settings)
  if (mode === 'server') return { run: false, count: 0, reason: '홈페이지 자동 글쓰기가 켜져 있어요. 글은 서버가 써요. 노트북 자동 글쓰기는 쓰지 않고 끝내요.' }
  if (mode === 'off') return { run: false, count: 0, reason: '예약 없이 직접 시키는 방식이에요. 관리 화면의 글쓰기 설정에서 노트북 자동 글쓰기를 고르면 돌아요.' }
  const sch = parseSchedule(settings.schedule)
  const days = scheduleDays(sch)
  if (!days.size) return { run: false, count: 0, reason: '편성에 글 쓰는 요일이 없어요. 관리 화면의 글쓰기 설정에서 요일을 정해 주세요.' }
  const k = new Date(Date.now() + KST)
  if (!days.has(k.getUTCDay())) return { run: false, count: 0, reason: '오늘은 글 쓰는 요일이 아니에요.' }
  // 글 쓰는 시각이 지났을 때만 쓴다. 노트북을 늦게 켜도 그날 안이면 쓴다. 옛 DB(legacy)는 예약 작업의 시각이 곧 쓰는 시각이라 보지 않는다
  const at = clockMinutes(sch?.write_time)
  if (mode === 'laptop' && at !== null && kstMinutes() < at) return { run: false, count: 0, reason: `아직 글 쓰는 시각(${sch.write_time})이 아니에요.` }
  const count = Math.min(3, Math.max(1, parseInt(sch?.count, 10) || 1))
  const dayStart = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate()) - KST).toISOString().replace(/\.\d+Z$/, 'Z')
  const done = (await rest(env, 'GET', `/rest/v1/${tableName(project, 'posts')}?select=id&source=eq.claude-code&created_at=gte.${encodeURIComponent(dayStart)}&limit=10`, { fake: [] })).data ?? []
  const left = Math.max(0, count - done.length)
  if (!left) return { run: false, count: 0, reason: `오늘 쓸 ${count}편을 노트북이 이미 썼어요.` }
  const since = new Date(Date.now() - BUSY_MINUTES * 60000).toISOString().replace(/\.\d+Z$/, 'Z')
  const busy = await rest(env, 'GET', `/rest/v1/${tableName(project, 'writer_topics')}?select=id&used_at=is.null&claimed_by=eq.laptop&claimed_at=gt.${encodeURIComponent(since)}&limit=1`, { ok: [400, 404], fake: [] })
  if (Array.isArray(busy.data) && busy.data.length) return { run: false, count: 0, reason: '노트북이 지금 다른 대화에서 글을 쓰는 중이에요.' }
  // 저장하지 못하고 끝나는 일이 되풀이될 때 하루 종일 다시 쓰지 않게 막는다
  const tries = readState(project).laptopTries
  if (tries?.date === kstDate() && tries.n >= count * 2) return { run: false, count: 0, stuck: true, reason: `오늘 ${tries.n}번 시작했지만 다 저장하지 못했어요. 오늘은 더 시작하지 않아요. 채팅에 "글쓰기 일꾼 상태 보여 줘"라고 보내 까닭을 봐 주세요.` }
  return { run: true, count: left, reason: '' }
}

/** 주제 하나를 잡아 둔다. 다른 곳(서버 예약, 글쓰기 버튼)이 같은 주제를 동시에 잡지 못하게, 조건이 붙은 고치기 한 번으로 한다 */
async function claimTopic(project, env, list) {
  const table = tableName(project, 'writer_topics')
  const stale = new Date(Date.now() - CLAIM_MINUTES * 60000).toISOString().replace(/\.\d+Z$/, 'Z')
  for (const t of list) {
    const r = await rest(env, 'PATCH', `/rest/v1/${table}?id=eq.${encodeURIComponent(t.id)}&used_at=is.null&or=(claimed_at.is.null,claimed_at.lt.${encodeURIComponent(stale)})`, {
      body: { claimed_at: new Date().toISOString(), claimed_by: 'laptop' },
      headers: { Prefer: 'return=representation' },
      ok: [400, 404],
      fake: [t],
    })
    if (r.status === 400 || r.status === 404) return { topic: list[0], claim: 'no-column' } // 잡아 두는 칸이 없는 옛 DB
    if (Array.isArray(r.data) && r.data.length) return { topic: t, claim: 'claimed' }
  }
  return { topic: null, claim: 'busy' }
}

async function writerNext(project) {
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const settings = await readWriterSettings(project, env)
  const mode = scheduleMode(settings)
  const month = new Date(Date.now() + KST).getUTCMonth() + 1
  const all = (await restAll(env, `/rest/v1/${tableName(project, 'writer_topics')}?select=id,field,topic,priority,good_months&used_at=is.null&order=priority.asc,id.asc`)).rows
  const inSeason = all.filter((t) => toMonths(t.good_months).includes(month))
  const ordered = [...inSeason, ...all.filter((t) => !inSeason.includes(t))]
  const recent = (await rest(env, 'GET', `/rest/v1/${tableName(project, 'posts')}?select=title&order=created_at.desc&limit=20`, { fake: [] })).data ?? []
  const out = { month, schedule_mode: mode, schedule_mode_word: MODE_WORD[mode] }
  if (flags.has('--scheduled')) out.scheduled = await scheduledPlan(project, env, settings)
  if (out.scheduled && flags.has('--check')) {
    if (out.scheduled.run && !all.length) out.scheduled = { run: false, count: 0, reason: '쓸 주제가 없어요. 주제를 더해 주세요.' }
    return log(JSON.stringify(out, null, 2))
  }
  let topic = ordered[0] ?? null
  if (out.scheduled && !out.scheduled.run) topic = null
  else if (topic && !flags.has('--peek')) {
    const got = await claimTopic(project, env, ordered)
    topic = got.topic
    out.topic_claim = got.claim === 'claimed' ? `이 주제를 ${CLAIM_MINUTES}분 동안 잡아 두었어요` : got.claim === 'busy' ? '남은 주제를 다른 곳에서 쓰는 중이에요. 잠시 뒤 다시 해 주세요' : '잡아 두는 칸이 없는 옛 설정이에요(글쓰기 설정 스킬을 다시 실행하면 생겨요)'
  }
  if (out.scheduled && !flags.has('--peek')) {
    if (out.scheduled.run && topic) {
      const tries = readState(project).laptopTries
      writeState(project, { laptopTries: { date: kstDate(), n: (tries?.date === kstDate() ? tries.n : 0) + 1 }, laptopRun: { date: kstDate(), topic: String(topic.id) } })
    }
    await noteLaptop(project, env, settings, !out.scheduled.run ? out.scheduled.reason : topic ? '글을 쓰기 시작했어요.' : all.length ? '남은 주제를 다른 곳에서 쓰는 중이에요.' : '쓸 주제가 없어요. 주제를 더해 주세요.')
  }
  const cats = (await rest(env, 'GET', `/rest/v1/${tableName(project, 'post_categories')}?select=name&order=id.asc`, { ok: [400, 404], fake: [] })).data
  out.categories = Array.isArray(cats) ? cats.map((c) => c.name) : []
  Object.assign(out, { settings, topic, topics_left: all.length, recent_titles: recent.map((p) => p.title) })
  log(JSON.stringify(out, null, 2))
}

/** 일꾼이 한 번 돌 때마다 부른다. 결과 한 줄에는 키와 고객 정보를 넣지 않는다 */
async function writerNote(project, rest_) {
  const note = rest_.join(' ').replace(/\s+/g, ' ').trim().slice(0, 300)
  if (!note) fail('적을 말을 한 줄 주세요.')
  const env = needKeys(project, ...LOCAL_SUPABASE)
  await noteLaptop(project, env, await readWriterSettings(project, env), note)
  log('확인한 시각과 결과를 적었어요.')
}

/** 로그인이 끝났거나 사용 한도에 닿아 글을 시작하지 못했을 때 부른다. 되돌리지 않으면 오늘 시작한 횟수만 닳는다 */
async function writerRelease(project, rest_) {
  const id = String(rest_[0] ?? '')
  if (!/^[\w-]+$/.test(id)) fail('주제 번호를 주세요. 예: node bh.mjs writer-release . 3')
  const env = needKeys(project, ...LOCAL_SUPABASE)
  await rest(env, 'PATCH', `/rest/v1/${tableName(project, 'writer_topics')}?id=eq.${encodeURIComponent(id)}&used_at=is.null&claimed_by=eq.laptop`, { body: { claimed_at: null, claimed_by: null }, headers: { Prefer: 'return=minimal' }, ok: [400, 404] })
  const tries = readState(project).laptopTries
  writeState(project, { laptopRun: null, ...(tries?.date === kstDate() ? { laptopTries: { ...tries, n: Math.max(0, tries.n - 1) } } : {}) })
  log(`주제 ${id} 번을 풀었어요.`)
}

/** 카톡 알림. 홈페이지 서버와 같은 표(kakao_tokens)와 같은 모양으로 보낸다. 연결돼 있지 않으면 보내지 않고 끝낸다 */
async function writerAlert(project, rest_) {
  const text = rest_.join(' ').trim().slice(0, 180)
  if (!text) fail('보낼 말을 한 줄 주세요.')
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const tokens = `/rest/v1/${tableName(project, 'kakao_tokens')}?id=eq.1`
  const t = (await rest(env, 'GET', `${tokens}&select=*`, { ok: [400, 404], fake: [] })).data?.[0]
  if (!t?.refresh_token || !t.rest_api_key) return log('카톡 알림이 연결돼 있지 않아 보내지 않았어요.')
  remember(t)
  const form = (url, values, headers = {}) => http('카카오', 'POST', url, { raw: { body: new URLSearchParams(values).toString(), label: '알림' }, headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=utf-8', ...headers }, ok: [400, 401, 403] })
  let detail = 'sent'
  let access = t.access_token
  if (!access || !(Date.parse(t.access_expires_at ?? '') > Date.now() + 600000)) {
    const r = await form(`${KAKAO_AUTH}/oauth/token`, { grant_type: 'refresh_token', client_id: t.rest_api_key, refresh_token: t.refresh_token, ...(t.client_secret ? { client_secret: t.client_secret } : {}) })
    access = r.status === 200 ? r.data?.access_token : null
    if (access) {
      remember(r.data)
      const at = (sec) => new Date(Date.now() + Number(sec) * 1000).toISOString()
      const row = { access_token: access, access_expires_at: at(r.data.expires_in), updated_at: new Date().toISOString() }
      if (r.data.refresh_token) Object.assign(row, { refresh_token: r.data.refresh_token, refresh_expires_at: at(r.data.refresh_token_expires_in) })
      await rest(env, 'PATCH', tokens, { body: row, headers: { Prefer: 'return=minimal' } })
    } else detail = `refresh ${r.status}`
  }
  if (access) {
    const url = `${siteUrl(project) ?? ''}/admin/writer`
    const template = { object_type: 'text', text, link: { web_url: url, mobile_web_url: url }, button_title: '관리 화면 열기' }
    const r = await form(`${KAKAO_API}/v2/api/talk/memo/default/send`, { template_object: JSON.stringify(template) }, { Authorization: `Bearer ${access}` })
    if (r.status !== 200 || r.data?.result_code !== 0) detail = `send ${r.status} ${r.data?.code ?? ''}`.trim()
  }
  await rest(env, 'POST', `/rest/v1/${tableName(project, 'notify_log')}`, { body: { kind: 'writer', ok: detail === 'sent', detail }, headers: { Prefer: 'return=minimal' }, ok: [400, 404] })
  log(detail === 'sent' ? '카톡으로 알렸어요.' : `카톡으로 알리지 못했어요(${detail}).`)
}

function guideLimits(guide) {
  const lim = { min_chars: 1500, max_chars: 2500, min_headings: 3, max_headings: 5 }
  let obj = guide
  if (typeof guide === 'string') {
    try {
      obj = JSON.parse(guide)
    } catch {
      obj = null
    }
  }
  for (const k of Object.keys(lim)) {
    let v = obj && typeof obj === 'object' ? obj[k] : undefined
    if (v === undefined && typeof guide === 'string') v = (guide.match(new RegExp(`${k}\\s*[:=]\\s*(\\d+)`)) ?? [])[1]
    if (Number.isFinite(Number(v)) && Number(v) > 0) lim[k] = Number(v)
  }
  return lim
}

const DAY_NAMES = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, 일: 0, 월: 1, 화: 2, 수: 3, 목: 4, 금: 5, 토: 6 }
/** 편성(schedule)에서 다음 공개 시각을 고른다. 읽는 모양: { days: [1, 3] 또는 ["mon", "수"], time: "09:00" }. 못 읽으면 null */
function parseSchedule(schedule) {
  let s = schedule
  if (typeof s === 'string') {
    try {
      s = JSON.parse(s)
    } catch {
      return null
    }
  }
  return s && typeof s === 'object' ? s : null
}
/** 편성의 글 쓰는 요일을 0(일)~6(토) 묶음으로 */
function scheduleDays(s) {
  const days = new Set()
  if (!s) return days
  for (const d of toList(s.days ?? s.weekdays ?? s.day)) {
    if (/^\d$/.test(d)) days.add(Number(d) % 7)
    else {
      const k = d.toLowerCase().slice(0, 3)
      if (k in DAY_NAMES) days.add(DAY_NAMES[k])
      else if (d[0] in DAY_NAMES) days.add(DAY_NAMES[d[0]])
    }
  }
  return days
}
function nextPublishTime(schedule, taken = [], now = new Date()) {
  const s = parseSchedule(schedule)
  if (!s) return null
  const days = scheduleDays(s)
  const time = String(s.time ?? s.publish_time ?? s.at ?? '').match(/^(\d{1,2}):(\d{2})/)
  if (!days.size || !time || Number(time[1]) > 23 || Number(time[2]) > 59) return null
  const k = new Date(now.getTime() + KST)
  for (let add = 0; add < 60; add++) {
    const wall = new Date(Date.UTC(k.getUTCFullYear(), k.getUTCMonth(), k.getUTCDate() + add, Number(time[1]), Number(time[2])))
    if (!days.has(wall.getUTCDay())) continue
    const real = new Date(wall.getTime() - KST)
    if (real <= now) continue
    if (taken.some((t) => Math.abs(new Date(t).getTime() - real.getTime()) < 60000)) continue
    return real
  }
  return null
}

/** 오늘이 글 쓰는 요일이고, 오늘의 공개 시각이 이미 지났는가. 공개 시각이 글 쓰는 시각보다 이르면(다음 날 공개) 아니다 */
function todaySlotPassed(schedule) {
  const s = parseSchedule(schedule)
  const time = clockMinutes(s?.time ?? s?.publish_time ?? s?.at)
  if (time === null || !scheduleDays(s).has(new Date(Date.now() + KST).getUTCDay())) return false
  return (clockMinutes(s.write_time) ?? 0) <= time && kstMinutes() >= time
}

function countAll(text, word) {
  if (!word) return 0
  return text.toLowerCase().split(word.toLowerCase()).length - 1
}

// 점검에서 걸린 것을 고친 뒤에도 고치지 못한 내용이 있을 때 할 일. 칸이 없는 옛 DB 는 review 로 다룬다
const UNFIXED_WORD = { review: '내가 확인하기', drop: '빼고 올리기' }
const unfixedMode = (settings) => (settings.unfixed_mode === 'drop' ? 'drop' : 'review')
/** 내용을 빼서 짧아진 글도 이만큼은 남아 있어야 올린다 */
const FLOOR_CHARS = 500

function readDraft(project, arg, command) {
  if (!arg) fail(`초안 파일을 주세요. 예: node bh.mjs ${command} . draft.md`)
  const file = [resolve(arg), join(project, arg)].find((p) => existsSync(p) && statSync(p).isFile())
  if (!file) fail(`${arg} 파일이 없어요.`)
  const { data, body } = parseFrontMatter(readText(file))
  if (!String(data.title ?? '').trim()) fail('초안 머리말에 title 이 없어요.')
  if (!body) fail('초안에 본문이 없어요.')
  return { data, body }
}

/** 머리말의 목록 칸. 한 줄로 적은 것도 받는다. 쉼표로 나누지 않는다(문장이 들어가는 칸이다). "없음"은 빈 것으로 본다 */
const sentences = (v) => (Array.isArray(v) ? v : String(v ?? '').split('\n')).map((x) => String(x).replace(/^\s*-\s+/, '').trim()).filter((x) => x && !/^(없음|없어요|해당 없음)\.?$/.test(x))

// 문장이 어색할 때 나는 티. 공개를 막지 않고 다듬을 곳으로만 알린다
const STOCK_PHRASES = ['안녕하세요', '이번 글에서는', '이 글에서는', '알아보겠습니다', '살펴보겠습니다', '알아볼까요', '매우 중요합니다', '무엇보다 중요', '도움이 되셨', '도움이 되길', '결론적으로', '마무리하며']
const STIFF_ENDINGS = ['하시면', '하십시오', '시기 바랍니다', '시나요', '습니까?', '입니까?']

/** 본문에서 다듬으면 좋을 곳. 목록, 표, 소제목은 보지 않는다 */
function styleHints(body) {
  const hints = []
  const paragraphs = body.replace(/(```|~~~)[\s\S]*?\1/g, '').split(/\n\s*\n/).map((x) => x.trim()).filter((x) => x && !/^(#|[-*+]\s|\d+[.)]\s|>|\||!\[)/.test(x))
  const split = (p) => p.replace(/\s+/g, ' ').split(/(?<=[.?!])\s+/).filter((x) => x.length > 3)
  const list = (words) => words.map((w) => [w, countAll(body, w)]).filter(([, n]) => n).map(([w, n]) => `'${w}' ${n}번`)
  const stock = list(STOCK_PHRASES)
  if (stock.length) hints.push(`상투적인 말: ${stock.join(', ')}. 빼거나 독자의 상황으로 바꿔 주세요.`)
  const stiff = list(STIFF_ENDINGS)
  if (stiff.length) hints.push(`지나친 높임말이나 딱딱한 질문: ${stiff.join(', ')}. '~하면 됩니다', '~나요?'로 바꿔 주세요.`)
  const long = paragraphs.filter((p) => split(p).length >= 4)
  if (long.length) hints.push(`네 문장이 넘는 문단 ${long.length}개. 한두 문장으로 나눠 주세요. 첫 자리: "${long[0].slice(0, 30)}…"`)
  // 끝 세 글자가 같은 문장이 네 번 이어지는 곳
  const all = paragraphs.flatMap(split)
  const tail = (x) => x.replace(/[^가-힣]+$/, '').slice(-3)
  let run = 1
  const streaks = []
  for (let i = 1; i <= all.length; i++) {
    if (i < all.length && tail(all[i]) && tail(all[i]) === tail(all[i - 1])) run++
    else {
      if (run >= 4) streaks.push(`'${tail(all[i - 1])}' ${run}번`)
      run = 1
    }
  }
  if (streaks.length) hints.push(`같은 끝말이 이어지는 곳: ${streaks.join(', ')}. 문장을 잇거나 끝말을 섞어 주세요.`)
  return hints
}

/** 초안의 자동 검사. findings 는 고쳐야 하는 것, passed 는 내용을 빼서 짧아졌으므로 넘어간 것 */
function inspectDraft({ data, body }, settings) {
  const lim = guideLimits(settings.guide)
  const title = String(data.title ?? '').trim()
  const metaTitle = String(data.meta_title ?? '').trim()
  const metaDesc = String(data.meta_description ?? '').trim()
  const sources = [...new Set((Array.isArray(data.sources) ? data.sources.join(' ') : String(data.sources ?? '')).match(/https?:\/\/[^\s,\])>"']+/g) ?? [])]
  const everything = [title, data.summary, body, metaTitle, metaDesc, data.thumb_keyword, data.thumb_hook, data.thumb_tag].filter(Boolean).join('\n')
  const fixed = sentences(data.fixed)
  const removed = sentences(data.removed)
  const polished = sentences(data.polished)
  const unsure = [...sentences(data.unsure), ...sentences(data.notes)]
  const hold = sentences(data.hold).join(' ')
  const findings = []
  const passed = []
  const thin = removed.length > 0
  const length = chars(body.replace(/\s/g, ''))
  if (length > lim.max_chars || length < lim.min_chars) {
    const line = `분량: 빈칸을 빼고 ${length}자예요. 기준은 ${lim.min_chars}~${lim.max_chars}자예요.`
    if (thin && length < lim.min_chars && length >= Math.min(FLOOR_CHARS, lim.min_chars)) passed.push(line)
    else findings.push(line)
  }
  let fence = false
  let headings = 0
  for (const line of body.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence
    else if (!fence && /^##\s+\S/.test(line)) headings++
  }
  if (headings < lim.min_headings || headings > lim.max_headings) {
    const line = `소제목: ## 소제목이 ${headings}개예요. 기준은 ${lim.min_headings}~${lim.max_headings}개예요.`
    if (thin && headings >= 1 && headings < lim.min_headings) passed.push(line)
    else findings.push(line)
  }
  for (const w of [...new Set(toList(settings.banned_words))]) {
    const n = countAll(everything, w)
    if (n) findings.push(`금지 표현: '${w}' 가 ${n}번 나와요.`)
  }
  if (removed.length && !polished.length) findings.push('다듬기: 내용을 뺀 뒤 글을 처음부터 다시 읽고 다듬은 기록(polished)이 없어요. 앞뒤가 자연스럽게 이어지는지 보고 다듬어 주세요.')
  if (!sources.length) findings.push('출처: 머리말의 sources 에 출처 주소가 하나도 없어요.')
  if (!metaTitle) findings.push('검색용 제목(meta_title)이 비어 있어요.')
  else if (chars(metaTitle) > 60) findings.push(`검색용 제목(meta_title)이 ${chars(metaTitle)}자예요. 60자까지예요.`)
  if (!metaDesc) findings.push('검색용 설명(meta_description)이 비어 있어요.')
  else if (chars(metaDesc) < 80 || chars(metaDesc) > 120) findings.push(`검색용 설명(meta_description)이 ${chars(metaDesc)}자예요. 기준은 80~120자예요.`)
  const dashes = countAll(everything, EM_DASH)
  if (dashes) findings.push(`긴 줄표 문자(U+2014)가 ${dashes}번 나와요. 쉼표나 마침표로 바꿔 주세요.`)
  return { title, metaTitle, metaDesc, sources, findings, passed, fixed, removed, polished, unsure, hold, style: styleHints(body), clean: !findings.length && !unsure.length && !hold }
}

/** 썸네일에 얹을 글자와 그림에 그릴 장면. 초안에 없으면 null */
function imageBrief(data) {
  const brief = {}
  for (const [key, name] of [['keyword', 'thumb_keyword'], ['hook', 'thumb_hook'], ['tag', 'thumb_tag'], ['scene', 'image_scene']]) {
    const v = String(data[name] ?? '').replace(/\s+/g, ' ').trim()
    if (v) brief[key] = v
  }
  return Object.keys(brief).length ? brief : null
}

/** 글의 '확인할 것'에 적을 말 */
function reviewNotes(c) {
  const notes = []
  const part = (head, list) => {
    if (list.length) notes.push(head, ...list.map((x) => `- ${x}`))
  }
  if (c.hold) notes.push(`올리지 않은 까닭: ${c.hold}`)
  part('사람이 확인할 내용(AI 가 맞는지 확인하지 못했어요)', c.unsure)
  if (c.findings.length) part(`자동 검사에서 걸린 것 ${c.findings.length}개`, c.findings)
  else notes.push('자동 검사: 걸린 것 없음')
  part('내용을 빼서 짧아졌지만 넘어간 것', c.passed)
  part('AI 가 고친 것', c.fixed)
  part('확인하지 못해 뺀 것', c.removed)
  part('뺀 뒤 다시 읽고 다듬은 것', c.polished)
  part('출처', c.sources)
  return notes.join('\n')
}

async function writerCheck(project, rest_) {
  const draft = readDraft(project, rest_[0], 'writer-check')
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const settings = await readWriterSettings(project, env)
  const c = inspectDraft(draft, settings)
  if (JSON_OUT) log(JSON.stringify({ clean: c.clean, unfixed_mode: unfixedMode(settings), findings: c.findings, unsure: c.unsure, hold: c.hold, passed: c.passed, style: c.style }, null, 2))
  else {
    log(c.findings.length ? `고칠 것 ${c.findings.length}개` : '자동 검사: 걸린 것 없음')
    for (const x of c.findings) log(`  - ${x}`)
    if (c.style.length) log(`다듬을 곳 ${c.style.length}개(공개를 막지는 않아요)`)
    for (const x of c.style) log(`  - ${x}`)
    if (c.unsure.length) log(`확인하지 못한 채 남은 내용 ${c.unsure.length}개`)
    for (const x of c.unsure) log(`  - ${x}`)
    if (c.hold) log(`올리지 않는 까닭: ${c.hold}`)
    log(`고치지 못한 내용이 있을 때: ${UNFIXED_WORD[unfixedMode(settings)]}`)
  }
  if (!c.clean) process.exitCode = 4
}

/** 숨긴 글을 고칠 수 있게 파일로 꺼낸다. 원본도 따로 남긴다 */
async function writerOpen(project, rest_) {
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const posts = tableName(project, 'posts')
  const id = rest_[0]
  if (!id) {
    const rows = (await rest(env, 'GET', `/rest/v1/${posts}?select=id,title,created_at&status=eq.draft&order=created_at.desc&limit=20`, { fake: [] })).data ?? []
    if (!rows.length) return log('숨긴 글이 없어요.')
    log('숨긴 글(새것부터)')
    for (const p of rows) log(`  ${p.id}번 ${p.title}`)
    return
  }
  if (!/^[\w-]+$/.test(id)) fail('글 번호를 주세요. 예: node bh.mjs writer-open . 12')
  const p = (await rest(env, 'GET', `/rest/v1/${posts}?select=*&id=eq.${encodeURIComponent(id)}`, { fake: [{ id, title: '<제목>', body: '<본문>', status: 'draft' }] })).data?.[0]
  if (!p) fail(`${id}번 글이 없어요.`)
  if (p.status !== 'draft') fail(`${id}번은 공개한 글이에요. 숨긴 글만 고쳐요. 관리 화면에서 숨김으로 바꾼 뒤 다시 해 주세요.`)
  const line = (k, v) => (v === null || v === undefined || v === '' ? [] : [`${k}: ${String(v).replace(/\s*\n\s*/g, ' ')}`])
  const notes = String(p.review_notes ?? '')
  const sources = [...new Set(notes.match(/https?:\/\/[^\s,\])>"']+/g) ?? [])]
  const text = ['---', ...line('title', p.title), ...line('summary', p.summary), ...line('category', p.category), ...line('keywords', toList(p.keywords).join(', ')), ...line('meta_title', p.meta_title), ...line('meta_description', p.meta_description), ...line('thumb_keyword', p.image_brief?.keyword), ...line('thumb_hook', p.image_brief?.hook), ...line('thumb_tag', p.image_brief?.tag), ...line('image_scene', p.image_brief?.scene), ...(sources.length ? ['sources:', ...sources.map((x) => `  - ${x}`)] : []), '---', '', p.body ?? '', ''].join('\n')
  const dir = join(project, '.bizlic-home', 'drafts')
  const file = join(dir, `post-${id}.md`)
  if (!DRY) {
    mkdirSync(dir, { recursive: true })
    writeFileSync(join(dir, `post-${id}-before-${new Date(Date.now() + KST).toISOString().slice(0, 19).replace(/[-:]/g, '')}.md`), text)
    writeFileSync(file, text)
  }
  log(`${DRY ? '[dry] ' : '✅ '}${id}번 글을 꺼냈어요: ${relative(project, file).replace(/\\/g, '/')} (고치기 전 원본도 옆에 남겼어요)`)
  if (notes) log(`지금 적힌 '확인할 것'\n${notes}`)
}

async function writerUnfixed(project, rest_) {
  const want = rest_[0]
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const settings = await readWriterSettings(project, env)
  if (settings.unfixed_mode === undefined && !DRY) {
    if (want) fail('이 설정의 칸(writer_settings.unfixed_mode)이 아직 없어요. 글쓰기 설정 스킬(/bizlic-home-writer:setup)을 다시 실행하면 생겨요.')
    return log(`고치지 못한 내용이 있을 때: ${UNFIXED_WORD.review}(칸이 아직 없어요. 글쓰기 설정 스킬을 다시 실행하면 고를 수 있어요)`)
  }
  if (!want) return log(`고치지 못한 내용이 있을 때: ${UNFIXED_WORD[unfixedMode(settings)]}`)
  if (!UNFIXED_WORD[want]) fail('review(내가 확인하기)나 drop(빼고 올리기)을 적어 주세요. 예: node bh.mjs writer-unfixed . drop')
  await rest(env, 'PATCH', `/rest/v1/${tableName(project, 'writer_settings')}?id=eq.1`, { body: { unfixed_mode: want }, headers: { Prefer: 'return=minimal' } })
  log(`${DRY ? '[dry] ' : '✅ '}고치지 못한 내용이 있을 때 할 일을 '${UNFIXED_WORD[want]}'(으)로 바꿨어요.`)
  if (want === 'drop' && settings.auto_publish !== true) log('노트북에서 쓴 글은 자동 공개가 꺼져 있어서, 빼고 난 글도 초안으로 저장돼요. 바로 올리려면 관리 화면의 글쓰기 설정에서 자동 공개를 켜요.')
}

// ---------------------------------------------------------------------------
// image-key, writer-image: 그림 만들기. 그림은 홈페이지 서버가 만들고(contract.md 10장) 여기서는 부르기만 한다
// ---------------------------------------------------------------------------

const SITE_TEST = testBase('BH_SITE', '')
const IMAGE_WAIT_MS = 240000 // 그림을 한 번 다시 그려도 끝나는 시간
const IMAGE_TRIES = 3 // 같은 글을 되풀이해 그리지 않게 한다
const IMAGE_WORD = {
  made: '표지와 네이버 썸네일을 만들었어요.',
  plain: '색 바탕에 제목을 얹은 그림을 만들었어요.',
  text: '썸네일의 글자를 새로 얹었어요.',
  exists: '그림이 이미 있어요. 그대로 두었어요.',
  busy: '다른 곳에서 이 글의 그림을 만드는 중이에요.',
  gone: '그 번호의 글이 없어요.',
  failed: '그림을 만들지 못했어요.',
  late: '그림을 만드는 데 오래 걸려 기다리지 않았어요. 관리 화면에서 그림이 붙었는지 봐 주세요.',
  setup: '홈페이지의 그림 만들기를 부르지 못했어요.',
}
const imageKey = (project) => {
  const local = readEnvFile(project, '.env.local')
  if (keyState(local, 'WRITER_IMAGE_SECRET') !== 'ok') return null
  remember({ WRITER_IMAGE_SECRET: local.WRITER_IMAGE_SECRET })
  return local.WRITER_IMAGE_SECRET
}
/** 새 글에 그림을 저절로 만드는가. 관리 화면에서 끄면 auto_image_from 이 빈다 */
const autoImage = (project, settings) => !!settings.auto_image_from && !!imageKey(project)

/** 홈페이지 서버에 그림을 맡긴다. 돌려주는 것: { result, note }. 오류를 내지 않는다(그림 때문에 글쓰기가 멈추면 안 된다) */
async function callImage(project, postId, mode = 'fill') {
  const key = imageKey(project)
  const site = SITE_TEST || siteUrl(project)
  if (!key) return { result: 'setup', note: '그림 만들기 스킬(/bizlic-home-image:setup)을 실행하면 이어져요.' }
  if (!SITE_TEST && !/^https:\/\//.test(site ?? '')) return { result: 'setup', note: '인터넷에 올린 홈페이지 주소가 아직 없어요.' }
  try {
    const r = await http('홈페이지', 'POST', `${site.replace(/\/+$/, '')}/api/writer/image`, { token: key, body: { post_id: postId, mode }, timeout: IMAGE_WAIT_MS, ok: [400, 401, 403, 404, 405, 500, 502, 503, 504], fake: { result: 'made' } })
    if (r.status === 401 || r.status === 403) return { result: 'setup', note: '전용 열쇠가 홈페이지와 달라요. 채팅에 "홈페이지를 버셀에 다시 올려 줘"라고 보내 주세요.' }
    if (r.status === 404 || r.status === 405) return { result: 'setup', note: '홈페이지에 그림을 만드는 주소(/api/writer/image)가 없어요. 그림 만들기 스킬을 다시 실행해 주세요.' }
    if (r.status === 504) return { result: 'late' }
    if (r.status !== 200 || !IMAGE_WORD[r.data?.result]) return { result: 'failed' }
    return { result: r.data.result, note: String(r.data.note ?? '').replace(/\s+/g, ' ').slice(0, 160) }
  } catch (e) {
    return /TimeoutError/.test(e.message) ? { result: 'late' } : { result: 'failed', note: '홈페이지에 연결하지 못했어요.', offline: true }
  }
}
const imageLine = (r) => `그림: ${IMAGE_WORD[r.result]}${r.note ? ` ${r.note}` : ''}`

async function imageKeyCmd(project) {
  if (imageKey(project)?.length >= 32) log('그림 만들기의 전용 열쇠(WRITER_IMAGE_SECRET)가 이미 있어요. 그대로 써요.')
  else {
    writeEnvFile(project, '.env.local', { WRITER_IMAGE_SECRET: randomBytes(32).toString('base64url') })
    log(`${DRY ? '[dry] ' : '✅ '}그림 만들기의 전용 열쇠(WRITER_IMAGE_SECRET)를 .env.local 에 만들었어요(값은 보여 주지 않아요).`)
  }
  log('다음: vercel <폴더> 를 실행해 이 열쇠를 버셀에 넣고 다시 올려 주세요.')
  markStep(project, 'image.key')
}

async function writerImage(project, rest_) {
  const say = (o) => (JSON_OUT ? log(JSON.stringify(o)) : log(o.result === 'none' ? '그림이 빠진 새 글이 없어요.' : `${o.post}번 글. ${imageLine(o)}`))
  if (!flags.has('--missing')) {
    const id = rest_[0]
    if (!/^[\w-]+$/.test(id ?? '')) fail('글 번호를 주세요. 예: node bh.mjs writer-image . 12')
    const r = await callImage(project, id, flags.has('--text') ? 'text' : 'fill')
    say({ post: id, ...r })
    if (['setup', 'failed', 'gone', 'late'].includes(r.result)) process.exitCode = 4
    return
  }
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const settings = await readWriterSettings(project, env)
  if (!autoImage(project, settings)) return say({ result: 'none' })
  // 이 기능을 켠 뒤에 AI 가 쓴 글만 본다. 예전 글과 직접 쓴 글은 버튼으로 만든다
  const from = encodeURIComponent(new Date(settings.auto_image_from).toISOString())
  const rows = (await rest(env, 'GET', `/rest/v1/${tableName(project, 'posts')}?select=id&source=neq.manual&created_at=gte.${from}&or=(cover_url.is.null,naver_thumbnail_url.is.null)&order=created_at.asc&limit=50`, { fake: [] })).data ?? []
  const tries = readState(project).imageTries ?? {}
  const kept = Object.fromEntries(rows.filter((p) => tries[p.id]).map((p) => [p.id, tries[p.id]]))
  const stuck = rows.filter((p) => kept[p.id] >= IMAGE_TRIES).map((p) => p.id)
  const next = rows.find((p) => !(kept[p.id] >= IMAGE_TRIES))
  if (!next) {
    if (Object.keys(tries).length !== Object.keys(kept).length) writeState(project, { imageTries: kept })
    return say({ result: stuck.length ? 'failed' : 'none', post: stuck[0], ...(stuck.length ? { note: '관리 화면에서 그림 만들기를 눌러 주세요.', stuck: true } : {}) })
  }
  const r = await callImage(project, next.id)
  if (r.offline) { /* 그리지 못한 것이 아니라 부르지 못한 것이다. 요금도 들지 않아 세지 않는다 */ }
  else if (['failed', 'late'].includes(r.result)) kept[next.id] = (kept[next.id] ?? 0) + 1
  else if (r.result !== 'setup' && r.result !== 'busy') delete kept[next.id]
  writeState(project, { imageTries: kept })
  say({ post: next.id, ...r })
}

async function writerSave(project, rest_) {
  const draft = readDraft(project, rest_[0], 'writer-save')
  const { data, body } = draft
  const topicId = flagValues['--topic']
  if (flags.has('--topic') && !/^[\w-]+$/.test(String(topicId ?? ''))) fail('--topic 뒤에 주제 번호를 붙여 주세요. 예: --topic 3')
  const postId = flagValues['--post']
  if (flags.has('--post') && !/^[\w-]+$/.test(String(postId ?? ''))) fail('--post 뒤에 글 번호를 붙여 주세요. 예: --post 12')
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const settings = await readWriterSettings(project, env)
  const posts = tableName(project, 'posts')

  const c = inspectDraft(draft, settings)
  const { title, metaTitle, metaDesc, findings } = c
  const brief = imageKey(project) ? imageBrief(data) : null // 그림 기능을 붙인 홈페이지에만 칸이 있다
  const pictures = autoImage(project, settings)
  const report = () => {
    log(c.clean ? '확인할 것: 없음' : `확인할 것 ${findings.length + c.unsure.length + (c.hold ? 1 : 0)}개`)
    for (const f of [...(c.hold ? [c.hold] : []), ...c.unsure, ...findings]) log(`  - ${f}`)
    if (c.fixed.length) log(`AI 가 고친 것 ${c.fixed.length}개`)
    if (c.removed.length) log(`확인하지 못해 뺀 것 ${c.removed.length}개`)
  }

  // 이미 있는 숨긴 글을 고친 내용으로 바꾼다. 공개는 하지 않고, 사람이 해 둔 공개 전 확인 표시는 지운다
  if (postId) {
    const patch = { title, body, summary: String(data.summary ?? '') || null, meta_title: metaTitle || null, meta_description: metaDesc || null, review_notes: reviewNotes(c), checks: {} }
    const put = (body, ok) => rest(env, 'PATCH', `/rest/v1/${posts}?id=eq.${encodeURIComponent(postId)}&status=eq.draft`, { body, ok, headers: { Prefer: 'return=representation' }, fake: [{ id: postId }] })
    let r = await put(brief ? { ...patch, image_brief: brief } : patch, brief ? [400] : [])
    if (r.status === 400) r = await put(patch) // 그림 칸이 아직 없는 DB
    const got = r.data
    if (!Array.isArray(got) || !got.length) fail(`${postId}번 숨긴 글이 없어요. 공개한 글은 고치지 않아요.`)
    log(`${DRY ? '[dry] ' : '✅ '}${postId}번 글을 고친 내용으로 바꿨어요. 숨긴 글 그대로예요.`)
    report()
    // 제목이나 내용이 바뀌었으니 썸네일 글자도 맞춘다. 그림이 있으면 새로 그리지 않아 요금이 들지 않는다.
    // 그림이 없는 글은 저절로 만드는 대상(이 기능을 켠 뒤에 AI 가 쓴 글)일 때만 만든다. 예전 글과 직접 쓴 글은 버튼으로 만든다
    const now = got[0]
    const drawn = now.cover_url || now.naver_thumbnail_url
    const target = pictures && now.source && now.source !== 'manual' && Date.parse(now.created_at) >= Date.parse(settings.auto_image_from)
    if (imageKey(project) && (drawn || target)) log(imageLine(await callImage(project, postId, 'text')))
    return
  }

  // 주소 이름(slug)이 겹치지 않게
  const baseSlug = slugify(data.slug || title) || `post-${Date.now()}`
  const taken = new Set((await restAll(env, `/rest/v1/${posts}?select=slug&slug=like.${encodeURIComponent(baseSlug)}*&order=slug.asc`)).rows.map((r) => r.slug))
  let slug = baseSlug
  for (let n = 2; taken.has(slug); n++) slug = `${baseSlug}-${n}`

  const row = { slug, title, body, status: 'draft', source: 'claude-code', review_notes: reviewNotes(c) }
  if (data.summary) row.summary = String(data.summary)
  if (data.category) row.category = String(data.category)
  if (toList(data.keywords).length) row.keywords = toList(data.keywords)
  if (metaTitle) row.meta_title = metaTitle
  if (metaDesc) row.meta_description = metaDesc
  if (brief) row.image_brief = brief

  // 자동 공개(노트북 쪽 설정)가 켜져 있고, 걸린 것과 확인하지 못한 내용이 남아 있지 않을 때만 공개로 넣는다.
  // 홈페이지 자동 글쓰기를 쓰는 동안 노트북에서 쓴 글은 늘 숨긴 글로 둔다(자동 공개는 방식마다 따로 정한다).
  const autoPublish = settings.auto_publish === true && scheduleMode(settings) !== 'server'
  // 예약으로 쓴 글이 오늘의 공개 시각보다 늦게 끝났으면 다음 회차까지 미루지 않고 지금 공개한다(홈페이지 자동 글쓰기와 같다).
  const lap = readState(project).laptopRun
  const byTask = !!lap && lap.date === kstDate() && String(topicId ?? '') === lap.topic
  if (autoPublish && c.clean) {
    const future = (await rest(env, 'GET', `/rest/v1/${posts}?select=published_at&published_at=gt.${encodeURIComponent(new Date().toISOString())}&limit=200`, { fake: [] })).data ?? []
    const when = byTask && todaySlotPassed(settings.schedule) ? null : nextPublishTime(settings.schedule, future.map((p) => p.published_at).filter(Boolean))
    row.status = 'published'
    // 지금 공개할 글도 그림이 먼저 붙게 5분 뒤로 적는다. 그림을 만들지 못해도 그때 공개된다
    row.published_at = isoKst(when ?? new Date(Date.now() + (pictures ? 5 * 60000 : 0)))
  }

  const insert = (body, ok) => rest(env, 'POST', `/rest/v1/${posts}?select=id,slug,status,published_at`, { body, ok, headers: { Prefer: 'return=representation' }, fake: [{ id: '<글 번호>', slug, status: row.status, published_at: row.published_at ?? null }] })
  let saved = await insert(row, brief ? [400] : [])
  if (saved.status === 400) saved = await insert({ ...row, image_brief: undefined }) // 그림 칸이 아직 없는 DB
  const made = saved.data
  const post = Array.isArray(made) ? made[0] : made
  if (!post?.id) fail('글을 넣었다는 답에 번호가 없어요. 관리 화면의 글 목록을 확인해 주세요.')

  if (byTask) {
    writeState(project, { laptopRun: null })
    await noteLaptop(project, env, settings, row.status === 'published' ? '글을 써서 공개로 저장했어요.' : '글을 써서 초안으로 저장했어요.')
  }

  let topicLine = ''
  if (topicId) {
    try {
      const mark = { used_at: new Date().toISOString(), post_id: post.id }
      const path = `/rest/v1/${tableName(project, 'writer_topics')}?id=eq.${encodeURIComponent(topicId)}`
      const r = await rest(env, 'PATCH', path, { body: { ...mark, claimed_at: null, claimed_by: null }, headers: { Prefer: 'return=minimal' }, ok: [400] })
      if (r.status === 400) await rest(env, 'PATCH', path, { body: mark, headers: { Prefer: 'return=minimal' } }) // 잡아 두는 칸이 없는 옛 DB
      topicLine = `주제 ${topicId} 번에 쓴 글로 표시했어요.`
    } catch (e) {
      topicLine = `⚠️ 주제 ${topicId} 번에 표시하지 못했어요. ${explain(e).slice(0, 200)}`
    }
  }

  log(`${DRY ? '[dry] ' : '✅ '}글을 저장했어요. 번호 ${post.id}, 주소 이름 ${post.slug ?? slug}`)
  log(`상태: ${row.status === 'published' ? `공개(공개 시각 ${row.published_at})` : '숨김(초안)'}${row.status === 'draft' && autoPublish ? '. 자동 공개가 켜져 있지만 확인할 것이 있어 숨겨 두었어요' : ''}${row.status === 'draft' && settings.auto_publish === true && !autoPublish ? '. 홈페이지 자동 글쓰기를 쓰는 동안 노트북에서 쓴 글은 숨긴 글로 둬요' : ''}`)
  if (topicLine) log(topicLine)
  report()
  if (pictures) log(imageLine(await callImage(project, post.id)))
  else log(`그림: 저절로 만들지 않았어요. ${settings.auto_image_from === undefined || !imageKey(project) ? '그림 만들기 스킬(/bizlic-home-image:setup)을 실행하면 글을 쓸 때 함께 만들어요.' : '관리 화면에서 꺼 두었어요.'}`)
}

// ---------------------------------------------------------------------------
// writer-mode, writer-cron: 글쓰기 방식
// ---------------------------------------------------------------------------

const COST_NOTICE = '홈페이지 자동 글쓰기는 한 편 쓸 때마다 클로드 API 요금이 들어요(구독과 따로예요). 점검을 통과한 글은 읽지 않아도 홈페이지에 공개돼요.'

async function writerMode(project, rest_) {
  const want = rest_[0]
  const env = needKeys(project, ...LOCAL_SUPABASE)
  const settings = await readWriterSettings(project, env)
  const mode = scheduleMode(settings)
  if (!want) {
    log(`글쓰기 방식: ${MODE_WORD[mode]}`)
    if (mode === 'legacy') log('글쓰기 방식 칸이 아직 없어요. 글쓰기 설정 스킬(/bizlic-home-writer:setup)을 다시 실행하면 생겨요.')
    else log(`홈페이지 자동 글쓰기 준비: ${settings.server_ready === true ? '됨' : '안 됨'} · 자동 공개(노트북): ${settings.auto_publish === true ? '켜짐' : '꺼짐'} · 자동 공개(홈페이지 자동 글쓰기): ${settings.server_auto_publish === false ? '꺼짐' : '켜짐'}`)
    if (mode !== 'legacy') log(settings.laptop_checked_at === undefined ? '노트북이 확인한 기록 칸이 아직 없어요. 글쓰기 설정 스킬(/bizlic-home-writer:setup)을 다시 실행하면 생겨요.' : `노트북이 마지막으로 확인한 때: ${settings.laptop_checked_at ? `${isoKst(new Date(settings.laptop_checked_at))} · ${settings.laptop_note ?? ''}` : '아직 없음'}`)
    return
  }
  if (!['off', 'laptop', 'server'].includes(want)) fail('off, laptop, server 가운데 하나를 적어 주세요. 예: node bh.mjs writer-mode . laptop')
  if (mode === 'legacy' && !DRY) fail('글쓰기 방식 칸(writer_settings.schedule_mode)이 아직 없어요. 글쓰기 설정 스킬의 새 SQL 파일을 먼저 넣어 주세요.')
  const body = { schedule_mode: want }
  if (want === 'server') {
    if (settings.server_ready !== true && !DRY) fail('홈페이지 자동 글쓰기 준비가 아직 안 됐어요. 먼저 writer-cron <폴더> on 을 실행해 주세요.')
    if (keyState(readEnvFile(project, '.env'), 'ANTHROPIC_API_KEY') !== 'ok' && !DRY) fail('클로드 API 키가 없어요. 홈페이지 자동 글쓰기는 서버가 클로드 API 로 글을 써요. secret <폴더> ANTHROPIC_API_KEY 로 키를 먼저 넣어 주세요.')
    if (!flags.has('--ack')) fail(`${COST_NOTICE}\n사용자가 이 안내를 보고 켜겠다고 답했을 때만 --ack 를 붙여 다시 실행해 주세요.`)
    body.server_cost_ack_at = new Date().toISOString()
  }
  await rest(env, 'PATCH', `/rest/v1/${tableName(project, 'writer_settings')}?id=eq.1`, { body, headers: { Prefer: 'return=minimal' } })
  log(`${DRY ? '[dry] ' : '✅ '}글쓰기 방식을 '${MODE_WORD[want]}'(으)로 바꿨어요.`)
  if (want === 'laptop') log('노트북의 글쓰기 일꾼이 10분마다 확인해요. 요일, 시각, 편수는 관리 화면에서만 바꾸면 돼요.')
  if (want === 'server') log('글쓰기 일꾼이 켜져 있어도 글을 두 번 쓰지 않아요(이 방식일 때 일꾼은 글을 쓰지 않아요). 네이버 올리기는 노트북이 켜져 있을 때 올라가요.')
  if (want === 'off') log('예약으로는 글을 쓰지 않아요. 직접 시킨 글과 글쓰기 버튼은 그대로 돼요.')
  writeState(project, { scheduleMode: want })
}

async function writerCron(project, rest_) {
  const act = rest_[0] ?? 'status'
  if (!['status', 'on', 'off'].includes(act)) fail('status, on, off 가운데 하나를 적어 주세요. 예: node bh.mjs writer-cron . status')
  const env = needKeys(project, 'SUPABASE_ACCESS_TOKEN', ...LOCAL_SUPABASE)
  const ref = supabaseRef(env) ?? (DRY ? '<ref>' : null)
  if (!ref) fail('.env.local 의 수파베이스 주소에서 프로젝트를 알아내지 못했어요. 먼저 supabase 명령으로 이어 주세요.')
  const settingsPath = `/rest/v1/${tableName(project, 'writer_settings')}?id=eq.1`
  const exts = await sbSql(env, ref, "select name, installed_version from pg_available_extensions where name in ('pg_cron', 'pg_net', 'supabase_vault') order by name", [{ name: 'pg_cron', installed_version: '1.6' }, { name: 'pg_net', installed_version: '0.14' }, { name: 'supabase_vault', installed_version: '0.3' }])
  const ext = Object.fromEntries((Array.isArray(exts) ? exts : []).map((r) => [r.name, r.installed_version ?? null]))

  if (act === 'status') {
    for (const n of ['pg_cron', 'pg_net', 'supabase_vault']) log(`확장 ${n}: ${n in ext ? (ext[n] ? '켜짐' : '꺼짐(켤 수 있음)') : '이 프로젝트에서 쓸 수 없음'}`)
    const settings = await readWriterSettings(project, env)
    log(`글쓰기 방식: ${MODE_WORD[scheduleMode(settings)]} · 홈페이지 자동 글쓰기 준비: ${settings.server_ready === true ? '됨' : '안 됨'}`)
    if (!ext.pg_cron) return
    const job = await sbSql(env, ref, `select jobid, schedule, active from cron.job where jobname = ${sqlQuote(CRON_JOB)}`, [{ jobid: 1, schedule: '*/10 * * * *', active: true }])
    if (!Array.isArray(job) || !job.length) return log('예약 작업: 없음')
    log(`예약 작업: 있음(${job[0].schedule}, ${job[0].active ? '켜짐' : '꺼짐'})`)
    const runs = await sbSql(env, ref, `select status, left(coalesce(return_message, ''), 80) as note, start_time from cron.job_run_details where jobid = ${Number(job[0].jobid)} order by start_time desc limit 5`, [])
    for (const r of Array.isArray(runs) ? runs : []) log(`  ${r.start_time} ${r.status} ${r.note}`)
    const made = (await rest(env, 'GET', `/rest/v1/${tableName(project, 'writer_runs')}?select=run_key,status,detail,created_at&order=created_at.desc&limit=5`, { ok: [400, 404], fake: [] })).data
    for (const r of Array.isArray(made) ? made : []) log(`  글쓰기 ${r.run_key} ${r.status}${r.detail ? ` (${String(r.detail).slice(0, 60)})` : ''}`)
    return
  }

  if (act === 'off') {
    if (ext.pg_cron) await sbSql(env, ref, `select cron.unschedule(jobid) from cron.job where jobname = ${sqlQuote(CRON_JOB)}`, [])
    const settings = await readWriterSettings(project, env)
    const body = { server_ready: false }
    if (scheduleMode(settings) === 'server') body.schedule_mode = 'off'
    await rest(env, 'PATCH', settingsPath, { body, headers: { Prefer: 'return=minimal' }, ok: [400] })
    log(`${DRY ? '[dry] ' : '✅ '}홈페이지 자동 글쓰기 예약을 풀었어요.${body.schedule_mode ? ' 글쓰기 방식은 직접 시키기로 바꿨어요.' : ''}`)
    return
  }

  // on
  const site = siteUrl(project)
  if ((!site || !/^https:\/\//.test(site) || /\/\/(localhost|127\.0\.0\.1)/.test(site)) && !DRY) fail('인터넷에 올린 홈페이지 주소가 아직 없어요. 먼저 vercel <폴더> 로 올려 주세요.')
  const missing = ['pg_cron', 'pg_net', 'supabase_vault'].filter((n) => !(n in ext))
  if (missing.length && !DRY) fail(`이 수파베이스 프로젝트에서는 ${missing.join(', ')} 확장을 쓸 수 없어요. 홈페이지 자동 글쓰기는 열지 않아요. 노트북 자동 글쓰기를 써 주세요.`)
  const fn = await sbSql(env, ref, "select to_regprocedure('public.writer_schedule_tick()') is not null as ok, to_regclass('public.writer_runs') is not null as runs", [{ ok: true, runs: true }])
  if (!(fn?.[0]?.ok && fn?.[0]?.runs) && !DRY) fail('예약 글쓰기의 표(writer_runs)나 함수(writer_schedule_tick)가 아직 없어요. 글쓰기 설정 스킬의 새 SQL 파일을 먼저 넣어 주세요.')
  const CREATE = { pg_net: 'create extension if not exists pg_net with schema extensions', pg_cron: 'create extension if not exists pg_cron', supabase_vault: 'create extension if not exists supabase_vault' }
  for (const n of ['pg_net', 'pg_cron', 'supabase_vault']) {
    if (ext[n]) continue
    try {
      await sbSql(env, ref, CREATE[n], [])
    } catch (e) {
      fail(`확장 ${n} 을(를) 켜지 못했어요. 홈페이지 자동 글쓰기는 열지 않아요. 노트북 자동 글쓰기를 써 주세요. (${explain(e).slice(0, 200)})`)
    }
  }
  // 이 일에만 쓰는 열쇠. 수파베이스 비밀 키는 넘기지 않는다.
  const local = readEnvFile(project, '.env.local')
  let key = local.WRITER_CRON_SECRET
  let fresh = false
  if (keyState(local, 'WRITER_CRON_SECRET') !== 'ok' || String(key).length < 32) {
    key = randomBytes(32).toString('base64url')
    fresh = true
    writeEnvFile(project, '.env.local', { WRITER_CRON_SECRET: key })
  }
  remember({ WRITER_CRON_SECRET: key })
  const url = `${String(site ?? 'https://<주소>').replace(/\/+$/, '')}/api/writer/run`
  const put = (name, value) => `select id into v_id from vault.secrets where name = ${sqlQuote(name)}; if v_id is null then perform vault.create_secret(${sqlQuote(value)}, ${sqlQuote(name)}, 'bizlic-home 글쓰기 예약'); else perform vault.update_secret(v_id, ${sqlQuote(value)}); end if;`
  await sbSql(env, ref, `do $bh$ declare v_id uuid; begin ${put('bh_writer_key', key)} ${put('bh_writer_url', url)} end $bh$;`, [])
  await sbSql(env, ref, `select cron.schedule(${sqlQuote(CRON_JOB)}, '*/10 * * * *', 'select public.writer_schedule_tick()')`, [])
  await rest(env, 'PATCH', settingsPath, { body: { server_ready: true }, headers: { Prefer: 'return=minimal' } })
  log(`${DRY ? '[dry] ' : '✅ '}홈페이지 자동 글쓰기 예약을 걸었어요. 수파베이스가 10분마다 편성을 보고, 글 쓰는 시각이 되면 홈페이지 서버를 불러요.`)
  log(`부르는 주소: ${url}`)
  log(`전용 열쇠(WRITER_CRON_SECRET): ${fresh ? '새로 만들어 .env.local 과 수파베이스 Vault 에 넣었어요' : '.env.local 에 있던 것을 Vault 에 맞췄어요'}(값은 보여 주지 않아요).`)
  log('다음: vercel <폴더> 를 실행해 이 열쇠를 버셀에 넣고 다시 올려 주세요. 그 뒤에 writer-mode <폴더> server --ack 로 켜요.')
  markStep(project, 'writer.cron')
}

// ---------------------------------------------------------------------------
// 다른 파일(bh-check.mjs)에 넘겨주는 도구 묶음
// ---------------------------------------------------------------------------

const lib = { DRY, fail, log, readEnv, readState, writeState, markStep, http, supabaseRef, sbSql, rest, run, git, loadRef, siteUrl }

// ---------------------------------------------------------------------------
// 명령 고르기
// ---------------------------------------------------------------------------

const COMMANDS = {
  scan: (p) => scan(p),
  state: stateCmd,
  gitignore: (p) => gitignoreCmd(p),
  github,
  vercel,
  supabase,
  sql: applySql,
  schema,
  'signup-off': signupOff,
  'admin-user': adminUser,
  'admin-user-clean': (p) => adminUserClean(p),
  secret,
  'secret-push': secretPush,
  'inquiry-open': inquiryOpen,
  'import-content': importContent,
  backup,
  'writer-seed': writerSeed,
  'writer-add': writerAdd,
  'writer-next': writerNext,
  'writer-note': writerNote,
  'writer-release': writerRelease,
  'writer-alert': writerAlert,
  'writer-image': writerImage,
  'image-key': imageKeyCmd,
  'writer-open': writerOpen,
  'writer-check': writerCheck,
  'writer-save': writerSave,
  'writer-unfixed': writerUnfixed,
  'writer-mode': writerMode,
  'writer-cron': writerCron,
}

try {
  if (!cmd) fail(USAGE)
  if (typeof fetch !== 'function') fail(`노드(Node.js) ${process.version} 는 너무 오래됐어요. 20.19 이상(권장 22 LTS)을 설치한 뒤 다시 해 주세요.`)
  if (NO_FOLDER.has(cmd)) {
    features(positional.slice(1))
  } else {
    const delegated = cmd === 'check' || cmd === 'restore'
    if (!COMMANDS[cmd] && !delegated) fail(`모르는 명령: ${cmd}\n${USAGE}`)
    const projectArg = positional[1]
    if (!projectArg) fail(USAGE)
    const project = resolve(projectArg)
    if (!existsSync(project) || !statSync(project).isDirectory()) fail(`${project} 폴더가 없어요.`)
    if (delegated) {
      // <폴더> 뒤에 온 것을 옵션까지 그대로 넘긴다
      const restArgs = argv.filter((_, i) => i !== positionalAt[0] && i !== positionalAt[1])
      let mod
      try {
        mod = await import('./bh-check.mjs')
      } catch (e) {
        if (e?.code === 'ERR_MODULE_NOT_FOUND' && /bh-check\.mjs/.test(e.message)) fail('bh-check.mjs 가 bh.mjs 옆에 없어요. 스킬을 다시 설치해 주세요.')
        throw e
      }
      await mod.main(lib, cmd, project, restArgs)
    } else {
      await COMMANDS[cmd](project, positional.slice(2))
      if (DRY && !JSON_OUT && !['scan', 'state', 'writer-next'].includes(cmd)) log('(--dry: 밖으로 보낸 요청도, 고친 파일도 없어요. 위 ✅ 는 실제로 했다면 나올 말이에요.)')
    }
  }
} catch (e) {
  if (process.env.BH_DEBUG) console.error(e)
  fail(explain(e))
}

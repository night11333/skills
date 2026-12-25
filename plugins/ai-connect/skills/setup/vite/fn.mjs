// AI 연결 도구(바이트 Vite 로 만든 프로그램용). 노드(Node.js 20.19 이상)만 있으면 돈다. 다른 패키지를 쓰지 않는다.
// 바이트 프로그램은 화면만 있어서 AI 키를 둘 서버가 없다. 키는 수파베이스의 서버 함수에 두고, 화면은 그 함수를 부른다.
// 쓰는 법: node fn.mjs <명령> <폴더> [값] [--dry]
//   look <폴더>                살펴보기. 폴더에 무엇이 있는지 사실만 보여 준다(키 값은 보지 않는다)
//   sql <폴더> <파일.sql>      SQL 파일 하나를 DB 에 넣는다. 한 묶음으로 넣어서 중간에 실패하면 하나도 들어가지 않는다
//   secrets <폴더>             .env 의 AI 키를 수파베이스 서버 함수의 비밀 값 칸에 넣는다
//   deploy <폴더> <함수 이름>  supabase/functions/<함수 이름> 폴더를 수파베이스에 올린다
//   guard <폴더> <함수 이름>   로그인하지 않고 부르면 거절하는지, 새 가입이 꺼져 있는지 본다. 걸리면 끝나는 번호가 4 다
// --dry 를 붙이면 밖으로 요청을 보내지 않는다. 보낼 요청만 보여 준다.
// 키는 화면에 내지 않는다. .env 와 .env.local 은 이름만 확인한다.
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'

const argv = process.argv.slice(2)
const flags = new Set(argv.filter((a) => a.startsWith('--')))
const [cmd, projectArg, ...rest] = argv.filter((a) => !a.startsWith('--'))
const DRY = flags.has('--dry')

const AI_KEYS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY']
const AI_LABEL = { ANTHROPIC_API_KEY: '클로드', OPENAI_API_KEY: 'ChatGPT(OpenAI)', GEMINI_API_KEY: '제미나이' }

const secretValues = new Set()
const scrub = (text) => {
  let out = String(text)
  for (const v of secretValues) out = out.split(v).join('<가림>')
  return out
}
const log = (msg = '') => console.log(scrub(msg))
const fail = (msg, code = 1) => {
  console.error(scrub(`❌ ${msg}`))
  process.exit(code)
}

// 시험할 때만 쓰는 주소 바꾸기. 내 컴퓨터(127.0.0.1, localhost) 주소만 받는다.
function testBase(name, real) {
  const v = process.env[name]
  if (!v) return real
  if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(v)) fail(`${name} 은 시험용이에요. http://127.0.0.1:<포트> 꼴만 받아요.`)
  return v
}
const SB = testBase('BH_SUPABASE_API', 'https://api.supabase.com')

const USAGE = '쓰는 법: node fn.mjs <look|sql|secrets|deploy|guard> <폴더> [값] [--dry]'
if (!cmd || !projectArg) fail(USAGE)
const project = resolve(projectArg)
if (!existsSync(project) || !statSync(project).isDirectory()) fail(`${project} 폴더가 없어요.`)

// ---------------------------------------------------------------------------
// .env 와 .env.local (값은 화면에 내지 않는다)
// ---------------------------------------------------------------------------

const readText = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n')
function readEnvFile(name) {
  const out = {}
  const p = join(project, name)
  if (!existsSync(p)) return out
  for (const line of readText(p).split('\n')) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (m) out[m[1]] = m[2].replace(/^["']|["']$/g, '')
  }
  for (const [k, v] of Object.entries(out)) if (v.length > 8 && !/_URL$|_REF$/.test(k)) secretValues.add(v)
  return out
}
const readEnv = () => ({ ...readEnvFile('.env'), ...readEnvFile('.env.local') })
const hasValue = (env, name) => typeof env[name] === 'string' && env[name] !== '' && !/\s|[[\]<>]|[가-힣]/.test(env[name])

function projectRef(env) {
  if (env.SUPABASE_PROJECT_REF) return env.SUPABASE_PROJECT_REF
  for (const name of ['VITE_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_URL']) {
    const m = String(env[name] ?? '').match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)
    if (m) return m[1]
  }
  return null
}

function connect() {
  const env = readEnv()
  if (DRY) return { env, ref: projectRef(env) ?? '<ref>' }
  if (!hasValue(env, 'SUPABASE_ACCESS_TOKEN')) fail('.env 에 SUPABASE_ACCESS_TOKEN 이 없어요. 키 넣기 스킬(/keys:setup)로 먼저 넣어 주세요.')
  const ref = projectRef(env)
  if (!ref) fail('.env.local 에 수파베이스 주소(VITE_SUPABASE_URL)가 없어요. 프로그램을 만든 스킬로 수파베이스를 먼저 이어 주세요.')
  return { env, ref }
}

// ---------------------------------------------------------------------------
// 밖으로 보내는 요청. --dry 이면 보낼 요청만 보여 주고 fake 를 돌려준다.
// ---------------------------------------------------------------------------

async function http(service, method, url, { token, body, raw, fake, ok = [], headers = {} } = {}) {
  if (DRY) {
    const shown = raw ? ` <${raw.label}>` : body === undefined ? '' : ` ${JSON.stringify(body).slice(0, 200)}`
    log(`[dry] ${service} ${method} ${url}${shown}`)
    return { status: 200, data: fake }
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
    res = await fetch(url, { method, headers: h, body: payload, signal: AbortSignal.timeout(raw ? 300000 : 120000) })
  } catch (e) {
    throw new Error(`${service}에 연결하지 못했어요. 인터넷 연결을 확인해 주세요. (${e.cause?.code ?? e.name ?? e.message})`)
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
    const err = new Error(`${service} (${res.status}) ${String(msg).slice(0, 600)}`)
    err.status = res.status
    throw err
  }
  return { status: res.status, data }
}
const sbApi = (env, method, path, opts = {}) => http('수파베이스', method, `${SB}${path}`, { token: env.SUPABASE_ACCESS_TOKEN, ...opts })

// ---------------------------------------------------------------------------
// look: 살펴보기
// ---------------------------------------------------------------------------

function findInSrc(pattern, max = 400) {
  const hits = []
  const stack = [join(project, 'src')]
  let seen = 0
  while (stack.length && seen < max) {
    const dir = stack.pop()
    if (!existsSync(dir)) continue
    for (const name of readdirSync(dir)) {
      const p = join(dir, name)
      const st = statSync(p)
      if (st.isDirectory()) stack.push(p)
      else if (/\.(ts|tsx|js|jsx)$/.test(name) && st.size < 400000) {
        seen += 1
        const m = readText(p).match(pattern)
        if (m) hits.push({ file: p.slice(project.length + 1).replace(/\\/g, '/'), match: m })
      }
    }
  }
  return hits
}

function look() {
  const pkgPath = join(project, 'package.json')
  const pkg = existsSync(pkgPath) ? JSON.parse(readText(pkgPath)) : null
  const deps = { ...(pkg?.dependencies ?? {}), ...(pkg?.devDependencies ?? {}) }
  const kind = !pkg ? '프로그램이 아직 없음(package.json 이 없어요)' : deps.next ? 'Next.js (이 도구가 아니라 bh.mjs 의 길로 가요)' : deps.vite ? '바이트(Vite)' : '모름(next 도 vite 도 없어요)'
  log(`프로그램 종류: ${kind}`)
  if (pkg) {
    log(`수파베이스 부품(@supabase/supabase-js): ${deps['@supabase/supabase-js'] ? '있음' : '없음'}`)
    const login = findInSrc(/signInWithPassword|signInWithOtp|signInWithOAuth/)
    log(`로그인 기능: ${login.length ? `있어 보임 (${login[0].file})` : '찾지 못함'}`)
    const schema = findInSrc(/DB_SCHEMA\s*=\s*['"]([a-z_][a-z0-9_]*)['"]|db:\s*\{\s*schema:\s*['"]([a-z_][a-z0-9_]*)['"]/)
    const name = schema[0]?.match[1] ?? schema[0]?.match[2]
    log(`표를 두는 구역(schema): ${name ? `${name} (${schema[0].file})` : '따로 정한 것을 찾지 못함(public)'}`)
  }
  const env = readEnv()
  const ref = projectRef(env)
  log(`수파베이스 연결(.env.local): ${ref ? `함 (프로젝트 ${ref})` : '아직'}`)
  log(`수파베이스 계정 키(SUPABASE_ACCESS_TOKEN): ${hasValue(env, 'SUPABASE_ACCESS_TOKEN') ? '있음' : '없음'}`)
  const dotenv = readEnvFile('.env')
  const have = AI_KEYS.filter((k) => hasValue(dotenv, k))
  log(`.env 의 AI 키: ${have.length ? have.map((k) => `${AI_LABEL[k]}(${k})`).join(', ') : '없음'}`)
  const leaked = Object.keys(env).filter((k) => /^(VITE_|NEXT_PUBLIC_)/.test(k) && /(ANTHROPIC|OPENAI|GEMINI|API_KEY|SECRET)/.test(k) && !/PUBLISHABLE|ANON/.test(k))
  if (leaked.length) log(`⚠️ 화면에 그대로 실리는 이름으로 적힌 키가 있어요: ${leaked.join(', ')}. VITE_ 로 시작하는 값은 누구나 볼 수 있어요. 이 줄을 지우고 키를 새로 만들어 주세요.`)
  const fnDir = join(project, 'supabase', 'functions')
  const fns = existsSync(fnDir) ? readdirSync(fnDir).filter((n) => statSync(join(fnDir, n)).isDirectory() && !n.startsWith('_')) : []
  log(`서버 함수 폴더(supabase/functions): ${fns.length ? fns.join(', ') : '없음'}`)
  log(`버셀 연결(.vercel/project.json): ${existsSync(join(project, '.vercel', 'project.json')) ? '함' : '아직'}`)
}

// ---------------------------------------------------------------------------
// sql: 파일 하나를 한 묶음으로 넣는다
// ---------------------------------------------------------------------------

async function applySql() {
  const arg = rest[0]
  if (!arg) fail('넣을 SQL 파일을 주세요. 예: node fn.mjs sql . supabase/migrations/ai_usage.sql')
  const file = [resolve(arg), join(project, arg), join(project, 'supabase', 'migrations', arg)].find((p) => existsSync(p) && statSync(p).isFile())
  if (!file) fail(`${arg} 파일이 없어요.`)
  const name = basename(file)
  const text = readText(file)
  if (!text.trim()) fail(`${name} 이 비어 있어요.`)
  const { env, ref } = connect()
  const own = /^\s*(begin(\s+(transaction|work))?|commit|start\s+transaction)\s*;/im.test(text)
  try {
    await sbApi(env, 'POST', `/v1/projects/${ref}/database/query`, { body: { query: own ? text : `begin;\n${text}\n;commit;` }, fake: [] })
  } catch (e) {
    fail(`${name} 을 넣지 못했어요.${own ? '' : ' 이 파일은 하나도 들어가지 않았어요.'}\n${e.message}`)
  }
  try {
    await sbApi(env, 'POST', `/v1/projects/${ref}/database/query`, { body: { query: "notify pgrst, 'reload schema';" }, fake: [] })
  } catch {
    // 새 표를 알아채는 데 1분쯤 더 걸릴 뿐이다
  }
  log(`${DRY ? '[dry] ' : '✅ '}${name} 을 DB 에 넣었어요.`)
}

// ---------------------------------------------------------------------------
// secrets: .env 의 AI 키를 서버 함수의 비밀 값으로
// ---------------------------------------------------------------------------

async function pushSecrets() {
  const dotenv = readEnvFile('.env')
  const names = AI_KEYS.filter((k) => hasValue(dotenv, k))
  if (!names.length && !DRY) fail('.env 에 AI 키가 없어요. bh.mjs 의 secret 명령으로 먼저 받아 주세요.')
  const { env, ref } = connect()
  const list = (names.length ? names : ['<AI 키 이름>']).map((name) => ({ name, value: dotenv[name] ?? '<값>' }))
  if (DRY) log(`[dry] 수파베이스 POST ${SB}/v1/projects/${ref}/secrets <이름 ${list.map((s) => s.name).join(', ')}. 값은 보여 주지 않아요>`)
  else await sbApi(env, 'POST', `/v1/projects/${ref}/secrets`, { body: list })
  const got = DRY ? list : (await sbApi(env, 'GET', `/v1/projects/${ref}/secrets`)).data
  const there = new Set((Array.isArray(got) ? got : []).map((s) => s?.name))
  const missing = list.map((s) => s.name).filter((n) => !there.has(n))
  if (missing.length) fail(`넣었다고 했는데 목록에 보이지 않아요: ${missing.join(', ')}. 잠시 뒤 다시 해 주세요.`)
  log(`${DRY ? '[dry] ' : '✅ '}수파베이스 서버 함수의 비밀 값에 AI 키를 넣었어요(값은 보여 주지 않아요): ${list.map((s) => s.name).join(', ')}`)
  log('서버 함수는 이 값을 이름으로 꺼내 써요. 화면 코드와 버셀에는 넣지 않아요.')
}

// ---------------------------------------------------------------------------
// deploy: 서버 함수 올리기
// ---------------------------------------------------------------------------

function functionDir() {
  const name = String(rest[0] ?? '')
  if (!/^[a-z][a-z0-9-]{1,40}$/.test(name)) fail('함수 이름을 주세요. 영어 소문자, 숫자, 붙임표만 써요. 예: node fn.mjs deploy . ask-ai')
  return { name, dir: join(project, 'supabase', 'functions', name) }
}

async function deploy() {
  const { name, dir } = functionDir()
  if (!existsSync(join(dir, 'index.ts'))) fail(`supabase/functions/${name}/index.ts 가 없어요.`)
  const entries = readdirSync(dir)
  if (entries.some((n) => statSync(join(dir, n)).isDirectory())) fail(`supabase/functions/${name} 안에 폴더가 있어요. 이 도구는 파일만 올려요. 파일을 한 폴더에 모아 주세요.`)
  const dotenv = readEnvFile('.env')
  const texts = entries.map((n) => ({ n, text: readText(join(dir, n)) }))
  // 올리기 전에 두 가지를 본다. 걸리면 올리지 않는다.
  if (!texts.some((t) => /auth\.getUser\s*\(|\/auth\/v1\/user/.test(t.text))) fail('이 함수에는 부른 사람이 로그인했는지 확인하는 코드가 없어요. 로그인 확인이 없는 함수는 올리지 않아요. 누구나 부르면 모르는 사람이 내 요금을 써요.')
  for (const k of AI_KEYS) if (hasValue(dotenv, k) && texts.some((t) => t.text.includes(dotenv[k]))) fail(`함수 파일에 ${k} 의 값이 그대로 적혀 있어요. 값을 지우고 Deno.env.get('${k}') 으로 꺼내 쓰게 고쳐 주세요.`)
  const { env, ref } = connect()
  const form = new FormData()
  // verify_jwt 는 끈다. 함수가 코드 안에서 부른 사람의 토큰을 직접 확인한다(수파베이스의 새 키 방식에서는 이렇게 한다).
  form.append('metadata', JSON.stringify({ name, entrypoint_path: 'index.ts', verify_jwt: false }))
  for (const t of texts) form.append('file', new Blob([readFileSync(join(dir, t.n))], { type: 'application/typescript' }), t.n)
  await sbApi(env, 'POST', `/v1/projects/${ref}/functions/deploy?slug=${name}`, { raw: { body: form, label: `multipart: metadata(verify_jwt=false), file ${entries.join(', ')}` }, fake: { slug: name, status: 'ACTIVE' } })
  const got = (await sbApi(env, 'GET', `/v1/projects/${ref}/functions/${name}`, { fake: { status: 'ACTIVE' } })).data
  log(`${DRY ? '[dry] ' : '✅ '}서버 함수 ${name} 을 올렸어요(상태 ${got?.status ?? '모름'}).`)
  log(`부르는 주소: https://${ref}.supabase.co/functions/v1/${name}`)
}

// ---------------------------------------------------------------------------
// guard: 로그인하지 않고 부르면 거절하는지
// ---------------------------------------------------------------------------

async function guard() {
  const { name } = functionDir()
  const env = readEnv()
  const ref = projectRef(env) ?? (DRY ? '<ref>' : null)
  if (!ref) fail('.env.local 에 수파베이스 주소가 없어요.')
  const base = testBase('BH_FUNCTIONS_BASE', `https://${ref}.supabase.co`)
  const url = `${base}/functions/v1/${name}`
  const tries = [
    { label: '로그인 없이', headers: {} },
    { label: '엉터리 로그인 표로', headers: { Authorization: 'Bearer not-a-real-token' } },
  ]
  let bad = 0
  for (const t of tries) {
    const { status } = await http('서버 함수', 'POST', url, { body: { input: '확인용' }, headers: t.headers, ok: [400, 401, 403, 404, 405, 429, 500, 502, 503], fake: null })
    if (DRY) continue
    if (status === 401 || status === 403) log(`✅ ${t.label} 부르면 거절해요(${status}).`)
    else if (status === 404) fail(`서버 함수 ${name} 이 없어요(404). deploy 명령으로 먼저 올려 주세요.`)
    else if (status >= 200 && status < 300) {
      bad += 1
      log(`❌ ${t.label} 불렀는데 답이 왔어요(${status}). 누구나 부를 수 있어요.`)
    } else {
      bad += 1
      log(`❌ ${t.label} 불렀더니 ${status} 가 왔어요. 거절(401)이 와야 해요. 로그인 확인이 맨 먼저 오는지 함수를 봐 주세요.`)
    }
  }
  // 새 가입이 켜져 있으면 로그인 화면이 없어도 누구나 계정을 만들어 이 함수를 부를 수 있다.
  if (hasValue(env, 'SUPABASE_ACCESS_TOKEN') || DRY) {
    const cfg = (await sbApi(env, 'GET', `/v1/projects/${ref}/config/auth`, { fake: { disable_signup: true } })).data ?? {}
    if (DRY) {
      // 보낼 요청만 보여 준다
    } else if (cfg.disable_signup === true) log('✅ 새 가입이 꺼져 있어요.')
    else if (flags.has('--signup-ok')) log('⚠️ 새 가입이 켜져 있어요. 가입한 사람은 누구나 이 기능을 쓸 수 있어요(--signup-ok 로 알고 진행).')
    else {
      bad += 1
      log('❌ 새 가입이 켜져 있어요. 로그인 화면이 없어도 누구나 계정을 만들어 이 기능을 부를 수 있어요. 프로그램을 만든 스킬의 signup-off 로 꺼 주세요. 가입을 받는 프로그램이면 함수에 쓸 수 있는 사람 확인을 더한 뒤 --signup-ok 를 붙여요.')
    }
  } else log('⚠️ 새 가입이 꺼져 있는지는 보지 못했어요(.env 에 SUPABASE_ACCESS_TOKEN 이 없어요).')
  if (DRY) return log('[dry] 두 번 불러 보고 둘 다 401 이나 403 이고, 새 가입이 꺼져 있으면 통과예요.')
  if (bad) fail('걸린 것을 고친 뒤 guard 를 다시 해 주세요(함수를 고쳤으면 deploy 도). 그 전에는 이 기능을 쓰는 화면을 올리지 않아요.', 4)
}

const COMMANDS = { look, sql: applySql, secrets: pushSecrets, deploy, guard }
if (!COMMANDS[cmd]) fail(`모르는 명령이에요: ${cmd}\n${USAGE}`)
try {
  await COMMANDS[cmd]()
} catch (e) {
  fail(e.message)
}

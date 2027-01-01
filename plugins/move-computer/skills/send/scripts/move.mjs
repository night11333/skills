// 컴퓨터 옮기기 도구. 노드(Node.js 20.19 이상)와 깃만 있으면 돈다. 다른 패키지를 쓰지 않는다.
//
// 쓰던 컴퓨터에서
//   look <폴더>                    무엇을 옮길지 본다(아무것도 바꾸지 않는다)
//   save <폴더>                    지금 코드를 저장(커밋)하고 깃허브에 올린다
//   pack <폴더> [--file] [--out 폴더] [--keep-worker]   키 파일과 설정을 비밀번호로 잠가 내 깃허브의 비공개 저장소에 올린다
//                                  깃허브를 쓰지 않거나 --file 을 붙이면 바탕화면에 파일로 만든다
// 새 컴퓨터에서
//   get [--repo 계정/저장소] [--to 폴더] [--login]   깃허브에 로그인해 잠근 파일을 받아 열고, 다 되면 깃허브에서 지운다
//   logout                         받기를 그만둘 때 이 도구가 해 둔 깃허브 로그인을 지운다
//   open <파일> [--to 폴더]        잠근 파일을 열어 키 파일과 설정을 제자리에 넣고 코드를 받는다
//   check <폴더>                   빠진 프로그램과 스킬이 없는지, 다른 컴퓨터가 아직 글을 쓰는지, 잠들지 않는지 본다
//   code <폴더> <계정/저장소> [가지]  옮기기 파일 없이 코드만 받는다(.env 의 깃허브 키를 쓴다)
//   where <스킬 이름>              설치한 스킬의 폴더를 알려 준다
// 두 컴퓨터를 번갈아 쓸 때
//   pull <폴더>                    깃허브의 최신 코드를 받는다
//
// 키와 비밀번호는 화면에 내지 않는다. 비밀번호는 내 컴퓨터에서만 열리는 입력 창으로 받고 어디에도 적지 않는다.
import { spawn, spawnSync } from 'node:child_process'
import { createCipheriv, createDecipheriv, createHash, randomBytes, scrypt } from 'node:crypto'
import { chmodSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { homedir, hostname, tmpdir } from 'node:os'
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { gunzipSync, gzipSync } from 'node:zlib'

const WIN = process.platform === 'win32'
const MAC = process.platform === 'darwin'
const MARKET = 'night11333-skills'
const EXT = '.mxmove'
const MAGIC = Buffer.from('MXMOVE1\n')
const MB = 1024 * 1024
const CODE_LIMIT = 200 * MB
const WAIT_MINUTES = 15
// 다시 만들 수 있어 옮기지 않는 폴더. build, dist, out 은 사용자가 직접 만든 것일 수 있어 넣지 않는다
const SKIP_DIRS = ['.git', 'node_modules', '.next', '.vercel', '.temp', '.branches']

const HOME = homedir()
const WORKER_HOME = join(HOME, '.bizlic-home', 'worker')
const NAVER_HOME = process.env.NAVER_BLOG_HOME || join(HOME, '.naver-blog')
const MEMO = join(HOME, '.miniax-skills', 'move')

const argv = process.argv.slice(2)
const flag = (name) => argv.includes(name)
const option = (name) => (argv.includes(name) ? argv[argv.indexOf(name) + 1] : undefined)
const words = argv.filter((a, i) => !a.startsWith('--') && !['--out', '--to', '--repo'].includes(argv[i - 1]))

// ---------------------------------------------------------------------------
// 작은 도구
// ---------------------------------------------------------------------------

const secrets = new Set()
const scrub = (text) => [...secrets].sort((a, b) => b.length - a.length).reduce((s, v) => s.split(v).join('<숨김>'), String(text))
const say = (s = '') => console.log(scrub(s))
class Stop extends Error {}
const stop = (message) => {
  throw new Stop(message)
}
const slash = (p) => p.split(sep).join('/')
const pad = (n) => String(n).padStart(2, '0')
const stamp = (t) => {
  const d = new Date(t)
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`
}
const readJson = (p) => {
  try {
    return JSON.parse(readFileSync(p, 'utf8').replace(/^\uFEFF/, ''))
  } catch {
    return null
  }
}
/** 바로 가기 폴더로 적혀 있어도 진짜 자리로 견준다 */
const real = (p) => {
  try {
    return realpathSync.native(resolve(p))
  } catch {
    return resolve(p)
  }
}
const samePath = (a, b) => (WIN ? real(a).toLowerCase() === real(b).toLowerCase() : real(a) === real(b))
/** 폴더 안에 있으면 그 폴더에서 본 자리, 밖이면 null */
function inside(folder, p) {
  const r = relative(real(folder), real(p))
  return r && !r.startsWith('..') && !isAbsolute(r) ? slash(r) : null
}
/** 묶음에 적힌 자리가 프로젝트 폴더를 벗어나지 않는지 본다 */
function safeJoin(folder, rel) {
  if (typeof rel !== 'string' || /^[\\/]|[:\0]/.test(rel) || rel.split(/[\\/]/).some((x) => x === '..' || x.toLowerCase() === '.git')) stop(`옮기기 파일 안에 이상한 자리가 있어 멈췄어요: ${rel}`)
  return join(folder, ...rel.split('/'))
}
const put = (p, buf) => {
  mkdirSync(dirname(p), { recursive: true })
  writeFileSync(p, buf)
}
const isSecretFile = (p) => /(^|\/)\.env(\.[^/]*)?$/.test(p) && !/\.(example|sample|template)$/.test(p)
/** 스킬이 남긴 메모. .vercel/project.json 이 없으면 업무 프로그램이 버셀에 새 주소를 만든다 */
const isMemo = (p) => p === '.bizlic-home/state.json' || p === '.vercel/project.json' || p.startsWith('.workroom/')
const sameText = (a, b) => readFileSync(a).equals(readFileSync(b)) || readFileSync(a, 'utf8').replace(/\r\n/g, '\n') === readFileSync(b, 'utf8').replace(/\r\n/g, '\n')

function folderArg(value) {
  if (!value) stop('프로젝트 폴더를 주세요.')
  const p = resolve(value)
  if (!existsSync(p) || !statSync(p).isDirectory()) stop(`폴더가 없어요: ${p}`)
  return p
}

/** 폴더의 파일을 훑는다. 바로 가기(링크)는 따라가지 않는다 */
function walk(root, skip = SKIP_DIRS, at = root, out = []) {
  for (const name of readdirSync(at)) {
    const p = join(at, name)
    const s = lstatSync(p)
    if (s.isDirectory()) {
      if (!skip.includes(name)) walk(root, skip, p, out)
    } else if (s.isFile()) out.push(slash(relative(root, p)))
  }
  return out
}

function readEnv(text) {
  const out = {}
  for (const line of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = line.match(/^\s*(?:export\s+)?([A-Za-z0-9_]+)\s*=\s*(.*?)\s*$/)
    if (!m) continue
    const v = m[2].replace(/^["']|["']$/g, '')
    if (!v) continue
    out[m[1]] = v
    if (v.length > 5 && (/KEY|TOKEN|SECRET|PASS|PWD|(^|_)OC$/i.test(m[1]) || /:\/\/[^/\s]*:[^/\s]*@/.test(v))) secrets.add(v)
  }
  return out
}
function projectEnv(project) {
  let env = {}
  for (const name of ['.env', '.env.local']) if (existsSync(join(project, name))) env = { ...env, ...readEnv(readFileSync(join(project, name), 'utf8')) }
  return env
}

// ---------------------------------------------------------------------------
// 깃과 깃허브
// ---------------------------------------------------------------------------

/** 키는 명령줄이나 .git/config 에 남기지 않고, 이번 명령의 환경 변수로만 넘긴다 */
function git(project, args, token) {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
  if (token) {
    const basic = Buffer.from(`x-access-token:${token}`).toString('base64')
    secrets.add(basic)
    Object.assign(env, { GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'http.https://github.com/.extraheader', GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}` })
  }
  // 키를 줄 때는 이 컴퓨터에 저장된 깃허브 로그인을 쓰지 않는다. 키가 틀리면 깃이 그 로그인까지 틀린 것으로 보고 지운다
  const r = spawnSync('git', ['-c', 'core.quotepath=false', ...(token ? ['-c', 'credential.helper='] : []), ...args], { cwd: project, env, encoding: 'utf8', windowsHide: true, maxBuffer: 64 * MB })
  if (r.error?.code === 'ENOENT') stop('깃(Git)이 없어요. 깃을 설치한 뒤 다시 해 주세요.')
  return { ok: r.status === 0, out: (r.stdout ?? '').trim(), err: (r.stderr ?? '').trim() }
}
function must(r, what) {
  if (!r.ok) stop(`${what}\n${r.err || r.out}`)
  return r.out
}
/** 주소에 섞인 로그인을 빼고, 깃허브의 SSH 주소는 키로 받을 수 있는 https 주소로 바꾼다 */
const stripLogin = (url) => url.replace(/^(https?:\/\/)[^@/]+@/, '$1').replace(/^(?:ssh:\/\/)?git@github\.com[:/]/, 'https://github.com/')

/** 이 폴더가 직접 깃 저장소인지, 어디로 올리는지 */
function repoOf(project) {
  if (!existsSync(join(project, '.git'))) return null
  const origin = git(project, ['remote', 'get-url', 'origin'])
  return { origin: origin.ok ? stripLogin(origin.out) : null, branch: git(project, ['symbolic-ref', '--short', 'HEAD']).out || null }
}
/** 새 컴퓨터에서 옮긴 키만으로 받을 수 있는 저장소인가. 아니면 코드를 옮기기 파일에 넣는다 */
const remoteReady = (repo, token) => Boolean(repo?.origin && repo.branch && (repo.origin.startsWith('file:') || (token && /^https:\/\/github\.com\//.test(repo.origin))))
/** 예전에 깃허브에 올라간 적이 있는 키 파일. 지금 지워도 기록에 남아 있다 */
const leakedBefore = (project) => [...new Set(git(project, ['log', '--remotes', '--format=', '--name-only', '--', ':(glob)**/.env*']).out.split('\n').filter((p) => p && isSecretFile(p)))]

function fetchRemote(project, repo, token) {
  const r = git(project, ['fetch', '--quiet', 'origin'], token)
  if (!r.ok) stop(`깃허브에 닿지 못했어요. 인터넷과 깃허브 키를 봐 주세요(키의 기간이 끝났을 수 있어요).\n${r.err}`)
  return git(project, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${repo.branch}`]).ok
}
const count = (project, range) => Number(git(project, ['rev-list', '--count', range]).out || 0)

/** 깃허브의 새 코드를 합친다. 같은 곳을 두 컴퓨터에서 고쳤으면 되돌려 놓고 멈춘다 */
function mergeRemote(project, repo) {
  const ref = `origin/${repo.branch}`
  const n = count(project, `HEAD..${ref}`)
  if (!n) return 0
  const r = git(project, ['merge', '--no-edit', ref])
  if (!r.ok) {
    const files = git(project, ['diff', '--name-only', '--diff-filter=U']).out.split('\n').filter(Boolean)
    git(project, ['merge', '--abort'])
    stop(files.length ? `두 컴퓨터에서 같은 곳을 다르게 고쳤어요: ${files.join(', ')}\n합치기 전으로 되돌려 놓았어요. 이 컴퓨터의 코드는 그대로예요.` : `최신 코드를 합치지 못했어요.\n${r.err || r.out}`)
  }
  return n
}

/** 저장(커밋)하는 사람이 정해져 있지 않으면 깃이 멈춘다. 이 코드를 마지막으로 저장한 사람을 이 폴더에만 그대로 적는다 */
function keepAuthor(project) {
  for (const [key, format, other] of [['user.name', '%an', 'me'], ['user.email', '%ae', 'me@localhost']]) {
    if (!git(project, ['config', key]).out) git(project, ['config', key, git(project, ['log', '-1', `--format=${format}`]).out || other])
  }
}

function save(project, { quiet = false } = {}) {
  const repo = repoOf(project)
  const token = projectEnv(project).GITHUB_TOKEN
  if (!repo?.origin) stop('이 폴더는 아직 깃허브와 이어져 있지 않아요. 깃허브 없이도 pack 은 할 수 있어요(코드까지 파일에 넣어요).')
  if (!repo.branch) stop('깃의 작업 가지가 정해져 있지 않아요(detached HEAD). 가지를 고른 뒤 다시 해 주세요.')
  keepAuthor(project)
  must(git(project, ['add', '-A']), '파일을 담지 못했어요(git add).')
  const tracked = git(project, ['ls-files', '-z', '--cached']).out.split('\0').filter(Boolean)
  const leaked = tracked.filter((p) => isSecretFile(p) || p.endsWith(EXT))
  if (leaked.length) {
    git(project, ['rm', '--cached', '--quiet', '--', ...leaked])
    stop(`깃허브에 올리면 안 되는 파일이 담겨 있어 빼고 멈췄어요: ${leaked.join(', ')}. .gitignore 에 그 이름을 넣은 뒤 다시 해 주세요.`)
  }
  if (!git(project, ['diff', '--cached', '--quiet']).ok) {
    must(git(project, ['commit', '-m', `저장 (${stamp(Date.now())})`]), '저장(커밋)하지 못했어요.')
    say('✅ 지금 상태를 저장(커밋)했어요.')
  } else if (!quiet) say('새로 저장할 변경은 없어요.')
  if (fetchRemote(project, repo, token)) {
    const n = mergeRemote(project, repo)
    if (n) say(`✅ 다른 컴퓨터에서 올린 저장 ${n}개를 합쳤어요.`)
  }
  must(git(project, ['push', '--quiet', '-u', 'origin', repo.branch], token), '깃허브에 올리지 못했어요. 깃허브 키에 저장소 권한(repo)이 있는지 봐 주세요.')
  say(`✅ 깃허브에 올렸어요: ${repo.origin.replace(/\.git$/, '')}`)
  const old = leakedBefore(project)
  if (old.length) say(`⚠️ 예전에 깃허브에 올라간 키 파일이 있어요: ${old.join(', ')}. 지금은 빠져 있어도 깃허브의 기록에 남아 있어요. 그 안의 키는 새로 받아 바꿔야 해요.`)
}

function pull(project) {
  const repo = repoOf(project)
  if (!repo?.origin || !repo.branch) stop('이 폴더는 깃허브와 이어져 있지 않아요.')
  if (git(project, ['status', '--porcelain']).out) stop('이 컴퓨터에 아직 저장하지 않은 변경이 있어요. 먼저 save 로 저장하면 최신 코드도 함께 합쳐요.')
  if (!fetchRemote(project, repo, projectEnv(project).GITHUB_TOKEN)) stop(`깃허브에 ${repo.branch} 가지가 없어요.`)
  keepAuthor(project)
  const before = git(project, ['rev-parse', 'HEAD']).out
  const n = mergeRemote(project, repo)
  if (!n) return say('✅ 이미 최신 코드예요.')
  say(`✅ 최신 코드를 받았어요(저장 ${n}개).`)
  if (/(^|\n)(package\.json|package-lock\.json)(\n|$)/.test(git(project, ['diff', '--name-only', before, 'HEAD']).out)) say('⚠️ 부품 목록이 바뀌었어요. npm install 을 다시 해야 해요.')
}

/**
 * 빈 폴더(또는 키 파일처럼 몇 개만 든 폴더)에 코드를 받는다.
 * 옆의 임시 폴더에 다 받은 뒤에만 옮긴다. 도중에 실패해도 폴더가 그대로라 같은 명령을 다시 할 수 있다.
 */
function getCode(project, origin, branch, token, who) {
  if (existsSync(join(project, '.git'))) stop('이 폴더에는 이미 깃 기록이 있어요. 최신 코드를 받으려면 pull 을 써 주세요.')
  const probe = git(HOME, ['ls-remote', '--symref', origin, 'HEAD'], token)
  if (!probe.ok) stop(`깃허브에서 코드를 받지 못했어요. 깃허브 키의 기간이 끝났거나 저장소 이름이 달라요: ${origin}\n${probe.err}`)
  const use = branch || probe.out.match(/^ref: refs\/heads\/(\S+)\s+HEAD/m)?.[1] || 'main'
  mkdirSync(project, { recursive: true })
  const tmp = mkdtempSync(join(dirname(project), '.move-computer-'))
  try {
    must(git(tmp, ['init', '--quiet']), '깃을 시작하지 못했어요.')
    git(tmp, ['symbolic-ref', 'HEAD', `refs/heads/${use}`])
    must(git(tmp, ['remote', 'add', 'origin', origin]), '깃허브 저장소를 잇지 못했어요.')
    if (who?.name) git(tmp, ['config', 'user.name', who.name])
    if (who?.email) git(tmp, ['config', 'user.email', who.email])
    must(git(tmp, ['fetch', '--quiet', 'origin'], token), '코드를 받지 못했어요.')
    must(git(tmp, ['checkout', '--quiet', '-B', use, '--track', `origin/${use}`]), '받은 코드를 펼치지 못했어요.')
    // 폴더에 이미 있는 파일: 키 파일과 메모는 폴더의 것을 두고, .gitignore 는 합치고, 다른 것이 다르면 멈춘다
    const got = walk(tmp, ['.git'])
    const same = got.filter((p) => existsSync(join(project, p)))
    const clash = same.filter((p) => p !== '.gitignore' && !isSecretFile(p) && !isMemo(p) && !sameText(join(tmp, p), join(project, p)))
    if (clash.length) stop(`폴더에 이미 있는 파일이 깃허브의 것과 달라 멈췄어요. 아무것도 바꾸지 않았어요: ${clash.join(', ')}`)
    if (same.includes('.gitignore')) {
      const lines = (p) => readFileSync(p, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/)
      const have = new Set(lines(join(tmp, '.gitignore')).map((l) => l.trim()))
      const more = lines(join(project, '.gitignore')).filter((l) => l.trim() && !l.trim().startsWith('#') && !have.has(l.trim()))
      if (more.length) writeFileSync(join(tmp, '.gitignore'), `${readFileSync(join(tmp, '.gitignore'), 'utf8').replace(/\s*$/, '')}\n${more.join('\n')}\n`)
    }
    const keep = new Set(same.filter((p) => p !== '.gitignore'))
    for (const p of got) {
      if (keep.has(p)) continue
      put(join(project, p), readFileSync(join(tmp, p)))
      if (!WIN) chmodSync(join(project, p), statSync(join(tmp, p)).mode)
    }
    // 깃 기록을 맨 뒤에 옮긴다. 이것이 있으면 다 받은 것이다
    // (노드의 cpSync 는 한글이 든 경로에서 말없이 꺼져 쓰지 않는다)
    const parts = join(project, '.git-part')
    rmSync(parts, { recursive: true, force: true })
    for (const p of walk(join(tmp, '.git'), [])) put(join(parts, p), readFileSync(join(tmp, '.git', p)))
    renameSync(parts, join(project, '.git'))
    git(project, ['checkout-index', '-a', '-q']) // 바로 가기 파일처럼 위에서 옮기지 않은 것만 채운다. 있는 파일은 건드리지 않는다
    git(project, ['update-index', '--refresh', '-q'])
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
  }
  return use
}

// ---------------------------------------------------------------------------
// 깃허브로 주고받기: 잠근 파일을 비공개 저장소의 '릴리스 초안'에 붙인다
// 코드 기록(커밋)에 들어가지 않아서 지우면 남지 않고, 버셀 배포도 일어나지 않는다
// ---------------------------------------------------------------------------

const BOX = 'move-computer-' // 이 이름으로 시작하는 초안만 다룬다
const BOX_FILE = 'move.mxmove'
const LOGIN = join(MEMO, 'login')
const GH_HOME = join(MEMO, 'gh')
const repoName = (origin) => origin?.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/)?.[1] ?? null

async function api(token, path, { method = 'GET', body, raw, type } = {}) {
  const url = path.startsWith('https://') ? path : `https://api.github.com${path}`
  const headers = { Authorization: `Bearer ${token}`, Accept: raw ? 'application/octet-stream' : 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'move-computer', ...(body ? { 'Content-Type': type ?? 'application/json' } : {}) }
  let r
  try {
    r = await fetch(url, { method, headers, body: body && !type ? JSON.stringify(body) : body, signal: AbortSignal.timeout(10 * 60000) })
  } catch (e) {
    return { ok: false, status: 0, why: `인터넷 연결: ${e.cause?.code ?? e.message}` }
  }
  const data = raw && r.ok ? Buffer.from(await r.arrayBuffer()) : await r.json().catch(() => null)
  return { ok: r.ok, status: r.status, data, why: `${r.status} ${data?.message ?? ''}`.trim() }
}

/** 이 저장소에 올려 둔 옮기기 파일. 새것부터 */
async function boxesIn(token, name) {
  const r = await api(token, `/repos/${name}/releases?per_page=50`)
  if (!r.ok) return []
  return r.data
    .filter((x) => x.draft && x.tag_name.startsWith(BOX))
    .map((x) => ({ repo: name, id: x.id, title: x.name, at: Date.parse(x.created_at), made: Number(x.tag_name.slice(BOX.length)) || 0, file: x.assets.find((a) => a.name === BOX_FILE && a.state === 'uploaded') }))
    .sort((a, b) => b.made - a.made)
}
/** 지우고, 정말 없어졌는지 다시 본다 */
async function dropBox(token, box) {
  await api(token, `/repos/${box.repo}/releases/${box.id}`, { method: 'DELETE' })
  return (await api(token, `/repos/${box.repo}/releases/${box.id}`)).status === 404
}
/** 깃허브로 보낼 수 있으면 저장소 이름, 아니면 까닭 */
async function boxPlace(origin, token) {
  const name = repoName(origin)
  if (!name) return { why: '깃허브 저장소가 아니에요' }
  const r = await api(token, `/repos/${name}`)
  if (!r.ok) return { why: `깃허브 저장소를 확인하지 못했어요 (${r.why})` }
  return r.data.private ? { name } : { why: '깃허브 저장소가 공개라서 다른 사람도 볼 수 있어요' }
}
async function sendBox(token, name, file, project) {
  const before = await boxesIn(token, name)
  const made = Date.now()
  const r = await api(token, `/repos/${name}/releases`, { method: 'POST', body: { tag_name: `${BOX}${made}`, name: `컴퓨터 옮기기: ${project} (${stamp(made)})`, body: '비밀번호로 잠근 옮기기 파일이에요. 새 컴퓨터에서 받으면 저절로 지워져요.', draft: true } })
  if (!r.ok) return `깃허브에 자리를 만들지 못했어요 (${r.why})`
  const up = await api(token, `${r.data.upload_url.split('{')[0]}?name=${BOX_FILE}`, { method: 'POST', body: readFileSync(file), type: 'application/octet-stream' })
  if (!up.ok || up.data?.size !== statSync(file).size) {
    await dropBox(token, { repo: name, id: r.data.id })
    return `깃허브에 올리지 못했어요 (${up.why})`
  }
  for (const old of before) await dropBox(token, old) // 전에 보낸 것은 새것으로 바꾼다
  return null
}

// --- 새 컴퓨터의 깃허브 로그인. 깃허브 공식 프로그램(GitHub CLI)을 잠시 빌려 쓰고, 다 받으면 지운다 ---

function ghEnv() {
  const env = { ...process.env, GH_CONFIG_DIR: LOGIN, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' }
  for (const k of ['GH_TOKEN', 'GITHUB_TOKEN', 'GH_HOST']) delete env[k]
  return env
}
const remember = (token) => {
  if (token) secrets.add(token)
  return token || null
}
const findIn = (folder, name) => (existsSync(folder) ? walk(folder, []).find((p) => basename(p) === name) : null)

async function ghProgram() {
  if (quiet('gh', ['--version'])) return 'gh'
  const exe = WIN ? 'gh.exe' : 'gh'
  const had = findIn(GH_HOME, exe)
  if (had) return join(GH_HOME, had)
  if (!WIN && !MAC) stop('깃허브 공식 프로그램(gh)이 없어요. https://cli.github.com 에서 설치한 뒤 다시 해 주세요.')
  const fail = (why) => stop(`깃허브 로그인에 쓰는 프로그램을 받지 못했어요 (${why}). 잠시 뒤 다시 해 주세요.`)
  try {
    const latest = await fetch('https://github.com/cli/cli/releases/latest', { redirect: 'manual', signal: AbortSignal.timeout(30000) })
    const version = latest.headers.get('location')?.match(/\/v(\d+\.\d+\.\d+)$/)?.[1]
    if (!version) fail('판 번호를 찾지 못함')
    const cpu = process.arch === 'arm64' ? 'arm64' : 'amd64'
    const name = `gh_${version}_${WIN ? 'windows' : 'macOS'}_${cpu}.zip`
    const from = `https://github.com/cli/cli/releases/download/v${version}`
    say(`깃허브 공식 프로그램(GitHub CLI ${version})을 받는 중이에요. 다 옮기면 지워요.`)
    const [zip, sums] = await Promise.all([name, `gh_${version}_checksums.txt`].map(async (n) => {
      const r = await fetch(`${from}/${n}`, { signal: AbortSignal.timeout(5 * 60000) })
      if (!r.ok) fail(`${r.status}`)
      return Buffer.from(await r.arrayBuffer())
    }))
    const want = sums.toString('utf8').split('\n').find((l) => l.trim().endsWith(name))?.split(/\s+/)[0]
    if (!want || want !== createHash('sha256').update(zip).digest('hex')) fail('받은 파일이 깃허브가 알린 것과 다름')
    put(join(GH_HOME, name), zip)
    const r = WIN ? spawnSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', name], { cwd: GH_HOME, windowsHide: true }) : spawnSync('unzip', ['-oq', name], { cwd: GH_HOME })
    const got = findIn(GH_HOME, exe)
    if (r.status !== 0 || !got) fail('압축을 풀지 못함')
    return join(GH_HOME, got)
  } catch (e) {
    if (e instanceof Stop) throw e
    return fail(e.cause?.code ?? e.message)
  }
}

const CODE_PAGE = (token, code) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>깃허브 로그인</title><style>${STYLE}
.code{font:700 34px/1.2 ui-monospace,Consolas,monospace;letter-spacing:3px;text-align:center;background:#eef4fb;border-radius:12px;padding:18px 8px;margin:0 0 4px;color:#0b4f8a}ol{padding-left:20px;line-height:1.8;color:#444;margin:0 0 16px;word-break:keep-all}
</style></head><body><main><h1>깃허브 로그인</h1>
<ol><li>아래 단추를 누르면 코드가 복사되고 깃허브가 열려요.</li><li>노트북에서 쓰던 깃허브 계정으로 로그인해요.</li><li>코드를 붙여 넣고 초록색 단추를 눌러 허용해요.</li></ol>
<div class="code">${code}</div><button id="go">코드 복사하고 깃허브 열기</button><div id="m" class="msg" role="status"></div>
<script>
const go=document.getElementById('go'),m=document.getElementById('m');
go.addEventListener('click',async()=>{try{await navigator.clipboard.writeText('${code}')}catch{}window.open('https://github.com/login/device','_blank')});
const t=setInterval(async()=>{try{const j=await (await fetch('/${token}/state')).json();if(j.done){clearInterval(t);go.disabled=true;m.className='msg '+(j.ok?'good':'bad');m.textContent=j.ok?'로그인했어요. 이 창을 닫아도 돼요. 곧 비밀번호 창이 떠요.':'로그인하지 못했어요. 클로드 화면의 설명을 봐 주세요.'}}catch{clearInterval(t)}},1000);
</script></main></body></html>`

/** 로그인 코드를 보여 주는 창. 끝나면 결과를 창에 알리고 닫는다 */
function codeWindow(code) {
  const token = randomBytes(12).toString('hex')
  let state = { done: false }
  const server = createServer((req, res) => {
    const page = req.url === `/${token}`
    if (!page && req.url !== `/${token}/state`) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': page ? 'text/html; charset=utf-8' : 'application/json', 'Cache-Control': 'no-store', Connection: 'close' })
    res.end(page ? CODE_PAGE(token, code) : JSON.stringify(state))
  })
  server.listen(0, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${server.address().port}/${token}`
    say(`깃허브 로그인 창을 열었어요. 창이 뜨지 않으면 이 주소를 직접 여세요: ${url}`)
    say(`휴대폰으로 해도 돼요: https://github.com/login/device 에 코드 ${code}`)
    openBrowser(url)
  })
  return async (ok) => {
    state = { done: true, ok }
    await new Promise((r) => setTimeout(r, 2500)) // 창이 결과를 읽어 갈 시간
    server.close()
  }
}

/**
 * 이 컴퓨터에 이미 있는 깃허브 로그인. 윈도우와 맥의 로그인 보관함은 설정 폴더를 따로 써도 하나를 함께 쓴다.
 * 그래서 새로 로그인하면 원래 로그인이 지워진다. 살아 있는 로그인이 있으면 새로 로그인하지 않는다
 */
async function keptLogin(gh) {
  const token = remember(quiet(gh, ['auth', 'token', '--hostname', 'github.com']))
  return token && (await api(token, '/')).status !== 401 ? token : null
}

async function githubLogin(gh) {
  rmSync(LOGIN, { recursive: true, force: true })
  mkdirSync(LOGIN, { recursive: true })
  const ok = await new Promise((done) => {
    const child = spawn(gh, ['auth', 'login', '--hostname', 'github.com', '--git-protocol', 'https', '--web', '--insecure-storage', '--skip-ssh-key'], { env: ghEnv(), stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true })
    let out = ''
    let close = null
    const on = (d) => {
      out += d
      const code = out.match(/\b([0-9A-Z]{4}-[0-9A-Z]{4})\b/)?.[1]
      if (code && !close) close = codeWindow(code)
    }
    child.stdout.setEncoding('utf8').on('data', on)
    child.stderr.setEncoding('utf8').on('data', on)
    child.on('error', () => done(false))
    child.on('close', async (c) => {
      await close?.(c === 0)
      done(c === 0)
    })
  })
  const token = ok ? remember(savedLogin(gh)) : null
  if (!token) stop('깃허브에 로그인하지 못했어요. 코드는 15분이 지나면 못 써요. 다시 실행하면 새 코드가 나와요.')
  say('✅ 깃허브에 로그인했어요.')
  return token
}
const savedLogin = (gh) => {
  const r = spawnSync(gh, ['auth', 'token', '--hostname', 'github.com'], { env: ghEnv(), encoding: 'utf8', windowsHide: true })
  return r.status === 0 ? r.stdout.trim() : null
}
function logout() {
  rmSync(LOGIN, { recursive: true, force: true })
  rmSync(GH_HOME, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 })
}

/** 이 로그인으로 볼 수 있는 비공개 저장소에서 옮기기 파일을 찾는다. 로그인이 끊겼으면 null */
async function findBoxes(token, only) {
  if (only) return boxesIn(token, only)
  const r = await api(token, '/user/repos?visibility=private&sort=pushed&per_page=60')
  if (r.status === 0) stop(`깃허브에 닿지 못했어요 (${r.why}).`)
  if (!r.ok) return null
  const out = []
  for (let i = 0; i < r.data.length; i += 10) out.push(...(await Promise.all(r.data.slice(i, i + 10).map((x) => boxesIn(token, x.full_name)))).flatMap((x) => x.slice(0, 1)))
  return out
}

async function getBox() {
  const only = option('--repo')
  if (only && !/^[\w.-]+\/[\w.-]+$/.test(only)) stop('저장소 이름을 계정/저장소 꼴로 주세요. 예: hong/workroom')
  const gh = await ghProgram()
  // 이 컴퓨터에 원래 있던 로그인 → 앞서 이 도구로 한 로그인 → 새 로그인 차례로 본다
  let token = await keptLogin(gh)
  const kept = Boolean(token)
  if (kept && flag('--login')) stop('이 컴퓨터에 이미 쓰고 있는 깃허브 로그인이 있어서 바꾸지 않았어요. 그 로그인을 바꿔도 되면 gh auth login --web 으로 바꾼 뒤 --login 없이 다시 해 주세요.')
  if (!token && !flag('--login') && existsSync(join(LOGIN, 'hosts.yml'))) token = remember(savedLogin(gh))
  let found = token && (await findBoxes(token, only))
  if (!found && kept) stop('이 컴퓨터의 깃허브 로그인으로는 내 저장소를 볼 수 없어요. gh auth login --web 으로 다시 로그인한 뒤 해 주세요.')
  if (!found) {
    token = await githubLogin(gh)
    found = await findBoxes(token, only)
  }
  const boxes = (found ?? []).filter((b) => b.file)
  if (!boxes.length) {
    const who = (await api(token, '/user')).data?.login
    stop(`깃허브${who ? ` 계정 ${who}` : ''}에서 옮기기 파일을 찾지 못했어요. 쓰던 컴퓨터에서 보내기를 마쳤는지, 같은 깃허브 계정인지 봐 주세요. 다른 계정이면 --login 을 붙여 다시 로그인해요.`)
  }
  if (boxes.length > 1 && !only) stop(`옮기기 파일이 ${boxes.length}개 있어요. 하나를 골라 --repo 로 알려 주세요.\n${boxes.map((b) => `  --repo ${b.repo}   ${b.title}`).join('\n')}`)
  const box = boxes[0]
  const r = await api(token, `/repos/${box.repo}/releases/assets/${box.file.id}`, { raw: true })
  if (!r.ok || r.data.length !== box.file.size) stop(`옮기기 파일을 내려받지 못했어요 (${r.why}). 다시 해 주세요.`)
  say(`✅ 깃허브에서 옮기기 파일을 받았어요: ${box.title}`)
  await openPack(r.data, box.title, async () => {
    if (await dropBox(token, box)) say('✅ 깃허브에 올려 둔 옮기기 파일을 지웠어요.')
    else say(`⚠️ 깃허브에 올려 둔 옮기기 파일을 지우지 못했어요. https://github.com/${box.repo}/releases 에서 '${box.title}' 를 직접 지워 주세요.`)
    logout()
  })
}

// ---------------------------------------------------------------------------
// 폴더 밖의 설정: 글쓰기 일꾼, 네이버, 설치한 스킬
// ---------------------------------------------------------------------------

function workerRun(...args) {
  const r = spawnSync(process.execPath, [join(WORKER_HOME, 'bh-worker.mjs'), ...args], { cwd: WORKER_HOME, encoding: 'utf8', windowsHide: true })
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() }
}
/** 이 컴퓨터의 글쓰기 일꾼이 이 폴더를 맡고 있으면 그 상태 */
function workerOf(project) {
  const cfg = readJson(join(WORKER_HOME, 'worker.json'))
  if (!cfg?.folder || !samePath(cfg.folder, project) || !existsSync(join(WORKER_HOME, 'bh-worker.mjs'))) return null
  return { on: /글쓰기 일꾼: 켜짐/.test(workerRun('status').out), naver: Boolean(cfg.naver) }
}
/** 다른 폴더를 맡아 돌고 있는 일꾼의 폴더 */
function workerElsewhere(project) {
  const cfg = readJson(join(WORKER_HOME, 'worker.json'))
  return cfg?.folder && !samePath(cfg.folder, project) && existsSync(join(WORKER_HOME, 'bh-worker.mjs')) && /글쓰기 일꾼: 켜짐/.test(workerRun('status').out) ? cfg.folder : null
}
/** 예약을 꺼도 이미 시작한 글쓰기나 네이버 올리기는 끝까지 간다. 다 마칠 때까지 기다린다 */
async function waitWorkerIdle() {
  const busy = () => {
    const lock = readJson(join(WORKER_HOME, 'run.lock'))
    if (!lock?.pid || Date.now() - lock.at > 90 * 60000) return false
    try {
      process.kill(lock.pid, 0)
      return true
    } catch (e) {
      return e.code === 'EPERM'
    }
  }
  if (busy()) say('글쓰기 일꾼이 지금 일하고 있어요. 마칠 때까지 기다려요(길면 45분).')
  for (const until = Date.now() + 60 * 60000; busy(); ) {
    if (Date.now() > until) stop('글쓰기 일꾼이 한 시간 넘게 끝나지 않아 멈췄어요. 잠시 뒤 다시 해 주세요.')
    await new Promise((r) => setTimeout(r, 2000))
  }
}
/** 이 폴더의 키 파일을 쓰는 네이버 설정이면 자리를 폴더에서 본 이름으로 바꿔 돌려준다 */
function naverOf(project) {
  const config = readJson(join(NAVER_HOME, 'config.json'))
  const files = config ? [config.env_file ?? []].flat().map((f) => inside(project, f)) : []
  if (!files.length || files.some((f) => !f)) return null
  const state = readJson(join(NAVER_HOME, 'state.json'))
  return { config: { ...config, env_file: files }, posted: state?.posted ?? {} }
}
function plugins(project) {
  const all = readJson(join(HOME, '.claude', 'plugins', 'installed_plugins.json'))?.plugins ?? {}
  const out = {}
  for (const [key, rows] of Object.entries(all)) {
    const [name, market] = key.split('@')
    if (market !== MARKET || !Array.isArray(rows)) continue
    const row = rows.find((r) => r.scope === 'user' || (project && r.projectPath && samePath(r.projectPath, project))) ?? (project ? null : rows[0])
    if (row) out[name] = row.installPath
  }
  return out
}

// ---------------------------------------------------------------------------
// 스킬이 쓰는 프로그램
// ---------------------------------------------------------------------------

// 스킬마다 노드와 깃 말고 더 쓰는 프로그램. 스킬 이름은 쓰던 컴퓨터에서 옮겨 온 목록과 견준다
const NEEDS = {
  python: ['keys', 'law-mcp', 'kakao-connect', 'telegram-connect', 'google-connect', 'naver-blog', 'seo-aeo'],
  playwright: ['keys', 'law-mcp', 'kakao-connect', 'telegram-connect', 'google-connect', 'naver-blog'],
  chrome: ['keys', 'law-mcp', 'kakao-connect', 'telegram-connect', 'google-connect', 'naver-blog', 'seo-aeo', 'bizlic-home-check'],
}
const quiet = (file, args) => {
  const r = spawnSync(file, args, { encoding: 'utf8', windowsHide: true, timeout: 20000 })
  return r.status === 0 ? r.stdout.trim() : null
}
const subfolders = (p) => (p && existsSync(p) ? readdirSync(p).map((n) => join(p, n)) : [])
/** 3.9 이상인 파이썬. 방금 설치해 PATH 에 아직 없는 것도 설치되는 자리에서 찾는다 */
function findPython() {
  const local = process.env.LOCALAPPDATA
  const installed = WIN ? [local && join(local, 'Programs', 'Python'), process.env.ProgramFiles].flatMap(subfolders).filter((p) => /[\\/]Python3\d+$/.test(p)).map((p) => [join(p, 'python.exe')]) : []
  for (const [file, ...args] of [...(WIN ? [['py', '-3'], ['python']] : []), ['python3'], ...installed]) {
    const v = quiet(file, [...args, '-c', 'import sys;print("%d.%d"%sys.version_info[:2])'])
    const [a, b] = (v ?? '').split('.').map(Number)
    if (a === 3 && b >= 9) return { version: v, command: [slash(file), ...args].map((x) => (x.includes(' ') ? `"${x}"` : x)).join(' '), playwright: quiet(file, [...args, '-c', 'import playwright.sync_api;print("ok")']) === 'ok' }
  }
  return null
}
function findChrome() {
  const bases = [process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean)
  const list = WIN ? bases.map((b) => join(b, 'Google', 'Chrome', 'Application', 'chrome.exe')) : MAC ? ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'] : ['/usr/bin/google-chrome']
  return list.find((p) => existsSync(p)) ?? null
}
/** 일꾼이 부르는 클로드 코드(클로드 앱과 따로 설치하는 것)의 상태를 일꾼 스킬에게 묻는다 */
function claudeForWorker() {
  const writer = plugins(null)['bizlic-home-writer']
  const tool = writer && join(writer, 'skills', 'setup', 'scripts', 'bh-worker.mjs')
  if (!tool || !existsSync(tool)) return null
  return spawnSync(process.execPath, [tool, 'claude'], { encoding: 'utf8', windowsHide: true, timeout: 60000 }).status
}
/** 법제처 MCP 처럼 클로드 코드에 이어 둔 것의 이름. 주소나 키는 읽지 않는다 */
const mcpNames = () => Object.keys(readJson(join(HOME, '.claude.json'))?.mcpServers ?? {})
const otherPlugins = () => Object.keys(readJson(join(HOME, '.claude', 'plugins', 'installed_plugins.json'))?.plugins ?? {}).filter((k) => !k.endsWith(`@${MARKET}`))

/** 내가 만들어 쓰는 스킬과 모든 폴더에 거는 규칙. synced 는 클로드 계정을 따라 저절로 온다 */
const PERSONAL = join(HOME, '.claude')
function personalFiles() {
  const root = join(PERSONAL, 'skills')
  const skills = existsSync(root) ? walk(root, ['.git', 'node_modules']).filter((p) => p.includes('/') && !p.startsWith('synced/')).map((p) => `skills/${p}`) : []
  const list = [...(existsSync(join(PERSONAL, 'CLAUDE.md')) ? ['CLAUDE.md'] : []), ...skills]
  return list.reduce((n, p) => n + statSync(join(PERSONAL, p)).size, 0) > 20 * MB ? [] : list
}
const personalNames = (list) => [...new Set(list.map((p) => (p === 'CLAUDE.md' ? '공통 규칙(CLAUDE.md)' : p.split('/')[1])))]

/** 옮겨 온 스킬에 필요한데 이 컴퓨터에 없는 프로그램을 설치 방법과 함께 보여 준다 */
function programs(line, { names, worker, naver, mcp }) {
  const users = (what) => NEEDS[what].filter((n) => names.includes(n) || (n === 'naver-blog' && naver))
  const how = (win, mac) => (WIN ? win : mac)
  const [major, minor] = process.versions.node.split('.').map(Number)
  const nodeOk = major > 20 || (major === 20 && minor >= 19)
  line(nodeOk, `노드 ${process.versions.node}${nodeOk ? '' : ' → 20.19 이상이 필요해요'}`)
  const gitVersion = quiet('git', ['--version'])
  line(gitVersion, gitVersion ? '깃' : '깃이 없어요')
  if (users('python').length) {
    const py = findPython()
    line(py, py ? `파이썬 ${py.version} (부르는 말: ${py.command})` : `파이썬이 없어요 → ${how('winget install -e --id Python.Python.3.12 --source winget', 'https://www.python.org/downloads/ 의 설치 파일')} (쓰는 스킬: ${users('python').join(', ')})`)
    if (users('playwright').length) line(py?.playwright, py?.playwright ? '플레이라이트' : `플레이라이트가 없어요 → ${py ? py.command : '(파이썬 먼저 설치한 뒤) 파이썬'} -m pip install --user playwright (쓰는 스킬: ${users('playwright').join(', ')})`)
  }
  if (users('chrome').length) line(findChrome(), findChrome() ? '크롬' : `크롬이 없어요 → ${how('winget install -e --id Google.Chrome --source winget', 'https://www.google.com/chrome/ 의 설치 파일')} (쓰는 스킬: ${users('chrome').join(', ')})`)
  if (worker) {
    const c = claudeForWorker()
    if (c === null) say('➖ 일꾼이 부르는 클로드 코드는 bizlic-home-writer 스킬을 설치한 뒤에 볼 수 있어요')
    else line(c === 0, c === 0 ? '일꾼이 부르는 클로드 코드' : c === 6 ? '일꾼이 부르는 클로드 코드가 없어요 → bizlic-home-writer 의 안내대로 설치' : '일꾼이 부르는 클로드 코드에 로그인해야 해요 → 사용자가 직접')
  }
  for (const n of mcp ?? []) if (!mcpNames().includes(n)) line(false, `클로드 코드에 ${n} 연결이 없어요${n === 'law-mcp' ? ' → claude mcp add --scope user --transport http law-mcp https://www.law.go.kr/lawmcp' : ' → 쓰던 컴퓨터에서 이은 방법대로 다시 잇기'}`)
}

const kindOf = (project) => {
  if (existsSync(join(project, '.bizlic-home')) || existsSync(join(project, 'src', 'app'))) return '홈페이지'
  if (existsSync(join(project, 'src', 'workroom.config.json'))) return '업무 프로그램'
  return '프로젝트'
}

/** 깃허브에 올라가지 않는 것 가운데 옮길 것: 키 파일과 스킬이 남긴 메모 */
function localFiles(project) {
  const link = '.vercel/project.json'
  return [...walk(project).filter((p) => isSecretFile(p) || (isMemo(p) && statSync(join(project, p)).size < 5 * MB)), ...(existsSync(join(project, link)) ? [link] : [])]
}
// 백업에는 상담한 사람의 이름과 연락처가 들어 있을 수 있어 옮기지 않는다
const isBackup = (p) => p.startsWith('.bizlic-home/backups/')
/** 깃허브에도 옮기기 파일에도 들어가지 않아 쓰던 컴퓨터에만 남는 것. 폴더에 든 것은 폴더 이름 하나로 묶는다 */
function leftBehind(project, moving) {
  const junk = /(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini|next-env\.d\.ts|last-check\.json)$|\.(log|tsbuildinfo)$/
  const going = new Set([...codeFiles(project), ...moving])
  return [...new Set(walk(project).filter((p) => !going.has(p) && !junk.test(p)).map((p) => p.match(/^(dist|build|out)\//)?.[0] ?? (p.includes('/') ? `${dirname(p)}/` : p)))]
}
function codeFiles(project) {
  const listed = existsSync(join(project, '.git')) ? git(project, ['ls-files', '-z', '-co', '--exclude-standard']).out.split('\0').filter(Boolean) : walk(project)
  return listed.filter((p) => !isSecretFile(p) && !isBackup(p) && !p.endsWith(EXT) && !p.split('/').some((x) => SKIP_DIRS.includes(x)) && existsSync(join(project, p)) && lstatSync(join(project, p)).isFile())
}

// ---------------------------------------------------------------------------
// 보기
// ---------------------------------------------------------------------------

function look(project) {
  const repo = repoOf(project)
  const env = projectEnv(project)
  const local = localFiles(project)
  const viaGithub = remoteReady(repo, env.GITHUB_TOKEN)
  say(`폴더: ${project} (${kindOf(project)})`)
  if (viaGithub) {
    say(`코드: 깃허브에서 받아요 (${repo.origin.replace(/\.git$/, '')})`)
    const dirty = git(project, ['status', '--porcelain']).out.split('\n').filter(Boolean).length
    const ahead = git(project, ['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${repo.branch}`]).ok ? count(project, `origin/${repo.branch}..HEAD`) : 1
    say(dirty || ahead ? `  아직 깃허브에 없는 것: 바뀐 파일 ${dirty}개, 올리지 않은 저장 ${ahead}개 → save 로 올려야 해요` : '  모두 깃허브에 올라가 있어요')
    const others = git(project, ['for-each-ref', '--format=%(refname:short)', 'refs/heads']).out.split('\n').filter((b) => b && b !== repo.branch && Number(git(project, ['rev-list', '--count', b, '--not', '--remotes']).out))
    if (others.length) say(`  ⚠️ 다른 작업 가지에 올리지 않은 저장이 있어요: ${others.join(', ')}. 새 컴퓨터로 가지 않아요.`)
  } else say(`코드: 옮기기 파일에 함께 넣어요 (${repo?.origin ? '.env 에 깃허브 키가 없음' : '깃허브와 이어져 있지 않음'}, 파일 ${codeFiles(project).filter((p) => !local.includes(p)).length}개)`)
  say(`옮길 키 파일과 메모: ${local.join(', ') || '없음'}`)
  say(`  키 이름: ${Object.keys(env).join(', ') || '없음'} (값은 보여 주지 않아요)`)
  if (!local.some(isSecretFile)) say('  ⚠️ .env 파일이 없어요. 이 폴더가 맞는지 봐 주세요.')
  const naver = naverOf(project)
  if (naver) say('네이버 올리기 설정: 옮겨요 (네이버 로그인은 새 컴퓨터에서 다시 해요)')
  const w = workerOf(project)
  if (w) say(`글쓰기 일꾼: 이 컴퓨터에서 ${w.on ? '켜져 있어요. 묶을 때 꺼요' : '꺼져 있어요'}`)
  else if (workerElsewhere(project)) say(`⚠️ 글쓰기 일꾼이 다른 폴더를 맡고 있어요: ${workerElsewhere(project)}. 묶을 때 끄지 않아요.`)
  say(`설치한 스킬: ${Object.keys(plugins(project)).filter((n) => n !== 'move-computer').join(', ') || '목록을 찾지 못함'}`)
  const mine = personalFiles()
  if (mine.length) say(`내가 만든 스킬과 규칙: 옮겨요 (${personalNames(mine).join(', ')})`)
  else if (subfolders(join(PERSONAL, 'skills')).some((d) => basename(d) !== 'synced')) say('⚠️ 내가 만든 스킬이 20MB 를 넘어 옮기지 못해요. 사용자 폴더의 .claude/skills 를 직접 복사해 주세요.')
  if (mcpNames().length) say(`클로드 코드에 이어 둔 것: ${mcpNames().join(', ')} (새 컴퓨터에서 다시 이어요)`)
  if (otherPlugins().length) say(`다른 곳에서 받은 스킬: ${otherPlugins().join(', ')} (새 컴퓨터에서 직접 다시 설치해요)`)
  const left = leftBehind(project, local)
  if (left.length) say(`이 컴퓨터에만 남는 것: ${left.join(', ')}`)
}

// ---------------------------------------------------------------------------
// 비밀번호 입력 창
// ---------------------------------------------------------------------------

function passwordProblem(pw) {
  if (typeof pw !== 'string' || pw.length < 10) return '비밀번호는 10자 이상으로 정해요.'
  if (!/[0-9]/.test(pw) || !/[^0-9]/.test(pw)) return '글자와 숫자를 섞어요.'
  if (/^\s|\s$/.test(pw)) return '비밀번호의 앞과 뒤에는 빈칸을 넣을 수 없어요.'
  return null
}
const STYLE = `
body{font-family:system-ui,'Malgun Gothic',sans-serif;background:#f4f7fb;margin:0;display:flex;min-height:100vh;align-items:center;justify-content:center}
main{background:#fff;border-radius:16px;box-shadow:0 4px 24px #0001;padding:32px;width:min(420px,90vw);box-sizing:border-box}
h1{font-size:20px;margin:0 0 8px;color:#0b4f8a}p{color:#444;line-height:1.6;margin:0 0 16px;word-break:keep-all;overflow-wrap:anywhere}label{display:block;font-weight:600;margin:12px 0 6px}
input{width:100%;box-sizing:border-box;font-size:16px;padding:10px;border:1px solid #ccd;border-radius:8px}
button{margin-top:20px;width:100%;font-size:16px;padding:12px;border:0;border-radius:8px;background:#0b6bcb;color:#fff;font-weight:700;cursor:pointer}
button:disabled{background:#99b}.msg{margin-top:14px;font-weight:600;line-height:1.5;word-break:keep-all}.bad{color:#c62828}.good{color:#1b7f3b}`
const escapeHtml = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const PAGE = (token, making, fileName) => `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>옮기기 파일 비밀번호</title><style>${STYLE}</style></head><body><main>
<h1>${making ? '옮기기 파일 잠그기' : '옮기기 파일 열기'}</h1>
<p>${making ? '새 컴퓨터에서 이 파일을 열 때 쓸 비밀번호를 정해 주세요. 10자 이상, 글자와 숫자를 섞어요.<br>잊으면 열 수 없으니 따로 적어 두세요. 채팅에는 적지 않아요.' : `쓰던 컴퓨터에서 정한 비밀번호를 넣어 주세요.<br>파일: ${escapeHtml(fileName)}`}</p>
<form id="f"><label for="a">비밀번호</label><input id="a" type="password" autocomplete="off" required autofocus>
${making ? '<label for="b">비밀번호 한 번 더</label><input id="b" type="password" autocomplete="off" required>' : ''}
<button id="go">${making ? '잠그기' : '열기'}</button><div id="m" class="msg" role="status"></div></form>
<script>
const f=document.getElementById('f'),m=document.getElementById('m'),go=document.getElementById('go'),a=document.getElementById('a'),b=document.getElementById('b');
const show=(c,t)=>{m.className='msg '+c;m.textContent=t};
f.addEventListener('submit',async(e)=>{e.preventDefault();
if(b&&a.value!==b.value)return show('bad','두 비밀번호가 달라요.');
go.disabled=true;show('','확인하는 중이에요…');
try{const r=await fetch('/${token}/submit',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({password:a.value})});const j=await r.json();
show(j.ok?'good':'bad',j.message);if(j.ok){a.value='';if(b)b.value=''}else go.disabled=false}
catch(err){show('bad','연결이 끊겼어요. 클로드에게 알려 주세요.');go.disabled=false}});
</script></main></body></html>`

function openBrowser(url) {
  if (process.env.MOVE_NO_BROWSER) return
  const opts = { detached: true, stdio: 'ignore' }
  const child = WIN ? spawn('cmd.exe', ['/c', 'start', '""', url], { ...opts, windowsVerbatimArguments: true }) : spawn(MAC ? 'open' : 'xdg-open', [url], opts)
  child.on('error', () => {}) // 주소를 화면에 내 두었으니 직접 열면 된다
  child.unref()
}

/** 입력 창을 띄우고 비밀번호를 받는다. use 가 실패를 돌려주면 창에서 다시 넣게 한다 */
function askPassword({ making, fileName, use }) {
  const token = randomBytes(12).toString('hex')
  return new Promise((done, failed) => {
    let busy = false
    const server = createServer((req, res) => {
      const send = (code, type, body) => {
        res.writeHead(code, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', Connection: 'close' })
        res.end(body)
      }
      if (req.method === 'GET' && req.url === `/${token}`) return send(200, 'text/html', PAGE(token, making, fileName))
      if (req.method !== 'POST' || req.url !== `/${token}/submit`) return send(404, 'text/plain', '없는 주소예요.')
      let raw = ''
      req.on('data', (c) => {
        raw += c
        if (raw.length > 10000) req.destroy()
      })
      req.on('end', async () => {
        const reply = (ok, message) => send(200, 'application/json', JSON.stringify({ ok, message }))
        if (busy) return reply(false, '앞에서 넣은 비밀번호를 확인하고 있어요.')
        busy = true
        try {
          const pw = JSON.parse(raw).password
          const problem = making ? passwordProblem(pw) : typeof pw === 'string' && pw ? null : '비밀번호를 넣어 주세요.'
          const result = problem ? { retry: problem } : await use(pw)
          if (result?.retry) {
            busy = false
            return reply(false, result.retry)
          }
          reply(true, making ? '잠갔어요. 이 창을 닫고 클로드로 돌아가세요.' : '열었어요. 이 창을 닫고 클로드로 돌아가세요.')
          finish(() => done(result))
        } catch (e) {
          reply(false, '하지 못했어요. 클로드 화면의 설명을 봐 주세요.')
          finish(() => failed(e))
        }
      })
    })
    const timer = setTimeout(() => finish(() => failed(new Stop(`${WAIT_MINUTES}분 동안 비밀번호를 받지 못해 창을 닫았어요. 다시 실행하면 새 창이 떠요.`))), WAIT_MINUTES * 60000)
    function finish(next) {
      clearTimeout(timer)
      server.close()
      next()
    }
    server.listen(0, '127.0.0.1', () => {
      const url = `http://127.0.0.1:${server.address().port}/${token}`
      say(`비밀번호 입력 창을 열었어요. 창이 뜨지 않으면 이 주소를 직접 여세요: ${url}`)
      openBrowser(url)
    })
  })
}

// ---------------------------------------------------------------------------
// 잠그기와 열기 (scrypt 로 비밀번호를 늘려 AES-256-GCM 으로 잠근다)
// ---------------------------------------------------------------------------

const keyFrom = (pw, salt) => promisify(scrypt)(pw.normalize('NFC'), salt, 32, { N: 2 ** 17, r: 8, p: 1, maxmem: 256 * MB })
async function lock(value, pw) {
  const salt = randomBytes(16)
  const iv = randomBytes(12)
  const c = createCipheriv('aes-256-gcm', await keyFrom(pw, salt), iv)
  c.setAAD(MAGIC)
  const body = Buffer.concat([c.update(gzipSync(JSON.stringify(value))), c.final()])
  return Buffer.concat([MAGIC, salt, iv, c.getAuthTag(), body])
}
async function unlock(buf, pw) {
  const at = MAGIC.length
  const d = createDecipheriv('aes-256-gcm', await keyFrom(pw, buf.subarray(at, at + 16)), buf.subarray(at + 16, at + 28), { authTagLength: 16 })
  d.setAAD(MAGIC)
  d.setAuthTag(buf.subarray(at + 28, at + 44))
  let plain
  try {
    plain = Buffer.concat([d.update(buf.subarray(at + 44)), d.final()])
  } catch {
    return null // 비밀번호가 다르거나 파일이 망가졌다
  }
  return JSON.parse(gunzipSync(plain).toString('utf8'))
}

// ---------------------------------------------------------------------------
// 묶기 (쓰던 컴퓨터)
// ---------------------------------------------------------------------------

function desktop() {
  if (WIN) {
    const r = spawnSync('powershell.exe', ['-NoProfile', '-Command', "[Console]::OutputEncoding=[Text.Encoding]::UTF8;[Environment]::GetFolderPath('Desktop')"], { encoding: 'utf8', windowsHide: true })
    const p = (r.stdout ?? '').trim()
    if (p && existsSync(p)) return p
  }
  const p = join(HOME, 'Desktop')
  return existsSync(p) ? p : HOME
}
const pack64 = (project, list) => Object.fromEntries(list.map((p) => [p, readFileSync(join(project, p)).toString('base64')]))

async function pack(project) {
  let out = option('--out') ? folderArg(option('--out')) : desktop()
  if (samePath(out, project) || inside(project, out)) stop('옮기기 파일을 프로젝트 폴더 안에 두면 깃허브에 올라갈 수 있어요. 다른 폴더를 골라 주세요.')
  const env = projectEnv(project)
  const repo = repoOf(project)
  const viaGithub = remoteReady(repo, env.GITHUB_TOKEN)
  const local = localFiles(project)
  if (!local.some(isSecretFile)) stop('이 폴더에 .env 파일이 없어요. 홈페이지나 업무 프로그램 폴더가 맞는지 봐 주세요.')
  let code = []
  if (viaGithub) {
    if (git(project, ['status', '--porcelain']).out) stop('아직 저장하지 않은 변경이 있어요. save 를 먼저 해 주세요.')
    if (!fetchRemote(project, repo, env.GITHUB_TOKEN) || count(project, `origin/${repo.branch}..HEAD`)) stop('아직 깃허브에 올리지 않은 저장이 있어요. save 를 먼저 해 주세요.')
  } else {
    code = codeFiles(project).filter((p) => !local.includes(p))
    const size = code.reduce((n, p) => n + statSync(join(project, p)).size, 0)
    if (size > CODE_LIMIT) stop(`코드 폴더가 ${Math.round(size / MB)}MB 라 파일 하나에 담기에 너무 커요. 깃허브에 저장한 뒤 다시 해 주세요.`)
  }
  // 깃허브로 보낼 수 있으면 임시 폴더에 만들어 올리고, 아니면 바탕화면에 둔다
  const home = out
  const place = !viaGithub ? { why: '깃허브를 쓰지 않는 폴더예요' } : flag('--file') || option('--out') ? {} : await boxPlace(repo.origin, env.GITHUB_TOKEN)
  if (place.why) say(`${place.why}. 옮기기 파일을 바탕화면에 만들어요.`)
  if (place.name) out = mkdtempSync(join(tmpdir(), 'move-computer-'))
  const name = basename(project)
  // 앞서 묶을 때 일꾼을 껐으면, 다시 묶을 때도 새 컴퓨터에서 켜야 한다고 적는다
  const sentMemo = join(MEMO, `sent-${name}.json`)
  const worker = workerOf(project)
  const stoppedBefore = Boolean(worker && !worker.on && readJson(sentMemo)?.stopped)
  const now = new Date()
  const freeName = (folder) => {
    let p = join(folder, `${name}-옮기기-${pad(now.getMonth() + 1)}${pad(now.getDate())}${EXT}`)
    for (let n = 2; existsSync(p); n++) p = p.replace(/(-\d+판)?\.mxmove$/, `-${n}판${EXT}`)
    return p
  }
  let file = freeName(out)

  if (worker?.on && !flag('--keep-worker')) await waitWorkerIdle()
  try {
    const { stopped } = await askPassword({
      making: true,
      use: async (pw) => {
        // 두 컴퓨터가 함께 글을 쓰거나 네이버에 두 번 올리지 않게, 묶기 직전에 이 컴퓨터의 일꾼을 끈다
        let stopped = false
        if (worker?.on && !flag('--keep-worker')) {
          const r = workerRun('off')
          if (!r.ok) stop(`글쓰기 일꾼을 끄지 못해 멈췄어요.\n${r.out}`)
          stopped = true
          put(sentMemo, JSON.stringify({ stopped: true, at: Date.now() }))
        }
        try {
          if (stopped) await waitWorkerIdle()
          const value = {
            version: 1, name, kind: kindOf(project), packedAt: Date.now(), from: hostname(), home: HOME, project,
            repo: viaGithub ? { origin: repo.origin, branch: repo.branch } : null,
            who: { name: git(project, ['config', 'user.name']).out, email: git(project, ['config', 'user.email']).out },
            files: pack64(project, local), code: pack64(project, code), personal: pack64(PERSONAL, personalFiles()), mcp: mcpNames(), otherPlugins: otherPlugins(),
            naver: naverOf(project), worker: worker && { ...worker, on: worker.on || stoppedBefore, stopped: stopped || stoppedBefore }, plugins: Object.keys(plugins(project)).filter((n) => n !== 'move-computer'),
          }
          writeFileSync(`${file}.tmp`, await lock(value, pw))
          renameSync(`${file}.tmp`, file)
        } catch (e) {
          stop(`옮기기 파일을 만들지 못했어요: ${e.message}${stopped ? '\n글쓰기 일꾼은 꺼진 채예요. 다시 묶거나 일꾼을 다시 켜 주세요.' : ''}`)
        }
        return { stopped }
      },
    })
    const size = statSync(file).size
    let sent = false
    if (place.name) {
      const why = await sendBox(env.GITHUB_TOKEN, place.name, file, name)
      sent = !why
      if (why) {
        // 잠근 파일은 버리지 않고 바탕화면에 남긴다
        const to = freeName(home)
        put(to, readFileSync(file))
        file = to
        say(`⚠️ ${why}. 대신 바탕화면에 두었어요.`)
      }
    }
    say(sent ? `✅ 옮기기 파일을 잠가서 깃허브의 비공개 저장소에 올렸어요: ${place.name}` : `✅ 옮기기 파일을 만들었어요: ${file}`)
    say(`  든 것: 키 파일과 메모 ${local.length}개${code.length ? `, 코드 파일 ${code.length}개` : ''}. 크기 ${Math.max(1, Math.round(size / 1024))}KB. 비밀번호로 잠갔어요.`)
    if (sent) say('  새 컴퓨터에서 받으면 깃허브에서 저절로 지워져요.')
    if (stopped) say('✅ 이 컴퓨터의 글쓰기 일꾼을 껐어요. 새 컴퓨터에서 켤 때까지 글을 쓰거나 네이버에 올리지 않아요.')
    else if (worker?.on) say('⚠️ 이 컴퓨터의 글쓰기 일꾼이 켜져 있어요. 새 컴퓨터에서 켜기 전에 꼭 꺼야 해요.')
  } finally {
    if (place.name) rmSync(out, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) // 위에서 만든 임시 폴더
  }
}

// ---------------------------------------------------------------------------
// 열기 (새 컴퓨터)
// ---------------------------------------------------------------------------

const emptyEnough = (p) => !existsSync(p) || readdirSync(p).every((n) => n === '.claude')

async function openFile(fileArg) {
  if (!fileArg) stop('옮기기 파일의 자리를 주세요.')
  const file = resolve(fileArg)
  if (!existsSync(file)) stop(`파일이 없어요: ${file}`)
  await openPack(readFileSync(file), basename(file))
}

/** done 은 키와 설정이 제자리에 들어간 뒤에 부른다 */
async function openPack(buf, title, done) {
  if (buf.length < MAGIC.length + 44 || !buf.subarray(0, MAGIC.length).equals(MAGIC)) stop('옮기기 파일이 아니거나, 옮기는 동안 망가졌어요.')
  const p = await askPassword({
    making: false,
    fileName: title,
    use: async (pw) => (await unlock(buf, pw)) ?? { retry: '비밀번호가 달라요. 여러 번 해도 같으면 파일이 옮기는 동안 망가진 거예요.' },
  })
  if (p.version !== 1) stop('더 새로운 스킬로 만든 파일이에요. 이 컴퓨터의 스킬을 새로 설치한 뒤 다시 해 주세요.')

  const project = option('--to') ? resolve(option('--to')) : join(HOME, basename(p.name))
  if (!emptyEnough(project)) stop(`이미 파일이 든 폴더예요: ${project}\n덮어쓰지 않고 멈췄어요. 다른 폴더를 골라 주세요.`)
  if (/OneDrive|Google ?Drive|내 드라이브|Dropbox|iCloud/i.test(project)) say('⚠️ 자동으로 올라가는 폴더(원드라이브 등) 안이에요. 파일이 잠겨 오류가 날 수 있어요.')
  const files = Object.entries(p.files).map(([rel, b64]) => [safeJoin(project, rel), Buffer.from(b64, 'base64'), rel])
  const code = Object.entries(p.code).map(([rel, b64]) => [safeJoin(project, rel), Buffer.from(b64, 'base64')])
  const personal = Object.entries(p.personal ?? {}).map(([rel, b64]) => {
    if (rel !== 'CLAUDE.md' && !rel.startsWith('skills/')) stop(`옮기기 파일 안에 이상한 자리가 있어 멈췄어요: ${rel}`)
    return [safeJoin(PERSONAL, rel), Buffer.from(b64, 'base64'), rel]
  })
  let env = {}
  for (const name of ['.env', '.env.local']) {
    const f = files.find((x) => x[2] === name)
    if (f) env = { ...env, ...readEnv(f[1].toString('utf8')) }
  }

  let codeProblem = null
  if (p.repo) {
    try {
      const branch = getCode(project, p.repo.origin, p.repo.branch, env.GITHUB_TOKEN, p.who)
      say(`✅ 깃허브에서 코드를 받았어요 (${p.repo.origin.replace(/\.git$/, '')}, 가지 ${branch}).`)
    } catch (e) {
      codeProblem = e.message
    }
  } else {
    for (const [to, data] of code) put(to, data)
    say(`✅ 코드 파일 ${code.length}개를 넣었어요.`)
  }
  for (const [to, data] of files) put(to, data)
  say(`✅ 키 파일과 메모 ${files.length}개를 제자리에 넣었어요: ${files.map((f) => f[2]).join(', ')}`)

  if (p.naver) {
    const to = join(NAVER_HOME, 'config.json')
    if (existsSync(to)) say('⚠️ 이 컴퓨터에 이미 네이버 올리기 설정이 있어요. 덮어쓰지 않았어요.')
    else {
      const list = p.naver.config.env_file.map((f) => slash(safeJoin(project, f)))
      put(to, `${JSON.stringify({ ...p.naver.config, env_file: list.length === 1 ? list[0] : list }, null, 2)}\n`)
      if (Object.keys(p.naver.posted).length && !existsSync(join(NAVER_HOME, 'state.json'))) put(join(NAVER_HOME, 'state.json'), `${JSON.stringify({ posted: p.naver.posted, failed: {}, paused: {} }, null, 2)}\n`)
      say('✅ 네이버 올리기 설정을 넣었어요. 네이버 로그인은 이 컴퓨터에서 다시 해야 해요.')
    }
  }
  // 이 컴퓨터에 같은 이름의 스킬이나 규칙이 있으면 건드리지 않는다
  const ownerOf = (rel) => (rel === 'CLAUDE.md' ? rel : rel.split('/').slice(0, 2).join('/'))
  const already = new Set([...new Set(personal.map((x) => ownerOf(x[2])))].filter((o) => existsSync(join(PERSONAL, o))))
  const adding = personal.filter((x) => !already.has(ownerOf(x[2])))
  for (const [to, data] of adding) put(to, data)
  if (adding.length) say(`✅ 내가 만든 스킬과 규칙을 넣었어요: ${personalNames(adding.map((x) => x[2])).join(', ')}`)
  if (already.size) say(`⚠️ 이 컴퓨터에 이미 있어 그대로 둔 것: ${personalNames([...already]).join(', ')}`)
  const moved = { mcp: p.mcp ?? [], otherPlugins: p.otherPlugins ?? [], packedAt: p.packedAt, from: p.from, envNames: Object.keys(env), worker: p.worker, naver: Boolean(p.naver), plugins: p.plugins }
  put(join(MEMO, `${basename(project)}.json`), `${JSON.stringify({ ...moved, project }, null, 2)}\n`)
  const stale = Object.entries(env).filter(([, v]) => v.replace(/\\\\?/g, '/').toLowerCase().includes(slash(p.home).toLowerCase())).map(([k]) => k)
  if (stale.length) say(`⚠️ 옛 컴퓨터의 폴더가 적힌 값이 있어요. 이 컴퓨터에 맞게 고쳐야 해요: ${stale.join(', ')}`)
  await done?.()
  say(`폴더: ${project}`)
  if (codeProblem) stop(`키와 설정은 넣었지만 코드를 받지 못했어요.\n${codeProblem}\n깃허브 키를 새로 넣은 뒤 이렇게 이어서 해요: code "${project}" ${p.repo.origin} ${p.repo.branch}`)
}

function codeOnly(project, where, branchName) {
  if (!where) stop('깃허브의 계정/저장소 이름을 주세요. 예: hong/homepage')
  const origin = /^[\w.-]+\/[\w.-]+$/.test(where) ? `https://github.com/${where.replace(/\.git$/, '')}.git` : stripLogin(where)
  if (!/^(https|file):\/\//.test(origin)) stop('저장소 이름을 계정/저장소 꼴로 주세요. 예: hong/homepage')
  const token = projectEnv(project).GITHUB_TOKEN
  if (!token && origin.startsWith('https:')) stop('.env 에 깃허브 키(GITHUB_TOKEN)가 없어요. 키를 먼저 넣어 주세요.')
  const branch = getCode(project, stripLogin(origin), branchName ?? null, token, null)
  say(`✅ 코드를 받았어요 (가지 ${branch}).`)
}

// ---------------------------------------------------------------------------
// 확인 (새 컴퓨터)
// ---------------------------------------------------------------------------

/** 전원을 꽂았을 때 몇 분 뒤 잠드는지. 0 은 잠들지 않음, null 은 모름 */
function sleepMinutes() {
  if (WIN) {
    const r = spawnSync('powercfg', ['/q', 'SCHEME_CURRENT', 'SUB_SLEEP', 'STANDBYIDLE'], { encoding: 'latin1', windowsHide: true })
    const hex = (r.stdout ?? '').match(/0x[0-9a-f]{8}/gi) ?? []
    return hex.length >= 2 ? Math.round(parseInt(hex.at(-2), 16) / 60) : null // 끝의 두 값이 전원, 배터리 차례다
  }
  if (MAC) {
    const m = (spawnSync('pmset', ['-g', 'custom'], { encoding: 'utf8' }).stdout ?? '').split(/AC Power:/)[1]?.match(/^\s*sleep\s+(\d+)/m)
    return m ? Number(m[1]) : null
  }
  return null
}

/** 노트북 일꾼이 홈페이지에 적는 '마지막으로 확인한 시각'. 읽지 못하면 null */
async function lastWorkerCheck(project, env) {
  const key = env.SUPABASE_SECRET_KEY
  if (!env.NEXT_PUBLIC_SUPABASE_URL || !key) return null
  const table = readJson(join(project, '.bizlic-home', 'state.json'))?.map?.tables?.writer_settings ?? 'writer_settings'
  try {
    const r = await fetch(`${env.NEXT_PUBLIC_SUPABASE_URL}/rest/v1/${encodeURIComponent(table)}?select=laptop_checked_at&limit=1`, { headers: { apikey: key, ...(key.startsWith('eyJ') ? { Authorization: `Bearer ${key}` } : {}) }, signal: AbortSignal.timeout(15000) })
    return r.ok ? Date.parse((await r.json())[0]?.laptop_checked_at ?? '') || null : null
  } catch {
    return null
  }
}

async function check(project) {
  let bad = 0
  const line = (ok, text) => {
    if (!ok) bad += 1
    say(`${ok ? '✅' : '❌'} ${text}`)
  }
  const moved = readJson(join(MEMO, `${basename(project)}.json`))
  const here = moved && samePath(moved.project, project) ? moved : null
  const env = projectEnv(project)
  const lost = (here?.envNames ?? []).filter((n) => !env[n])
  line(Object.keys(env).length && !lost.length, lost.length ? `키 파일에서 빠진 이름: ${lost.join(', ')}` : `키 파일: 이름 ${Object.keys(env).length}개`)
  const repo = repoOf(project)
  if (repo?.origin) {
    const r = git(project, ['ls-remote', '--heads', 'origin'], env.GITHUB_TOKEN)
    line(r.ok, r.ok ? '깃허브에 이어져 있어요' : '깃허브에 닿지 못했어요. 키의 기간이 끝났을 수 있어요')
  } else say('➖ 깃허브와 이어져 있지 않아요')
  if (existsSync(join(project, 'package.json'))) line(existsSync(join(project, 'node_modules')), existsSync(join(project, 'node_modules')) ? '부품(node_modules)이 설치돼 있어요' : '부품을 아직 설치하지 않았어요 → npm install')

  const w = workerOf(project)
  const wanted = Boolean(here?.worker?.on)
  if (wanted || w) {
    const last = await lastWorkerCheck(project, env)
    // 이 컴퓨터의 일꾼이 꺼져 있는데 옮긴 뒤에 확인한 기록이 있으면 다른 컴퓨터가 아직 돈다
    if (!w?.on && here && last && last > here.packedAt + 2 * 60000) line(false, `옮긴 뒤에도 다른 컴퓨터가 글쓰기를 확인했어요(${stamp(last)}). 그 컴퓨터의 일꾼을 먼저 꺼 주세요`)
    else if (!w?.on && here?.worker && here.worker.on && !here.worker.stopped) line(false, '쓰던 컴퓨터의 글쓰기 일꾼을 켜 둔 채 묶었어요. 그 컴퓨터의 일꾼을 먼저 꺼 주세요')
    line(w?.on, w?.on ? '글쓰기 일꾼이 이 컴퓨터에서 돌아요' : '글쓰기 일꾼이 아직 꺼져 있어요')
    const m = sleepMinutes()
    if (m === null) say('➖ 잠자기 설정은 읽지 못했어요. 전원을 꽂았을 때 잠들지 않게 되어 있는지 직접 봐 주세요')
    else line(m === 0, m === 0 ? '전원을 꽂으면 잠들지 않아요' : `쓰지 않으면 ${m}분 뒤 잠들어요. 잠들면 글을 쓰지 못해요`)
  }
  if (here?.naver) {
    line(existsSync(join(NAVER_HOME, 'config.json')), '네이버 올리기 설정')
    if (here.worker?.naver) line(w?.naver, w?.naver ? '네이버 올리기를 일꾼에게 맡겼어요' : '네이버 올리기를 아직 일꾼에게 맡기지 않았어요')
  }
  programs(line, { names: here?.plugins ?? Object.keys(plugins(project)), worker: wanted || w, naver: here?.naver, mcp: here?.mcp })
  const have = plugins(project)
  const missing = (here?.plugins ?? []).filter((n) => !have[n])
  if (missing.length) line(false, `쓰던 컴퓨터에 있던 스킬이 아직 없어요: ${missing.join(', ')}`)
  else if (here?.plugins?.length) line(true, `쓰던 스킬 ${here.plugins.length}개`)
  const others = (here?.otherPlugins ?? []).filter((n) => !otherPlugins().includes(n))
  if (others.length) say(`➖ 다른 곳에서 받아 쓰던 스킬은 직접 다시 설치해요: ${others.join(', ')}`)
  say(bad ? `확인할 것 ${bad}개` : '모두 됐어요')
}

function where(name) {
  const p = plugins(null)[name]
  if (!p || !existsSync(p)) stop(`${name} 스킬이 설치돼 있지 않아요.`)
  say(slash(p))
}

// ---------------------------------------------------------------------------

const COMMANDS = {
  look: (a) => look(folderArg(a)),
  save: (a) => save(folderArg(a)),
  pack: (a) => pack(folderArg(a)),
  open: (a) => openFile(a),
  get: () => getBox(),
  logout: () => {
    logout()
    say('✅ 이 도구가 해 둔 깃허브 로그인을 지웠어요.')
  },
  check: (a) => check(folderArg(a)),
  code: (a, b, c) => codeOnly(folderArg(a), b, c),
  pull: (a) => pull(folderArg(a)),
  where: (a) => where(a),
}
const [cmd, ...rest] = words
try {
  if (!COMMANDS[cmd]) stop('쓰는 법: node move.mjs <look|save|pack|get|open|check|code|pull|where|logout> <폴더나 파일>')
  await COMMANDS[cmd](...rest)
} catch (e) {
  console.error(`❌ ${scrub(e instanceof Stop ? e.message : `뜻밖의 오류예요: ${e.message}`)}`)
  process.exitCode = 1
}

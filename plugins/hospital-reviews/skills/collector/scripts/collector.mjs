// 후기 수집기 설치 도구. 노드(Node.js 18 이상)만 있으면 돈다. 다른 패키지를 쓰지 않는다.
// 쓰는 법: node collector.mjs <명령> <작업 폴더> [더 받는 값]
//   check <폴더>                         수집기 파일, 설정 파일, .gitignore, 설치한 부품, 크롬이 있는지 보여 준다
//   copy <폴더>                          <폴더>/review-collector/에 수집기를 넣는다. 고친 파일은 덮어쓰지 않고 .skill-merge/에 새 파일을 둔다
//   config <폴더> <병원 이름> [--days N]  review-collector/config.json을 만들거나 병원 이름과 처음 모을 날 수를 고친다
//   gitignore <폴더>                     작업 폴더의 .gitignore에 수집기 설정 파일과 out 폴더를 더한다
// 모은 후기(out 폴더)는 열지 않는다. 파일 이름과 줄 수만 센다.
import { createHash } from 'node:crypto'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const PAYLOAD = resolve(HERE, '..', 'payload')
const manifest = JSON.parse(readFileSync(join(PAYLOAD, 'manifest.json'), 'utf8'))
const [cmd, projectArg, ...rest] = process.argv.slice(2)

const lf = (buf) => buf.toString('utf8').replace(/\r\n/g, '\n')
const hash = (text) => createHash('sha256').update(text).digest('hex').slice(0, 16)
const fail = (msg) => {
  console.error(`❌ ${msg}`)
  process.exit(1)
}

if (!cmd || !projectArg) fail('쓰는 법: node collector.mjs <check|copy|config|gitignore> <작업 폴더> [값]')
const project = resolve(projectArg)
if (!existsSync(project)) fail(`폴더가 없어요: ${project}`)
const DIR = join(project, 'review-collector')
const CONFIG = join(DIR, 'config.json')
const IGNORE = ['review-collector/config.json', 'review-collector/out/', 'review-collector/node_modules/']

function states() {
  return manifest.files.map((f) => {
    const p = join(project, f.path)
    if (!existsSync(p)) return { ...f, state: 'add' }
    return { ...f, state: hash(lf(readFileSync(p))) === f.hash ? 'same' : 'edited' }
  })
}

function ignoreMissing() {
  const p = join(project, '.gitignore')
  const lines = existsSync(p) ? lf(readFileSync(p)).split('\n').map((l) => l.trim()) : []
  // 'review-collector/out' 처럼 끝 빗금 없이 적은 줄도 같은 것으로 본다.
  return IGNORE.filter((want) => !lines.includes(want) && !lines.includes(want.replace(/\/$/, '')))
}

const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  join(homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/usr/bin/google-chrome',
]

/** 병원 이름: 1~60자, 전화번호 모양이 없어야 한다 */
function hospitalName(raw) {
  const name = String(raw ?? '').trim()
  if (!name) fail('병원 이름을 주세요. 예: node collector.mjs config . "새봄의원"')
  if (name.length > 60) fail('병원 이름은 60자까지 적어요.')
  if (/\d{2,3}-?\d{3,4}-?\d{4}/.test(name)) fail('병원 이름에 전화번호 모양이 있어요. 플랫폼에 보이는 병원 이름만 적어 주세요.')
  return name
}

if (cmd === 'check') {
  const list = states()
  const count = (k) => list.filter((f) => f.state === k).length
  console.log(`수집기 파일: 새로 넣을 것 ${count('add')}개, 이미 넣음 ${count('same')}개, 고친 파일 ${count('edited')}개`)
  for (const f of list.filter((x) => x.state === 'edited')) console.log(`  고친 파일: ${f.path}`)
  console.log(`설정 파일(config.json): ${existsSync(CONFIG) ? '있음' : '없음'}`)
  if (existsSync(CONFIG)) {
    const cfg = JSON.parse(readFileSync(CONFIG, 'utf8'))
    const name = String(cfg.hospital?.name ?? '').trim()
    console.log(`  병원 이름: ${name && !/^우리 병원 이름/.test(name) ? name : '아직 안 적음'}, 처음 모을 날 수: ${cfg.firstRunDays ?? 0}`)
    console.log(`  켜 둔 플랫폼: ${(cfg.sources ?? []).filter((s) => s.enabled).map((s) => s.platform).join(', ') || '없음'}`)
  }
  const missing = ignoreMissing()
  console.log(`.gitignore: ${missing.length ? `더할 줄 ${missing.join(', ')}` : '수집기 설정과 out 폴더가 들어 있음'}`)
  console.log(`playwright-core 설치: ${existsSync(join(DIR, 'node_modules', 'playwright-core')) ? '됨' : '안 됨(review-collector 폴더에서 npm install)'}`)
  console.log(`크롬: ${CHROME_PATHS.some((p) => existsSync(p)) ? '있음' : '못 찾음(크롬을 설치해 주세요)'}`)
  const outDir = join(DIR, 'out')
  if (existsSync(outDir)) {
    // 모은 후기는 열어 보지 않는다. 파일 이름과 줄 수만 센다.
    for (const name of readdirSync(outDir).filter((n) => n.endsWith('.csv'))) {
      const lines = lf(readFileSync(join(outDir, name))).trim().split('\n').length - 1
      console.log(`  모은 파일: ${name} (후기 ${lines}줄)`)
    }
  }
} else if (cmd === 'copy') {
  const list = states()
  const mergeDir = join(project, '.skill-merge', manifest.skill)
  let added = 0
  const edited = []
  for (const f of list) {
    const src = join(PAYLOAD, f.path)
    if (f.state === 'add') {
      mkdirSync(dirname(join(project, f.path)), { recursive: true })
      copyFileSync(src, join(project, f.path))
      added++
    } else if (f.state === 'edited') {
      const to = join(mergeDir, f.path)
      mkdirSync(dirname(to), { recursive: true })
      copyFileSync(src, `${to}.next`)
      edited.push(f.path)
    }
  }
  console.log(`✅ 수집기 파일 ${added}개를 넣었어요(review-collector 폴더).`)
  if (edited.length) {
    console.log(`⚠️ 병원이 고친 파일 ${edited.length}개는 그대로 두었어요. 스킬의 새 파일은 .skill-merge/${manifest.skill}/에 있어요.`)
    for (const e of edited) console.log(`  ${e}`)
  }
  console.log(`다음: review-collector 폴더에서 npm install(playwright-core ${manifest.dependencies['playwright-core']})`)
} else if (cmd === 'config') {
  if (!existsSync(join(DIR, 'config.example.json'))) fail('review-collector/config.example.json이 없어요. 먼저 copy를 실행해 주세요.')
  const at = rest.indexOf('--days')
  // --days 와 그 값만 빼고 나머지를 병원 이름으로 쓴다(--days 가 없으면 모두 이름)
  const name = hospitalName((at >= 0 ? rest.filter((_, i) => i !== at && i !== at + 1) : rest).join(' '))
  let days
  if (at >= 0) {
    days = Number(rest[at + 1])
    if (!Number.isInteger(days) || days < 0 || days > 30) fail('--days는 0에서 30 사이의 정수예요.')
  }
  const made = !existsSync(CONFIG)
  const cfg = JSON.parse(readFileSync(made ? join(DIR, 'config.example.json') : CONFIG, 'utf8'))
  cfg.hospital = { ...(cfg.hospital ?? {}), name }
  if (days !== undefined) cfg.firstRunDays = days
  const port = Number(cfg.browser?.port ?? 9350)
  if (port >= 9330 && port <= 9339) fail('수집용 크롬 포트가 9330~9339예요. 이 번호는 다른 프로그램 몫이라 config.json의 browser.port를 9350으로 바꿔 주세요.')
  writeFileSync(CONFIG, JSON.stringify(cfg, null, 2) + '\n')
  console.log(`✅ ${made ? '설정 파일을 만들었어요' : '설정 파일을 고쳤어요'}: review-collector/config.json`)
  console.log(`  병원 이름: ${name}, 처음 모을 날 수: ${cfg.firstRunDays ?? 0}, 켜 둔 플랫폼: ${(cfg.sources ?? []).filter((s) => s.enabled).map((s) => s.platform).join(', ')}`)
  const missing = ignoreMissing()
  if (missing.length) console.log(`⚠️ .gitignore에 다음 줄이 없어요: ${missing.join(', ')}. gitignore 명령으로 더해 주세요.`)
} else if (cmd === 'gitignore') {
  const p = join(project, '.gitignore')
  const missing = ignoreMissing()
  if (missing.length === 0) {
    console.log('✅ .gitignore에 수집기 설정과 out 폴더가 이미 들어 있어요.')
  } else {
    const now = existsSync(p) ? lf(readFileSync(p)) : ''
    writeFileSync(p, `${now}${now && !now.endsWith('\n') ? '\n' : ''}\n# 후기 수집기: 병원 이름과 모은 후기는 GitHub에 올리지 않는다\n${missing.join('\n')}\n`)
    console.log(`✅ .gitignore에 더했어요: ${missing.join(', ')}`)
  }
} else {
  fail(`모르는 명령: ${cmd}`)
}

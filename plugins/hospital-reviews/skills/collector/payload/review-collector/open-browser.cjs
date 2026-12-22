// 수집용 크롬 띄우기(2026-12-17). 직원이 이 크롬에서 바비톡과 강남언니에 직접 로그인한다.
// 수집기(collect.cjs)는 이 크롬에 포트로 붙어서 병원 이름으로 후기를 찾는다. 비밀번호는 프로그램이 받지 않는다.
// 지키는 것:
//   - 이 PC에서 9330~9339 포트는 다른 프로그램 몫이라 쓰지 않는다. 기본 포트는 9350이다.
//   - 평소 쓰는 크롬과 섞이지 않게 전용 프로필 폴더를 쓴다. OneDrive 밖(사용자 폴더)에 두어 로그인 정보가 동기화되지 않게 한다.
//   - 포트는 이 컴퓨터 안(127.0.0.1)에서만 열린다. 다 쓰면 `node open-browser.cjs --close`로 끈다.
// 실행: node open-browser.cjs        (띄우기)
//       node open-browser.cjs --close (끄기)
'use strict'

const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')

const DEFAULT_PORT = 9350
const DEFAULT_PROFILE = path.join(os.homedir(), '.medipeople-review-chrome')
const CHROME_PATHS = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  path.join(os.homedir(), 'AppData/Local/Google/Chrome/Application/chrome.exe'),
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]

/** 설정에서 포트와 프로필 폴더를 읽는다. 9330~9339는 거절한다. */
function browserSettings(cfg = {}) {
  const port = Number(cfg.port ?? DEFAULT_PORT)
  if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error(`포트 번호를 확인해 주세요: ${cfg.port}`)
  if (port >= 9330 && port <= 9339) throw new Error('9330~9339 포트는 이 PC의 다른 프로그램 몫이에요. 다른 번호를 적어 주세요.')
  const profileDir = cfg.profileDir ? path.resolve(String(cfg.profileDir).replace(/^~(?=$|[\\/])/, os.homedir())) : DEFAULT_PROFILE
  return { port, profileDir }
}

function readCfg(file) {
  if (!fs.existsSync(file)) return {}
  return JSON.parse(fs.readFileSync(file, 'utf8')).browser ?? {}
}

async function alive(port) {
  try {
    const res = await fetch(`http://127.0.0.1:${port}/json/version`, { signal: AbortSignal.timeout(2000) })
    return res.ok
  } catch {
    return false
  }
}

async function main() {
  const argv = process.argv.slice(2)
  const at = argv.indexOf('--config')
  const file = path.resolve(at >= 0 ? argv[at + 1] : path.join(__dirname, 'config.json'))
  const { port, profileDir } = browserSettings(readCfg(file))
  const pidFile = path.join(profileDir, 'collector-chrome.pid')

  if (argv.includes('--close')) {
    if (!fs.existsSync(pidFile)) return console.log('이 도구가 띄운 크롬이 없어요.')
    const pid = Number(fs.readFileSync(pidFile, 'utf8'))
    try {
      process.kill(pid)
      console.log('수집용 크롬을 껐어요.')
    } catch {
      console.log('수집용 크롬이 이미 꺼져 있어요.')
    }
    fs.rmSync(pidFile, { force: true })
    return
  }

  if (await alive(port)) return console.log(`수집용 크롬이 이미 떠 있어요(포트 ${port}). 그 창에서 로그인해 주세요.`)
  const chrome = CHROME_PATHS.find((p) => fs.existsSync(p))
  if (!chrome) throw new Error('크롬을 찾지 못했어요. 크롬을 설치해 주세요.')
  fs.mkdirSync(profileDir, { recursive: true })
  const child = spawn(
    chrome,
    [
      `--remote-debugging-port=${port}`,
      '--remote-debugging-address=127.0.0.1',
      `--user-data-dir=${profileDir}`,
      '--no-first-run',
      '--no-default-browser-check',
      'https://babitalk.com/login',
      'https://www.gangnamunni.com/',
    ],
    { detached: true, stdio: 'ignore' },
  )
  child.unref()
  fs.writeFileSync(pidFile, String(child.pid))
  for (let i = 0; i < 20 && !(await alive(port)); i++) await new Promise((r) => setTimeout(r, 500))
  console.log(`수집용 크롬을 띄웠어요(포트 ${port}). 열린 탭에서 바비톡과 강남언니에 직접 로그인해 주세요.`)
  console.log('로그인은 한 번만 하면 이 전용 크롬에 남아요. 다 쓰면 node open-browser.cjs --close 로 꺼 주세요.')
}

if (require.main === module) {
  main().catch((e) => {
    console.error(`멈췄어요: ${e instanceof Error ? e.message : String(e)}`)
    process.exitCode = 1
  })
}

module.exports = { browserSettings, DEFAULT_PORT }

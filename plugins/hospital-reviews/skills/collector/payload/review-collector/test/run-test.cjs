// 수집기 시험(수업용 사본, CSV 파일만 만든다). 가짜 페이지(test/*.html)만 연다. 인터넷에 접속하지 않는다.
// 실행: npm test  (npm install로 playwright-core를 먼저 설치해요. 크롬이 깔려 있어야 해요.)
'use strict'

const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const { normalizeDate, scrub, ratingOf, robotsBlocks, pickHospital, parseUnniArticle, parseBabitalkList, sinceDate, treatedDate } = require('../collect.cjs')
const { browserSettings } = require('../open-browser.cjs')

let passed = 0
const check = (name, fn) => {
  fn()
  passed += 1
  console.log(`통과: ${name}`)
}

// ---------- 1. 브라우저 없이 보는 규칙 ----------

check('날짜 읽기', () => {
  const today = '2026-12-16'
  assert.deepEqual(normalizeDate('2026.12.14', today), { date: '2026-12-14', time: null })
  assert.deepEqual(normalizeDate('26.12.14', today), { date: '2026-12-14', time: null })
  assert.deepEqual(normalizeDate('12.14.일', today), { date: '2026-12-14', time: null })
  assert.deepEqual(normalizeDate('12월 20일', today), { date: '2025-12-20', time: null })
  assert.deepEqual(normalizeDate('어제 오후 2:30', today), { date: '2026-12-15', time: '14:30' })
  assert.deepEqual(normalizeDate('3일 전', today), { date: '2026-12-13', time: null })
  assert.deepEqual(normalizeDate('5시간 전', today), { date: '2026-12-16', time: null })
  assert.deepEqual(normalizeDate('2099.01.01', today), { date: null, time: null })
  assert.deepEqual(normalizeDate('언젠가', today), { date: null, time: null })
})

check('번호 가리기', () => {
  assert.equal(scrub('문의 010-1234-5678, 02-123-4567'), '문의 [전화번호], [전화번호]')
  assert.equal(scrub('주민 900101-1234567 끝'), '주민 [번호] 끝')
  assert.equal(scrub('메일 a.b@test.co.kr'), '메일 [이메일]')
  assert.equal(scrub('  줄\n바꿈  '), '줄 바꿈')
})

check('별점 읽기', () => {
  assert.equal(ratingOf('★★★★☆'), '4')
  assert.equal(ratingOf('별점 4.5'), '4.5')
  assert.equal(ratingOf('10'), '')
  assert.equal(ratingOf(''), '')
})

check('robots.txt 읽기', () => {
  const txt = 'User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nDisallow: /review\nAllow: /review/public\n'
  assert.equal(robotsBlocks(txt, '/review/123'), true)
  assert.equal(robotsBlocks(txt, '/review/public/1'), false)
  assert.equal(robotsBlocks(txt, '/info'), false)
  assert.equal(robotsBlocks('User-agent: *\nDisallow: /\n', '/anything'), true)
  assert.equal(robotsBlocks('User-agent: *\nDisallow:\n', '/anything'), false)
})

check('10점 만점 별점(강남언니)', () => {
  assert.equal(ratingOf('10', 10), '5')
  assert.equal(ratingOf('7', 10), '3.5')
  assert.equal(ratingOf('1', 10), '1')
  assert.equal(ratingOf('11', 10), '')
})

check('병원 고르기', () => {
  const list = [
    { name: '새봄의원(신사점)', href: 'a' },
    { name: '봄빛의원', href: 'b' },
    { name: '새봄의원 분당', href: 'c' },
  ]
  assert.equal(pickHospital(list, '새봄의원').pick.href, 'a')
  assert.equal(pickHospital(list, '봄빛').pick.href, 'b')
  assert.match(pickHospital(list, '새봄').why, /2곳/)
  assert.match(pickHospital(list, '없는의원').why, /찾지 못했어요/)
  assert.match(pickHospital(list, '').why, /hospital.name/)
})

check('강남언니 후기 한 건 읽기(닉네임과 화면 글자는 버림)', () => {
  const text = '봄\n봄날123\n2026. 12. 17.\n경과 진행 중\n10\n더보기\n상담이 친절했어요.\n전\n후\n#보톡스 #리쥬란\n총 금액\n715,000원\n영수증 인증'
  assert.deepEqual(parseUnniArticle(text, '2026-12-17'), { date: '2026-12-17', time: null, rating: '5', treatment: '보톡스, 리쥬란', content: '상담이 친절했어요.' })
  assert.equal(parseUnniArticle('2026. 12. 3. (수정됨)\n6\n괜찮았어요', '2026-12-17').date, '2026-12-03')
  assert.equal(parseUnniArticle('날짜 없는 글', '2026-12-17'), null)
})

check('바비톡 후기 목록 나누기(닉네임과 회사 정보는 버림)', () => {
  const text = [
    '새봄의원', '인기순', '푸라이패', '2026.12.17', '후', '새봄 울쎄라', '1,628,000원', 'VAT 포함', '얼굴 레이저리프팅', '시술시기 2026년 3월 9일', '꼼꼼했어요', '..더보기',
    '하핫니', '2026.12.16', '사진이 없는 후기예요', '새봄 리쥬란', '660,000원', 'VAT 포함', '스킨부스터', '시술시기 2026년 3월 12일', '비싸요', '..더보기',
    '123명이 상담 신청한 병원이에요!', '주식회사 바비톡',
  ].join('\n')
  const got = parseBabitalkList(text, '2026-12-17')
  assert.deepEqual(got, [
    { date: '2026-12-17', time: null, rating: '', treatment: '얼굴 레이저리프팅', treated: '2026-03-09', content: '꼼꼼했어요' },
    { date: '2026-12-16', time: null, rating: '', treatment: '스킨부스터', treated: '2026-03-12', content: '비싸요' },
  ])
  assert.ok(!JSON.stringify(got).includes('하핫니'))
})

check('읽을 첫날', () => {
  assert.equal(sinceDate({}, '바비톡', '2026-12-17'), '2026-12-17')
  assert.equal(sinceDate({}, '바비톡', '2026-12-17', 3), '2026-12-14')
  assert.equal(sinceDate({ _ok: { 바비톡: '2026-12-10' } }, '바비톡', '2026-12-17', 3), '2026-12-10')
})

check('바비톡 시술시기 읽기(쓴 날보다 뒤이거나 2년보다 앞이면 버림)', () => {
  assert.equal(treatedDate('시술시기 2026년 3월 9일', '2026-12-17'), '2026-03-09')
  assert.equal(treatedDate('시술시기 2026년 12월 18일', '2026-12-17'), '')
  assert.equal(treatedDate('시술시기 2024년 12월 1일', '2026-12-17'), '')
  assert.equal(treatedDate('시술시기', '2026-12-17'), '')
})

check('수집용 크롬 포트', () => {
  assert.equal(browserSettings({}).port, 9350)
  assert.throws(() => browserSettings({ port: 9333 }), /9330~9339/)
  assert.throws(() => browserSettings({ port: 80 }), /포트 번호/)
})

// ---------- 2. 가짜 페이지를 실제 크롬으로 돌기 ----------

const out = path.join(__dirname, 'out')
fs.rmSync(out, { recursive: true, force: true })
fs.mkdirSync(out, { recursive: true })
const config = path.join(out, 'config.json')
fs.writeFileSync(
  config,
  JSON.stringify(
    {
      fixture: true,
      outDir: '.',
      headless: true,
      pauseMs: 2000,
      maxPages: 3,
      maxReviews: 50,
      sources: [
        {
          platform: '강남언니',
          enabled: true,
          url: pathToFileURL(path.join(__dirname, 'fixture.html')).href,
          selectors: { item: 'li.review', content: '.body', date: '.date', rating: '.star', treatment: '.tag', reply: '.reply', link: 'a.link', more: '#more' },
        },
        {
          platform: '바비톡',
          enabled: true,
          url: pathToFileURL(path.join(__dirname, 'captcha.html')).href,
          selectors: { item: '.review', content: '.body', date: '.date' },
        },
      ],
    },
    null,
    2,
  ),
)

const run = () => spawnSync(process.execPath, [path.join(__dirname, '..', 'collect.cjs'), '--config', config], { encoding: 'utf8', env: process.env, timeout: 120_000 })

const first = run()
console.log(first.stdout.trim())
if (first.status !== 0) {
  console.error(first.stderr)
  process.exit(1)
}

const csvFile = fs.readdirSync(out).find((f) => f.startsWith('reviews-') && f.includes('강남언니'))
check('후기 파일을 만듦', () => assert.ok(csvFile, '강남언니 CSV가 없어요'))
const csv = fs.readFileSync(path.join(out, csvFile), 'utf8')
const lines = csv.replace(/^﻿/, '').trim().split(/\r\n/)

check('열 이름', () => assert.equal(lines[0], '플랫폼,작성일,작성 시각,별점,시술,후기 내용,병원 답글,원문 주소'))
check('후기 세 건(뒤 날짜와 빈 본문은 뺌, 더보기 뒤의 후기는 넣음)', () => assert.equal(lines.length - 1, 3))
check('닉네임을 읽지 않음', () => {
  for (const nick of ['봄날123', '가을바람', '겨울밤', '미래인']) assert.ok(!csv.includes(nick), `${nick}이 파일에 있어요`)
})
check('번호를 가림', () => {
  assert.ok(!csv.includes('010-1234-5678'))
  assert.ok(!csv.includes('900101-1234567'))
  assert.ok(csv.includes('[전화번호]') && csv.includes('[번호]'))
})
check('작성 시각, 별점, 시술, 답글, 원문 주소', () => {
  assert.match(lines[1], /^강남언니,\d{4}-\d{2}-\d{2},14:30,5,보톡스,.*,있음,https:\/\/example\.com\/review\/1$/)
  assert.match(lines[2], /,2,레이저 토닝,.*,없음,https:\/\/example\.com\/review\/2$/)
  assert.match(lines[3], /^강남언니,2026-12-10,,3,,.*,없음,https:\/\/example\.com\/review\/3$/)
})
check('캡차가 나오면 멈춤', () => {
  assert.match(first.stdout, /\[바비톡\] 후기 0건 · 멈춘 까닭: 자동 수집을 막는 안내가 나왔어요/)
  assert.ok(!fs.readdirSync(out).some((f) => f.includes('바비톡')))
})

const second = run()
check('하루에 한 번만 돎', () => {
  assert.match(second.stdout, /\[강남언니\] 오늘 이미 돌았어요/)
  assert.match(second.stdout, /\[바비톡\] 오늘 이미 돌았어요/)
})

// ---------- 3. 로그인 모드: 병원 이름으로 찾아 최신 후기만 읽기(가짜 페이지) ----------

const loginOut = path.join(out, 'login')
fs.mkdirSync(loginOut, { recursive: true })
const loginConfig = path.join(loginOut, 'config.json')
const fileUrl = (name) => pathToFileURL(path.join(__dirname, name)).href
fs.writeFileSync(
  loginConfig,
  JSON.stringify(
    {
      fixture: true,
      outDir: '.',
      pauseMs: 2000,
      maxPages: 3,
      maxReviews: 50,
      firstRunDays: 1,
      hospital: { name: '새봄의원' },
      sources: [
        { platform: '강남언니', mode: 'login', enabled: true, searchUrl: `${fileUrl('unni-search.html')}?q={q}` },
        { platform: '바비톡', mode: 'login', enabled: true, searchUrl: `${fileUrl('babi-search.html')}?q={q}` },
      ],
    },
    null,
    2,
  ),
)
const runLogin = () => spawnSync(process.execPath, [path.join(__dirname, '..', 'collect.cjs'), '--config', loginConfig], { encoding: 'utf8', env: process.env, timeout: 180_000 })
const login1 = runLogin()
console.log(login1.stdout.trim())
if (login1.status !== 0) {
  console.error(login1.stderr)
  process.exit(1)
}
const readCsv = (word) => {
  const f = fs.readdirSync(loginOut).find((x) => x.startsWith('reviews-') && x.includes(word))
  return f ? fs.readFileSync(path.join(loginOut, f), 'utf8').replace(/^﻿/, '').trim().split(/\r\n/) : []
}
const unni = readCsv('강남언니')
const babi = readCsv('바비톡')
const kstDay = (n) => new Date(Date.now() + 9 * 3600_000 - n * 86400_000).toISOString().slice(0, 10)
const today = kstDay(0)
const yesterday = kstDay(1)

check('로그인 모드: 병원 이름으로 병원을 찾음', () => {
  assert.match(login1.stdout, /\[강남언니\] 병원을 찾았어요: 새봄의원/)
  assert.match(login1.stdout, /\[바비톡\] 병원을 찾았어요: 새봄의원\(신사점\)/)
})
check('로그인 모드: 강남언니는 최신순으로 바꿔 오늘과 어제 후기만 읽음(40일 전 후기는 뺌)', () => {
  assert.equal(unni[0], '플랫폼,작성일,작성 시각,별점,시술,시술일,후기 내용')
  assert.equal(unni.length - 1, 2)
  assert.equal(unni[1], `강남언니,${today},,5,"보톡스, 리쥬란",,상담이 친절했어요. 실장님 번호 [전화번호]로 연락했어요.`)
  assert.equal(unni[2], `강남언니,${yesterday},,2,레이저토닝,,대기 시간이 너무 길었어요.`)
})
check('로그인 모드: 바비톡은 최신순으로 바꿔 오늘과 어제 후기만 읽고, 시술시기를 시술일 열에 둠', () => {
  assert.equal(babi.length - 1, 2)
  assert.equal(babi[1], `바비톡,${today},,,얼굴 레이저리프팅,${today},원장님이 꼼꼼하셨어요. 문의는 [이메일] 으로 했어요.`)
  assert.equal(babi[2], `바비톡,${yesterday},,,스킨부스터,${kstDay(8)},효과가 아직 잘 모르겠어요. 비싼 편이에요.`)
})
check('로그인 모드: 닉네임과 오래된 후기가 파일에 없음', () => {
  const all = unni.concat(babi).join('\n')
  for (const word of ['봄날123', '가을바람', '겨울밤', '푸라이패', '하핫니', '물안굥', '오래된 후기', '010-1234-5678', 'test.user@example.com']) assert.ok(!all.includes(word), `${word}이 파일에 있어요`)
})
check('로그인 모드: 찾은 병원 주소와 끝까지 돈 날을 저장함', () => {
  const state = JSON.parse(fs.readFileSync(path.join(loginOut, '.last-run.json'), 'utf8'))
  assert.equal(state._ok['강남언니'], today)
  assert.equal(state._ok['바비톡'], today)
  assert.match(state._hospital['강남언니'].url, /hospitals-unni\.html$/)
  assert.match(state._hospital['바비톡'].url, /hospitals-babi\.html$/)
  assert.equal(state._hospital['바비톡'].name, '새봄의원')
})
const login2 = runLogin()
check('로그인 모드: 하루에 한 번만 돎', () => {
  assert.match(login2.stdout, /\[강남언니\] 오늘 이미 돌았어요/)
  assert.match(login2.stdout, /\[바비톡\] 오늘 이미 돌았어요/)
})

// ---------- 4. 병원을 고르지 못하면 그날을 기록하지 않음(설정을 고쳐 다시 돌림) ----------

const retryOut = path.join(out, 'retry')
fs.mkdirSync(retryOut, { recursive: true })
const retryConfig = path.join(retryOut, 'config.json')
const writeRetry = (name) =>
  fs.writeFileSync(
    retryConfig,
    JSON.stringify({ fixture: true, outDir: '.', pauseMs: 2000, maxPages: 3, maxReviews: 50, firstRunDays: 1, hospital: { name }, sources: [{ platform: '바비톡', mode: 'login', enabled: true, searchUrl: `${fileUrl('babi-search.html')}?q={q}` }] }, null, 2),
  )
const runRetry = () => spawnSync(process.execPath, [path.join(__dirname, '..', 'collect.cjs'), '--config', retryConfig], { encoding: 'utf8', env: process.env, timeout: 180_000 })
writeRetry('봄')
const retry1 = runRetry()
console.log(retry1.stdout.trim())
check('이름이 맞는 병원이 둘이면 멈추고, 그날을 기록하지 않음', () => {
  assert.match(retry1.stdout, /\[바비톡\] 후기 0건.*멈춘 까닭: 이름이 맞는 병원이 2곳이에요/)
  assert.match(retry1.stdout, /오늘 다시 돌릴 수 있어요/)
  const state = JSON.parse(fs.readFileSync(path.join(retryOut, '.last-run.json'), 'utf8'))
  assert.equal(state['바비톡'], undefined)
})
writeRetry('새봄의원')
const retry2 = runRetry()
check('병원 이름을 고치면 그날 다시 돌아 후기를 모음', () => {
  assert.doesNotMatch(retry2.stdout, /오늘 이미 돌았어요/)
  assert.match(retry2.stdout, /\[바비톡\] 후기 2건/)
})

// ---------- 5. 후기가 많은 병원: 목록 끝까지 내려 다음 묶음을 읽음 ----------

const longOut = path.join(out, 'long')
fs.mkdirSync(longOut, { recursive: true })
const longConfig = path.join(longOut, 'config.json')
const runLong = (more) => {
  fs.rmSync(path.join(longOut, '.last-run.json'), { force: true })
  fs.writeFileSync(longConfig, JSON.stringify({ fixture: true, outDir: '.', pauseMs: 2000, maxPages: 5, maxReviews: 100, firstRunDays: 10, hospital: { name: '새봄의원' }, sources: [{ platform: '강남언니', mode: 'login', enabled: true, hospitalUrl: fileUrl('hospitals-unni-long.html') }], ...more }, null, 2))
  const run = spawnSync(process.execPath, [path.join(__dirname, '..', 'collect.cjs'), '--config', longConfig], { encoding: 'utf8', env: process.env, timeout: 180_000 })
  return { text: run.stdout, state: JSON.parse(fs.readFileSync(path.join(longOut, '.last-run.json'), 'utf8')) }
}
const long1 = runLong({})
check('후기가 많은 병원: 하루 3건씩 11일 치 33건을 모두 읽음', () => {
  assert.match(long1.text, /\[강남언니\] 후기 33건/)
  assert.equal(long1.state._ok['강남언니'], today)
})
const long2 = runLong({ firstRunDays: 30 })
check('목록이 먼저 끝나면 어디서 끝났는지 알림', () => {
  assert.match(long2.text, /\[강남언니\] 후기 45건/)
  assert.ok(long2.text.includes(`화면의 목록이 ${kstDay(14)} 후기에서 끝났어요`))
})
const long3 = runLong({ maxReviews: 20 })
check('다 읽지 못하면 알리고, 끝까지 돈 날로 적지 않음', () => {
  assert.match(long3.text, /\[강남언니\] 후기 20건/)
  assert.match(long3.text, /후기까지만 읽었어요/)
  assert.equal(long3.state._ok, undefined)
})

console.log(`\n모두 ${passed}개 통과했어요.`)

// 고객 후기 수집 도구(2026-12-16). 직원 노트북에서 손으로 실행한다. 병원 프로그램(서버)은 후기 플랫폼에 접속하지 않는다.
// 하는 일: config.json에 적은 우리 병원 후기 페이지만 연다 → 후기의 작성일, 별점, 시술, 본문, 병원 답글 여부만 읽는다
//         → 본문의 번호를 가린다 → CSV 파일로 저장한다. 사람은 이 파일을 '마케팅 > 고객 후기 > 후기 넣기'로 올린다.
// 지키는 것:
//   - 설정 파일에 적은 주소만 연다. 주소마다 robots.txt를 먼저 읽고, 막아 둔 주소면 열지 않는다.
//   - 플랫폼마다 하루에 한 번만 돈다. 페이지를 넘길 때마다 몇 초씩 쉰다.
//   - 로그인 화면, 자동 입력 방지(캡차), 접속 차단이 나오면 그 플랫폼은 거기서 멈춘다. 우회하지 않는다.
//   - 후기를 쓴 사람의 닉네임, 프로필, 사진은 읽지 않는다. 본문의 전화번호와 주민등록번호, 이메일은 가린다.
//   - 브라우저는 이 도구가 띄우고 끝나면 끈다. 원격 디버깅 포트를 쓰지 않는다(파이프로 연결한다).
// 로그인 모드(2026-12-17 사용자 결정, 강남언니·바비톡):
//   - 직원이 open-browser.cjs로 띄운 수집용 크롬(포트 9350)에서 자기 계정으로 직접 로그인한다. 이 도구는 비밀번호를 받지 않는다.
//   - 이 도구는 그 크롬에 탭 하나를 열어 병원 이름으로 병원을 찾고, 최신순 후기에서 지난번에 돈 날 이후의 후기만 읽고 탭을 닫는다.
//   - 강남언니의 robots.txt는 모든 프로그램을 막아 두었다. 사용자가 하루 한 번, 우리 병원 후기만 보는 조건으로 확인을 건너뛰기로 했다(설정의 robotsCheck: false).
// 수업용 사본(후기관리 스킬 /hospital-reviews:collector): CSV 파일만 만든다. 완성본의 앱 연결 모드(병원 앱에 바로 올리기)는 뺐다.
//   - 모은 후기는 out 폴더의 reviews-날짜-플랫폼.csv에 둔다. 사람이 '마케팅 > 고객 후기 > 후기 넣기 > 파일 올리기'로 넣는다.
//   - 병원을 고르지 못했거나(이름이 맞는 병원이 여럿, 하나도 없음) 로그인이 풀려 멈추면 그날을 기록하지 않는다. 설정을 고치고 그날 다시 돌린다.
// 실행: npm install 한 번 → node collect.cjs  (설정 파일을 바꿀 때: node collect.cjs --config 다른설정.json)
'use strict'

const fs = require('node:fs')
const path = require('node:path')

const HEADERS = ['플랫폼', '작성일', '작성 시각', '별점', '시술', '후기 내용', '병원 답글', '원문 주소']
/** 로그인 모드의 CSV: 바비톡 후기의 시술시기를 '시술일' 열에 둔다. 병원 앱의 '후기 넣기'가 이 열을 읽는다. */
const LOGIN_HEADERS = ['플랫폼', '작성일', '작성 시각', '별점', '시술', '시술일', '후기 내용']
const PLATFORMS = ['네이버 플레이스', '카카오맵', '구글 지도', '강남언니', '바비톡', '여신티켓', '기타']
const UA = 'MedipeopleReviewCollector/1.0'

// ---------- 날짜와 글 다듬기(브라우저 없이 시험할 수 있게 밖으로 꺼낸다) ----------

const pad = (n) => String(n).padStart(2, '0')
const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/** 한국 시간의 오늘(YYYY-MM-DD) */
function todayKst(now = Date.now()) {
  return new Date(now + 9 * 3600_000).toISOString().slice(0, 10)
}

function shift(today, days) {
  const d = new Date(`${today}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/**
 * 플랫폼에 보이는 날짜를 YYYY-MM-DD와 HH:MM으로 바꾼다.
 * 읽는 꼴: 2026.12.14, 2026-12-14, 26.12.14, 12.14.(일), 12월 14일, 어제, 3일 전, 5시간 전, 10분 전, 오후 2:30.
 * 연도가 없는 날짜가 오늘보다 뒤면 지난해로 본다. 읽지 못하면 날짜를 비운다.
 */
function normalizeDate(raw, today) {
  const t = String(raw ?? '').trim()
  let date = null
  let time = null
  let m
  if ((m = /(\d{4})[.\-/년]\s*(\d{1,2})[.\-/월]\s*(\d{1,2})/.exec(t))) date = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  else if ((m = /(?<!\d)(\d{2})\.(\d{1,2})\.(\d{1,2})(?!\d)/.exec(t))) date = `20${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  else if ((m = /(?<!\d)(\d{1,2})[.월]\s*(\d{1,2})(?:[.일]|(?!\d))/.exec(t))) {
    const year = Number(today.slice(0, 4))
    date = `${year}-${pad(+m[1])}-${pad(+m[2])}`
    if (date > today) date = `${year - 1}-${pad(+m[1])}-${pad(+m[2])}`
  } else if (/어제/.test(t)) date = shift(today, -1)
  else if ((m = /(\d+)\s*일\s*전/.exec(t))) date = shift(today, -Number(m[1]))
  else if (/(\d+)\s*(시간|분|초)\s*전|방금|오늘/.test(t)) date = today
  if ((m = /(오전|오후)?\s*(\d{1,2}):(\d{2})/.exec(t))) {
    let h = Number(m[2])
    if (m[1] === '오후' && h < 12) h += 12
    if (m[1] === '오전' && h === 12) h = 0
    if (h < 24 && Number(m[3]) < 60) time = `${pad(h)}:${m[3]}`
  }
  return { date: date && date <= today ? date : null, time }
}

/** 본문의 주민등록번호, 카드번호, 전화번호, 이메일을 가린다(병원 프로그램이 한 번 더 가린다). */
function scrub(text) {
  return String(text ?? '')
    .replace(/(?<!\d)\d{6}\s?-?\s?[1-8]\d{6}(?!\d)/g, '[번호]')
    .replace(/(?<!\d)\d{4}[- ]\d{4}[- ]\d{4}[- ]\d{4}(?!\d)/g, '[카드번호]')
    .replace(/(?:(?<!\d)01[016789]|\+82[-. ]?1[016789])[-. ]?\d{3,4}[-. ]?\d{4}(?!\d)/g, '[전화번호]')
    .replace(/(?<!\d)0(?:2|[3-6][1-5]|70)[-. )] ?\d{3,4}[-. ]\d{4}(?!\d)/g, '[전화번호]')
    .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[이메일]')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * 별점 글자('5', '4.5', '★★★★☆', '별점 4점')를 5점 만점 숫자로. 읽지 못하면 빈 칸.
 * scale이 10이면(강남언니) 10점 만점을 5점 만점으로 바꾼다: 10 → 5, 7 → 3.5, 1 → 1.
 */
function ratingOf(raw, scale = 5) {
  const t = String(raw ?? '').trim()
  const stars = (t.match(/★/g) ?? []).length
  if (stars) return String(Math.min(5, stars))
  const m = /(\d+(?:\.\d+)?)/.exec(t)
  if (!m) return ''
  const n = Number(m[1])
  if (scale === 10) return n >= 1 && n <= 10 ? String(Math.max(1, Math.round(n * 5) / 10)) : ''
  return n >= 1 && n <= 5 ? m[1] : ''
}

const csvCell = (v) => {
  const s = String(v ?? '')
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
const toCsv = (rows, headers = HEADERS) => '﻿' + [headers, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'

// ---------- robots.txt ----------

/** robots.txt에서 모든 로봇(*)과 이 도구에 해당하는 Disallow를 읽어 그 주소가 막혔는지 본다. Allow가 더 길게 맞으면 연다. */
function robotsBlocks(text, pathname) {
  let applies = false
  let grouped = false
  const rules = []
  for (const raw of String(text ?? '').split(/\r?\n/)) {
    const line = raw.replace(/#.*/, '').trim()
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line)
    if (!m) continue
    const key = m[1].toLowerCase()
    const val = m[2].trim()
    if (key === 'user-agent') {
      if (grouped) {
        applies = false
        grouped = false
      }
      if (val === '*' || UA.toLowerCase().startsWith(val.toLowerCase())) applies = true
    } else if (key === 'allow' || key === 'disallow') {
      grouped = true
      if (applies && val) rules.push({ allow: key === 'allow', path: val })
    }
  }
  const match = (rule) => {
    const re = new RegExp('^' + rule.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\\\$$/, '$'))
    return re.test(pathname)
  }
  let best = null
  for (const r of rules) if (match(r.path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r
  return best !== null && !best.allow
}

async function robotsAllowed(url) {
  const u = new URL(url)
  try {
    const res = await fetch(`${u.origin}/robots.txt`, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(10_000) })
    if (res.status >= 400 && res.status < 500) return { ok: true, why: 'robots.txt가 없어요' }
    if (!res.ok) return { ok: false, why: `robots.txt를 읽지 못했어요(${res.status})` }
    const blocked = robotsBlocks(await res.text(), u.pathname + u.search)
    return blocked ? { ok: false, why: 'robots.txt가 이 주소의 자동 수집을 막아 두었어요' } : { ok: true, why: 'robots.txt가 막지 않아요' }
  } catch {
    return { ok: false, why: 'robots.txt를 읽지 못했어요' }
  }
}

// ---------- 막힘 알아보기 ----------

const STOP_WORDS = /자동입력\s?방지|자동\s?입력\s?방지|보안\s?문자|captcha|로봇이\s?아닙니다|비정상적인\s?접근|접근이\s?제한|요청이\s?너무\s?많|too many requests|access denied/i

async function stopReason(page, response) {
  const status = response ? response.status() : 0
  if (status === 401 || status === 403) return `접속이 막혔어요(${status})`
  if (status === 429) return '요청이 너무 많다고 해요(429)'
  if (/login|signin|nidlogin|accounts\.google/i.test(page.url())) return '로그인 화면이 나왔어요'
  const hasCaptcha = await page.locator('iframe[src*="captcha" i], iframe[src*="recaptcha" i], [id*="captcha" i], [class*="captcha" i]').count()
  if (hasCaptcha > 0) return '자동 입력 방지(캡차)가 나왔어요'
  const body = (await page.locator('body').innerText().catch(() => '')).slice(0, 5000)
  if (STOP_WORDS.test(body)) return '자동 수집을 막는 안내가 나왔어요'
  return null
}

// ---------- 한 플랫폼 돌기 ----------

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function textOf(item, selector) {
  if (!selector) return ''
  const el = item.locator(selector).first()
  return (await el.count()) ? (await el.innerText().catch(() => '')).trim() : ''
}

async function collectOne(browser, source, opts) {
  const context = await browser.newContext({ locale: 'ko-KR' })
  const page = await context.newPage()
  const s = source.selectors ?? {}
  const rows = []
  try {
    const response = await page.goto(source.url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await sleep(opts.pauseMs)
    let stop = await stopReason(page, response)
    if (stop) return { rows, stop }
    if (!s.item || !s.content || !s.date) return { rows, stop: '설정의 선택자(item, content, date)가 비어 있어요' }

    const seen = new Set()
    for (let round = 0; round <= opts.maxPages; round++) {
      const items = page.locator(s.item)
      const count = await items.count()
      for (let i = 0; i < count && rows.length < opts.maxReviews; i++) {
        const item = items.nth(i)
        const content = scrub(await textOf(item, s.content))
        const when = normalizeDate(await textOf(item, s.date), opts.today)
        if (!content || !when.date) continue
        let link = ''
        if (s.link) {
          const href = await item.locator(s.link).first().getAttribute('href').catch(() => null)
          if (href) {
            const abs = new URL(href, page.url()).href
            if (/^https:\/\//.test(abs)) link = abs
          }
        }
        const key = link || `${when.date}/${content}`
        if (seen.has(key)) continue
        seen.add(key)
        const replyText = s.reply ? await textOf(item, s.reply) : ''
        rows.push([source.platform, when.date, when.time ?? '', ratingOf(await textOf(item, s.rating)), scrub(await textOf(item, s.treatment)).slice(0, 40), content, replyText ? '있음' : '없음', link])
      }
      if (rows.length >= opts.maxReviews || !s.more) break
      const more = page.locator(s.more).first()
      if (!(await more.count()) || !(await more.isVisible().catch(() => false))) break
      await more.click()
      await sleep(opts.pauseMs + Math.floor(Math.random() * 1500))
      stop = await stopReason(page, null)
      if (stop) return { rows, stop }
    }
    return { rows, stop: null }
  } finally {
    await context.close()
  }
}

// ---------- 로그인 모드: 병원 이름으로 찾아 최신 후기만 읽기 ----------

const lines = (text) =>
  String(text ?? '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)

/** 병원 이름을 비교할 꼴로: 띄어쓰기와 괄호 안(지점 이름)을 뺀다. */
const hospitalKey = (s) => String(s ?? '').replace(/\([^)]*\)/g, '').replace(/\s+/g, '').toLowerCase()

/**
 * 검색 결과의 병원 가운데 하나를 고른다. 이름이 똑같은 곳이 하나면 그곳, 아니면 이름을 품은 곳이 하나면 그곳.
 * 둘 이상이거나 없으면 고르지 않는다(설정에 병원 주소를 적게 한다).
 */
function pickHospital(candidates, name) {
  const key = hospitalKey(name)
  if (!key) return { pick: null, why: '설정에 병원 이름(hospital.name)이 없어요' }
  const exact = candidates.filter((c) => hospitalKey(c.name) === key)
  if (exact.length === 1) return { pick: exact[0], why: null }
  const part = exact.length ? exact : candidates.filter((c) => hospitalKey(c.name).includes(key))
  if (part.length === 1) return { pick: part[0], why: null }
  if (part.length === 0) return { pick: null, why: `'${name}'과 이름이 맞는 병원을 찾지 못했어요. 이름을 확인하거나 설정의 hospitalUrl에 우리 병원 주소를 적어 주세요` }
  return { pick: null, why: `이름이 맞는 병원이 ${part.length}곳이에요(${part.slice(0, 5).map((c) => c.name).join(', ')}). 설정의 hospitalUrl에 우리 병원 주소를 적어 주세요` }
}

const UNNI_DATE = /^(\d{4})\.\s*(\d{1,2})\.\s*(\d{1,2})\.?(?:\s*\(수정됨\))?$/
const BABI_DATE = /^\d{4}\.\d{2}\.\d{2}$/
const SKIP_COMMON = /^(더보기|\.\.더보기|원문보기|전|후|영수증 인증|총|총 금액|VAT 포함|사진이 없는 후기예요|\d+일 차|[\d,]+원|총 [\d,]+원)$/

/**
 * 강남언니 후기 한 건(article의 글)을 읽는다. 날짜 앞의 닉네임 줄은 버린다.
 * 꼴: 닉네임 / 2026. 12. 17. / (경과 진행 중) / 10 / 더보기 / 본문… / #시술 / 총 금액 / 715,000원 / 영수증 인증
 */
function parseUnniArticle(text, today) {
  const ls = lines(text)
  const at = ls.findIndex((l) => UNNI_DATE.test(l))
  if (at < 0) return null
  const when = normalizeDate(ls[at], today)
  let rating = ''
  const tags = []
  const body = []
  for (const l of ls.slice(at + 1)) {
    if (/^경과/.test(l)) continue
    if (!rating && !body.length && /^\d{1,2}(\.\d)?$/.test(l)) {
      rating = ratingOf(l, 10)
      continue
    }
    if (l.startsWith('#')) {
      tags.push(...l.split(/\s+/).map((t) => t.replace(/^#/, '')).filter(Boolean))
      continue
    }
    if (SKIP_COMMON.test(l)) continue
    body.push(l)
  }
  return { date: when.date, time: when.time, rating, treatment: tags.join(', '), content: body.join(' ') }
}

/**
 * 바비톡 병원 후기 목록의 글 전체를 후기 여러 건으로 나눈다. 날짜 줄마다 한 건이 시작한다.
 * 날짜 바로 앞 줄은 닉네임이라 버리고, 목록 아래의 병원 안내와 회사 정보는 자른다.
 * 꼴: 닉네임 / 2026.03.30 / 후 / 이벤트 이름 / 1,628,000원 / VAT 포함 / 얼굴 레이저리프팅 / 시술시기 2026년 3월 9일 / 본문 / ..더보기
 */
function parseBabitalkList(text, today) {
  let ls = lines(text)
  const end = ls.findIndex((l) => /명이 상담 신청한 병원이에요|^병원 상담신청$|^주식회사 바비톡$/.test(l))
  if (end >= 0) ls = ls.slice(0, end)
  const starts = ls.map((l, i) => (BABI_DATE.test(l) ? i : -1)).filter((i) => i >= 0)
  const out = []
  starts.forEach((s, k) => {
    const next = starts[k + 1]
    const block = ls.slice(s + 1, next === undefined ? ls.length : next - 1)
    const when = normalizeDate(ls[s], today)
    const at = block.findIndex((l) => /^시술시기/.test(l))
    const treatment = at > 0 && !SKIP_COMMON.test(block[at - 1]) ? block[at - 1] : ''
    const treated = at >= 0 ? treatedDate(block[at], when.date) : ''
    const body = (at >= 0 ? block.slice(at + 1) : block).filter((l) => !SKIP_COMMON.test(l))
    out.push({ date: when.date, time: when.time, rating: '', treatment, treated, content: body.join(' ') })
  })
  return out
}

/** '시술시기 2026년 3월 9일' → 2026-03-09. 후기를 쓴 날보다 뒤이거나 2년보다 앞이면 버린다(앱이 받지 않는다). */
function treatedDate(line, written) {
  const m = /(\d{4})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(String(line ?? ''))
  if (!m || !written) return ''
  const d = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`
  return d <= written && d >= shift(written, -730) ? d : ''
}

/** 이번에 읽을 첫날: 지난번에 끝까지 돈 날(그날 늦게 올라온 후기도 받게 그날부터). 처음이면 오늘에서 firstRunDays일 앞. */
function sinceDate(state, platform, today, firstRunDays = 0) {
  const ok = state?._ok?.[platform]
  if (ok && ok <= today) return ok
  return shift(today, -Math.min(30, Math.max(0, Number(firstRunDays) || 0)))
}

const RECIPES = {
  강남언니: {
    origin: 'https://unni.app',
    searchUrl: (q) => `https://unni.app/hospitals?q=${encodeURIComponent(q)}`,
    hospitalLinks: 'a[href^="/hospitals/"]',
    reviewUrl: (u) => `${u.split('?')[0]}?tab=hospital-review-tab`,
    ready: 'ul > li article',
    async sortNewest(page) {
      const sel = page.locator('select:has(option[value="postedAt"])').first()
      if (!(await sel.count())) return false
      await sel.selectOption('postedAt')
      return true
    },
    async read(page, today) {
      const arts = page.locator('ul > li article')
      const n = await arts.count()
      const out = []
      for (let i = 0; i < n; i++) {
        const r = parseUnniArticle(await arts.nth(i).innerText().catch(() => ''), today)
        if (r) out.push(r)
      }
      return out
    },
  },
  바비톡: {
    origin: 'https://babitalk.com',
    searchUrl: (q) => `https://babitalk.com/search?keyword=${encodeURIComponent(q)}&tab=hospitals`,
    hospitalLinks: 'a[href^="/hospitals/"]',
    reviewUrl: (u) => `${u.split('?')[0]}?tab=review`,
    ready: 'text=/^\\d{4}\\.\\d{2}\\.\\d{2}$/',
    async sortNewest(page) {
      const now = page.getByText('인기순', { exact: true }).first()
      if (!(await now.count())) return false
      await now.click()
      await sleep(1500)
      const newest = page.getByText('최신순', { exact: true }).last()
      if (!(await newest.count())) return false
      await newest.click()
      return true
    },
    async read(page, today) {
      return parseBabitalkList(await page.locator('body').innerText().catch(() => ''), today)
    },
  },
}

const LOGIN_WORDS = /로그인하면 시술 받은 유저들의|로그인하고 자세히 보기|로그인 및 회원가입 하기/
// 2026-12-17 바비톡: 짧은 시간에 여러 번 열었더니 로그인한 채로도 병원 후기에 '등록된 정보가 없어요'만 나왔다.
const EMPTY_WORDS = /등록된 정보가 없어요|결과가 없습니다/

/** 로그인 모드로 한 플랫폼을 돈다. page는 수집용 크롬(로그인한 상태)의 새 탭이다. */
async function collectLogin(page, source, opts) {
  const recipe = RECIPES[source.platform]
  const items = []
  const fixture = /^file:\/\//.test(String(source.searchUrl ?? source.hospitalUrl ?? ''))
  // 병원 주소: 설정에 적은 주소 → 지난번에 찾아 둔 주소(병원 이름이 같을 때만) → 이번에 이름으로 검색.
  const saved = opts.savedHospital && opts.savedHospital.name === opts.hospitalName ? opts.savedHospital.url : ''
  let hospitalUrl = String(source.hospitalUrl ?? '').trim() || saved
  let found = null

  // 1. 병원 찾기: 설정에 주소가 있으면 그 주소, 없으면 병원 이름으로 검색한다.
  if (!hospitalUrl) {
    const url = source.searchUrl ? String(source.searchUrl).replace('{q}', encodeURIComponent(opts.hospitalName)) : recipe.searchUrl(opts.hospitalName)
    const response = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    await sleep(opts.pauseMs)
    const stop = await stopReason(page, response)
    if (stop) return { items, stop, found }
    const links = fixture ? 'a[href*="hospitals"]' : recipe.hospitalLinks
    // 검색 결과는 늦게 뜨기도 해서 병원 링크가 나타날 때까지 조금 더 기다린다.
    await page.waitForSelector(links, { timeout: 15_000 }).catch(() => null)
    const candidates = await page.$$eval(links, (els) =>
      els.map((e) => ({ href: e.href, name: (e.innerText || '').split('\n').map((x) => x.trim()).filter(Boolean)[0] || '' })),
    )
    const seen = new Set()
    const uniq = candidates.filter((c) => c.name && !seen.has(c.href.split('?')[0]) && seen.add(c.href.split('?')[0]))
    const { pick, why } = pickHospital(uniq, opts.hospitalName)
    // 병원을 고르지 못했으면 설정(병원 이름, hospitalUrl)을 고친 뒤 그날 다시 돌 수 있게 한다.
    if (!pick) return { items, stop: why, found, retry: true }
    hospitalUrl = pick.href.split('?')[0]
    found = { name: opts.hospitalName, url: hospitalUrl }
    console.log(`[${source.platform}] 병원을 찾았어요: ${pick.name}. 주소를 저장해 두고 다음부터는 검색하지 않아요.`)
  }
  if (!fixture && !hospitalUrl.startsWith(recipe.origin + '/')) return { items, stop: `병원 주소는 ${recipe.origin}/로 시작해야 해요`, retry: true }

  // 2. 후기 목록을 최신순으로 연다.
  const response = await page.goto(recipe.reviewUrl(hospitalUrl), { waitUntil: 'domcontentloaded', timeout: 30_000 })
  await sleep(opts.pauseMs)
  let stop = await stopReason(page, response)
  if (stop) return { items, stop, found }
  await page.waitForSelector(recipe.ready, { timeout: 15_000 }).catch(() => null)
  if (await recipe.sortNewest(page).catch(() => false)) {
    await sleep(opts.pauseMs)
    await page.waitForSelector(recipe.ready, { timeout: 15_000 }).catch(() => null)
  }

  // 3. 지난번에 돈 날 이후의 후기만 읽는다. 그보다 오래된 후기가 보이면 멈춘다.
  const seen = new Set()
  let reachedOld = false
  let part = false
  // 목록에 새 후기가 붙었는지는 건수와 마지막 후기로 본다.
  const mark = (list) => `${list.length}/${list.at(-1)?.date}/${String(list.at(-1)?.content).slice(0, 40)}`
  for (let round = 0; ; round++) {
    const got = await recipe.read(page, opts.today)
    if (got.length === 0) {
      const body = await page.locator('body').innerText().catch(() => '')
      const why = LOGIN_WORDS.test(body)
        ? '로그인이 풀려 있어요. 수집용 크롬에서 다시 로그인해 주세요'
        : EMPTY_WORDS.test(body)
          ? '후기가 하나도 없다고 나와요. 아직 후기가 없거나, 짧은 시간에 여러 번 열어서 플랫폼이 잠시 막았을 수 있어요. 내일 다시 해 주세요'
          : '후기 목록을 찾지 못했어요. 화면이 바뀌었을 수 있어요'
      return { items, stop: why, found }
    }
    for (const r of got) {
      if (!r.date) continue
      if (r.date < opts.since) {
        reachedOld = true
        continue
      }
      const content = scrub(r.content)
      if (!content) continue
      const key = `${r.date}/${content}`
      if (seen.has(key) || items.length >= opts.maxReviews) continue
      seen.add(key)
      items.push({ date: r.date, time: r.time ?? '', rating: r.rating, treatment: scrub(r.treatment).slice(0, 40), treated: r.treated ?? '', content })
    }
    if (reachedOld) break
    if (items.length >= opts.maxReviews || round >= opts.maxPages) {
      part = true
      break
    }
    // 목록 끝까지 내리고 새 후기가 붙기를 기다린다. 두 번 내려도 붙지 않으면 목록이 끝난 것으로 본다.
    let grew = false
    for (let tries = 0; tries < 2 && !grew; tries++) {
      await page.locator(recipe.ready).last().scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => null)
      await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight))
      await page.mouse.wheel(0, 2000)
      await sleep(opts.pauseMs + Math.floor(Math.random() * 1500))
      stop = await stopReason(page, null)
      if (stop) return { items, stop, found }
      grew = mark(await recipe.read(page, opts.today)) !== mark(got)
    }
    if (!grew) break
  }
  return { items, stop: null, found, reachedOld, part }
}

// ---------- 실행 ----------

function readConfig(file) {
  if (!fs.existsSync(file)) throw new Error(`설정 파일이 없어요: ${file}. config.example.json을 복사해 config.json을 만들어 주세요.`)
  const cfg = JSON.parse(fs.readFileSync(file, 'utf8'))
  const sources = (cfg.sources ?? []).filter((x) => x.enabled)
  for (const x of sources) {
    if (!PLATFORMS.includes(x.platform)) throw new Error(`플랫폼 이름을 확인해 주세요: ${x.platform}`)
    if (x.mode === 'login') {
      if (!RECIPES[x.platform]) throw new Error(`로그인 모드는 강남언니와 바비톡만 돼요: ${x.platform}`)
      if (!String(cfg.hospital?.name ?? '').trim() && !x.hospitalUrl) throw new Error('설정의 hospital.name에 우리 병원 이름을 적어 주세요')
      for (const u of [x.hospitalUrl, x.searchUrl].filter(Boolean)) {
        const ok = /^https:\/\//.test(String(u)) || (cfg.fixture === true && /^file:\/\//.test(String(u)))
        if (!ok) throw new Error(`주소는 https://로 시작해야 해요: ${x.platform}`)
      }
      continue
    }
    const allowFile = cfg.fixture === true && /^file:\/\//.test(x.url)
    if (!allowFile && !/^https:\/\//.test(String(x.url))) throw new Error(`주소는 https://로 시작해야 해요: ${x.platform}`)
  }
  return { cfg, sources }
}

/** 로그인 모드에서 쓸 브라우저: 수집용 크롬(포트)에 붙는다. 시험(fixture)에서는 숨은 크롬을 새로 띄운다. */
async function openLoginBrowser(cfg) {
  const { chromium } = require('playwright-core')
  if (cfg.fixture === true) {
    const browser = await chromium.launch({ channel: cfg.channel ?? 'chrome', headless: true })
    const ctx = await browser.newContext({ locale: 'ko-KR' })
    return { newPage: () => ctx.newPage(), done: () => browser.close() }
  }
  const { browserSettings } = require('./open-browser.cjs')
  const { port } = browserSettings(cfg.browser ?? {})
  let browser
  try {
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`, { timeout: 10_000 })
  } catch {
    throw new Error(`수집용 크롬(포트 ${port})이 없어요. 먼저 node open-browser.cjs로 띄우고 강남언니와 바비톡에 로그인해 주세요.`)
  }
  const ctx = browser.contexts()[0]
  // 수집용 크롬은 직원이 띄운 것이라 끄지 않는다. 이 도구가 연 탭만 닫고 연결을 끊는다.
  return {
    newPage: async () => {
      const page = await ctx.newPage()
      await page.setViewportSize({ width: 420, height: 900 })
      return page
    },
    done: async () => {},
  }
}

async function main() {
  const argv = process.argv.slice(2)
  const at = argv.indexOf('--config')
  const file = path.resolve(at >= 0 ? argv[at + 1] : path.join(__dirname, 'config.json'))
  const { cfg, sources } = readConfig(file)
  if (sources.length === 0) {
    console.log('켜 둔 플랫폼이 없어요. config.json에서 enabled를 true로 바꿔 주세요.')
    return
  }
  const outDir = path.resolve(path.dirname(file), cfg.outDir ?? 'out')
  fs.mkdirSync(outDir, { recursive: true })
  const statePath = path.join(outDir, '.last-run.json')
  const state = fs.existsSync(statePath) ? JSON.parse(fs.readFileSync(statePath, 'utf8')) : {}
  const today = todayKst()
  const opts = {
    today,
    pauseMs: Math.max(2000, Number(cfg.pauseMs) || 3000),
    maxPages: Math.min(20, Math.max(0, Number(cfg.maxPages) || 5)),
    maxReviews: Math.min(300, Math.max(1, Number(cfg.maxReviews) || 100)),
    hospitalName: String(cfg.hospital?.name ?? '').trim(),
  }
  const save = () => fs.writeFileSync(statePath, JSON.stringify(state, null, 2))


  // 브라우저를 띄우기 전에 할 일을 고른다: 오늘 이미 돈 플랫폼과 robots.txt가 막은 주소는 뺀다.
  const todo = []
  for (const src of sources) {
    if (state[src.platform] === today) {
      console.log(`[${src.platform}] 오늘 이미 돌았어요. 내일 다시 해 주세요.`)
      continue
    }
    const target = src.mode === 'login' ? src.hospitalUrl || src.searchUrl || RECIPES[src.platform].searchUrl(opts.hospitalName || '병원') : src.url
    if (src.robotsCheck === false) {
      console.log(`[${src.platform}] robots.txt 확인을 건너뛰어요(설정의 robotsCheck: false). 하루 한 번, 우리 병원 후기만 봐요.`)
    } else if (/^https:\/\//.test(target)) {
      const robots = await robotsAllowed(target)
      if (!robots.ok) {
        console.log(`[${src.platform}] 열지 않아요: ${robots.why}.`)
        continue
      }
    }
    todo.push(src)
  }
  if (todo.length === 0) return

  const report = (src, rows, stop, extra = '', headers = HEADERS) => {
    const name = `reviews-${today}-${src.platform.replace(/\s/g, '')}.csv`
    if (rows.length) fs.writeFileSync(path.join(outDir, name), toCsv(rows, headers))
    console.log(`[${src.platform}] 후기 ${rows.length}건${extra}${rows.length ? ` → ${path.join(outDir, name)}` : ''}${stop ? ` · 멈춘 까닭: ${stop}` : ''}`)
  }

  // 로그인 모드(강남언니·바비톡): 직원이 로그인해 둔 수집용 크롬에 탭을 열어 돈다.
  const loginTodo = todo.filter((x) => x.mode === 'login')
  if (loginTodo.length) {
    const lb = await openLoginBrowser(cfg)
    try {
      for (const src of loginTodo) {
        const since = sinceDate(state, src.platform, today, cfg.firstRunDays)
        const page = await lb.newPage()
        let result
        try {
          result = await collectLogin(page, src, { ...opts, since, savedHospital: state._hospital?.[src.platform] })
        } finally {
          await page.close().catch(() => {})
        }
        const { items, stop, found, retry, reachedOld, part } = result
        const rows = items.map((r) => [src.platform, r.date, r.time, r.rating, r.treatment, r.treated, r.content])
        if (found) state._hospital = { ...(state._hospital ?? {}), [src.platform]: found }
        const loginLost = /로그인/.test(stop ?? '')
        // 로그인이 풀렸거나 병원을 고르지 못해 멈췄으면 오늘 다시 돌 수 있게 기록하지 않는다.
        const again = loginLost || retry === true
        if (!again) state[src.platform] = today
        // 많아서 다 읽지 못한 날은 '끝까지 돈 날'로 적지 않는다. 다음에 같은 날짜부터 다시 읽는다.
        if (!stop && !part) state._ok = { ...(state._ok ?? {}), [src.platform]: today }
        save()
        report(src, rows, stop, `(${since}부터)`, LOGIN_HEADERS)
        const oldest = items.map((r) => r.date).sort()[0]
        if (part) console.log(`[${src.platform}] 후기가 많아서 ${oldest} 후기까지만 읽었어요. 더 읽으려면 config.json의 maxReviews와 maxPages를 늘려 주세요.`)
        else if (!stop && !reachedOld && oldest) console.log(`[${src.platform}] 화면의 목록이 ${oldest} 후기에서 끝났어요. 사이트에 그 앞의 후기가 더 있으면 알려 주세요.`)
        if (again) console.log(`[${src.platform}] 설정을 고치거나 다시 로그인한 뒤 오늘 다시 돌릴 수 있어요.`)
        else if (stop) console.log(`[${src.platform}] 우회하지 않아요. 그 플랫폼의 후기는 직접 복사해 '후기 넣기'에 붙여 넣어 주세요.`)
        await sleep(opts.pauseMs)
      }
    } finally {
      await lb.done()
    }
  }

  // 주소 모드(네이버 플레이스 등): 이 PC에서 9330~9339 포트는 다른 프로그램 몫이다. 포트를 쓰지 않고 파이프로 브라우저와 이어진다.
  const urlTodo = todo.filter((x) => x.mode !== 'login')
  if (urlTodo.length === 0) return
  const { chromium } = require('playwright-core')
  const browser = await chromium.launch({ channel: cfg.channel ?? 'chrome', headless: cfg.headless === true })
  try {
    for (const src of urlTodo) {
      const { rows, stop } = await collectOne(browser, src, opts)
      state[src.platform] = today
      save()
      report(src, rows, stop)
      if (stop) console.log(`[${src.platform}] 우회하지 않아요. 그 플랫폼의 후기는 직접 복사해 '후기 넣기'에 붙여 넣어 주세요.`)
      await sleep(opts.pauseMs)
    }
  } finally {
    await browser.close()
  }
}

if (require.main === module) {
  main()
    .catch((e) => {
      console.error(`멈췄어요: ${e instanceof Error ? e.message : String(e)}`)
      process.exitCode = 1
    })
    // 수집용 크롬과의 연결은 끄지 않고 끊기만 하므로, 할 일이 끝나면 이 프로그램을 직접 마친다(크롬은 그대로 남는다).
    .finally(() => setImmediate(() => process.exit()))
}

module.exports = { normalizeDate, scrub, ratingOf, robotsBlocks, toCsv, HEADERS, LOGIN_HEADERS, pickHospital, parseUnniArticle, parseBabitalkList, sinceDate, treatedDate }

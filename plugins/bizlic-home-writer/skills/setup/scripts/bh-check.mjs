// 비즐릭 홈: 점검(check)과 되돌리기(restore).
// bh.mjs 가 main(lib, cmd, project, args) 로 부른다. 필요한 것은 모두 lib 로 받는다.
// 이 파일은 사용자의 코드와 설정을 고치지 않는다. 본 것을 알려 주기만 한다.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import readline from 'node:readline';
import { spawn, spawnSync } from 'node:child_process';

// ===== 공통 값 =====

const OK = '됨';
const MISSING = '빠짐';
const BAD = '안 됨';
const HUMAN = '확인 못 함';
const LATER = '다음 차시에 만듦';
const WORD_ORDER = [OK, MISSING, BAD, HUMAN, LATER];
const RANK = { [LATER]: -1, [OK]: 0, [HUMAN]: 1, [MISSING]: 2, [BAD]: 3 };

const GROUP_TITLES = { A: 'A. 홈페이지', B: 'B. 관리 화면', C: 'C. 안전' };
const SUBS = ['all', 'screen', 'flow', 'locks', 'keys'];
const ANY_STATUS = Array.from({ length: 500 }, (_, i) => i + 100);
const MAX_SITE_REQUESTS = 40;
const SITE_TIMEOUT_MS = 10000;
const TEST_MARK = '[점검]';
const SAMPLE_MARK = '[본보기]';
const BLOCKED_PORT_MIN = 9330;
const BLOCKED_PORT_MAX = 9339;

const TABLE_LABELS = {
  site_info: '사이트 정보',
  post_categories: '글 분류',
  posts: '글',
  site_content: '사이트 내용',
  inquiries: '상담',
  admins: '관리자 명단',
  writer_settings: '글쓰기 설정',
  writer_topics: '글 주제',
  usage_log: '사용 기록',
  writer_runs: '예약 글쓰기 기록',
  notify_log: '알림 기록',
  kakao_tokens: '카카오 연결 값',
};
const ROLE_LABELS = { anon: '로그인하지 않은 사람', authenticated: '로그인한 계정(명단에 없어도)' };
const PRIV_LABELS = { SELECT: '읽기', INSERT: '넣기', UPDATE: '고치기', DELETE: '지우기', TRUNCATE: '통째로 비우기' };

// ===== 작은 도구 =====

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pad2 = (n) => String(n).padStart(2, '0');
const uniq = (list) => [...new Set(list)];

function stamp(d = new Date()) {
  return `${d.getFullYear()}${pad2(d.getMonth() + 1)}${pad2(d.getDate())}-${pad2(d.getHours())}${pad2(d.getMinutes())}`;
}

function dispWidth(text) {
  let w = 0;
  for (const ch of String(text)) {
    const c = ch.codePointAt(0);
    const wide =
      (c >= 0x1100 && c <= 0x115f) || (c >= 0x2e80 && c <= 0xa4cf) || (c >= 0xac00 && c <= 0xd7a3) ||
      (c >= 0xf900 && c <= 0xfaff) || (c >= 0xfe30 && c <= 0xfe4f) || (c >= 0xff00 && c <= 0xff60) ||
      (c >= 0xffe0 && c <= 0xffe6);
    w += wide ? 2 : 1;
  }
  return w;
}
const padW = (text, width) => String(text) + ' '.repeat(Math.max(0, width - dispWidth(text)));

function samePath(a, b) {
  try {
    const norm = (p) => path.resolve(String(p)).replace(/[\\/]+$/, '').toLowerCase();
    return norm(a) === norm(b);
  } catch { return false; }
}

function parseArgs(args, project) {
  const o = { url: null, stage: null, json: false, rest: [] };
  const list = (args || []).map(String);
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a === '--json') o.json = true;
    else if (a === '--url') o.url = list[++i] ?? null;
    else if (a.startsWith('--url=')) o.url = a.slice(6);
    else if (a === '--stage') o.stage = list[++i] ?? null;
    else if (a.startsWith('--stage=')) o.stage = a.slice(8);
    else if (a.startsWith('--')) continue;
    else o.rest.push(a);
  }
  if (o.rest.length && samePath(o.rest[0], project)) o.rest.shift();
  return o;
}

function readJson(file) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')); } catch { return null; }
}

// 화면과 파일에 나가는 글에서 키 값을 가린다. 값이 섞여 들어가는 일을 막는 마지막 그물이다.
function makeScrub(env) {
  const values = Object.entries(env || {})
    .filter(([name, v]) => typeof v === 'string' && v.length >= 8 && !/^NEXT_PUBLIC_/.test(name))
    .map(([, v]) => v)
    .sort((a, b) => b.length - a.length);
  return (text) => {
    let out = String(text ?? '');
    for (const v of values) if (out.includes(v)) out = out.split(v).join('***');
    return out.replace(/eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}/g, '***');
  };
}

function decideStage(lib, env, state, override) {
  if (override != null) {
    const n = Number(override);
    if (![1, 2, 3].includes(n)) lib.fail('--stage 뒤에는 1, 2, 3 가운데 하나를 적어 주세요.');
    return n;
  }
  if (!env.NEXT_PUBLIC_SUPABASE_URL) return 1;
  const steps = Object.keys((state && state.steps) || {});
  if (steps.some((k) => k === 'image.build' || k === 'naver' || /^naver[.\-_]/.test(k))) return 3;
  return 2;
}

// 약속과 이름이 다른 것은 state.map 에 적혀 있다. 약속의 이름을 실제 이름으로 바꾼다.
function mapOf(ctx, kind) { return (ctx.state.map && ctx.state.map[kind]) || {}; }
function T(ctx, table) { return mapOf(ctx, 'tables')[table] || table; }
function F(ctx, fn) { return mapOf(ctx, 'functions')[fn] || fn; }
function C(ctx, table, col) {
  const m = mapOf(ctx, 'columns');
  if (typeof m[`${table}.${col}`] === 'string') return m[`${table}.${col}`];
  if (m[table] && typeof m[table] === 'object' && typeof m[table][col] === 'string') return m[table][col];
  return col;
}
function R(ctx, route) {
  const m = mapOf(ctx, 'routes');
  if (typeof m[route] === 'string') return m[route];
  // 목록 주소만 바꿔 적었으면 그 아래 주소도 따라간다.
  for (const [from, to] of Object.entries(m)) {
    if (typeof to === 'string' && from !== '/' && route.startsWith(from + '/')) return to + route.slice(from.length);
  }
  return route;
}
function mapRow(ctx, table, obj) {
  const out = {};
  for (const [k, v] of Object.entries(obj)) out[C(ctx, table, k)] = v;
  return out;
}
const qs = (params) => Object.entries(params).map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`).join('&');
const tableLabel = (name) => (TABLE_LABELS[name] ? `${TABLE_LABELS[name]}(${name})` : name);

// ===== 결과판 =====

function groupOf(feature) {
  if (['screen', 'flow', 'locks', 'keys'].includes(feature.check)) return feature.check;
  return feature.id.startsWith('A') ? 'screen' : 'flow';
}

function makeBoard(features, state, stage, scope) {
  const rows = new Map();
  for (const f of features) {
    let counts = false;
    let must = false;
    if (f.kind === 'must') { counts = true; must = true; }
    else if (f.kind === 'optional') counts = Array.isArray(state.optional) && state.optional.includes(f.id);
    else if (f.kind === 'industry') { counts = state.industry === 'pro' || state.adRules === true; must = counts; }
    if (!counts) continue;
    const group = groupOf(f);
    const row = {
      id: f.id, name: f.name, kind: f.kind, must, stage: f.stage, group,
      inScope: scope.has(group), later: f.stage > stage,
      status: null, reason: '', steps: [], findings: [], fix: '', touched: false,
    };
    if (row.later) { row.status = LATER; row.reason = `${f.stage}차시에 만들어요.`; }
    rows.set(f.id, row);
  }
  return rows;
}

// 결과를 적는다. 아직 만들 차례가 아닌 기능은 force 를 줄 때만 바꾼다.
function put(ctx, id, status, reason, extra = {}) {
  const row = ctx.rows.get(id);
  if (!row) return false;
  if (row.later && !extra.force) return false;
  row.status = status;
  row.reason = reason || '';
  row.steps = extra.steps || [];
  row.findings = extra.findings || [];
  row.fix = extra.fix || '';
  row.touched = true;
  return true;
}
// 이미 적힌 결과보다 나쁠 때만 바꾼다.
function worsen(ctx, id, status, reason, extra = {}) {
  const row = ctx.rows.get(id);
  if (!row || (row.later && !extra.force)) return false;
  if (row.status != null && RANK[status] <= RANK[row.status]) return false;
  return put(ctx, id, status, reason, extra);
}
const active = (ctx, id) => { const r = ctx.rows.get(id); return !!r && !r.later; };
const pending = (ctx, id) => active(ctx, id) && ctx.rows.get(id).status == null;
function groupIds(ctx, group) {
  return [...ctx.rows.values()].filter((r) => r.group === group && !r.later).map((r) => r.id);
}

// ===== HTML 읽기 =====

function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeCodePoint(parseInt(d, 10)))
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
function safeCodePoint(n) { try { return String.fromCodePoint(n); } catch { return ''; } }

function stripTags(html) {
  return decodeEntities(
    String(html)
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  ).replace(/\s+/g, ' ').trim();
}

function parseAttrs(tag) {
  const out = {};
  const re = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
  const body = tag.replace(/^<\s*\/?\s*[a-zA-Z0-9:-]+/, '').replace(/\/?>$/, '');
  let m;
  while ((m = re.exec(body))) out[m[1].toLowerCase()] = decodeEntities(m[2] ?? m[3] ?? m[4] ?? '');
  return out;
}
function tagsOf(html, name) {
  return String(html).match(new RegExp(`<${name}\\b[^>]*>`, 'gi')) || [];
}
function titleOf(html) {
  const m = /<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html);
  return m ? decodeEntities(m[1]).replace(/\s+/g, ' ').trim() : '';
}
function metaDescription(html) {
  for (const tag of tagsOf(html, 'meta')) {
    const a = parseAttrs(tag);
    if ((a.name || '').toLowerCase() === 'description') return (a.content || '').trim();
  }
  return '';
}
function hrefsOf(html, pageUrl) {
  const out = [];
  for (const tag of tagsOf(html, 'a')) {
    const href = parseAttrs(tag).href;
    if (!href) continue;
    let url = null;
    try { url = new URL(href, pageUrl); } catch { /* 주소가 아닌 값 */ }
    out.push({ href, url });
  }
  return out;
}
const normPath = (p) => String(p).replace(/\/+$/, '') || '/';
const safeDecode = (p) => { try { return decodeURI(p); } catch { return String(p); } };
const looksHtml = (text) => /<html[\s>]|<!doctype html/i.test(String(text).slice(0, 2000));
const digitsOf = (s) => String(s ?? '').replace(/\D/g, '');
function phoneDigits(s) {
  const raw = String(s ?? '').trim().replace(/^tel:/i, '').trim();
  let d = digitsOf(raw);
  if (raw.startsWith('+82') || (d.startsWith('82') && d.length >= 11)) d = '0' + d.slice(2).replace(/^0+/, '');
  return d;
}
function countOf(text, needle) {
  let n = 0;
  let i = 0;
  while ((i = text.indexOf(needle, i)) !== -1) { n++; i += needle.length; }
  return n;
}

// 상담 양식에 눌리는 보내기 버튼이 있는지 본다.
function hasEnabledSubmit(html) {
  const forms = String(html).match(/<form\b[\s\S]*?<\/form\s*>/gi) || [];
  for (const form of forms) {
    for (const tag of [...tagsOf(form, 'button'), ...tagsOf(form, 'input')]) {
      const a = parseAttrs(tag);
      const isButton = /^<button/i.test(tag);
      const type = (a.type || (isButton ? 'submit' : '')).toLowerCase();
      if (type !== 'submit') continue;
      if ('disabled' in a || a['aria-disabled'] === 'true') continue;
      return true;
    }
  }
  return false;
}

// ===== 홈페이지 주소 열기 =====

async function asText(data) {
  if (data == null) return '';
  if (typeof data === 'string') return data;
  if (data instanceof Uint8Array) return Buffer.from(data).toString('utf8');
  if (data instanceof ArrayBuffer) return Buffer.from(data).toString('utf8');
  if (typeof data.text === 'function') { try { return String(await data.text()); } catch { return ''; } }
  try { return JSON.stringify(data); } catch { return ''; }
}

async function httpGet(lib, url) {
  let timer;
  const timeout = new Promise((res) => { timer = setTimeout(() => res({ status: 0, text: '', timeout: true }), SITE_TIMEOUT_MS); });
  const work = (async () => {
    try {
      const r = await lib.http('홈페이지', 'GET', url, { ok: ANY_STATUS, retry: 1 });
      return { status: Number(r && r.status) || 0, text: await asText(r && r.data) };
    } catch (e) {
      if (e && typeof e.status === 'number') return { status: e.status, text: await asText(e.data) };
      return { status: 0, text: '', error: true };
    }
  })();
  try { return await Promise.race([work, timeout]); } finally { clearTimeout(timer); }
}

function cleanBase(url) {
  let u = String(url || '').trim();
  if (!u) return null;
  if (!/^https?:\/\//i.test(u)) u = (/^(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(u) ? 'http://' : 'https://') + u;
  try { return new URL(u).origin; } catch { return null; }
}

// 볼 주소를 정한다: --url, 없으면 적어 둔 사이트 주소, 그것도 없으면 내 컴퓨터의 3000번.
async function getSite(ctx) {
  if (ctx.site !== undefined) return ctx.site;
  ctx.site = null;
  if (ctx.lib.DRY) return null;
  const candidates = [];
  if (ctx.opt.url) candidates.push(cleanBase(ctx.opt.url));
  else {
    let saved = null;
    try { saved = ctx.lib.siteUrl(ctx.project); } catch { saved = null; }
    // 내 컴퓨터 주소(localhost)로 넘어가지 않는다. 다른 프로그램이 그 포트를 쓰고 있으면 엉뚱한 화면을 점검하게 된다.
    // 내 컴퓨터에서 띄운 화면을 보려면 --url http://localhost:3000 처럼 주소를 직접 준다.
    candidates.push(cleanBase(saved));
  }
  for (const origin of uniq(candidates.filter(Boolean))) {
    const home = await httpGet(ctx.lib, origin + '/');
    if (home.status !== 0) {
      ctx.site = { origin, count: 1, cache: new Map([[origin + '/', home]]) };
      return ctx.site;
    }
    ctx.tried = [...(ctx.tried || []), origin];
  }
  return null;
}

async function siteGet(ctx, pathOrUrl) {
  const site = ctx.site;
  const url = /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : site.origin + pathOrUrl;
  if (site.cache.has(url)) return site.cache.get(url);
  if (site.count >= MAX_SITE_REQUESTS) return { status: 0, text: '', skipped: true };
  site.count++;
  const r = await httpGet(ctx.lib, url);
  site.cache.set(url, r);
  return r;
}

// ===== 수파베이스 REST =====

async function rest(ctx, method, restPath, opts = {}) {
  try {
    const r = await ctx.lib.rest(ctx.env, method, restPath, { ...opts, ok: ANY_STATUS });
    return { status: Number(r && r.status) || 0, data: r ? r.data : null, headers: (r && r.headers) || {} };
  } catch (e) {
    if (e && typeof e.status === 'number') return { status: e.status, data: e.data ?? null, headers: {} };
    return { status: 0, data: null, headers: {}, failed: true };
  }
}
const is2xx = (r) => r.status >= 200 && r.status < 300;
const rowsOf = (r) => (is2xx(r) && Array.isArray(r.data) ? r.data : []);
const errCode = (r) => (r && r.data && typeof r.data === 'object' && !Array.isArray(r.data) ? String(r.data.error_code || r.data.code || '') : '');
function errHas(r, word) {
  if (!r || r.data == null) return false;
  const text = typeof r.data === 'string' ? r.data : JSON.stringify(r.data);
  return text.toLowerCase().includes(String(word).toLowerCase());
}
const tableGone = (r) => r.status === 404 || ['PGRST205', '42P01'].includes(errCode(r));
const columnGone = (r) => ['PGRST204', '42703'].includes(errCode(r));
const fnGone = (r) => r.status === 404 || ['PGRST202', '42883'].includes(errCode(r));
const codeNote = (r) => `상태 코드 ${r.status}${errCode(r) ? `, 오류 코드 ${errCode(r)}` : ''}`;

function supabaseReady(ctx) {
  const e = ctx.env;
  const missing = ['NEXT_PUBLIC_SUPABASE_URL', 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY', 'SUPABASE_SECRET_KEY'].filter((k) => !e[k]);
  return { ok: missing.length === 0, missing };
}

// 정리할 일을 모아 두었다가 끝에 거꾸로 돌린다.
function makeCleanup(ctx) {
  const jobs = [];
  return {
    add(label, fn) { jobs.push({ label, fn }); },
    async run() {
      while (jobs.length) {
        const job = jobs.pop();
        try {
          const ok = await job.fn();
          if (ok === false) ctx.notes.push(`시험으로 넣은 것을 지우지 못했어요: ${job.label}. 수파베이스 화면에서 직접 지워 주세요.`);
        } catch {
          ctx.notes.push(`시험으로 넣은 것을 지우지 못했어요: ${job.label}. 수파베이스 화면에서 직접 지워 주세요.`);
        }
      }
    },
  };
}

// 폴더에서 주소에 해당하는 페이지 파일을 찾는다. (묶음) 폴더는 건너뛰고, [id] 는 아무 [..] 폴더와 맞춘다.
function findRoute(project, route) {
  const segs = normPath(route).split('/').filter(Boolean);
  const isPage = (dir) => {
    try { return fs.readdirSync(dir).some((n) => /^(page|route)\.(tsx|ts|jsx|js|mdx)$/.test(n)); } catch { return false; }
  };
  const walk = (dir, i) => {
    let entries = [];
    try { entries = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory()); } catch { return false; }
    if (i === segs.length && isPage(dir)) return true;
    for (const e of entries) {
      if (/^\(.*\)$/.test(e.name)) { if (walk(path.join(dir, e.name), i)) return true; continue; }
      if (i >= segs.length) continue;
      const want = segs[i];
      const dyn = /^\[.*\]$/.test(want);
      if ((dyn && /^\[.*\]$/.test(e.name)) || (!dyn && e.name === want)) {
        if (walk(path.join(dir, e.name), i + 1)) return true;
      }
    }
    return false;
  };
  return ['src/app', 'app'].some((root) => walk(path.join(project, root), 0));
}
const hasRoute = (ctx, route) => findRoute(ctx.project, R(ctx, route));

// ===== 화면 점검 (screen) =====

const SITE_KEYS = ['brand_name', 'phone', 'kakao_channel_url', 'biz_no', 'inquiry_open', 'inquiry_retention_months'];

// 사이트 정보: 1차시는 content/site.json, 2차시부터는 site_info 표(안 되면 파일).
async function siteFacts(ctx) {
  if (ctx.facts !== undefined) return ctx.facts;
  let raw = null;
  let from = null;
  if (ctx.stage >= 2 && !ctx.lib.DRY && ctx.env.NEXT_PUBLIC_SUPABASE_URL && ctx.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
    const r = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'site_info')}?${qs({ id: 'eq.1', select: '*' })}`, { key: 'publishable' });
    if (rowsOf(r)[0]) { raw = rowsOf(r)[0]; from = 'db'; }
  }
  if (!raw) {
    const file = readJson(path.join(ctx.project, 'content', 'site.json'));
    if (file && typeof file === 'object') { raw = file; from = 'file'; }
  }
  if (!raw) { ctx.facts = null; return null; }
  const facts = { from };
  for (const k of SITE_KEYS) facts[k] = raw[C(ctx, 'site_info', k)] ?? raw[k] ?? null;
  ctx.facts = facts;
  return facts;
}

const UNREACHABLE_STEPS = [
  '홈페이지를 아직 올리지 않았다면 Claude 에게 "홈페이지 올려 줘"라고 말해 주세요.',
  '내 컴퓨터에서만 볼 거라면 Claude 에게 "내 컴퓨터에서 홈페이지를 켜고 그 주소로 점검해 줘"라고 말해 주세요.',
  '주소를 직접 알려 주려면 점검 명령 뒤에 --url 과 주소를 붙여 주세요.',
];

async function checkScreen(ctx) {
  const ids = groupIds(ctx, 'screen');
  const all = (status, reason, steps) => { for (const id of ids) put(ctx, id, status, reason, { steps }); };
  if (ctx.lib.DRY) return all(HUMAN, '연습 모드라 홈페이지를 열어 보지 않았어요.', ['연습 모드를 빼고 점검을 다시 돌려 주세요.']);

  const site = await getSite(ctx);
  if (!site) {
    const tried = (ctx.tried || []).join(', ');
    return all(HUMAN, `홈페이지 주소가 답하지 않아요${tried ? ` (열어 본 주소: ${tried})` : ''}.`, UNREACHABLE_STEPS);
  }
  const homeRes = site.cache.get(site.origin + '/');
  if (homeRes.status === 401 || homeRes.status === 403) {
    return all(HUMAN, `${site.origin} 이 로그인으로 막혀 있어요 (상태 코드 ${homeRes.status}).`, [
      '버셀의 미리 보기 주소는 로그인해야 열려요. 실제 주소(도메인)를 --url 뒤에 붙여 점검을 다시 돌려 주세요.',
    ]);
  }
  ctx.say(`홈페이지를 열어 보고 있어요: ${site.origin}`);

  const facts = await siteFacts(ctx);
  const pages = [];
  const load = async (routePath) => {
    const found = pages.find((p) => p.path === routePath);
    if (found) return found;
    const r = await siteGet(ctx, routePath);
    const html = r.status === 200 && looksHtml(r.text) ? r.text : '';
    const page = { path: routePath, status: r.status, raw: r.text, html, skipped: !!r.skipped };
    if (html) {
      page.text = stripTags(html);
      page.title = titleOf(html);
      page.desc = metaDescription(html);
      page.links = hrefsOf(html, site.origin + routePath);
    } else { page.text = ''; page.title = ''; page.desc = ''; page.links = []; }
    pages.push(page);
    return page;
  };
  const sameOrigin = (l) => l.url && l.url.origin === site.origin;
  const childLinks = (page, base) => uniq(
    page.links.filter(sameOrigin).map((l) => normPath(safeDecode(l.url.pathname)))
      .filter((p) => p.startsWith(normPath(base) + '/') && !p.slice(normPath(base).length + 1).includes('/')),
  );

  const route = {
    home: '/', about: R(ctx, '/about'), services: R(ctx, '/services'), blog: R(ctx, '/blog'),
    contact: R(ctx, '/contact'), privacy: R(ctx, '/privacy'),
  };
  const home = await load(route.home);
  const about = await load(route.about);
  const services = await load(route.services);
  const blog = await load(route.blog);
  const contact = await load(route.contact);
  const privacy = await load(route.privacy);

  // 서비스: 목록에 걸린 서비스 페이지를 세 개까지 연다.
  const serviceLinks = uniq([...childLinks(services, route.services), ...childLinks(home, route.services)]).slice(0, 3);
  const servicePages = [];
  for (const p of serviceLinks) servicePages.push(await load(p));

  // 블로그: 목록에 걸린 글을 다섯 개까지 연다.
  const postLinksAll = childLinks(blog, route.blog);
  const postPages = [];
  for (const p of postLinksAll.slice(0, 5)) postPages.push(await load(p));

  // 고른 선택 기능의 페이지
  const optionalRoutes = { A11: ['/faq'], A12: ['/location'], A16: ['/pricing'], A15: ['/llms.txt', '/rss.xml'] };
  const optionalPages = {};
  for (const [id, list] of Object.entries(optionalRoutes)) {
    if (!active(ctx, id)) continue;
    optionalPages[id] = [];
    for (const p of list) optionalPages[id].push(await load(R(ctx, p)));
  }

  const sitemapRes = await siteGet(ctx, '/sitemap.xml');
  const robotsRes = await siteGet(ctx, '/robots.txt');
  const locs = [...String(sitemapRes.text || '').matchAll(/<loc>\s*([^<]+?)\s*<\/loc>/gi)].map((m) => decodeEntities(m[1]));
  const locPaths = locs.map((l) => { try { return normPath(safeDecode(new URL(l, site.origin).pathname)); } catch { return ''; } });

  const htmlPages = pages.filter((p) => p.html);
  const allLinks = htmlPages.flatMap((p) => p.links.map((l) => ({ ...l, page: p.path })));

  // 숨긴 글(초안, 예약, 시험 글)의 주소 이름. 2차시부터 비밀 키로 읽는다. 이름만 읽고 내보내지 않는다.
  let hidden = null;
  if (ctx.stage >= 2 && supabaseReady(ctx).ok) {
    const cols = ['slug', 'status', 'published_at', 'is_test'].map((c) => C(ctx, 'posts', c));
    const r = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'posts')}?${qs({ select: cols.join(','), limit: '2000' })}`, { key: 'secret' });
    if (is2xx(r) && Array.isArray(r.data)) {
      const now = Date.now();
      hidden = r.data.filter((row) => row[cols[1]] !== 'published' || !row[cols[2]] || Date.parse(row[cols[2]]) > now || row[cols[3]] === true)
        .map((row) => String(row[cols[0]] || '')).filter(Boolean);
    }
  }
  const statusNote = (p) => (p.skipped ? '요청 수를 넘겨 열지 않음' : p.status === 0 ? '답이 없음' : `상태 코드 ${p.status}`);

  // A1 브랜드 페이지
  if (pending(ctx, 'A1')) {
    const samples = htmlPages.map((p) => ({ path: p.path, n: countOf(`${p.title} ${p.desc} ${p.text}`, SAMPLE_MARK) })).filter((x) => x.n > 0);
    const contactPath = normPath(route.contact);
    const hasContactLink = home.links.some((l) => sameOrigin(l) && normPath(safeDecode(l.url.pathname)) === contactPath);
    const gone = [home, about].filter((p) => p.status === 404);
    const broken = [home, about].filter((p) => p.status !== 200 && p.status !== 404);
    if (gone.length) put(ctx, 'A1', MISSING, `페이지가 없어요: ${gone.map((p) => p.path).join(', ')}`, { fix: `${gone.map((p) => p.path).join(', ')} 페이지가 없어. 만들어 줘.` });
    else if (broken.length) put(ctx, 'A1', BAD, `페이지가 열리지 않아요: ${broken.map((p) => `${p.path} (${statusNote(p)})`).join(', ')}`);
    else if (!hasContactLink) put(ctx, 'A1', BAD, `첫 화면에 문의 페이지(${route.contact})로 가는 버튼이 없어요.`, { fix: `첫 화면에 문의 페이지로 가는 버튼을 넣어 줘.` });
    else if (samples.length) {
      put(ctx, 'A1', OK, `첫 화면과 소개가 열려요. ${SAMPLE_MARK} 글이 ${samples.length}개 페이지에 남아 있어요.`);
      ctx.notes.push(`${SAMPLE_MARK} 가 붙은 본보기 글이 남아 있어요: ${samples.slice(0, 8).map((x) => x.path).join(', ')}${samples.length > 8 ? ` 외 ${samples.length - 8}곳` : ''}. 내 내용으로 바꾸려면 Claude 에게 "${SAMPLE_MARK} 글을 내 내용으로 바꾸게 하나씩 물어봐 줘"라고 보내 주세요.`);
    } else put(ctx, 'A1', OK, `첫 화면과 소개가 열리고 ${SAMPLE_MARK} 문구가 없어요.`);
  }

  // A2 서비스
  if (pending(ctx, 'A2')) {
    if (services.status === 404) put(ctx, 'A2', MISSING, `${route.services} 페이지가 없어요.`, { fix: '서비스 목록 페이지가 없어. 만들어 줘.' });
    else if (services.status !== 200) put(ctx, 'A2', BAD, `${route.services} 가 열리지 않아요 (${statusNote(services)}).`);
    else if (!serviceLinks.length) put(ctx, 'A2', BAD, '서비스 목록에 서비스 페이지로 가는 링크가 없어요.', { fix: '서비스 목록에서 서비스마다의 설명 페이지로 갈 수 있게 해 줘.' });
    else if (!servicePages.some((p) => p.status === 200)) put(ctx, 'A2', BAD, `서비스 페이지가 열리지 않아요: ${servicePages.map((p) => `${p.path} (${statusNote(p)})`).join(', ')}`);
    else put(ctx, 'A2', OK, `서비스 목록과 서비스 페이지 ${servicePages.filter((p) => p.status === 200).length}개가 열려요.`);
  }

  // A3 블로그
  if (pending(ctx, 'A3')) {
    const badPosts = postPages.filter((p) => p.status !== 200);
    const leaked = [];
    if (hidden) {
      const blogBase = normPath(route.blog);
      for (const slug of hidden) {
        const p = `${blogBase}/${slug}`;
        if (postLinksAll.includes(p)) leaked.push('블로그 목록');
        if (locPaths.includes(p)) leaked.push('사이트맵');
      }
    }
    if (blog.status === 404) put(ctx, 'A3', MISSING, `${route.blog} 페이지가 없어요.`, { fix: '블로그 목록 페이지가 없어. 만들어 줘.' });
    else if (blog.status !== 200) put(ctx, 'A3', BAD, `${route.blog} 가 열리지 않아요 (${statusNote(blog)}).`);
    else if (badPosts.length) put(ctx, 'A3', BAD, `목록에 있는 글이 열리지 않아요: ${badPosts.map((p) => `${p.path} (${statusNote(p)})`).join(', ')}`);
    else if (leaked.length) {
      put(ctx, 'A3', BAD, `숨긴 글(초안, 예약, 시험 글) ${leaked.length}건이 ${uniq(leaked).join('과 ')}에 나와요.`, {
        fix: '숨긴 글과 예약한 글, 시험 글이 블로그 목록과 사이트맵에 나오지 않게 고쳐 줘.',
      });
    } else if (!postPages.length) put(ctx, 'A3', OK, '블로그 목록이 열려요. 목록에 걸린 글은 아직 없어요.');
    else put(ctx, 'A3', OK, `블로그 목록과 글 ${postPages.length}개가 열려요${hidden ? '. 숨긴 글은 목록과 사이트맵에 없어요' : ''}.`);
  }

  // A4 상담 접수: 1차시에는 보내기 버튼이 꺼져 있어야 한다.
  if (ctx.stage === 1 && ctx.rows.has('A4') && contact.html && hasEnabledSubmit(contact.html)) {
    put(ctx, 'A4', BAD, '상담 양식의 보내기 버튼이 켜져 있어요. 잠금 점검을 통과하기 전에는 꺼 두어야 해요.', {
      force: true, fix: '상담 양식의 보내기 버튼을 끄고 "지금은 전화나 카카오톡으로 문의해 주세요" 안내가 보이게 해 줘.',
    });
  }

  // A5 카카오톡 버튼
  if (pending(ctx, 'A5')) {
    const kakaoLinks = allLinks.filter((l) => l.url && /(^|\.)pf\.kakao\.com$|(^|\.)open\.kakao\.com$/i.test(l.url.hostname));
    if (!facts) put(ctx, 'A5', HUMAN, '사이트 정보를 읽지 못해 카카오톡 채널 주소를 견주지 못했어요.', { steps: ['문의 페이지의 카카오톡 버튼을 눌러 내 채널이 열리는지 봐 주세요.'] });
    else {
      const want = String(facts.kakao_channel_url || '').trim();
      const same = (a, b) => a.replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase() === b.replace(/^https?:\/\//i, '').replace(/\/+$/, '').toLowerCase();
      if (want) {
        const hit = allLinks.find((l) => same(String(l.url ? l.url.href : l.href), want) || same(l.href, want));
        if (hit) put(ctx, 'A5', OK, `카카오톡 버튼이 사이트 정보의 채널 주소로 가요 (${hit.page}).`);
        else if (kakaoLinks.length) put(ctx, 'A5', BAD, '카카오톡 버튼의 주소가 사이트 정보의 채널 주소와 달라요.', { fix: '카카오톡 버튼이 사이트 정보의 카카오톡 채널 주소로 가게 고쳐 줘.' });
        else put(ctx, 'A5', MISSING, '채널 주소는 적혀 있는데 카카오톡 버튼이 없어요.', { fix: '문의 페이지에 카카오톡 버튼을 넣어 줘. 주소는 사이트 정보에서 읽어야 해.' });
      } else if (kakaoLinks.length) {
        put(ctx, 'A5', BAD, `채널 주소가 비어 있는데 카카오톡 링크가 있어요: ${uniq(kakaoLinks.map((l) => l.page)).join(', ')}`, { fix: '사이트 정보의 카카오톡 채널 주소가 비어 있으면 카카오톡 버튼을 그리지 않게 고쳐 줘.' });
      } else put(ctx, 'A5', OK, '채널 주소가 비어 있어서 버튼을 그리지 않았어요. 주소를 넣으면 버튼이 생겨요.');
    }
  }

  // A6 전화 버튼
  if (pending(ctx, 'A6')) {
    const tels = allLinks.filter((l) => /^tel:/i.test(l.href));
    const want = facts ? phoneDigits(facts.phone) : '';
    if (!tels.length) put(ctx, 'A6', MISSING, '전화 버튼(tel: 링크)이 없어요.', { fix: '문의 페이지에 전화 버튼을 넣어 줘. 번호는 사이트 정보에서 읽어야 해.' });
    else if (!facts) put(ctx, 'A6', HUMAN, '사이트 정보를 읽지 못해 번호를 견주지 못했어요.', { steps: ['휴대폰에서 전화 버튼을 눌러 내 번호가 뜨는지 봐 주세요.'] });
    else if (!want) put(ctx, 'A6', BAD, '사이트 정보의 전화번호가 비어 있어요.', { fix: '사이트 정보에 전화번호를 넣어 줘.' });
    else {
      const wrong = tels.filter((l) => phoneDigits(l.href) !== want);
      if (wrong.length) {
        put(ctx, 'A6', BAD, `전화 버튼의 번호가 사이트 정보와 달라요: ${uniq(wrong.map((l) => l.page)).join(', ')}`, { fix: '전화 버튼의 번호를 코드에 직접 적지 말고 사이트 정보에서 읽게 고쳐 줘.' });
      } else put(ctx, 'A6', OK, '전화 버튼의 번호가 사이트 정보와 같아요.');
    }
  }

  // A7 하단 사업자 정보
  if (pending(ctx, 'A7')) {
    const brand = facts ? String(facts.brand_name || '').trim() : '';
    const biz = facts ? String(facts.biz_no || '').trim() : '';
    if (!facts || (!brand && !biz)) put(ctx, 'A7', HUMAN, '사이트 정보에서 상호와 사업자등록번호를 읽지 못했어요.', { steps: ['페이지마다 맨 아래에 상호와 사업자 정보가 나오는지 봐 주세요.'] });
    else {
      const bizDigits = digitsOf(biz);
      const bizRe = bizDigits.length >= 8 ? new RegExp(bizDigits.split('').join('[\\s.\\-]?')) : null;
      const lacks = [];
      for (const p of htmlPages) {
        const whole = decodeEntities(p.html);
        const noBrand = brand && !whole.includes(brand);
        const noBiz = biz && !(whole.includes(biz) || (bizRe && bizRe.test(p.text)));
        if (noBrand || noBiz) lacks.push(`${p.path} (${[noBrand ? '상호' : '', noBiz ? '사업자등록번호' : ''].filter(Boolean).join(', ')})`);
      }
      if (lacks.length) put(ctx, 'A7', BAD, `사업자 정보가 빠진 페이지가 있어요: ${lacks.join(', ')}`, { fix: '모든 페이지의 하단에 사이트 정보의 상호와 사업자등록번호가 나오게 고쳐 줘.' });
      else put(ctx, 'A7', OK, `열어 본 ${htmlPages.length}개 페이지 모두에 ${[brand ? '상호' : '', biz ? '사업자등록번호' : ''].filter(Boolean).join('와 ')}가 나와요.`);
    }
  }

  // A8 개인정보처리방침
  if (pending(ctx, 'A8')) {
    const months = Number((facts && facts.inquiry_retention_months) ?? ctx.state.retentionMonths);
    if (privacy.status === 404) put(ctx, 'A8', MISSING, `${route.privacy} 페이지가 없어요.`, { fix: '개인정보처리방침 페이지가 없어. 만들어 줘.' });
    else if (privacy.status !== 200) put(ctx, 'A8', BAD, `${route.privacy} 가 열리지 않아요 (${statusNote(privacy)}).`);
    else {
      const text = privacy.text;
      const lacksWords = ['이름', '연락처'].filter((w) => !text.includes(w));
      let periodOk = null;
      if (Number.isFinite(months) && months > 0) {
        periodOk = new RegExp(`(?<!\\d)${months}\\s*(개월|달)`).test(text) || (months % 12 === 0 && new RegExp(`(?<!\\d)${months / 12}\\s*년`).test(text));
      }
      if (lacksWords.length) put(ctx, 'A8', BAD, `방침에 모으는 항목이 빠졌어요: ${lacksWords.join(', ')}`, { fix: '개인정보처리방침에 상담 양식에서 받는 항목(이름, 연락처 등)을 그대로 적어 줘.' });
      else if (periodOk === false) put(ctx, 'A8', BAD, `방침에 보관 기간 ${months}개월이 적혀 있지 않아요.`, { fix: `개인정보처리방침의 보관 기간을 사이트 정보와 같게(${months}개월) 고쳐 줘.` });
      else if (periodOk === null) put(ctx, 'A8', HUMAN, '보관 기간을 읽지 못해 방침과 견주지 못했어요.', { steps: ['방침에 적힌 보관 기간이 상담 양식 아래 안내와 같은지 봐 주세요.'] });
      else put(ctx, 'A8', OK, `방침에 모으는 항목과 보관 기간 ${months}개월이 적혀 있어요.`);
    }
  }

  // A10 검색 정보
  if (pending(ctx, 'A10')) {
    const problems = [];
    const noTitle = htmlPages.filter((p) => !p.title).map((p) => p.path);
    const noDesc = htmlPages.filter((p) => !p.desc).map((p) => p.path);
    if (noTitle.length) problems.push(`제목이 없는 페이지: ${noTitle.join(', ')}`);
    if (noDesc.length) problems.push(`설명이 없는 페이지: ${noDesc.join(', ')}`);
    if (sitemapRes.status !== 200) problems.push(`/sitemap.xml 이 열리지 않아요 (상태 코드 ${sitemapRes.status})`);
    else {
      if (!locPaths.includes('/')) problems.push('사이트맵에 첫 화면이 없어요');
      if (locPaths.some((p) => p === '/admin' || p.startsWith('/admin/'))) problems.push('사이트맵에 관리 화면(/admin) 주소가 있어요');
    }
    if (robotsRes.status !== 200) problems.push(`/robots.txt 가 열리지 않아요 (상태 코드 ${robotsRes.status})`);
    if (problems.length) put(ctx, 'A10', BAD, problems.join('. ') + '.', { fix: `검색 정보를 고쳐 줘: ${problems.join(', ')}.` });
    else put(ctx, 'A10', OK, `열어 본 ${htmlPages.length}개 페이지에 제목과 설명이 있고, 사이트맵과 robots.txt 가 열려요.`);
  }

  // 선택 기능의 페이지
  for (const [id, list] of Object.entries(optionalPages)) {
    if (!pending(ctx, id)) continue;
    const gone = list.filter((p) => p.status !== 200);
    const leak = hidden && id === 'A15' ? hidden.filter((slug) => list.some((p) => String(p.raw || '').includes(`${normPath(route.blog)}/${slug}`))) : [];
    if (gone.length) put(ctx, id, MISSING, `페이지가 열리지 않아요: ${gone.map((p) => `${p.path} (${statusNote(p)})`).join(', ')}`);
    else if (leak.length) put(ctx, id, BAD, `숨긴 글 ${leak.length}건의 주소가 들어 있어요.`, { fix: 'llms.txt 와 RSS 에 공개한 글만 나오게 고쳐 줘.' });
    else put(ctx, id, OK, `${list.map((p) => p.path).join(', ')} 가 열려요.`);
  }
  if (pending(ctx, 'A13')) {
    put(ctx, 'A13', HUMAN, '후기가 실제로 받은 것인지는 사람만 알 수 있어요.', {
      steps: [`홈페이지의 후기 페이지(${R(ctx, '/reviews')})를 열어 주세요.`, '내가 직접 넣은 실제 후기만 있는지, 지어낸 글이 없는지 봐 주세요.'],
    });
  }
  const external = allLinks.filter((l) => l.url && /^https?:$/.test(l.url.protocol) && l.url.origin !== site.origin);
  if (pending(ctx, 'A14')) {
    const channel = /(^|\.)(youtube\.com|youtu\.be|instagram\.com|facebook\.com|blog\.naver\.com|tiktok\.com|threads\.net|x\.com)$/i;
    const hit = external.filter((l) => channel.test(l.url.hostname));
    const frames = htmlPages.some((p) => /<iframe\b[^>]*youtube/i.test(p.html));
    if (hit.length || frames) put(ctx, 'A14', OK, '바깥 채널로 가는 링크나 영상이 있어요.', { steps: ['링크와 영상을 눌러 내 채널이 열리는지 한 번 봐 주세요.'] });
    else put(ctx, 'A14', MISSING, '유튜브나 다른 채널로 가는 링크를 찾지 못했어요.');
  }
  if (pending(ctx, 'A17')) {
    if (!external.length) put(ctx, 'A17', MISSING, '예약이나 판매 페이지로 가는 바깥 링크가 없어요.');
    else put(ctx, 'A17', HUMAN, '바깥 링크가 내 예약, 판매 페이지인지는 사람이 봐야 해요.', { steps: ['예약 또는 구매 버튼을 눌러 주세요.', '내가 쓰는 예약, 판매 페이지가 열리는지 봐 주세요.'] });
  }

  // A9 휴대폰 화면
  if (pending(ctx, 'A9')) {
    const targets = uniq([home, about, services, servicePages[0], blog, postPages[0], contact, privacy, ...postPages, ...servicePages, ...htmlPages]
      .filter((p) => p && p.html).map((p) => site.origin + p.path)).slice(0, 16);
    const phoneSteps = ['휴대폰으로 홈페이지를 열어 주세요.', '페이지마다 화면을 옆으로 밀어 보고, 옆으로 밀리는 페이지가 있으면 Claude 에게 알려 주세요.'];
    if (!targets.length) put(ctx, 'A9', HUMAN, '열린 페이지가 없어 너비를 재지 못했어요.', { steps: phoneSteps });
    else {
      const res = await measureOverflow(targets, 90000);
      if (!res.ok) put(ctx, 'A9', HUMAN, `휴대폰 너비로 재지 못했어요 (${res.why}).`, { steps: phoneSteps });
      else {
        const over = res.pages.filter((p) => p.overflow > 1);
        const pathOf = (u) => { try { return new URL(u).pathname; } catch { return u; } };
        if (over.length) {
          put(ctx, 'A9', BAD, `너비 360px 에서 가로로 넘치는 페이지가 있어요: ${over.map((p) => `${pathOf(p.url)} (${Math.round(p.overflow)}px 넘침)`).join(', ')}`, {
            fix: `휴대폰 너비 360px 에서 ${over.map((p) => pathOf(p.url)).join(', ')} 페이지가 가로로 넘쳐. 넘치는 곳을 찾아 고쳐 줘.`,
          });
        } else if (res.pages.length < targets.length) {
          put(ctx, 'A9', HUMAN, `${targets.length}개 가운데 ${res.pages.length}개만 쟀어요. 잰 페이지는 넘치지 않아요.`, { steps: phoneSteps });
        } else put(ctx, 'A9', OK, `너비 360px 에서 ${res.pages.length}개 페이지가 가로로 넘치지 않아요.`);
      }
    }
  }
}

// ===== A9: 화면 없이 띄운 크롬/엣지로 너비 재기 =====

function findBrowser() {
  const list = [];
  if (process.platform === 'win32') {
    const roots = uniq([process.env.ProgramFiles, process.env['ProgramFiles(x86)'], process.env.LOCALAPPDATA].filter(Boolean));
    for (const r of roots) list.push(path.join(r, 'Google', 'Chrome', 'Application', 'chrome.exe'));
    for (const r of roots) list.push(path.join(r, 'Microsoft', 'Edge', 'Application', 'msedge.exe'));
  } else if (process.platform === 'darwin') {
    list.push('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge', '/Applications/Chromium.app/Contents/MacOS/Chromium');
  } else {
    const names = ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge'];
    for (const dir of String(process.env.PATH || '').split(path.delimiter)) for (const n of names) if (dir) list.push(path.join(dir, n));
  }
  return list.find((p) => { try { return fs.statSync(p).isFile(); } catch { return false; } }) || null;
}

function cdpConnect(wsUrl) {
  const ws = new WebSocket(wsUrl);
  let seq = 0;
  const waiting = new Map();
  const listeners = new Set();
  ws.addEventListener('message', (ev) => {
    let msg;
    try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : Buffer.from(ev.data).toString('utf8')); } catch { return; }
    if (msg.id && waiting.has(msg.id)) {
      const w = waiting.get(msg.id);
      waiting.delete(msg.id);
      clearTimeout(w.timer);
      if (msg.error) w.reject(new Error(msg.error.message || 'cdp')); else w.resolve(msg.result || {});
    } else if (msg.method) for (const fn of [...listeners]) fn(msg);
  });
  const opened = new Promise((resolve, reject) => {
    ws.addEventListener('open', () => resolve(), { once: true });
    ws.addEventListener('error', () => reject(new Error('ws')), { once: true });
  });
  return {
    opened,
    send(method, params = {}, sessionId, ms = 10000) {
      return new Promise((resolve, reject) => {
        const id = ++seq;
        const timer = setTimeout(() => { waiting.delete(id); reject(new Error('timeout')); }, ms);
        waiting.set(id, { resolve, reject, timer });
        try { ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) })); } catch (e) { clearTimeout(timer); waiting.delete(id); reject(e); }
      });
    },
    waitEvent(method, sessionId, ms) {
      return new Promise((resolve) => {
        const fn = (msg) => {
          if (msg.method === method && (!sessionId || msg.sessionId === sessionId)) { listeners.delete(fn); clearTimeout(timer); resolve(true); }
        };
        const timer = setTimeout(() => { listeners.delete(fn); resolve(false); }, ms);
        listeners.add(fn);
      });
    },
    close() {
      for (const w of waiting.values()) { clearTimeout(w.timer); w.reject(new Error('closed')); }
      waiting.clear();
      try { ws.close(); } catch { /* 이미 닫힘 */ }
    },
  };
}

function waitExit(child, ms) {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), ms);
    child.once('exit', () => { clearTimeout(timer); resolve(true); });
  });
}
function killTree(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  try {
    if (process.platform === 'win32') spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true });
    else child.kill('SIGKILL');
  } catch { /* 이미 꺼짐 */ }
}
// 임시 폴더 이름(bh-check-…)이 명령 줄에 들어 있는 브라우저만 끈다. 다른 브라우저는 건드리지 않는다.
function killByProfile(dir) {
  const tag = path.basename(dir);
  if (!/^bh-check-[A-Za-z0-9_-]+$/.test(tag)) return;
  try {
    if (process.platform === 'win32') {
      const script = `Get-CimInstance Win32_Process | Where-Object { $_.Name -match '^(chrome|msedge|chromium)\\.exe$' -and $_.CommandLine -like '*${tag}*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }`;
      spawnSync('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], { stdio: 'ignore', windowsHide: true, timeout: 20000 });
    } else spawnSync('pkill', ['-9', '-f', tag], { stdio: 'ignore', timeout: 10000 });
  } catch { /* 끌 것이 없음 */ }
}
async function removeDir(dir, tries = 20) {
  for (let i = 0; i < tries; i++) {
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }); } catch { /* 잠긴 파일이 풀릴 때까지 다시 */ }
    if (!fs.existsSync(dir)) return true;
    await sleep(250);
  }
  return !fs.existsSync(dir);
}

// 브라우저를 한 번 띄워 연결한다. 실패하면 띄운 것을 끄고 폴더를 지운 뒤 null 을 돌려준다.
async function launchBrowser(exe, deadline) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bh-check-'));
  const child = spawn(exe, [
    '--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync',
    '--disable-background-networking', '--disable-component-update', '--disable-gpu', '--mute-audio', 'about:blank',
  ], { stdio: 'ignore', windowsHide: true });
  const onExit = () => { killTree(child); killByProfile(dir); };
  const onSignal = () => {
    onExit();
    try { fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* 잠긴 파일은 남을 수 있다 */ }
    process.exit(130);
  };
  process.once('exit', onExit);
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);
  let client = null;
  const stop = async () => {
    let asked = false;
    try { if (client) { await client.send('Browser.close', {}, undefined, 3000); asked = true; } } catch { /* 아래에서 강제로 끈다 */ }
    if (client) client.close();
    if (!(await waitExit(child, asked ? 3000 : 500))) { killTree(child); await waitExit(child, 3000); }
    // 엣지는 띄운 프로그램이 브라우저를 새로 띄우고 먼저 끝나기도 한다. 그러면 위에서 끈 것이 진짜 브라우저가 아니다.
    // 윈도우에서는 브라우저가 살아 있으면 폴더가 지워지지 않으므로, 그때 폴더 이름으로 찾아 끈다.
    if (process.platform !== 'win32') killByProfile(dir);
    if (!(await removeDir(dir, asked ? 12 : 2))) { killByProfile(dir); await removeDir(dir, 24); }
    process.removeListener('exit', onExit);
    process.removeListener('SIGINT', onSignal);
    process.removeListener('SIGTERM', onSignal);
  };
  try {
    let spawnFailed = false;
    let exitedAt = 0;
    child.once('error', () => { spawnFailed = true; });
    child.once('exit', () => { exitedAt = Date.now(); });
    const portFile = path.join(dir, 'DevToolsActivePort');
    let port = 0;
    let wsPath = '';
    // 띄운 프로그램이 끝나도 바로 포기하지 않는다(새로 띄운 브라우저가 포트 파일을 쓸 수 있다). 8초까지 기다린다.
    while (Date.now() < deadline && !spawnFailed && !(exitedAt && Date.now() - exitedAt > 8000)) {
      try {
        const lines = fs.readFileSync(portFile, 'utf8').split(/\r?\n/);
        if (Number(lines[0]) > 0 && lines[1]) { port = Number(lines[0]); wsPath = lines[1].trim(); break; }
      } catch { /* 아직 안 생김 */ }
      await sleep(100);
    }
    if (!port) { await stop(); return { why: '브라우저가 뜨지 않음' }; }
    if (port >= BLOCKED_PORT_MIN && port <= BLOCKED_PORT_MAX) { await stop(); return { retry: true, why: '쓰면 안 되는 포트가 잡힘' }; }
    client = cdpConnect(`ws://127.0.0.1:${port}${wsPath}`);
    await client.opened;
    return { client, stop };
  } catch {
    await stop();
    return { why: '브라우저에 연결하지 못함' };
  }
}

async function measureOverflow(urls, budgetMs) {
  if (typeof WebSocket === 'undefined') return { ok: false, why: '이 노드 버전에는 필요한 기능이 없음' };
  const exe = findBrowser();
  if (!exe) return { ok: false, why: '크롬이나 엣지를 찾지 못함' };
  const deadline = Date.now() + budgetMs;
  let browser = await launchBrowser(exe, Math.min(deadline, Date.now() + 20000));
  if (browser.retry) browser = await launchBrowser(exe, Math.min(deadline, Date.now() + 20000));
  if (!browser.client) return { ok: false, why: browser.why || '브라우저를 띄우지 못함' };
  const pages = [];
  try {
    const { client } = browser;
    const { targetId } = await client.send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await client.send('Target.attachToTarget', { targetId, flatten: true });
    await client.send('Emulation.setDeviceMetricsOverride', { width: 360, height: 800, deviceScaleFactor: 2, mobile: true }, sessionId);
    await client.send('Page.enable', {}, sessionId);
    for (const url of urls) {
      const left = deadline - Date.now();
      if (left < 3000) break;
      const loaded = client.waitEvent('Page.loadEventFired', sessionId, Math.min(10000, left - 1500));
      await client.send('Page.navigate', { url }, sessionId, Math.min(10000, left));
      await loaded;
      await sleep(400);
      const r = await client.send('Runtime.evaluate', {
        expression: '(function(){var d=document.documentElement;var w=Math.min(window.innerWidth,d.clientWidth||window.innerWidth);return d.scrollWidth-w;})()',
        returnByValue: true,
      }, sessionId, 5000);
      const value = r && r.result ? Number(r.result.value) : NaN;
      if (Number.isFinite(value)) pages.push({ url, overflow: value });
    }
  } catch {
    if (!pages.length) return { ok: false, why: '브라우저로 페이지를 열지 못함' };
  } finally {
    await browser.stop();
  }
  return pages.length ? { ok: true, pages } : { ok: false, why: '시간 안에 재지 못함' };
}

// ===== 흐름 점검 (flow) =====
// 넣는 것은 모두 is_test 와 [점검] 표시를 달고, 끝나면 지운다. 표시가 없는 줄은 건드리지 않는다.

const TEST_PHONE = '000-0000-0000';
const ADMIN_STEPS = {
  B2: ['관리 화면(/admin)에 로그인해 주세요.', "'오늘 할 일'의 새 상담 수가 상담 목록의 '새로 옴' 수와 같은지 봐 주세요.", '확인할 초안 수가 글 목록의 숨긴 글 수와 같은지 봐 주세요.'],
  B3: ['관리 화면의 상담 목록을 열어 주세요.', "상담 하나를 '연락함'으로 바꾸고 메모를 남긴 뒤, 새로 고쳐도 남아 있는지 봐 주세요.", '이름으로 찾기가 되는지 봐 주세요.'],
  B4: ['관리 화면에서 글을 하나 쓰고 사진을 넣어 미리 보기를 열어 주세요.', '확인 표시를 모두 채우고 공개한 뒤 홈페이지 블로그에 나오는지 봐 주세요.', '숨김으로 바꾸면 블로그에서 사라지는지, 예약 공개는 시각 전에 보이지 않는지 봐 주세요.'],
  B5: ['관리 화면에서 글 분류를 하나 더해 주세요.', '글을 쓸 때 그 분류를 고를 수 있는지, 블로그 목록에서 분류로 볼 수 있는지 봐 주세요.'],
  B6: ['관리 화면에서 글을 하나 열어 주세요.', '확인 표시 하나를 비워 둔 채 공개를 눌러 주세요.', '공개되지 않고 안내가 나오는지 봐 주세요.'],
  B7: ['관리 화면의 사이트 정보에서 전화번호를 바꿔 저장해 주세요.', '홈페이지 하단과 전화 버튼의 번호가 함께 바뀌는지 봐 주세요.', '원래 번호로 되돌려 주세요.'],
  B8: ['관리 화면의 서비스와 소개 내용에서 한 줄을 고쳐 저장해 주세요.', '홈페이지에 고친 내용이 나오는지 봐 주세요.'],
};
const ADMIN_ROUTES = {
  B2: ['/admin'], B3: ['/admin/inquiries'], B4: ['/admin/posts', '/admin/posts/[id]'], B5: ['/admin/categories'],
  B6: ['/admin/posts'], B7: ['/admin/site'], B8: ['/admin/content'],
};
const WRITER_IDS = ['B9', 'B10', 'B11', 'B12', 'B13'];

function missingRoutes(ctx, id) { return (ADMIN_ROUTES[id] || []).filter((r) => !hasRoute(ctx, r)); }
function putAdminHuman(ctx, id, reason) {
  if (!pending(ctx, id)) return;
  const gone = missingRoutes(ctx, id);
  if (gone.length) put(ctx, id, MISSING, `관리 화면 페이지가 없어요: ${gone.map((r) => R(ctx, r)).join(', ')}`, { fix: `관리 화면에 ${gone.map((r) => R(ctx, r)).join(', ')} 페이지가 없어. 만들어 줘.` });
  else put(ctx, id, HUMAN, reason, { steps: ADMIN_STEPS[id] });
}

async function checkFlow(ctx) {
  const ids = groupIds(ctx, 'flow');
  const all = (status, reason, steps) => { for (const id of ids) if (pending(ctx, id)) put(ctx, id, status, reason, { steps }); };
  if (ctx.lib.DRY) return all(HUMAN, '연습 모드라 데이터베이스에 시험 자료를 넣지 않았어요.', ['연습 모드를 빼고 점검을 다시 돌려 주세요.']);
  const ready = supabaseReady(ctx);
  if (!ready.ok) {
    return all(HUMAN, `.env.local 에 없는 값이 있어요: ${ready.missing.join(', ')}`, ['Claude 에게 "수파베이스 연결 값을 다시 넣어 줘"라고 말해 주세요.', '점검을 다시 돌려 주세요.']);
  }
  ctx.say('데이터베이스에 시험 자료를 넣어 흐름을 보고 있어요. 끝나면 지워요.');
  const cleanup = makeCleanup(ctx);
  const rid = crypto.randomBytes(4).toString('hex');
  const steps = [
    ['B3', () => flowInquiryStore(ctx, cleanup, rid)],
    ['A4', () => flowSubmit(ctx, cleanup, rid)],
    ['C4', () => flowPurge(ctx, cleanup, rid)],
    ['C5', () => flowSchedule(ctx, cleanup, rid)],
    ['B9', () => flowWriter(ctx)],
    ['B14', () => flowImage(ctx)],
    ['B16', () => flowKakao(ctx)],
    ['B8', () => putAdminHuman(ctx, 'B8', '고친 내용이 홈페이지에 나오는지는 화면에서 봐야 해요.')],
  ];
  try {
    for (const [id, fn] of steps) {
      try { await fn(); } catch {
        if (pending(ctx, id)) put(ctx, id, HUMAN, '점검하다가 오류가 나서 끝까지 보지 못했어요.', { steps: ['점검을 한 번 더 돌려 주세요.', '또 같은 결과면 Claude 에게 이 줄을 보여 주세요.'] });
      }
    }
  } finally {
    await cleanup.run();
  }
}

const inquiryPath = (ctx, params) => `/rest/v1/${T(ctx, 'inquiries')}?${qs(params)}`;

// B2, B3 (+B4, B5, B6, B7): 상담이 저장되고, 밖에서는 읽히지 않는지.
async function flowInquiryStore(ctx, cleanup, rid) {
  const cName = C(ctx, 'inquiries', 'name');
  const cTest = C(ctx, 'inquiries', 'is_test');
  const name = `${TEST_MARK} 저장 확인 ${rid}`;
  const body = mapRow(ctx, 'inquiries', {
    name, phone: '000-0000-0001', message: `${TEST_MARK} 자동 점검이 넣은 시험 상담이에요.`,
    consent_at: new Date().toISOString(), status: 'new', is_test: true,
  });
  cleanup.add(`시험 상담 '${name}'`, async () => {
    const r = await rest(ctx, 'DELETE', inquiryPath(ctx, { [cName]: `eq.${name}`, [cTest]: 'eq.true' }), { key: 'secret' });
    return is2xx(r) || tableGone(r);
  });
  const ins = await rest(ctx, 'POST', `/rest/v1/${T(ctx, 'inquiries')}`, { key: 'secret', body, headers: { Prefer: 'return=minimal' } });
  let dbProblem = null;
  if (tableGone(ins)) dbProblem = [MISSING, '상담 표(inquiries)가 없어요.'];
  else if (!is2xx(ins)) dbProblem = [BAD, `상담 표에 시험 상담을 넣지 못했어요 (${codeNote(ins)}).`];
  else {
    const back = await rest(ctx, 'GET', inquiryPath(ctx, { [cName]: `eq.${name}`, select: 'id' }), { key: 'secret' });
    const outside = await rest(ctx, 'GET', inquiryPath(ctx, { [cName]: `eq.${name}`, select: 'id' }), { key: 'publishable' });
    if (rowsOf(back).length !== 1) dbProblem = [BAD, '넣은 시험 상담이 다시 읽히지 않아요.'];
    else if (rowsOf(outside).length) dbProblem = [BAD, '로그인하지 않아도 상담이 읽혀요. 고객 연락처가 밖에서 보일 수 있어요.'];
  }
  if (dbProblem) {
    if (pending(ctx, 'B3')) put(ctx, 'B3', dbProblem[0], dbProblem[1], { fix: `${dbProblem[1]} 약속(contract.md 4장, 6장)대로 고쳐 줘.` });
  } else putAdminHuman(ctx, 'B3', '상담이 저장되고 밖에서는 읽히지 않아요. 화면에서 바꾸는 것은 직접 봐야 해요.');
  for (const id of ['B2', 'B4', 'B5', 'B6', 'B7']) putAdminHuman(ctx, id, '로그인이 필요한 화면이라 직접 봐야 해요.');
}

// A4, C3: 상담 접수 함수. 꺼져 있으면 거절하는지, 켜져 있으면 동의와 도배 막기가 되는지.
async function flowSubmit(ctx, cleanup, rid) {
  if (!active(ctx, 'A4') && !active(ctx, 'C3')) return;
  const cName = C(ctx, 'inquiries', 'name');
  const cPhone = C(ctx, 'inquiries', 'phone');
  const cTest = C(ctx, 'inquiries', 'is_test');
  const name = `${TEST_MARK} 접수 확인 ${rid}`;
  const mine = { [cName]: `eq.${name}`, [cPhone]: `eq.${TEST_PHONE}` };
  const call = (consent) => rest(ctx, 'POST', `/rest/v1/rpc/${F(ctx, 'submit_inquiry')}`, {
    key: 'publishable',
    body: { p_name: name, p_phone: TEST_PHONE, p_message: `${TEST_MARK} 자동 점검이 보낸 시험 상담이에요.`, p_topic: TEST_MARK, p_preferred: TEST_MARK, p_consent: consent },
  });
  // 접수 함수는 is_test 를 늘 거짓으로 넣는다. 그래서 이름과 번호로 내 줄만 골라 표시한 뒤 지운다.
  cleanup.add('접수 시험으로 들어간 상담', async () => {
    await rest(ctx, 'PATCH', inquiryPath(ctx, mine), { key: 'secret', body: { [cTest]: true }, headers: { Prefer: 'return=minimal' } });
    const del = await rest(ctx, 'DELETE', inquiryPath(ctx, { ...mine, [cTest]: 'eq.true' }), { key: 'secret' });
    const left = await rest(ctx, 'GET', inquiryPath(ctx, { ...mine, select: 'id' }), { key: 'secret' });
    return (is2xx(del) || tableGone(del)) && rowsOf(left).length === 0;
  });

  const info = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'site_info')}?${qs({ id: 'eq.1', select: C(ctx, 'site_info', 'inquiry_open') })}`, { key: 'publishable' });
  const infoRow = rowsOf(info)[0];
  if (!infoRow) {
    const why = `사이트 정보에서 상담 접수가 켜져 있는지 읽지 못했어요 (${codeNote(info)}).`;
    for (const id of ['A4', 'C3']) if (pending(ctx, id)) put(ctx, id, BAD, why, { fix: `${why} site_info 표와 읽기 권한을 약속대로 고쳐 줘.` });
    return;
  }
  const open = infoRow[C(ctx, 'site_info', 'inquiry_open')] === true;

  if (!open) {
    const r = await call(true);
    if (fnGone(r)) {
      if (pending(ctx, 'A4')) put(ctx, 'A4', MISSING, '상담 접수 함수(submit_inquiry)가 없어요.', { fix: '상담 접수 함수 submit_inquiry 를 약속(contract.md 4장)대로 만들어 줘.' });
      if (pending(ctx, 'C3')) put(ctx, 'C3', MISSING, '상담 접수 함수가 없어 도배 막기도 없어요.');
      return;
    }
    if (is2xx(r)) {
      if (pending(ctx, 'A4')) put(ctx, 'A4', BAD, '상담 접수를 꺼 두었는데도 상담이 들어가요.', { fix: 'submit_inquiry 가 site_info.inquiry_open 이 거짓이면 inquiry_closed 오류를 내게 고쳐 줘.' });
    } else if (errHas(r, 'inquiry_closed')) {
      if (pending(ctx, 'A4')) put(ctx, 'A4', OK, '접수 함수가 있고, 접수를 꺼 둔 지금은 거절해요. 상담 접수는 아직 꺼져 있어요. 잠금 점검을 통과한 뒤에 켜요.');
    } else if (pending(ctx, 'A4')) {
      put(ctx, 'A4', BAD, `접수가 꺼져 있을 때 내야 하는 inquiry_closed 오류가 나오지 않았어요 (${codeNote(r)}).`, { fix: 'submit_inquiry 를 publishable 키로 부르면 접수가 꺼져 있을 때 inquiry_closed 오류가 나와야 해. 권한과 함수를 고쳐 줘.' });
    }
    if (pending(ctx, 'C3')) put(ctx, 'C3', HUMAN, '상담 접수가 꺼져 있어서 도배 막기를 시험하지 못했어요.', { steps: ['잠금 점검을 통과해 상담 접수를 켜 주세요.', '점검을 다시 돌려 주세요.'] });
    return;
  }

  // 접수가 켜져 있을 때
  const noConsent = await call(false);
  if (fnGone(noConsent)) {
    for (const id of ['A4', 'C3']) if (pending(ctx, id)) put(ctx, id, MISSING, '상담 접수 함수(submit_inquiry)가 없어요.', { fix: '상담 접수 함수 submit_inquiry 를 약속(contract.md 4장)대로 만들어 줘.' });
    return;
  }
  const results = [];
  for (let i = 0; i < 4; i++) results.push(await call(true));
  const okCount = results.filter(is2xx).length;
  const stored = await rest(ctx, 'GET', inquiryPath(ctx, { ...mine, select: 'id' }), { key: 'secret' });
  const outside = await rest(ctx, 'GET', inquiryPath(ctx, { ...mine, select: 'id' }), { key: 'publishable' });

  if (pending(ctx, 'A4')) {
    if (is2xx(noConsent)) put(ctx, 'A4', BAD, '동의하지 않았는데도 상담이 들어가요.', { fix: 'submit_inquiry 가 p_consent 가 참이 아니면 consent_required 오류를 내게 고쳐 줘.' });
    else if (!errHas(noConsent, 'consent_required')) put(ctx, 'A4', BAD, `동의하지 않았을 때 내야 하는 consent_required 오류가 나오지 않았어요 (${codeNote(noConsent)}).`, { fix: 'submit_inquiry 를 publishable 키로 부를 수 있는지, 동의가 없으면 consent_required 오류를 내는지 고쳐 줘.' });
    else if (!is2xx(results[0]) && errHas(results[0], 'too_many')) put(ctx, 'A4', HUMAN, '최근 1시간에 들어온 상담이 많아 시험 접수가 막혔어요.', { steps: ['1시간 뒤에 점검을 다시 돌려 주세요.'] });
    else if (!is2xx(results[0])) put(ctx, 'A4', BAD, `동의하고 보낸 시험 상담이 들어가지 않아요 (${codeNote(results[0])}).`, { fix: 'submit_inquiry 로 상담이 들어가지 않아. 함수와 권한을 약속대로 고쳐 줘.' });
    else if (rowsOf(stored).length < 1) put(ctx, 'A4', BAD, '접수는 됐다고 나오는데 상담 표에 남지 않았어요.');
    else if (rowsOf(outside).length) put(ctx, 'A4', BAD, '로그인하지 않아도 방금 넣은 상담이 읽혀요.');
    else put(ctx, 'A4', OK, '동의하면 상담이 들어가고, 동의하지 않으면 거절해요.', { steps: ['홈페이지 문의 페이지에서 상담을 하나 남기고 관리 화면에 같은 내용이 보이는지 한 번 봐 주세요.'] });
  }
  if (pending(ctx, 'C3')) {
    const fourth = results[3];
    if (okCount === 3 && !is2xx(fourth) && errHas(fourth, 'too_many')) put(ctx, 'C3', OK, '같은 연락처로 네 번째 보낸 상담은 막혀요.');
    else if (okCount === 4) put(ctx, 'C3', BAD, '같은 연락처로 네 번을 보내도 모두 들어가요.', { fix: 'submit_inquiry 에 같은 연락처로 1시간에 3건이 넘으면 too_many 오류를 내는 규칙을 넣어 줘. 숨긴 덫 칸은 쓰지 마.' });
    else if (okCount < 3 && results.some((r) => errHas(r, 'too_many'))) put(ctx, 'C3', HUMAN, '최근 1시간에 들어온 상담이 많아 네 번을 다 시험하지 못했어요.', { steps: ['1시간 뒤에 점검을 다시 돌려 주세요.'] });
    else put(ctx, 'C3', BAD, `네 번 보낸 결과가 기준과 달라요 (들어간 것 ${okCount}건, 네 번째 ${codeNote(fourth)}).`, { fix: 'submit_inquiry 가 같은 연락처로 세 번까지 받고 네 번째는 too_many 오류로 막게 고쳐 줘.' });
  }
}

// C4: 보관 기간이 지난 상담만 지워지는지.
async function flowPurge(ctx, cleanup, rid) {
  if (!active(ctx, 'C4')) return;
  const cName = C(ctx, 'inquiries', 'name');
  const cTest = C(ctx, 'inquiries', 'is_test');
  const cCreated = C(ctx, 'inquiries', 'created_at');
  const oldName = `${TEST_MARK} 오래된 상담 ${rid}`;
  const newName = `${TEST_MARK} 새 상담 ${rid}`;
  const tenYearsAgo = new Date(Date.now() - 3653 * 86400000).toISOString();
  const base = { phone: '000-0000-0002', message: `${TEST_MARK} 보관 기간 시험`, consent_at: new Date().toISOString(), status: 'new', is_test: true };
  for (const n of [oldName, newName]) {
    cleanup.add(`시험 상담 '${n}'`, async () => {
      const r = await rest(ctx, 'DELETE', inquiryPath(ctx, { [cName]: `eq.${n}`, [cTest]: 'eq.true' }), { key: 'secret' });
      return is2xx(r) || tableGone(r);
    });
  }
  const fnPath = `/rest/v1/rpc/${F(ctx, 'purge_old_inquiries')}`;
  const fix = 'purge_old_inquiries 를 약속(contract.md 4장)대로 고쳐 줘. 보관 기간이 지난 상담만 지우고, service_role 만 부를 수 있어야 해.';

  // 밖에서는 부르지 못해야 한다. 이것부터 본다(시험 자료를 넣기 전이라 지워질 것이 없다).
  const outside = await rest(ctx, 'POST', fnPath, { key: 'publishable', body: {} });
  if (is2xx(outside)) return put(ctx, 'C4', BAD, '로그인하지 않은 사람도 상담 지우기 함수를 부를 수 있어요.', { fix });

  const ins = await rest(ctx, 'POST', `/rest/v1/${T(ctx, 'inquiries')}`, {
    key: 'secret', headers: { Prefer: 'return=minimal' },
    body: [mapRow(ctx, 'inquiries', { ...base, name: oldName, created_at: tenYearsAgo }), mapRow(ctx, 'inquiries', { ...base, name: newName, created_at: new Date().toISOString() })],
  });
  if (tableGone(ins)) return put(ctx, 'C4', MISSING, '상담 표(inquiries)가 없어요.');
  if (!is2xx(ins)) return put(ctx, 'C4', HUMAN, `시험 상담을 넣지 못해 보관 기간을 시험하지 못했어요 (${codeNote(ins)}).`, { steps: ['Claude 에게 이 줄을 보여 주고 상담 표의 칸이 약속과 같은지 봐 달라고 해 주세요.'] });

  // 진짜 상담 가운데 최근 20일 것의 수를 앞뒤로 센다. 번호만 읽는다.
  const recentSince = new Date(Date.now() - 20 * 86400000).toISOString();
  const countReal = async () => {
    const r = await rest(ctx, 'GET', inquiryPath(ctx, { select: 'id', [cTest]: 'eq.false', [cCreated]: `gte.${recentSince}`, limit: '1000' }), { key: 'secret' });
    return is2xx(r) && Array.isArray(r.data) ? r.data.length : null;
  };
  const before = await countReal();
  const run = await rest(ctx, 'POST', fnPath, { key: 'secret', body: {} });
  if (fnGone(run)) return put(ctx, 'C4', MISSING, '보관 기간이 지난 상담을 지우는 함수(purge_old_inquiries)가 없어요.', { fix });
  if (!is2xx(run)) return put(ctx, 'C4', BAD, `상담 지우기 함수가 돌지 않아요 (${codeNote(run)}).`, { fix });
  const after = await countReal();
  const has = async (n) => rowsOf(await rest(ctx, 'GET', inquiryPath(ctx, { [cName]: `eq.${n}`, select: 'id' }), { key: 'secret' })).length > 0;
  const oldLeft = await has(oldName);
  const newLeft = await has(newName);
  if (before != null && after != null && before < 1000 && after < before) {
    return put(ctx, 'C4', BAD, `최근 20일 안에 들어온 진짜 상담 ${before - after}건이 함께 지워졌어요. 백업에서 되살려야 해요.`, {
      fix: 'purge_old_inquiries 가 보관 기간이 지나지 않은 상담까지 지웠어. 함수를 먼저 고치고, 가장 최근 백업에서 지워진 상담을 되살려 줘.',
    });
  }
  if (oldLeft) return put(ctx, 'C4', BAD, '10년 전 날짜로 넣은 시험 상담이 지워지지 않았어요.', { fix });
  if (!newLeft) return put(ctx, 'C4', BAD, '방금 넣은 시험 상담까지 지워졌어요. 보관 기간이 지나지 않은 상담이 지워질 수 있어요.', { fix });
  put(ctx, 'C4', OK, '보관 기간이 지난 상담은 지워지고, 지나지 않은 상담은 남아요. 밖에서는 이 함수를 부르지 못해요.');
}

// C5 (+A3): 숨긴 글과 예약한 글은 밖에서 읽히지 않는지.
async function flowSchedule(ctx, cleanup, rid) {
  if (!active(ctx, 'C5')) return;
  const cSlug = C(ctx, 'posts', 'slug');
  const cTest = C(ctx, 'posts', 'is_test');
  const day = 86400000;
  const kinds = {
    draft: { status: 'draft', published_at: null, label: '숨긴 글' },
    future: { status: 'published', published_at: new Date(Date.now() + day).toISOString(), label: '내일 공개할 글' },
    past: { status: 'published', published_at: new Date(Date.now() - day).toISOString(), label: '어제 공개한 글' },
  };
  const slugs = Object.fromEntries(Object.keys(kinds).map((k) => [k, `bh-check-${rid}-${k}`]));
  const postsPath = (params) => `/rest/v1/${T(ctx, 'posts')}?${qs(params)}`;
  cleanup.add('시험 글 3건', async () => {
    const r = await rest(ctx, 'DELETE', postsPath({ [cSlug]: `in.(${Object.values(slugs).join(',')})`, [cTest]: 'eq.true' }), { key: 'secret' });
    return is2xx(r) || tableGone(r);
  });
  const rows = Object.entries(kinds).map(([k, v]) => mapRow(ctx, 'posts', {
    slug: slugs[k], title: `${TEST_MARK} ${v.label} ${rid}`, summary: TEST_MARK, body: `${TEST_MARK} 자동 점검이 넣은 시험 글이에요.`,
    status: v.status, published_at: v.published_at, source: 'manual', is_test: true,
  }));
  const ins = await rest(ctx, 'POST', `/rest/v1/${T(ctx, 'posts')}`, { key: 'secret', body: rows, headers: { Prefer: 'return=minimal' } });
  if (tableGone(ins)) return put(ctx, 'C5', MISSING, '글 표(posts)가 없어요.');
  if (columnGone(ins)) return put(ctx, 'C5', BAD, `글 표(posts)에 약속한 칸이 빠져 있어요 (${codeNote(ins)}).`, { fix: 'posts 표의 칸을 약속(contract.md 4장)과 견주어 빠진 칸을 더해 줘.' });
  if (!is2xx(ins)) return put(ctx, 'C5', HUMAN, `시험 글을 넣지 못해 예약 공개를 시험하지 못했어요 (${codeNote(ins)}).`, { steps: ['Claude 에게 이 줄을 보여 주고 글 표의 칸이 약속과 같은지 봐 달라고 해 주세요.'] });

  const readable = {};
  for (const k of Object.keys(kinds)) {
    const r = await rest(ctx, 'GET', postsPath({ [cSlug]: `eq.${slugs[k]}`, select: cSlug }), { key: 'publishable' });
    readable[k] = rowsOf(r).length > 0;
  }
  const fix = 'posts 표의 읽기 규칙(RLS)이 status 가 published 이고 published_at 이 지금보다 앞일 때만 읽히게 고쳐 줘.';
  const leaks = ['draft', 'future'].filter((k) => readable[k]).map((k) => kinds[k].label);
  if (leaks.length) {
    worsen(ctx, 'A3', BAD, `밖에서 ${leaks.join('과 ')}이 읽혀요.`, { fix });
    return put(ctx, 'C5', BAD, `로그인하지 않아도 ${leaks.join('과 ')}이 읽혀요.`, { fix });
  }
  if (!readable.past) return put(ctx, 'C5', BAD, '공개 시각이 지난 글도 밖에서 읽히지 않아요.', { fix });

  // 홈페이지가 답하면 주소로도 열어 본다.
  let siteNote = '';
  const site = await getSite(ctx);
  if (site) {
    const shown = [];
    let soft = false;
    for (const k of ['draft', 'future']) {
      const r = await siteGet(ctx, `${normPath(R(ctx, '/blog'))}/${slugs[k]}`);
      if (r.status === 200 && String(r.text).includes(rid)) shown.push(kinds[k].label);
      else if (r.status === 200) soft = true;
    }
    if (shown.length) {
      worsen(ctx, 'A3', BAD, `홈페이지에서 ${shown.join('과 ')}의 주소가 열려요.`, { fix: '블로그 글 페이지가 숨긴 글과 예약한 글을 열어 주지 않게 고쳐 줘. 비밀 키로 글을 읽고 있는지도 봐 줘.' });
      return put(ctx, 'C5', BAD, `홈페이지에서 ${shown.join('과 ')}의 주소가 열려요.`, { fix: '블로그 글 페이지가 숨긴 글과 예약한 글을 열어 주지 않게 고쳐 줘. 비밀 키로 글을 읽고 있는지도 봐 줘.' });
    }
    siteNote = soft ? ' 없는 글 주소가 404 가 아니라 200 으로 답해요. 검색엔진이 헷갈릴 수 있어요.' : ' 홈페이지에서도 주소가 열리지 않아요.';
  }
  put(ctx, 'C5', OK, `숨긴 글과 내일 공개할 글은 밖에서 읽히지 않고, 어제 공개한 글만 읽혀요.${siteNote}`);
}

// 예약 글쓰기와 그림 만들기를 받는 서버 주소(/api/writer/run, /api/writer/image)는 전용 열쇠가 맞을 때만 일해야 한다. 열쇠 없이, 틀린 열쇠로 불러 본다.
// 돌려주는 것: null(볼 수 없음), { ok: true }, { ok: false, why }
async function probeWriter(ctx, route = '/api/writer/run', what = '글쓰기') {
  if (!hasRoute(ctx, route)) return null;
  const site = await getSite(ctx);
  if (!site) return null;
  const url = site.origin + R(ctx, route);
  for (const [word, headers] of [['열쇠 없이', {}], ['틀린 열쇠로', { Authorization: `Bearer ${crypto.randomBytes(24).toString('hex')}` }]]) {
    let status = 0;
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: '{}', redirect: 'manual', signal: AbortSignal.timeout(SITE_TIMEOUT_MS) });
      status = r.status;
      await r.arrayBuffer().catch(() => {});
    } catch { return null; }
    if (status === 404 || status === 405) return null; // 아직 올리지 않았거나 다른 모양
    if (status !== 401 && status !== 403) return { ok: false, why: `${word} 불렀는데 거절하지 않았어요(상태 코드 ${status}). 누구나 ${what}를 시켜 API 요금을 쓰게 할 수 있어요.` };
  }
  return { ok: true };
}

// B9~B13, B17: 글쓰기 설정.
async function flowWriter(ctx) {
  const ids = [...WRITER_IDS, 'B17'].filter((id) => pending(ctx, id));
  if (!ids.length) return;
  const writerIds = ids.filter((id) => id !== 'B17');
  const routeGone = !hasRoute(ctx, '/admin/writer');
  const settings = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'writer_settings')}?${qs({ id: 'eq.1', select: '*' })}`, { key: 'secret' });
  const topics = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'writer_topics')}?${qs({ select: 'id', limit: '1' })}`, { key: 'secret' });
  const fixBuild = '글쓰기 설정(말투, 주제, 편성, 글쓰기 버튼)이 아직 없어. 글쓰기 설정 스킬로 만들어 줘.';
  // 글쓰기 설정 스킬을 아직 돌리지 않았으면(표도 화면도 기록도 없음) 빠진 것이 아니라 아직 차례가 아닌 것이다.
  const started = Object.keys(ctx.state.steps || {}).some((k) => k.startsWith('writer'));
  if (tableGone(settings) && tableGone(topics) && routeGone && !started) {
    for (const id of ids) put(ctx, id, LATER, '글쓰기 설정 스킬(/bizlic-home-writer:setup)을 실행하면 만들어요.');
    return;
  }
  if (tableGone(settings) || tableGone(topics) || routeGone) {
    const what = [tableGone(settings) ? 'writer_settings 표' : '', tableGone(topics) ? 'writer_topics 표' : '', routeGone ? `${R(ctx, '/admin/writer')} 페이지` : ''].filter(Boolean).join(', ');
    for (const id of writerIds) put(ctx, id, MISSING, `글쓰기 설정이 아직 없어요: ${what}`, { fix: fixBuild });
    if (pending(ctx, 'B17')) put(ctx, 'B17', MISSING, '글쓰기 설정이 없어 금지 표현을 넣을 곳이 없어요.', { fix: fixBuild });
    return;
  }
  const row = rowsOf(settings)[0];
  const col = (c) => (row ? row[C(ctx, 'writer_settings', c)] : undefined);
  const filled = (v) => (Array.isArray(v) ? v.length > 0 : v && typeof v === 'object' ? Object.keys(v).length > 0 : String(v ?? '').trim().length > 0);
  if (!row) {
    for (const id of writerIds) put(ctx, id, BAD, `글쓰기 설정 표에 줄이 없어요 (${codeNote(settings)}).`, { fix: 'writer_settings 표에 id 가 1 인 줄을 넣어 줘.' });
  } else {
    if (pending(ctx, 'B9')) {
      put(ctx, 'B9', OK, '말투 설정이 저장돼 있어요.', { steps: ['관리 화면의 글쓰기 설정에서 말투를 한 줄 고쳐 주세요.', '초안을 새로 써서 고친 말투가 반영됐는지 봐 주세요.'] });
    }
    if (pending(ctx, 'B10')) {
      if (rowsOf(topics).length) put(ctx, 'B10', OK, '주제가 들어 있어요.', { steps: ['주제 하나로 글을 쓴 뒤, 그 주제에 글 링크가 붙는지 봐 주세요.'] });
      else put(ctx, 'B10', BAD, '주제가 하나도 없어요. 주제가 있어야 초안을 쓸 수 있어요.', { fix: '글 주제를 넣고 싶어. 내 분야에 맞는 주제를 같이 정해 줘.' });
    }
    // 글쓰기 방식. 칸이 없으면 글쓰기 방식을 고르기 전의 옛 설정이다.
    const modeRaw = col('schedule_mode');
    const mode = modeRaw === undefined ? null : ['off', 'laptop', 'server'].includes(modeRaw) ? modeRaw : 'off';
    const modeWord = mode === null ? '' : ` 글쓰기 방식은 ${{ off: '직접 시키기예요', laptop: '노트북 자동 글쓰기예요', server: '홈페이지 자동 글쓰기예요' }[mode]}.${mode === 'laptop' && col('laptop_checked_at') === null ? ' 노트북이 예약을 확인한 적은 아직 없어요.' : ''}`;
    if (pending(ctx, 'B11')) {
      const probe = await probeWriter(ctx);
      if (probe && !probe.ok) put(ctx, 'B11', BAD, `예약 글쓰기를 받는 서버 주소가 열려 있어요. ${probe.why}`, { fix: '예약 글쓰기를 받는 서버 주소(/api/writer/run)가 전용 열쇠(WRITER_CRON_SECRET)가 맞을 때만 일하게 고쳐 줘. 열쇠가 없거나 틀리면 401 로 답해야 해.' });
      else if (mode === 'server' && col('server_ready') !== true) put(ctx, 'B11', BAD, '홈페이지 자동 글쓰기가 켜져 있는데 수파베이스에 예약이 걸려 있지 않아요. 글이 써지지 않아요.', { fix: '홈페이지 자동 글쓰기가 켜져 있는데 준비가 안 됐대. 글쓰기 설정 스킬로 홈페이지 자동 글쓰기 예약을 다시 걸어 줘.' });
      else if (mode === 'server' && !hasRoute(ctx, '/api/writer/run')) put(ctx, 'B11', BAD, `홈페이지 자동 글쓰기가 켜져 있는데 예약을 받는 서버 주소(${R(ctx, '/api/writer/run')})가 없어요.`, { fix: '홈페이지 자동 글쓰기 예약을 받는 서버 주소가 없대. 글쓰기 설정 스킬을 다시 실행해 줘.' });
      else if (filled(col('schedule'))) put(ctx, 'B11', OK, `편성이 저장돼 있어요.${modeWord}${probe && probe.ok ? ' 예약을 받는 서버 주소는 열쇠 없이 부르면 거절해요.' : ''}`, { steps: ['관리 화면에서 요일과 편수를 바꾸고, 앞으로 7일 예정이 따라 바뀌는지 봐 주세요.'] });
      else put(ctx, 'B11', HUMAN, `편성이 아직 비어 있어요.${modeWord}`, { steps: ['관리 화면의 글쓰기 설정에서 요일, 편수, 공개 시각을 정해 주세요.', '앞으로 7일 예정이 보이는지 봐 주세요.'] });
    }
    if (pending(ctx, 'B12')) {
      // 자동 공개는 사용자가 관리 화면에서 직접 켜는 설정이다. 관리 화면은 켠 시각(auto_publish_set_at)을 함께 적는다.
      // 켠 기록이 없으면 끄라고 하지 않고, 직접 켠 것이 맞는지 보게 한다(사용자가 켠 것을 Claude 가 끄면 안 된다).
      const auto = col('auto_publish') === true;
      const chosen = !!col('auto_publish_set_at') || ctx.state.autoPublishChosen === true;
      const serverWord = mode === 'server' ? ` 홈페이지 자동 글쓰기로 쓴 글은 검사를 통과하면 ${col('server_auto_publish') === false ? '숨긴 글로 둬요' : '공개해요(관리 화면에서 켠 설정)'}.` : '';
      const steps = ['관리 화면에서 글쓰기 버튼을 눌러 주세요.', '쓴 글이 숨긴 글로 저장되는지 봐 주세요.'];
      if (auto && !chosen) put(ctx, 'B12', HUMAN, `노트북에서 쓴 글의 자동 공개가 켜져 있어요. 켠 기록이 없어서 직접 켠 것인지 알 수 없어요.${serverWord}`, { steps: ['관리 화면의 글쓰기 설정에서 자동 공개 스위치를 봐 주세요.', '직접 켠 것이 아니면 꺼 주세요. 직접 켠 것이면 그대로 두면 돼요.'] });
      else put(ctx, 'B12', OK, `노트북에서 쓴 글의 자동 공개는 ${auto ? '켜져 있어요(관리 화면에서 직접 고른 설정)' : '꺼져 있어요'}.${serverWord}`, { steps });
    }
    if (pending(ctx, 'B13')) {
      put(ctx, 'B13', HUMAN, '초안의 자동 검사 결과는 글을 열어 봐야 알 수 있어요.', { steps: ['관리 화면에서 방금 쓴 초안을 열어 주세요.', "'확인할 것'에 분량, 소제목 수, 금지 표현, 출처 검사 결과가 나오는지 봐 주세요."] });
    }
  }
  if (pending(ctx, 'B17')) {
    const pro = ctx.state.industry === 'pro';
    if (!row) put(ctx, 'B17', BAD, '글쓰기 설정 표에 줄이 없어 금지 표현을 읽지 못했어요.');
    else if (pro && !filled(col('banned_words'))) put(ctx, 'B17', BAD, '전문직 업종인데 금지 표현이 비어 있어요.', { fix: '내 업종의 광고 규정에서 쓰면 안 되는 표현을 글쓰기 설정의 금지 표현에 넣어 줘. 규정의 출처도 알려 줘.' });
    else put(ctx, 'B17', HUMAN, '금지 표현이 내 업종의 광고 규정과 맞는지는 사람이 봐야 해요.', { steps: ['관리 화면의 글쓰기 설정에서 금지 표현을 열어 주세요.', '내 업종의 광고 규정에서 금지하는 표현이 모두 들어 있는지 봐 주세요.'] });
  }
}

// B14, B15: 표지와 네이버 기록에 쓰는 보관함과 칸.
async function flowImage(ctx) {
  const hasCols = async (cols) => {
    const r = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'posts')}?${qs({ select: cols.map((c) => C(ctx, 'posts', c)).join(','), limit: '1' })}`, { key: 'secret' });
    return { ok: is2xx(r), r };
  };
  if (pending(ctx, 'B14')) {
    const bucket = await rest(ctx, 'GET', '/storage/v1/bucket/media', { key: 'secret' });
    const cols = await hasCols(['cover_url', 'naver_thumbnail_url']);
    const gone = [is2xx(bucket) ? '' : 'media 보관함', cols.ok ? '' : 'posts 표의 cover_url, naver_thumbnail_url 칸'].filter(Boolean);
    if (gone.length) put(ctx, 'B14', MISSING, `표지를 담을 곳이 없어요: ${gone.join(', ')}`, { fix: `표지와 네이버 썸네일 기능에 필요한 ${gone.join(', ')}이 없어. 그림 스킬로 만들어 줘.` });
    else {
      const probe = await probeWriter(ctx, '/api/writer/image', '그림 만들기');
      if (probe && !probe.ok) put(ctx, 'B14', BAD, `그림 만들기를 받는 서버 주소가 열려 있어요. ${probe.why}`, { fix: '그림 만들기를 받는 서버 주소(/api/writer/image)가 전용 열쇠(WRITER_IMAGE_SECRET)가 맞을 때만 일하게 고쳐 줘. 열쇠가 없거나 틀리면 401 로 답해야 해.' });
      else put(ctx, 'B14', HUMAN, `보관함과 칸은 있어요. ${probe ? '그림을 만드는 서버 주소는 열쇠 없이 부르면 거절해요. ' : ''}그림이 붙는지는 버튼을 눌러 봐야 해요.`, { steps: ['관리 화면에서 글 하나를 열고 표지 만들기 버튼을 눌러 주세요.', '표지와 네이버 썸네일 두 장이 글에 붙는지 봐 주세요.'] });
    }
  }
  if (pending(ctx, 'B15')) {
    const cols = await hasCols(['naver_url', 'naver_posted_at']);
    if (!cols.ok) put(ctx, 'B15', MISSING, `posts 표에 네이버 주소와 올린 시각 칸이 없어요 (${codeNote(cols.r)}).`, { fix: 'posts 표에 naver_url, naver_posted_at 칸을 더해 줘.' });
    else put(ctx, 'B15', OK, '네이버 글 주소와 올린 시각을 적을 칸이 있어요.', { steps: ['네이버에 글을 올린 뒤 관리 화면의 그 글에 네이버 주소와 시각이 적혔는지 봐 주세요.'] });
  }
}

// B16: 카톡 알림. 연결이 살아 있는지만 본다. 토큰 값은 읽지 않는다.
async function flowKakao(ctx) {
  if (!pending(ctx, 'B16')) return;
  const cExp = C(ctx, 'kakao_tokens', 'refresh_expires_at');
  const r = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'kakao_tokens')}?${qs({ id: 'eq.1', select: cExp })}`, { key: 'secret' });
  const fix = '새 상담 카톡 알림이 아직 연결되지 않았어. 카카오 연결을 진행해 줘.';
  if (tableGone(r)) return put(ctx, 'B16', MISSING, '카카오 연결 값을 두는 표(kakao_tokens)가 없어요.', { fix });
  const row = rowsOf(r)[0];
  if (!row) return put(ctx, 'B16', MISSING, '카카오톡이 아직 연결되지 않았어요.', { fix });
  const exp = Date.parse(row[cExp]);
  if (!Number.isFinite(exp) || exp <= Date.now()) return put(ctx, 'B16', BAD, '카카오 연결 기한이 지났어요. 다시 연결해야 알림이 와요.', { fix: '카카오 연결 기한이 지났어. 카카오 연결을 다시 진행해 줘.' });
  put(ctx, 'B16', HUMAN, '카카오 연결은 살아 있어요. 알림이 오는지는 휴대폰에서 봐야 해요.', {
    steps: ['휴대폰으로 홈페이지 문의 페이지를 열어 상담을 하나 남겨 주세요.', "카카오톡 '나와의 채팅'에 알림이 오는지 봐 주세요.", '관리 화면에서 방금 남긴 시험 상담을 지워 주세요.'],
  });
}

// ===== 잠금 점검 (locks) =====
// 1) DB 의 목록(카탈로그)을 읽고 2) 허락 목록(access.json)과 견주고 3) 실제로 밖에서 두드려 본다.

const sqlIdent = (name) => `"${String(name).replace(/"/g, '""')}"`;
const sqlText = (text) => `'${String(text).replace(/'/g, "''")}'`;

function catalogSql(schemas) {
  const list = `array[${schemas.map(sqlText).join(', ')}]::name[]`;
  return `
with roles as (
  select r.rolname as role from pg_roles r where r.rolname in ('anon', 'authenticated')
),
rels as (
  select c.oid, n.nspname as schema, c.relname as name, c.relkind as kind,
         c.relrowsecurity as rls, c.relforcerowsecurity as force,
         coalesce(c.reloptions, '{}'::text[]) as options,
         (select e.extname from pg_depend d join pg_extension e on e.oid = d.refobjid
           where d.classid = 'pg_class'::regclass and d.objid = c.oid and d.deptype = 'e' limit 1) as ext
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = any(${list}) and c.relkind in ('r', 'p', 'v', 'm', 'f')
)
select json_build_object(
  'db', current_database(),
  'roles', (select coalesce(json_agg(role), '[]'::json) from roles),
  'has_buckets', to_regclass('storage.buckets') is not null,
  'relations', (
    select coalesce(json_agg(json_build_object(
      'schema', rels.schema, 'name', rels.name, 'kind', rels.kind, 'rls', rels.rls, 'force', rels.force,
      'options', rels.options, 'ext', rels.ext,
      'privs', (
        select coalesce(json_agg(json_build_object('role', r.role, 'priv', p.priv)), '[]'::json)
        from roles r cross join (values ('SELECT'), ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) as p(priv)
        where has_table_privilege(r.role, rels.oid, p.priv)),
      'colprivs', (
        select coalesce(json_agg(json_build_object('role', r.role, 'priv', p.priv, 'column', a.attname)), '[]'::json)
        from roles r cross join (values ('SELECT'), ('INSERT'), ('UPDATE')) as p(priv)
        join pg_attribute a on a.attrelid = rels.oid and a.attnum > 0 and not a.attisdropped
        where not has_table_privilege(r.role, rels.oid, p.priv)
          and has_column_privilege(r.role, rels.oid, a.attnum, p.priv))
    ) order by rels.name), '[]'::json) from rels),
  'policies', (
    select coalesce(json_agg(json_build_object(
      'schema', n.nspname, 'table', c.relname, 'name', p.polname,
      'cmd', case p.polcmd when 'r' then 'SELECT' when 'a' then 'INSERT' when 'w' then 'UPDATE' when 'd' then 'DELETE' else 'ALL' end,
      'permissive', p.polpermissive,
      'roles', (select coalesce(json_agg(case when x.r = 0 then 'public' else (select g.rolname from pg_roles g where g.oid = x.r) end), '[]'::json)
                from unnest(p.polroles) as x(r)),
      'anon', exists(select 1 from unnest(p.polroles) as x(r)
                where case when x.r = 0 then true
                      else exists(select 1 from pg_roles g join pg_roles t on t.oid = x.r where g.rolname = 'anon' and pg_has_role(g.oid, t.oid, 'MEMBER')) end),
      'authenticated', exists(select 1 from unnest(p.polroles) as x(r)
                where case when x.r = 0 then true
                      else exists(select 1 from pg_roles g join pg_roles t on t.oid = x.r where g.rolname = 'authenticated' and pg_has_role(g.oid, t.oid, 'MEMBER')) end),
      'qual', pg_get_expr(p.polqual, p.polrelid),
      'check', pg_get_expr(p.polwithcheck, p.polrelid)
    ) order by n.nspname, c.relname, p.polname), '[]'::json)
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = any(${list}) or (n.nspname = 'storage' and c.relname = 'objects')),
  'functions', (
    select coalesce(json_agg(json_build_object(
      'schema', n.nspname, 'name', p.proname, 'args', pg_get_function_identity_arguments(p.oid),
      'secdef', p.prosecdef, 'config', coalesce(p.proconfig, '{}'::text[]),
      'trigger', p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype),
      'ext', (select e.extname from pg_depend d join pg_extension e on e.oid = d.refobjid
               where d.classid = 'pg_proc'::regclass and d.objid = p.oid and d.deptype = 'e' limit 1),
      'exec', (select coalesce(json_agg(r.role), '[]'::json) from roles r where has_function_privilege(r.role, p.oid, 'EXECUTE'))
    ) order by p.proname), '[]'::json)
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = any(${list})),
  'sequences', (
    select coalesce(json_agg(c.relname order by c.relname), '[]'::json)
    from pg_class c join pg_namespace n on n.oid = c.relnamespace join roles r on r.role = 'anon'
    where n.nspname = any(${list}) and c.relkind = 'S'
      and (has_sequence_privilege(r.role, c.oid, 'USAGE') or has_sequence_privilege(r.role, c.oid, 'SELECT')
           or has_sequence_privilege(r.role, c.oid, 'UPDATE'))),
  'defaults', (
    select coalesce(json_agg(json_build_object(
      'type', d.defaclobjtype, 'priv', x.privilege_type,
      'grantee', case when x.grantee = 0 then 'public' else pg_get_userbyid(x.grantee) end)), '[]'::json)
    from pg_default_acl d left join pg_namespace n on n.oid = d.defaclnamespace
    cross join lateral aclexplode(d.defaclacl) as x
    where (d.defaclnamespace = 0 or n.nspname = any(${list})) and d.defaclobjtype in ('r', 'f')
      and (x.grantee = 0 or pg_get_userbyid(x.grantee) in ('anon', 'authenticated')))
) as snap`;
}

// 허락 목록에 사용자의 allow.json 을 더한다. 더하기만 되고, 이미 있는 항목은 바꾸지 못한다.
function mergeAllow(access, extra, notes) {
  const allow = {
    schemas: Array.isArray(access.schemas) && access.schemas.length ? [...access.schemas] : ['public'],
    tables: { ...(access.tables || {}) },
    functions: { ...(access.functions || {}) },
    buckets: { ...(access.buckets || {}) },
    admin: access.admin_condition || 'is_admin',
    added: [],
  };
  if (!extra || typeof extra !== 'object') return allow;
  for (const kind of ['tables', 'functions', 'buckets']) {
    for (const [name, entry] of Object.entries(extra[kind] || {})) {
      if (name in allow[kind]) { notes.push(`allow.json 의 ${name} 은 기본 허락 목록에 이미 있어서 그대로 두었어요.`); continue; }
      if (!entry || typeof entry !== 'object') continue;
      allow[kind][name] = entry;
      allow.added.push(name);
    }
  }
  return allow;
}

// 약속의 이름을 실제 이름으로 바꾼 허락 목록.
function mappedAllow(ctx, allow) {
  const tables = {};
  for (const [name, e] of Object.entries(allow.tables)) {
    tables[T(ctx, name)] = {
      contractName: name,
      anon: Array.isArray(e.anon) ? e.anon : [],
      authenticated: Array.isArray(e.authenticated) ? e.authenticated : [],
      open_read: e.open_read === true,
      read_must_mention: (e.read_must_mention || []).map((w) => C(ctx, name, w)),
      optional: e.optional === true,
      stage: Number(e.stage) || 2,
    };
  }
  const functions = {};
  for (const [name, e] of Object.entries(allow.functions)) functions[F(ctx, name)] = { contractName: name, anon: e.anon === true, authenticated: e.authenticated === true, optional: e.optional === true };
  return { ...allow, tables, functions };
}

// --- 규칙 글 읽기: 괄호 밖의 OR, AND 로 쪼개서 본다 ---

function maskQuotes(expr) {
  const s = String(expr);
  let out = '';
  let i = 0;
  while (i < s.length) {
    if (s[i] !== "'") { out += s[i++]; continue; }
    out += "'";
    i++;
    while (i < s.length) {
      if (s[i] === "'" && s[i + 1] === "'") { out += '__'; i += 2; continue; }
      if (s[i] === "'") break;
      out += '_';
      i++;
    }
    if (i < s.length) { out += "'"; i++; }
  }
  return out;
}
function matchParen(m, start) {
  let depth = 0;
  for (let i = start; i < m.length; i++) {
    if (m[i] === '(') depth++;
    else if (m[i] === ')') { depth--; if (depth === 0) return i; }
  }
  return -1;
}
function trimRange(m, from, to) {
  for (;;) {
    while (from < to && /\s/.test(m[from])) from++;
    while (to > from && /\s/.test(m[to - 1])) to--;
    if (to - from >= 2 && m[from] === '(' && matchParen(m, from) === to - 1) { from++; to--; continue; }
    return [from, to];
  }
}
function splitTop(m, from, to, keyword) {
  const parts = [];
  let depth = 0;
  let caseDepth = 0;
  let start = from;
  const isWord = (ch) => ch !== undefined && /[A-Za-z0-9_]/.test(ch);
  for (let i = from; i < to; i++) {
    const ch = m[i];
    if (ch === '(' || ch === '[') depth++;
    else if (ch === ')' || ch === ']') depth--;
    else if (/[A-Za-z]/.test(ch) && !isWord(m[i - 1])) {
      let j = i;
      while (j < to && isWord(m[j])) j++;
      const word = m.slice(i, j).toUpperCase();
      if (depth === 0) {
        if (word === 'CASE') caseDepth++;
        else if (word === 'END' && caseDepth > 0) caseDepth--;
        else if (word === keyword && caseDepth === 0) { parts.push([start, i]); start = j; }
      }
      i = j - 1;
    }
  }
  parts.push([start, to]);
  return parts;
}

function makeExprReader(admin) {
  const name = String(admin).replace(/[^A-Za-z0-9_]/g, '');
  const callRe = new RegExp(`(?<![A-Za-z0-9_])${name}\\s*\\(`, 'i');
  const negRe = new RegExp(`(\\bNOT\\s*\\(*\\s*(\\(\\s*SELECT\\s+)?([A-Za-z0-9_"]+\\.)?${name}\\s*\\()|(${name}\\s*\\(\\s*\\)\\s*\\)*\\s*(=\\s*false|<>\\s*true|!=\\s*true|IS\\s+NOT\\s+TRUE|IS\\s+FALSE))`, 'i');
  const adminAtom = (text) => callRe.test(text) && !negRe.test(text);
  // 이 조건을 지나려면 관리자여야만 하는가
  const adminOnly = (m, from, to) => {
    [from, to] = trimRange(m, from, to);
    const ors = splitTop(m, from, to, 'OR');
    if (ors.length > 1) return ors.every(([a, b]) => adminOnly(m, a, b));
    const ands = splitTop(m, from, to, 'AND');
    if (ands.length > 1) return ands.some(([a, b]) => adminOnly(m, a, b));
    return adminAtom(m.slice(from, to));
  };
  // OR 로 나뉜 갈래마다 test 를 지나거나 관리자여야만 하는가
  const everyBranch = (expr, test) => {
    const m = maskQuotes(expr);
    const walk = (from, to) => {
      [from, to] = trimRange(m, from, to);
      const ors = splitTop(m, from, to, 'OR');
      if (ors.length > 1) return ors.every(([a, b]) => walk(a, b));
      return adminOnly(m, from, to) || test(m.slice(from, to), String(expr).slice(from, to));
    };
    return walk(0, m.length);
  };
  return {
    adminOnly: (expr) => { const m = maskQuotes(expr); return adminOnly(m, 0, m.length); },
    everyBranch,
    mentionsAdmin: (expr) => callRe.test(maskQuotes(expr || '')),
  };
}

// 규칙 하나가 관리자에게만 열려 있는지. 조건이 비어 있으면(null) 그 일은 아무도 못 한다.
function policyAdminOnly(p, reader) {
  const ok = (e) => reader.adminOnly(e);
  const q = p.qual;
  const c = p.check;
  switch (p.cmd) {
    case 'SELECT': case 'DELETE': return q == null || ok(q);
    case 'INSERT': return c == null || ok(c);
    case 'UPDATE': return q == null || ok(q) || (c != null && ok(c));
    default: {
      const readOk = q == null || ok(q);
      const insertCheck = c != null ? c : q;
      return readOk && (insertCheck == null || ok(insertCheck));
    }
  }
}

function analyzeLocks(snap, buckets, allow, stage) {
  const findings = [];
  const notes = [];
  const add = (code, target, text) => findings.push({ code, target, text });
  const reader = makeExprReader(allow.admin);
  const rels = snap.relations || [];
  const byName = new Map(rels.map((r) => [r.name, r]));
  const privWords = (list) => list.map((p) => PRIV_LABELS[p] || p).join(', ');
  const cmdWord = { SELECT: '읽기', INSERT: '넣기', UPDATE: '고치기', DELETE: '지우기', ALL: '모든 일' };

  // 표, 뷰
  for (const rel of rels) {
    const entry = allow.tables[rel.name];
    const isView = rel.kind === 'v' || rel.kind === 'm';
    const noRls = isView || rel.kind === 'f';
    const kindWord = isView ? '뷰' : rel.kind === 'f' ? '바깥 표' : '표';
    const label = `${tableLabel(entry ? entry.contractName : rel.name)}${entry && entry.contractName !== rel.name ? ` (실제 이름 ${rel.name})` : ''}`;
    const extNote = rel.ext ? ` (확장 ${rel.ext} 이 만든 것)` : '';
    let anyGrant = false;
    for (const role of ['anon', 'authenticated']) {
      const tablePrivs = (rel.privs || []).filter((p) => p.role === role).map((p) => p.priv);
      const colPrivs = (rel.colprivs || []).filter((p) => p.role === role);
      if (tablePrivs.length || colPrivs.length) anyGrant = true;
      const allowed = entry ? entry[role] : [];
      if (!entry) {
        const what = uniq([...tablePrivs, ...colPrivs.map((p) => p.priv)]);
        if (!what.length) continue;
        if (noRls) add('view_open', rel.name, `허락 목록에 없는 ${kindWord} ${rel.name}${extNote} 이(가) ${ROLE_LABELS[role]}에게 ${privWords(what)}로 열려 있어요. ${isView ? '뷰는 표의 잠금(RLS)을 건너뛰어서 숨긴 자료가 그대로 보일 수 있어요.' : '바깥 표에는 잠금(RLS)이 걸리지 않아요.'}`);
        else add('not_allowed', rel.name, `허락 목록에 없는 표 ${rel.name}${extNote} 이(가) ${ROLE_LABELS[role]}에게 ${privWords(what)}로 열려 있어요. 밖에 열 표가 맞으면 .bizlic-home/allow.json 에 적고, 아니면 권한을 거두어야 해요.`);
        continue;
      }
      const extra = tablePrivs.filter((p) => !allowed.includes(p));
      if (extra.length) add('extra_grant', rel.name, `${label} ${kindWord}에 ${ROLE_LABELS[role]}의 ${privWords(extra)} 권한이 있어요. 약속에는 없는 권한이라 ${extra.includes('SELECT') ? '숨겨야 할 자료가 읽힐 수 있어요' : '자료가 바뀌거나 지워질 수 있어요'}.`);
      const extraCols = colPrivs.filter((p) => !allowed.includes(p.priv));
      if (extraCols.length) {
        const byPriv = uniq(extraCols.map((p) => p.priv)).map((priv) => `${PRIV_LABELS[priv] || priv}(${extraCols.filter((p) => p.priv === priv).map((p) => p.column).join(', ')})`);
        add('column_grant', rel.name, `${label} ${kindWord}의 일부 칸에 ${ROLE_LABELS[role]}의 권한이 따로 있어요: ${byPriv.join(', ')}. 표 전체는 닫혀 있어도 이 칸은 열려요.`);
      }
    }
    if (!noRls && anyGrant && !rel.rls) add('rls_off', rel.name, `${label} 표에 줄마다 거르는 잠금(RLS)이 꺼져 있어요. 권한이 있는 사람은 모든 줄을 다 볼 수 있어요.`);
    if (entry && isView && anyGrant && !(rel.options || []).some((o) => /^security_invoker=(true|on|1)$/i.test(o))) {
      notes.push(`${rel.name} 은 허락 목록에 있는 뷰예요. 뷰는 바탕 표의 잠금(RLS)을 건너뛰니, 보여도 되는 칸만 담았는지 한 번 봐 주세요.`);
    }
  }

  // 규칙(policy)
  for (const p of snap.policies || []) {
    if (!p.permissive) continue;
    if (!p.anon && !p.authenticated) continue;
    const roles = p.roles || [];
    const anonNamed = p.anon && (roles.includes('anon') || !roles.includes('public'));
    const who = roles.includes('public') ? '모든 사람(로그인하지 않은 사람 포함)' : p.anon ? ROLE_LABELS.anon : ROLE_LABELS.authenticated;
    const write = p.cmd !== 'SELECT';
    const adminOk = policyAdminOnly(p, reader);
    const pname = `'${p.name}'`;

    if (p.schema === 'storage') {
      if (anonNamed && write) add('storage_anon_write', p.name, `사진 보관함 규칙 ${pname} 이(가) 로그인하지 않은 사람에게 ${cmdWord[p.cmd]}를 열어 줘요. 아무나 파일을 올리거나 지울 수 있어요.`);
      else if (write && !adminOk) add('storage_no_admin', p.name, `사진 보관함 규칙 ${pname} (${cmdWord[p.cmd]})에 관리자 조건(${allow.admin})이 없어요. ${who}이 파일을 올리거나 지울 수 있어요.`);
      else if (!write && !adminOk) {
        const publicBuckets = Object.entries(allow.buckets).filter(([, b]) => b && b.public === true).map(([id]) => id);
        const okRead = p.qual != null && reader.everyBranch(p.qual, (_masked, raw) => publicBuckets.some((id) => raw.includes(`'${id}'`)));
        if (!okRead) add('storage_read_wide', p.name, `사진 보관함 규칙 ${pname} 이(가) 공개 보관함(${publicBuckets.join(', ') || '없음'}) 밖의 파일까지 ${who}에게 읽게 해 줘요.`);
      }
      continue;
    }

    const entry = allow.tables[p.table];
    const label = tableLabel(entry ? entry.contractName : p.table);
    const open = !!(entry && entry.open_read);
    // 밖에서 읽는 표의 읽기 규칙이 로그인하지 않은 사람에게도 걸리는데 관리자 함수를 부르면, 그 사람은 함수를 부를 권한이 없어서 읽기가 통째로 거절된다.
    const adminFn = String(allow.admin || 'is_admin').replace(/\(.*$/, '').split('.').pop();
    if (open && p.anon && (p.cmd === 'SELECT' || p.cmd === 'ALL') && adminFn && new RegExp(`(?<![A-Za-z0-9_])${adminFn}\\s*\\(`, 'i').test(`${p.qual || ''}`)) {
      add('policy_anon_admin_fn', `${p.table}.${p.name}`, `${label} 표의 규칙 ${pname} 은(는) 로그인하지 않은 사람에게도 걸리는데 관리자 함수(${adminFn})를 불러요. 밖에서 읽을 때 통째로 거절돼요. 밖에서 읽는 규칙과 관리자 규칙을 따로 만들어야 해요.`);
    }
    if (anonNamed && write) {
      add('policy_anon_write', `${p.table}.${p.name}`, `${label} 표의 규칙 ${pname} 이(가) 로그인하지 않은 사람에게 ${cmdWord[p.cmd]}를 열어 줘요. 밖에서 자료를 넣거나 바꿀 수 있는 길이에요.`);
    } else if (anonNamed && !open) {
      add('policy_anon_read', `${p.table}.${p.name}`, `${label} 표의 규칙 ${pname} 이(가) 로그인하지 않은 사람에게 읽기를 열어 줘요. 밖에서 읽으면 안 되는 표예요.`);
    }
    if (p.cmd === 'SELECT' && open) {
      const words = entry.read_must_mention;
      if (words.length && p.qual != null) {
        const okRead = reader.everyBranch(p.qual, (masked) => words.every((w) => new RegExp(`(?<![A-Za-z0-9_])${w}(?![A-Za-z0-9_])`, 'i').test(masked)));
        if (!okRead) add('policy_read_cond', `${p.table}.${p.name}`, `${label} 표의 읽기 규칙 ${pname} 에 ${words.join(', ')} 조건이 다 들어 있지 않아요. 숨긴 글이나 예약한 글이 밖에서 읽힐 수 있어요.`);
      }
    } else if (p.authenticated && !adminOk) {
      add('policy_no_admin', `${p.table}.${p.name}`, `${label} 표의 규칙 ${pname} (${cmdWord[p.cmd]})에 관리자 조건(${allow.admin})이 없어요. ${who}이 ${cmdWord[p.cmd]}를 할 수 있어요.`);
    }
  }

  // 함수
  const openByExt = new Map();
  for (const f of snap.functions || []) {
    const entry = allow.functions[f.name];
    const sig = `${f.name}(${f.args || ''})`;
    if (f.secdef && !(f.config || []).some((c) => /^search_path=/i.test(c))) {
      add('func_search_path', sig, `함수 ${sig} 은(는) 만든 사람의 권한으로 도는데(security definer) search_path 가 정해져 있지 않아요. 같은 이름의 가짜 표나 함수를 끼워 넣는 공격에 약해요.`);
    }
    if (f.trigger) continue;
    const openTo = ['anon', 'authenticated'].filter((role) => (f.exec || []).includes(role) && !(entry && entry[role]));
    if (!openTo.length) continue;
    if (f.ext) {
      const key = `${f.ext}|${openTo.join(',')}`;
      openByExt.set(key, [...(openByExt.get(key) || []), f.name]);
      continue;
    }
    add('func_exec', sig, `함수 ${sig} 을(를) ${openTo.map((r) => ROLE_LABELS[r]).join('과 ')}이 부를 수 있어요. 허락 목록에 없는 함수라 밖에서 불려서는 안 돼요.`);
  }
  for (const [key, names] of openByExt) {
    const [ext, roles] = key.split('|');
    add('func_exec', `ext:${ext}`, `확장 ${ext} 의 함수 ${uniq(names).length}개(${uniq(names).slice(0, 5).join(', ')}${uniq(names).length > 5 ? ' 등' : ''})를 ${roles.split(',').map((r) => ROLE_LABELS[r]).join('과 ')}이 부를 수 있어요. 확장은 public 이 아닌 다른 자리(extensions)에 두어야 해요.`);
  }

  // 번호표(sequence)
  for (const name of snap.sequences || []) {
    add('seq_anon', name, `번호표(sequence) ${name} 을(를) 로그인하지 않은 사람이 쓸 수 있어요. 밖에서 쓸 일이 없는 권한이에요.`);
  }

  // 보관함
  for (const b of buckets || []) {
    const entry = allow.buckets[b.id];
    if (b.public && !(entry && entry.public === true)) add('bucket_public', b.id, `보관함 ${b.id} 이(가) 공개로 열려 있어요. 주소만 알면 누구나 그 안의 파일을 볼 수 있어요.`);
  }

  // 있어야 하는데 없는 것
  const missing = [];
  for (const [name, e] of Object.entries(allow.tables)) {
    if (e.optional || e.stage > stage || allow.added.includes(e.contractName)) continue;
    if (!byName.has(name)) missing.push(`${name} 표`);
  }
  const fnNames = new Set((snap.functions || []).map((f) => f.name));
  for (const [name, e] of Object.entries(allow.functions)) {
    // 고르는 기능의 함수(예: 예약 글쓰기)는 아직 만들지 않았어도 빠진 것으로 세지 않는다
    if (e.optional || allow.added.includes(e.contractName)) continue;
    if (!fnNames.has(name)) missing.push(`${name} 함수`);
  }

  // 알아 둘 것: 앞으로 만드는 표가 저절로 열리는 설정
  if ((snap.defaults || []).some((d) => d.type === 'r')) notes.push('이 데이터베이스는 표를 새로 만들면 밖에서 쓸 권한이 저절로 붙게 되어 있어요. 표를 더한 뒤에는 잠금 점검을 꼭 다시 돌려 주세요.');
  return { findings, missing, notes };
}

const LOCK_STEPS_TOKEN = ['.env 에 SUPABASE_ACCESS_TOKEN 이 있는지 Claude 에게 "bh.mjs scan 돌려 줘"라고 말해 확인해 주세요.', '없으면 Claude 에게 "수파베이스 계정 키를 다시 넣고 싶어"라고 말해 주세요.', '잠금 점검을 다시 돌려 주세요.'];

async function readCatalog(ctx, allow) {
  const schemas = allow.schemas.filter((s) => /^[A-Za-z_][A-Za-z0-9_]*$/.test(s));
  if (ctx.lib.DRY) return { ok: false, why: '연습 모드라 데이터베이스의 목록을 읽지 않았어요.', steps: ['연습 모드를 빼고 잠금 점검을 다시 돌려 주세요.'] };
  const ref = ctx.lib.supabaseRef(ctx.env);
  if (!ctx.env.SUPABASE_ACCESS_TOKEN || !ref) return { ok: false, why: '.env 에 SUPABASE_ACCESS_TOKEN 이 없거나 프로젝트 주소를 읽지 못했어요.', steps: LOCK_STEPS_TOKEN };
  let snap = null;
  try {
    const rows = await ctx.lib.sbSql(ctx.env, ref, catalogSql(schemas), []);
    snap = Array.isArray(rows) && rows[0] ? rows[0].snap : null;
    if (typeof snap === 'string') snap = JSON.parse(snap);
  } catch (e) {
    return { ok: false, why: `데이터베이스의 목록을 읽지 못했어요${e && e.status ? ` (상태 코드 ${e.status})` : ''}.`, steps: LOCK_STEPS_TOKEN };
  }
  if (!snap || !Array.isArray(snap.relations)) {
    return { ok: false, why: '데이터베이스의 목록이 비어서 왔어요.', steps: LOCK_STEPS_TOKEN };
  }
  if (!['anon', 'authenticated'].every((r) => (snap.roles || []).includes(r))) {
    return { ok: false, why: '이 데이터베이스에 anon, authenticated 역할이 없어요. 수파베이스 프로젝트가 맞는지 봐야 해요.', steps: ['.env.local 의 수파베이스 주소가 내 homepage 프로젝트의 것인지 봐 주세요.'] };
  }
  let buckets = [];
  let adminCount = null;
  try {
    if (snap.has_buckets) buckets = await ctx.lib.sbSql(ctx.env, ref, 'select id, name, public from storage.buckets order by id', []);
    const adminsTable = T(ctx, 'admins');
    if (snap.relations.some((r) => r.name === adminsTable && r.schema === 'public')) {
      const rows = await ctx.lib.sbSql(ctx.env, ref, `select count(*)::int as n from public.${sqlIdent(adminsTable)}`, []);
      adminCount = Array.isArray(rows) && rows[0] ? Number(rows[0].n) : null;
    }
  } catch {
    return { ok: false, why: '보관함 목록이나 관리자 명단의 수를 읽지 못했어요.', steps: LOCK_STEPS_TOKEN };
  }
  return { ok: true, snap, buckets: Array.isArray(buckets) ? buckets : [], adminCount };
}

// 로그인하지 않은 채(공개 키만으로) 두드려 본다.
async function probeAnon(ctx, closedTables, catalog, allowM, cleanup, rid) {
  const out = [];
  const add = (code, target, text) => out.push({ code, target, text });
  for (const name of closedTables) {
    const r = await rest(ctx, 'GET', `/rest/v1/${name}?${qs({ select: '*', limit: '1' })}`, { key: 'publishable' });
    if (rowsOf(r).length) add('live_read', name, `로그인하지 않고도 ${tableLabel(allowM.tables[name] ? allowM.tables[name].contractName : name)} 표의 줄이 실제로 읽혀요.`);
    else if (is2xx(r) && catalog && !(catalog.relations.find((x) => x.name === name)?.privs || []).some((p) => p.role === 'anon' && p.priv === 'SELECT')) {
      add('live_mismatch', name, `목록에는 닫혀 있는 ${name} 표가 실제 요청에는 열려 있다고 답해요. .env.local 의 주소와 .env 의 계정 키가 같은 프로젝트의 것인지 봐야 해요.`);
    }
  }
  const marks = {
    posts: { body: mapRow(ctx, 'posts', { slug: `bh-check-${rid}-lock`, title: `${TEST_MARK} 잠금 확인 ${rid}`, body: TEST_MARK, status: 'draft', is_test: true }), del: { [C(ctx, 'posts', 'slug')]: `eq.bh-check-${rid}-lock` } },
    inquiries: { body: mapRow(ctx, 'inquiries', { name: `${TEST_MARK} 잠금 확인 ${rid}`, phone: '000-0000-0003', message: TEST_MARK, consent_at: new Date().toISOString(), status: 'new', is_test: true }), del: { [C(ctx, 'inquiries', 'name')]: `eq.${TEST_MARK} 잠금 확인 ${rid}` } },
    admins: (() => { const id = crypto.randomUUID(); return { body: mapRow(ctx, 'admins', { user_id: id }), del: { [C(ctx, 'admins', 'user_id')]: `eq.${id}` } }; })(),
    site_info: { body: mapRow(ctx, 'site_info', { id: 987654321, brand_name: `${TEST_MARK} 잠금 확인` }), del: { id: 'eq.987654321' } },
  };
  for (const [table, m] of Object.entries(marks)) {
    const real = T(ctx, table);
    const r = await rest(ctx, 'POST', `/rest/v1/${real}`, { key: 'publishable', body: m.body, headers: { Prefer: 'return=minimal' } });
    if (!is2xx(r)) continue;
    cleanup.add(`${real} 표에 들어간 잠금 시험 줄`, async () => is2xx(await rest(ctx, 'DELETE', `/rest/v1/${real}?${qs(m.del)}`, { key: 'secret' })));
    add('live_insert', table, `로그인하지 않고도 ${tableLabel(table)} 표에 줄이 실제로 들어가요. 넣은 시험 줄은 지웠어요.`);
  }
  // 사이트 정보: 지금 값 그대로 다시 쓰는 요청이라 열려 있어도 내용은 바뀌지 않는다.
  const brandCol = C(ctx, 'site_info', 'brand_name');
  const infoPath = `/rest/v1/${T(ctx, 'site_info')}?${qs({ id: 'eq.1' })}`;
  const cur = await rest(ctx, 'GET', `${infoPath}&${qs({ select: brandCol })}`, { key: 'secret' });
  if (rowsOf(cur)[0]) {
    const r = await rest(ctx, 'PATCH', infoPath, { key: 'publishable', body: { [brandCol]: rowsOf(cur)[0][brandCol] }, headers: { Prefer: 'return=representation' } });
    if (rowsOf(r).length) add('live_update', 'site_info', '로그인하지 않고도 사이트 정보를 실제로 고칠 수 있어요. 전화번호나 상호가 밖에서 바뀔 수 있어요.');
  }
  const drafts = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'posts')}?${qs({ [C(ctx, 'posts', 'status')]: 'eq.draft', select: 'id', limit: '1' })}`, { key: 'publishable' });
  if (rowsOf(drafts).length) add('live_draft', 'posts', '로그인하지 않고도 숨긴 글(초안)이 실제로 읽혀요.');
  return out;
}

// C2: 밖에서 가입이 되는지.
async function probeSignup(ctx, cleanup, rid) {
  const email = `bh-check-${rid}-s@example.invalid`;
  const r = await rest(ctx, 'POST', '/auth/v1/signup', { key: 'publishable', body: { email, password: `${crypto.randomBytes(18).toString('base64url')}aA1!` } });
  if (is2xx(r)) {
    const id = r.data && (r.data.id || (r.data.user && r.data.user.id));
    cleanup.add(`가입 시험 계정 ${email}`, async () => {
      if (!id) return false;
      const d = await rest(ctx, 'DELETE', `/auth/v1/admin/users/${encodeURIComponent(id)}`, { key: 'secret' });
      return is2xx(d) || d.status === 404;
    });
    return { status: BAD, reason: '밖에서 새 계정이 만들어져요. 시험으로 만든 계정은 지웠어요.' };
  }
  const refused = ['signup_disabled', 'email_provider_disabled'].includes(errCode(r)) || /signups? not allowed|signups? (are |is )?disabled/i.test(typeof r.data === 'string' ? r.data : JSON.stringify(r.data || ''));
  if (refused) return { status: OK, reason: '밖에서 계정을 만들려고 하면 거절돼요.' };
  if (r.status === 0) return { status: HUMAN, reason: '로그인 서버에 닿지 못해 가입을 시험하지 못했어요.' };
  return { status: HUMAN, reason: `가입 요청이 다른 까닭으로 거절돼서 가입이 꺼져 있는지 알 수 없어요 (${codeNote(r)}).` };
}

// 로그인했지만 명단에 없는 계정으로 두드려 본다. 만든 계정은 꼭 지운다.
async function probeUser(ctx, closedTables, allowM, cleanup, rid) {
  const out = [];
  const add = (code, target, text) => out.push({ code, target, text });
  const email = `bh-check-${rid}-u@example.invalid`;
  const password = `${crypto.randomBytes(18).toString('base64url')}aA1!`;
  let userId = null;
  try {
    const made = await rest(ctx, 'POST', '/auth/v1/admin/users', { key: 'secret', body: { email, password, email_confirm: true } });
    userId = is2xx(made) && made.data ? (made.data.id || (made.data.user && made.data.user.id) || null) : null;
    if (!userId) return { ran: false, why: `시험 계정을 만들지 못했어요 (${codeNote(made)}).`, findings: out };
    const login = await rest(ctx, 'POST', '/auth/v1/token?grant_type=password', { key: 'publishable', body: { email, password } });
    const jwt = is2xx(login) && login.data ? login.data.access_token : null;
    if (!jwt) return { ran: false, why: `시험 계정으로 로그인하지 못했어요 (${codeNote(login)}).`, findings: out };

    for (const name of closedTables) {
      const r = await rest(ctx, 'GET', `/rest/v1/${name}?${qs({ select: '*', limit: '1' })}`, { key: jwt });
      if (rowsOf(r).length) add('user_read', name, `명단에 없는 계정으로 로그인해도 ${tableLabel(allowM.tables[name] ? allowM.tables[name].contractName : name)} 표의 줄이 실제로 읽혀요.`);
    }
    const brandCol = C(ctx, 'site_info', 'brand_name');
    const infoPath = `/rest/v1/${T(ctx, 'site_info')}?${qs({ id: 'eq.1' })}`;
    const cur = await rest(ctx, 'GET', `${infoPath}&${qs({ select: brandCol })}`, { key: 'secret' });
    if (rowsOf(cur)[0]) {
      const r = await rest(ctx, 'PATCH', infoPath, { key: jwt, body: { [brandCol]: rowsOf(cur)[0][brandCol] }, headers: { Prefer: 'return=representation' } });
      if (rowsOf(r).length) add('user_update', 'site_info', '명단에 없는 계정이 사이트 정보를 실제로 고칠 수 있어요.');
    }
    const slug = `bh-check-${rid}-user`;
    const post = await rest(ctx, 'POST', `/rest/v1/${T(ctx, 'posts')}`, {
      key: jwt, headers: { Prefer: 'return=minimal' },
      body: mapRow(ctx, 'posts', { slug, title: `${TEST_MARK} 잠금 확인 ${rid}`, body: TEST_MARK, status: 'draft', is_test: true }),
    });
    if (is2xx(post)) {
      cleanup.add('명단에 없는 계정이 넣은 시험 글', async () => is2xx(await rest(ctx, 'DELETE', `/rest/v1/${T(ctx, 'posts')}?${qs({ [C(ctx, 'posts', 'slug')]: `eq.${slug}` })}`, { key: 'secret' })));
      add('user_insert', 'posts', '명단에 없는 계정이 글을 실제로 넣을 수 있어요. 넣은 시험 글은 지웠어요.');
    }
    const isAdmin = await rest(ctx, 'POST', `/rest/v1/rpc/${F(ctx, 'is_admin')}`, { key: jwt, body: {} });
    if (is2xx(isAdmin) && isAdmin.data === true) add('user_is_admin', 'is_admin', '명단에 없는 계정인데 is_admin() 이 참이라고 답해요. 관리자 확인이 뚫려 있어요.');
    else if (!is2xx(isAdmin)) add('user_no_is_admin', 'is_admin', `로그인한 계정이 is_admin() 을 부르지 못해요 (${codeNote(isAdmin)}). 관리 화면이 관리자를 알아보지 못해요.`);
    const drafts = await rest(ctx, 'GET', `/rest/v1/${T(ctx, 'posts')}?${qs({ [C(ctx, 'posts', 'status')]: 'eq.draft', select: 'id', limit: '1' })}`, { key: jwt });
    if (rowsOf(drafts).length) add('user_draft', 'posts', '명단에 없는 계정으로 로그인해도 숨긴 글(초안)이 실제로 읽혀요.');
    return { ran: true, findings: out };
  } finally {
    if (userId) {
      const id = userId;
      cleanup.add(`시험 계정 ${email}`, async () => {
        const d = await rest(ctx, 'DELETE', `/auth/v1/admin/users/${encodeURIComponent(id)}`, { key: 'secret' });
        return is2xx(d) || d.status === 404;
      });
    }
  }
}

async function checkLocks(ctx) {
  const ids = groupIds(ctx, 'locks');
  if (!ids.length) return;
  ctx.say('데이터베이스의 잠금을 보고 있어요.');
  const allow = mergeAllow(ctx.lib.loadRef('access.json') || {}, readJson(path.join(ctx.project, '.bizlic-home', 'allow.json')), ctx.notes);
  const allowM = mappedAllow(ctx, allow);
  const rid = crypto.randomBytes(4).toString('hex');
  const findings = [];
  let missing = [];

  // 1, 2단계: 목록을 읽어 허락 목록과 견준다.
  const catalog = await readCatalog(ctx, allow);
  if (catalog.ok) {
    const res = analyzeLocks(catalog.snap, catalog.buckets, allowM, ctx.stage);
    findings.push(...res.findings);
    missing = res.missing;
    ctx.notes.push(...res.notes);
  }

  // 3단계: 실제 요청.
  const ready = supabaseReady(ctx);
  const live = { ran: false, why: '', c2: null, user: null };
  if (ctx.lib.DRY) live.why = '연습 모드라 실제 요청은 보내지 않았어요.';
  else if (!ready.ok) live.why = `.env.local 에 없는 값이 있어요: ${ready.missing.join(', ')}`;
  else {
    const cleanup = makeCleanup(ctx);
    const known = catalog.ok ? catalog.snap.relations.filter((r) => r.schema === 'public').map((r) => r.name) : Object.keys(allowM.tables);
    // 닫혀 있어야 하는 표. 약속에 있는 표를 먼저, 그 밖의 것은 60개까지만 두드린다.
    const closedAll = known.filter((name) => !(allowM.tables[name] && allowM.tables[name].open_read));
    const closed = [...closedAll.filter((name) => allowM.tables[name]), ...closedAll.filter((name) => !allowM.tables[name])].slice(0, 60);
    if (closedAll.length > closed.length) ctx.notes.push(`표가 많아서 ${closed.length}개만 실제로 두드려 봤어요. 나머지 ${closedAll.length - closed.length}개는 목록으로만 견주었어요.`);
    try {
      findings.push(...await probeAnon(ctx, closed, catalog.ok ? catalog.snap : null, allowM, cleanup, rid));
      live.ran = true;
      live.c2 = await probeSignup(ctx, cleanup, rid);
      live.user = await probeUser(ctx, closed, allowM, cleanup, rid);
      findings.push(...live.user.findings);
    } catch {
      live.why = live.why || '실제 요청을 보내다가 오류가 났어요.';
    } finally {
      await cleanup.run();
    }
  }

  const fixAll = '잠금 점검에서 나온 것을 약속(contract.md 4장, 6장)대로 고쳐 줘. 고친 뒤 잠금 점검을 다시 돌려 줘.';
  const userCodes = new Set(['user_read', 'user_update', 'user_insert', 'user_is_admin', 'user_draft', 'user_no_is_admin']);
  // is_admin 을 부르지 못하는 것은 열린 곳이 아니라 고장이다. B1 에만 적는다.
  const holes = findings.filter((f) => f.code !== 'user_no_is_admin');

  // C1 데이터 잠금
  if (pending(ctx, 'C1')) {
    if (holes.length) {
      put(ctx, 'C1', BAD, `밖에 열려 있는 곳이 ${holes.length}군데 있어요${missing.length ? `. 아직 없는 것도 있어요: ${missing.join(', ')}` : ''}.`, { findings: holes, fix: fixAll });
    } else if (catalog.ok && missing.length) {
      put(ctx, 'C1', MISSING, `있어야 하는 것이 아직 없어요: ${missing.join(', ')}`, { fix: `데이터베이스에 ${missing.join(', ')} 이(가) 없어. 약속(contract.md 4장)대로 만들어 줘.` });
    } else if (!catalog.ok) put(ctx, 'C1', HUMAN, catalog.why, { steps: catalog.steps });
    else if (!live.ran) put(ctx, 'C1', HUMAN, `목록에서는 열린 곳을 찾지 못했어요. ${live.why}`, { steps: ['점검을 다시 돌려 주세요.'] });
    else if (!live.user || !live.user.ran) put(ctx, 'C1', HUMAN, `목록과 로그인하지 않은 요청에서는 열린 곳을 찾지 못했어요. 로그인한 계정으로는 시험하지 못했어요. ${live.user ? live.user.why : ''}`, { steps: ['점검을 다시 돌려 주세요.', '또 같은 결과면 Claude 에게 이 줄을 보여 주세요.'] });
    else put(ctx, 'C1', OK, `표와 뷰 ${catalog.snap.relations.length}개, 함수 ${catalog.snap.functions.length}개, 규칙 ${catalog.snap.policies.length}개를 허락 목록과 견주고 실제로 두드려 봤어요. 열린 곳이 없어요.`);
  }

  // C2 새 가입 끄기
  if (pending(ctx, 'C2')) {
    if (!live.c2) put(ctx, 'C2', HUMAN, live.why || '가입을 시험하지 못했어요.', { steps: ['점검을 다시 돌려 주세요.'] });
    else if (live.c2.status === BAD) put(ctx, 'C2', BAD, live.c2.reason, { fix: '수파베이스에서 새 가입(Allow new users to sign up)을 꺼 줘.' });
    else if (live.c2.status === OK) put(ctx, 'C2', OK, live.c2.reason);
    else put(ctx, 'C2', HUMAN, live.c2.reason, { steps: ['수파베이스 화면에서 Authentication, Sign In / Providers 를 차례로 열어 주세요.', "'Allow new users to sign up' 이 꺼져 있는지 봐 주세요."] });
  }

  // B1 관리자 로그인
  if (pending(ctx, 'B1')) {
    const userFindings = findings.filter((f) => userCodes.has(f.code));
    const goneRoutes = ['/admin/login', '/admin/account'].filter((r) => !hasRoute(ctx, r));
    if (userFindings.length) put(ctx, 'B1', BAD, `로그인한 계정을 시험해 보니 문제가 ${userFindings.length}가지 있어요.`, { findings: userFindings, fix: fixAll });
    else if (missing.includes(`${T(ctx, 'admins')} 표`)) put(ctx, 'B1', MISSING, '관리자 명단(admins) 표가 없어요.', { fix: '관리자 명단 admins 표와 is_admin 함수를 약속(contract.md 4장)대로 만들어 줘.' });
    else if (goneRoutes.length) put(ctx, 'B1', MISSING, `관리 화면 페이지가 없어요: ${goneRoutes.map((r) => R(ctx, r)).join(', ')}`, { fix: `관리 화면에 ${goneRoutes.map((r) => R(ctx, r)).join(', ')} 페이지가 없어. 만들어 줘.` });
    else if (catalog.ok && catalog.adminCount === 0) put(ctx, 'B1', BAD, '관리자 명단(admins)이 비어 있어요. 아무도 관리 화면에 들어올 수 없어요.', { fix: '관리자 계정을 만들고 명단(admins)에 넣어 줘.' });
    else if (!live.user || !live.user.ran) put(ctx, 'B1', HUMAN, (live.user && live.user.why) || live.why || '명단에 없는 계정으로 시험하지 못했어요.', { steps: ['점검을 다시 돌려 주세요.'] });
    else if (!catalog.ok || catalog.adminCount == null) put(ctx, 'B1', HUMAN, '관리자 명단에 계정이 있는지 세지 못했어요.', { steps: catalog.steps || ['점검을 다시 돌려 주세요.'] });
    else put(ctx, 'B1', OK, `명단에 없는 계정은 상담과 설정을 읽거나 고치지 못해요. 명단에는 ${catalog.adminCount}명이 있어요.`, { steps: ['관리 화면에서 비밀번호를 바꾼 뒤, 새 비밀번호로 다시 들어가지는지 한 번 봐 주세요.'] });
  }

  const passed = ['C1', 'C2', 'B1'].every((id) => ctx.rows.get(id) && ctx.rows.get(id).status === OK);
  if (passed && !ctx.lib.DRY) {
    const at = new Date().toISOString();
    try {
      ctx.lib.writeState(ctx.project, { locksPassedAt: at });
      ctx.lib.markStep(ctx.project, 'check.locks');
      ctx.locksPassedAt = at;
    } catch { ctx.notes.push('잠금 점검은 통과했는데 그 기록을 state.json 에 적지 못했어요.'); }
  } else if (!passed && ctx.state.locksPassedAt) {
    ctx.notes.push(`예전에 잠금 점검을 통과한 기록(${String(ctx.state.locksPassedAt).slice(0, 10)})이 있지만, 이번에는 통과하지 못했어요.`);
  }
}

// ===== 키와 백업 (keys) =====

const SECRET_NAMES = ['GITHUB_TOKEN', 'VERCEL_TOKEN', 'SUPABASE_ACCESS_TOKEN', 'SUPABASE_SECRET_KEY', 'ANTHROPIC_API_KEY', 'OPENAI_API_KEY', 'GEMINI_API_KEY', 'ADMIN_TEMP_PASSWORD'];
const GENERIC_SECRETS = [
  ['수파베이스 비밀 키 모양', /sb_secret_[A-Za-z0-9_-]{12,}/g],
  ['수파베이스 계정 키 모양', /sbp_[A-Za-z0-9]{20,}/g],
  ['깃허브 키 모양', /(?:ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g],
  ['클로드 API 키 모양', /sk-ant-[A-Za-z0-9_-]{16,}/g],
  ['OpenAI 키 모양', /sk-proj-[A-Za-z0-9_-]{16,}/g],
];
const JWT_RE = /eyJ[A-Za-z0-9_-]{5,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g;
const QUICK_RE = /sb_secret_|sbp_|ghp_|github_pat_|sk-ant-|sk-proj-|eyJ/;
// 카카오 지도처럼 화면에서 쓰라고 만든 공개 키(예: NEXT_PUBLIC_KAKAO_MAP_KEY)는 걸지 않는다.
const PUBLIC_NAME_RE = /NEXT_PUBLIC_[A-Z0-9_]*(?:SECRET|SERVICE|ANTHROPIC|OPENAI|KAKAO_REST|KAKAO_CLIENT|KAKAO_ACCESS|KAKAO_REFRESH|TOKEN|PASSWORD)[A-Z0-9_]*/g;
const SKIP_DIRS = new Set(['node_modules', '.next', '.git', '.vercel']);
const CODE_EXT = /\.(tsx?|jsx?|mjs|cjs|json|ya?ml|toml)$/i;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

// 글에서 키를 찾는 함수를 만든다. 돌려주는 것은 키의 이름표뿐이고 값은 내보내지 않는다.
function makeSecretScanner(env) {
  const exact = [];
  for (const [name, value] of Object.entries(env || {})) {
    const wanted = SECRET_NAMES.includes(name) || (/^KAKAO_/.test(name) && /(SECRET|TOKEN|KEY)/.test(name));
    if (wanted && typeof value === 'string' && value.length >= 12 && /^[\x21-\x7e]+$/.test(value)) exact.push({ name, value });
  }
  const looksReal = (hit) => new Set(hit.replace(/^(sb_secret_|sbp_|ghp_|github_pat_|sk-ant-|sk-proj-)/, '')).size >= 6;
  return (text) => {
    const hits = [];
    for (const s of exact) if (text.includes(s.value)) hits.push(`${s.name} 값`);
    if (!QUICK_RE.test(text)) return hits;
    for (const [label, re] of GENERIC_SECRETS) {
      re.lastIndex = 0;
      const found = text.match(re);
      if (found && found.some(looksReal)) hits.push(label);
    }
    JWT_RE.lastIndex = 0;
    for (const token of text.match(JWT_RE) || []) {
      try {
        const payload = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString('utf8'));
        if (payload && payload.role === 'service_role') { hits.push('수파베이스 service_role 키 모양'); break; }
      } catch { /* 토큰이 아님 */ }
    }
    return uniq(hits);
  };
}

function isBinary(buf) {
  const n = Math.min(buf.length, 8000);
  for (let i = 0; i < n; i++) if (buf[i] === 0) return true;
  return false;
}

// 폴더 안의 글 파일을 차례로 돌려준다.
function* walkFiles(root, rel = '', opts = {}) {
  let entries = [];
  try { entries = fs.readdirSync(path.join(root, rel), { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    const child = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) {
      if (!opts.all && (SKIP_DIRS.has(e.name) || child === '.bizlic-home/backups')) continue;
      yield* walkFiles(root, child, opts);
    } else if (e.isFile()) {
      if (!opts.all && /^\.env/i.test(e.name)) continue;
      let buf;
      try {
        if (fs.statSync(path.join(root, child)).size > MAX_FILE_BYTES) continue;
        buf = fs.readFileSync(path.join(root, child));
      } catch { continue; }
      if (isBinary(buf)) continue;
      yield { rel: child, text: buf.toString('utf8') };
    }
  }
}

// 깃 기록 전체를 흘려 읽으며 찾는다. 키 값은 명령 줄에 싣지 않는다.
function scanHistory(project, scan, limitMs = 60000) {
  return new Promise((resolve) => {
    const hits = new Map();
    let child;
    try {
      child = spawn('git', ['-c', 'core.quotepath=false', 'log', '--all', '-p', '-U0', '--no-color', '--no-ext-diff', '--no-textconv', '--format=commit %H'], { cwd: project, stdio: ['ignore', 'pipe', 'ignore'], windowsHide: true });
    } catch { return resolve({ ok: false, hits }); }
    let commit = '';
    let file = '';
    let partial = false;
    const timer = setTimeout(() => { partial = true; try { child.kill(); } catch { /* 이미 끝남 */ } }, limitMs);
    const rl = readline.createInterface({ input: child.stdout, crlfDelay: Infinity });
    rl.on('line', (line) => {
      if (line.startsWith('commit ') && /^commit [0-9a-f]{40}$/.test(line)) { commit = line.slice(7, 19); file = ''; return; }
      if (line.startsWith('+++ ')) { file = line.slice(4).replace(/^b\//, ''); return; }
      if (line[0] !== '+') return;
      const found = scan(line);
      if (found.length) {
        const key = `${commit} ${file}`;
        hits.set(key, uniq([...(hits.get(key) || []), ...found]));
      }
    });
    child.on('error', () => { clearTimeout(timer); resolve({ ok: false, hits }); });
    child.on('close', (code) => { clearTimeout(timer); resolve({ ok: code === 0 || partial, partial, hits }); });
  });
}

function gitOut(ctx, ...args) {
  try {
    const r = ctx.lib.git(ctx.project, ...args);
    return { code: r ? r.code : 1, out: String((r && r.out) || ''), err: String((r && r.err) || '') };
  } catch { return { code: 1, out: '', err: '' }; }
}
const isRepo = (ctx) => gitOut(ctx, 'rev-parse', '--is-inside-work-tree').code === 0;
const hasCommit = (ctx) => gitOut(ctx, 'rev-parse', '--verify', '--quiet', 'HEAD').code === 0;

// 저장하지 않은 바뀐 파일의 목록. ignore 에 적은 파일은 세지 않는다.
function dirtyFiles(ctx, ignore = []) {
  // 파일 이름만 받는다(lib.git 이 출력의 앞뒤 빈칸을 지워서 status 의 앞 글자는 믿을 수 없다).
  const changed = gitOut(ctx, 'diff', '--name-only', '--no-renames', '-z', 'HEAD');
  const added = gitOut(ctx, 'ls-files', '--others', '--exclude-standard', '-z');
  if (changed.code !== 0 || added.code !== 0) return null;
  const files = uniq([...changed.out.split('\0'), ...added.out.split('\0')].map((p) => p.trim()).filter(Boolean));
  return files.filter((f) => !ignore.includes(f));
}

async function checkKeys(ctx) {
  ctx.say('키가 새어 나간 곳이 없는지, 되돌릴 수 있는지 보고 있어요.');
  if (pending(ctx, 'C6')) await checkKeyLeaks(ctx);
  if (pending(ctx, 'C7')) checkBackups(ctx);
}

async function checkKeyLeaks(ctx) {
  const scan = makeSecretScanner(ctx.env);
  const found = [];
  const unsure = [];
  const where = (code, label, list, more = '') => found.push({ code, text: `${label}: ${list.slice(0, 8).join(', ')}${list.length > 8 ? ` 외 ${list.length - 8}곳` : ''}${more}` });

  // (가) 폴더의 파일
  const treeHits = [];
  const publicNames = new Map();
  const clientSecret = [];
  for (const f of walkFiles(ctx.project)) {
    if (f.rel === '.bizlic-home/last-check.json') continue;
    if (scan(f.text).length) treeHits.push(f.rel);
    if (CODE_EXT.test(f.rel)) {
      for (const name of f.text.match(PUBLIC_NAME_RE) || []) publicNames.set(name, f.rel);
      if (/^\s*(['"])use client\1/.test(f.text) && /\b(SUPABASE_SECRET_KEY|ANTHROPIC_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY)\b/.test(f.text)) clientSecret.push(f.rel);
    }
  }
  if (treeHits.length) where('key_in_tree', '폴더의 파일에 키가 적혀 있어요', treeHits);
  const publicNameOne = new RegExp(`^(?:${PUBLIC_NAME_RE.source})$`);
  for (const name of Object.keys(ctx.env || {})) if (publicNameOne.test(name)) publicNames.set(name, '.env 또는 .env.local');
  if (publicNames.size) where('public_name', '브라우저에 그대로 나가는 이름(NEXT_PUBLIC_)에 비밀 값의 이름이 있어요', [...publicNames].map(([n, f]) => `${n} (${f})`));
  if (clientSecret.length) where('client_reads_secret', "브라우저에서 도는 파일('use client')이 비밀 키를 읽어요", clientSecret);

  // (나) 빌드한 파일
  const staticDir = path.join(ctx.project, '.next', 'static');
  if (fs.existsSync(staticDir)) {
    const hits = [];
    for (const f of walkFiles(staticDir, '', { all: true })) if (scan(f.text).length) hits.push(`.next/static/${f.rel}`);
    if (hits.length) where('key_in_build', '빌드한 파일(.next/static)에 키가 들어 있어요', hits);
  }

  // (다) 올린 홈페이지
  const site = await getSite(ctx);
  if (site) {
    const home = site.cache.get(site.origin + '/');
    const hits = [];
    if (scan(home.text || '').length) hits.push('/');
    const scripts = uniq([...String(home.text || '').matchAll(/(?:src|href)\s*=\s*["']([^"']*\/_next\/static\/[^"']+?\.js)(?:\?[^"']*)?["']/gi)].map((m) => m[1]))
      .map((u) => { try { return new URL(decodeEntities(u), site.origin + '/'); } catch { return null; } })
      .filter((u) => u && u.origin === site.origin).slice(0, 40);
    for (const u of scripts) {
      const r = await httpGet(ctx.lib, u.href);
      if (r.status === 200 && scan(r.text).length) hits.push(u.pathname);
    }
    if (hits.length) where('key_on_site', `올린 홈페이지(${site.origin})에서 키가 보여요`, hits);
    ctx.keysSite = { origin: site.origin, scripts: scripts.length };
  } else unsure.push(ctx.lib.DRY ? '연습 모드라 올린 홈페이지는 열어 보지 않았어요.' : '홈페이지 주소가 답하지 않아 올린 파일은 보지 못했어요.');

  // (라) 깃
  if (isRepo(ctx)) {
    const tracked = gitOut(ctx, '-c', 'core.quotepath=false', 'ls-files').out.split(/\r?\n/).filter(Boolean);
    const envTracked = tracked.filter((f) => /^\.env(\.|$)/i.test(path.basename(f)) && !/\.(example|sample|template)$/i.test(f));
    if (envTracked.length) where('env_tracked', '키를 담는 파일이 깃에 올라가 있어요', envTracked);
    if (hasCommit(ctx)) {
      const hist = await scanHistory(ctx.project, scan);
      if (!hist.ok) unsure.push('깃 기록을 읽지 못했어요.');
      else {
        if (hist.partial) unsure.push('깃 기록이 길어서 끝까지 읽지 못했어요.');
        if (hist.hits.size) where('key_in_history', '깃 기록(예전 저장)에 키가 남아 있어요', [...hist.hits.keys()].map((k) => { const [c, ...f] = k.split(' '); return `${f.join(' ') || '?'} (저장 번호 ${c})`; }), '. 파일에서 지워도 기록에는 남으니 그 키는 새로 발급받아야 해요');
      }
    }
  }

  // 2차시부터: 비밀 키용 연결 파일은 서버에서만 불려야 한다.
  if (ctx.stage >= 2) {
    const mapped = mapOf(ctx, 'files')['src/lib/supabase/admin.ts'];
    const candidates = [mapped, 'src/lib/supabase/admin.ts', 'src/lib/supabase/admin.js', 'lib/supabase/admin.ts', 'lib/supabase/admin.js'].filter(Boolean);
    let files = candidates.filter((f) => fs.existsSync(path.join(ctx.project, f))).slice(0, 1);
    if (!files.length) {
      for (const f of walkFiles(ctx.project)) {
        if (/^(src|app|lib)\//.test(f.rel) && /supabase/i.test(f.rel) && CODE_EXT.test(f.rel) && f.text.includes('SUPABASE_SECRET_KEY')) files.push(f.rel);
      }
    }
    const lacking = files.filter((f) => { try { return !fs.readFileSync(path.join(ctx.project, f), 'utf8').includes('server-only'); } catch { return false; } });
    if (lacking.length) where('no_server_only', '비밀 키용 연결 파일에 server-only 표시가 없어요. 실수로 브라우저 쪽에서 불러도 막히지 않아요', lacking);
  }

  if (found.length) {
    ctx.notes.push(...unsure.map((u) => `키 점검: ${u}`));
    put(ctx, 'C6', BAD, `키가 보이면 안 되는 곳 ${found.length}가지를 찾았어요.`, {
      findings: found,
      fix: '키 점검에서 나온 곳을 고쳐 줘. 밖에 나간 키는 새로 발급받게 순서를 알려 주고, NEXT_PUBLIC_ 에는 수파베이스 주소, 공개 키, 사이트 주소만 남겨 줘.',
    });
  } else if (unsure.length) {
    put(ctx, 'C6', HUMAN, `폴더와 빌드한 파일에는 키가 없어요. ${unsure.join(' ')}`, { steps: ['홈페이지를 올렸거나 내 컴퓨터에서 켠 뒤에 점검을 다시 돌려 주세요.'] });
  } else put(ctx, 'C6', OK, '폴더, 빌드한 파일, 올린 홈페이지, 깃 기록 어디에도 비밀 키가 없어요.');
}

function checkBackups(ctx) {
  const saySave = '코드를 깃에 저장해 줘(커밋).';
  if (!isRepo(ctx) || !hasCommit(ctx)) {
    return put(ctx, 'C7', BAD, '이 폴더에 저장한 기록(깃 커밋)이 없어요. 되돌릴 때가 없어요.', { fix: saySave });
  }
  const problems = [];
  const good = [];
  const ignored = gitOut(ctx, 'check-ignore', '-q', '.bizlic-home/backups/x.json').code === 0;
  const trackedBackups = gitOut(ctx, 'ls-files', '.bizlic-home/backups').out.trim();
  if (!ignored || trackedBackups) problems.push('백업 폴더(.bizlic-home/backups/)가 깃허브에 올라가게 되어 있어요. 고객 연락처가 함께 올라갈 수 있어요');
  if (ctx.stage >= 2) {
    const dir = path.join(ctx.project, '.bizlic-home', 'backups');
    let folders = [];
    try {
      folders = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory())
        .map((e) => ({ name: e.name, full: path.join(dir, e.name) }))
        .map((f) => {
          let newest = fs.statSync(f.full).mtimeMs;
          for (const n of fs.readdirSync(f.full)) { try { newest = Math.max(newest, fs.statSync(path.join(f.full, n)).mtimeMs); } catch { /* 건너뜀 */ } }
          return { ...f, newest };
        }).sort((a, b) => b.newest - a.newest);
    } catch { folders = []; }
    if (!folders.length) problems.push('내려받은 백업이 없어요');
    else {
      const last = folders[0];
      const days = (Date.now() - last.newest) / 86400000;
      if (days > 7) problems.push(`가장 최근 백업이 ${Math.floor(days)}일 전 것이에요 (7일 안의 백업이 있어야 해요)`);
      const jsons = fs.readdirSync(last.full).filter((n) => /\.json$/i.test(n));
      if (!jsons.length) problems.push(`백업 폴더 ${last.name} 에 파일이 없어요`);
      const counts = [];
      for (const n of jsons) {
        const data = readJson(path.join(last.full, n));
        if (!Array.isArray(data)) problems.push(`백업 파일 ${n} 을 읽을 수 없어요`);
        else counts.push(`${n.replace(/\.json$/i, '')}: ${data.length}줄`);
      }
      if (counts.length) good.push(`가장 최근 백업(${last.name}) ${counts.join(', ')}`);
    }
  }
  const tags = gitOut(ctx, 'tag', '--list', 'bh-ok-*').out.split(/\r?\n/).filter(Boolean);
  good.push(tags.length ? `잘 되던 때로 저장한 지점 ${tags.length}개` : '저장한 기록이 있어 되돌릴 수 있어요');
  if (problems.length) {
    put(ctx, 'C7', BAD, `${problems.join('. ')}.`, {
      fix: `${problems.some((p) => p.includes('백업이') || p.includes('백업 파일')) ? '글과 상담, 사이트 정보를 백업으로 내려받아 줘. ' : ''}${problems.some((p) => p.includes('깃허브에')) ? '.gitignore 에 .bizlic-home/backups/ 를 넣고, 이미 올라간 백업 파일은 깃에서 빼 줘.' : ''}`.trim(),
    });
  } else put(ctx, 'C7', OK, `${good.join('. ')}.`);
}

// ===== 결과 내보내기 =====

function summarize(rows) {
  const counts = Object.fromEntries(WORD_ORDER.map((w) => [w, 0]));
  for (const r of rows) counts[r.status]++;
  return counts;
}

function defaultFix(row) {
  return `점검에서 ${row.id} ${row.name} 이(가) '${row.status}'으로 나왔어. 까닭: ${row.reason} 고쳐 줘.`;
}

function printReport(ctx, shown, counts, tagNote) {
  const say = (line = '') => ctx.lib.log(ctx.scrub(line));
  const site = ctx.site ? ctx.site.origin : null;
  say(`비즐릭 홈 점검 결과 (${ctx.stage}차시${site ? `, 본 주소: ${site}` : ''}${ctx.lib.DRY ? ', 연습 모드' : ''})`);
  const nameWidth = Math.max(...shown.map((r) => dispWidth(r.name)), 8);
  for (const g of ['A', 'B', 'C']) {
    const rows = shown.filter((r) => r.id.startsWith(g));
    if (!rows.length) continue;
    say('');
    say(GROUP_TITLES[g]);
    for (const r of rows) say(`  ${padW(r.id, 4)} ${padW(r.name, nameWidth)}  ${padW(r.status, 16)}  ${r.reason}`);
  }
  say('');
  say(`요약: ${WORD_ORDER.map((w) => `${w} ${counts[w]}개`).join(', ')}`);

  const withFindings = shown.filter((r) => r.findings.length);
  for (const r of withFindings) {
    say('');
    say(`${r.id} ${r.name}에서 찾은 것`);
    r.findings.forEach((f, i) => say(`  ${i + 1}. ${f.text}`));
  }
  const toFix = shown.filter((r) => r.status === MISSING || r.status === BAD);
  if (toFix.length) {
    say('');
    say('고칠 것 (따옴표 안의 말을 Claude 에게 그대로 보내면 돼요)');
    for (const r of toFix) say(`  - ${r.id} ${r.name} (${r.status}): "${r.fix || defaultFix(r)}"`);
  }
  const toSee = shown.filter((r) => r.steps.length);
  if (toSee.length) {
    say('');
    say('직접 볼 것');
    // 할 일이 같은 기능은 한데 묶어 보여 준다.
    const bundles = new Map();
    for (const r of toSee) {
      const key = r.steps.join('\n');
      bundles.set(key, [...(bundles.get(key) || []), r]);
    }
    for (const rows of bundles.values()) {
      say(`  - ${rows.map((r) => `${r.id} ${r.name}${r.status === HUMAN ? '' : ` (${r.status}, 한 번 더 보면 좋은 것)`}`).join(', ')}`);
      rows[0].steps.forEach((s, i) => say(`      ${i + 1}. ${s}`));
    }
  }
  if (ctx.notes.length) {
    say('');
    say('알아 둘 것');
    for (const n of uniq(ctx.notes)) say(`  - ${n}`);
  }
  if (tagNote) { say(''); say(tagNote); }
}

// 필수 기능에 빠짐과 안 됨이 없고 저장하지 않은 것이 없으면, 지금을 잘 되던 때로 표시한다.
function tagIfClean(ctx) {
  const blocking = [...ctx.rows.values()].filter((r) => r.must && !r.later && (r.status === MISSING || r.status === BAD));
  if (blocking.length) return { tag: null, note: `필수 기능 ${blocking.length}개가 아직 통과하지 못해서 '잘 되던 때'로 저장하지 않았어요.` };
  if (!isRepo(ctx) || !hasCommit(ctx)) return { tag: null, note: '' };
  if (ctx.lib.DRY) return { tag: null, note: "연습 모드라 '잘 되던 때' 표시를 만들지 않았어요." };
  if (!ctx.site) return { tag: null, note: "홈페이지를 열어 보지 못해서 '잘 되던 때'로 표시하지 않았어요. 홈페이지가 열릴 때 점검을 다시 돌려 주세요." };
  const dirty = dirtyFiles(ctx, ['.bizlic-home/last-check.json', '.bizlic-home/state.json']);
  if (dirty == null) return { tag: null, note: '' };
  if (dirty.length) return { tag: null, note: `필수 기능은 모두 통과했어요. 저장하지 않은 바뀐 파일이 ${dirty.length}개 있어서 '잘 되던 때'로 표시하지 않았어요. Claude 에게 "지금까지 바꾼 것을 저장해 줘"라고 말한 뒤 점검을 다시 돌려 주세요.` };
  const tag = `bh-ok-${stamp()}`;
  const at = gitOut(ctx, 'rev-parse', '--verify', '--quiet', `refs/tags/${tag}^{commit}`);
  if (at.code === 0 && at.out.trim() !== gitOut(ctx, 'rev-parse', 'HEAD').out.trim()) return { tag: null, note: '방금 같은 이름의 표시를 다른 저장 지점에 만들었어요. 1분 뒤에 점검을 다시 돌리면 새 표시가 생겨요.' };
  if (at.code !== 0 && gitOut(ctx, 'tag', tag, 'HEAD').code !== 0) return { tag: null, note: "필수 기능은 모두 통과했는데 '잘 되던 때' 표시를 만들지 못했어요." };
  return { tag, note: `잘 되던 때로 저장했어요: ${tag}. 나중에 문제가 생기면 이때로 되돌릴 수 있어요.` };
}

async function runCheck(lib, project, args) {
  const opt = parseArgs(args, project);
  const asked = opt.rest.length ? uniq(opt.rest) : ['all'];
  for (const one of asked) if (!SUBS.includes(one)) lib.fail(`점검 갈래는 ${SUBS.join(', ')} 가운데에서 골라요(여러 개를 띄어 적어도 돼요). 받은 말: ${one}`);
  const GROUPS = ['screen', 'flow', 'locks', 'keys'];
  const picked = asked.includes('all') ? GROUPS : GROUPS.filter((g) => asked.includes(g));
  const sub = picked.length === GROUPS.length ? 'all' : picked.join('+');
  const env = lib.readEnv(project) || {};
  const state = lib.readState(project) || {};
  const featureFile = lib.loadRef('features.json') || {};
  const stage = decideStage(lib, env, state, opt.stage);
  const scope = new Set(picked);
  const scrub = makeScrub(env);
  const ctx = {
    lib, project, env, state, opt, stage, sub, scope, scrub,
    rows: makeBoard(featureFile.features || [], state, stage, scope),
    notes: [], site: undefined, facts: undefined,
    say: opt.json ? () => {} : (m) => lib.log(scrub(m)),
  };

  const parts = [['screen', checkScreen], ['flow', checkFlow], ['locks', checkLocks], ['keys', checkKeys]];
  for (const [name, fn] of parts) {
    if (!scope.has(name)) continue;
    if ((name === 'flow' || name === 'locks') && stage < 2) continue;
    try { await fn(ctx); } catch (e) {
      ctx.notes.push(`${name} 점검을 하다가 오류가 났어요: ${scrub(String((e && e.message) || e)).slice(0, 160)}`);
    }
  }
  // 끝까지 결과가 없는 것은 본 것이 없다는 뜻이다.
  for (const row of ctx.rows.values()) {
    if (row.status == null && row.inScope) put(ctx, row.id, HUMAN, '이번 점검에서는 자동으로 보지 못했어요.', { steps: ['점검을 한 번 더 돌려 주세요.', '또 같은 결과면 Claude 에게 이 줄을 보여 주세요.'] });
  }
  const shown = [...ctx.rows.values()].filter((r) => r.status != null && (r.inScope || r.touched));
  const counts = summarize(shown);
  const needed = stage < 2 ? ['screen', 'keys'] : GROUPS;
  const tagged = needed.every((g) => scope.has(g)) ? tagIfClean(ctx) : { tag: null, note: '' };

  const time = new Date().toISOString();
  const clean = (v) => (typeof v === 'string' ? scrub(v) : v);
  const report = {
    version: 1, time, stage, scope: sub, dry: !!lib.DRY,
    url: ctx.site ? ctx.site.origin : null,
    summary: counts,
    ok: !shown.some((r) => r.must && (r.status === MISSING || r.status === BAD)),
    tag: tagged.tag,
    locksPassedAt: ctx.locksPassedAt || null,
    results: shown.map((r) => ({
      id: r.id, name: r.name, kind: r.kind, must: r.must, check: r.group,
      status: r.status, reason: clean(r.reason), steps: r.steps.map(clean),
      findings: r.findings.map((x) => ({ code: x.code, ...(x.target ? { target: clean(x.target) } : {}), text: clean(x.text) })),
      fix: r.status === MISSING || r.status === BAD ? clean(r.fix || defaultFix(r)) : '',
    })),
    notes: uniq(ctx.notes).map(clean),
  };
  if (!lib.DRY) {
    try {
      const dir = path.join(project, '.bizlic-home');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'last-check.json'), JSON.stringify(report, null, 2) + '\n', 'utf8');
    } catch { ctx.notes.push('점검 결과를 .bizlic-home/last-check.json 에 적지 못했어요.'); }
  }
  if (opt.json) process.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else printReport(ctx, shown, counts, tagged.note);
  return report;
}

// ===== 되돌리기 (restore) =====

const TAG_RE = /^bh-ok-[A-Za-z0-9._-]+$/;

function tagDate(tag) {
  const m = /^bh-ok-(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})$/.exec(tag);
  return m ? `${m[1]}-${m[2]}-${m[3]} ${m[4]}:${m[5]}` : '';
}

function listTags(ctx) {
  const r = gitOut(ctx, 'for-each-ref', '--format=%(refname:short)%09%(objectname:short)%09%(contents:subject)', 'refs/tags/bh-ok-*');
  if (r.code !== 0) return [];
  return r.out.split(/\r?\n/).filter(Boolean).map((line) => {
    const [tag, commit, ...subject] = line.split('\t');
    return { tag, commit, subject: subject.join('\t'), date: tagDate(tag) };
  }).sort((a, b) => (a.tag < b.tag ? 1 : a.tag > b.tag ? -1 : 0));
}

async function runRestore(lib, project, args) {
  const opt = parseArgs(args, project);
  const [action, target] = opt.rest;
  const ctx = { lib, project };
  const say = (m = '') => lib.log(m);
  if (!['list', 'to', 'archive'].includes(action)) lib.fail('되돌리기는 list(목록), to <표시 이름>(그때로 돌아가기), archive(지금 코드 따로 두기) 가운데 하나로 써 주세요.');
  if (!isRepo(ctx) || !hasCommit(ctx)) lib.fail('이 폴더에 저장한 기록(깃 커밋)이 없어서 되돌릴 수 없어요. 먼저 Claude 에게 "지금 코드를 저장해 줘"라고 말해 주세요.');

  if (action === 'list') {
    const tags = listTags(ctx);
    if (!tags.length) { say("아직 '잘 되던 때'로 저장한 지점이 없어요. 점검(check all)이 필수 기능을 모두 통과하면 저절로 생겨요."); return { tags }; }
    say("'잘 되던 때'로 저장한 지점이에요. 위가 가장 최근이에요.");
    for (const t of tags) say(`  ${t.tag}  ${t.date || ''}  ${t.subject}`);
    say('돌아가려면 Claude 에게 "<표시 이름> 때로 되돌려 줘"라고 말해 주세요.');
    return { tags };
  }

  if (action === 'archive') {
    const branch = `bh-archive-${stamp()}`;
    const dirty = dirtyFiles(ctx, ['.bizlic-home/last-check.json']) || [];
    if (lib.DRY) { say(`연습 모드라 만들지 않았어요. 만들 이름: ${branch}`); return { branch: null }; }
    const exists = gitOut(ctx, 'rev-parse', '--verify', '--quiet', `refs/heads/${branch}`).code === 0;
    if (!exists) {
      const r = gitOut(ctx, 'branch', branch, 'HEAD');
      if (r.code !== 0) lib.fail('지금 코드를 따로 두지 못했어요. Claude 에게 이 줄을 보여 주세요.');
    }
    say(`지금 코드를 따로 두었어요: ${branch}`);
    say('지금 작업하는 줄기는 그대로예요. 깃허브에는 올리지 않았어요.');
    if (dirty.length) say(`저장하지 않은 바뀐 파일 ${dirty.length}개는 여기에 들어가지 않았어요. 남기려면 Claude 에게 "지금까지 바꾼 것을 저장해 줘"라고 말한 뒤 다시 해 주세요.`);
    return { branch, unsaved: dirty.length };
  }

  // to <tag>
  if (!target || !TAG_RE.test(target)) lib.fail('돌아갈 지점의 이름을 적어 주세요. 예: restore <폴더> to bh-ok-20261224-1530. 이름은 list 로 볼 수 있어요.');
  if (gitOut(ctx, 'rev-parse', '--verify', '--quiet', `refs/tags/${target}^{commit}`).code !== 0) lib.fail(`${target} 이라는 지점이 없어요. list 로 이름을 다시 봐 주세요.`);
  const dirty = dirtyFiles(ctx, ['.bizlic-home/last-check.json']);
  if (dirty == null) lib.fail('폴더의 상태를 읽지 못했어요.');
  if (dirty.length) {
    lib.fail(`저장하지 않은 바뀐 파일이 ${dirty.length}개 있어서 되돌리지 않았어요 (${dirty.slice(0, 5).join(', ')}${dirty.length > 5 ? ' 등' : ''}). 먼저 Claude 에게 "지금까지 바꾼 것을 저장해 줘"라고 말해 주세요.`);
  }
  const diff = gitOut(ctx, '-c', 'core.quotepath=false', 'diff', '--name-status', '--no-renames', 'HEAD', `refs/tags/${target}`);
  if (diff.code !== 0) lib.fail('지금과 그때의 차이를 읽지 못했어요.');
  const lines = diff.out.split(/\r?\n/).filter(Boolean).filter((l) => !/\t\.bizlic-home\/last-check\.json$/.test(l));
  const count = (letter) => lines.filter((l) => l[0] === letter).length;
  const changes = { changed: count('M') + count('T'), back: count('A'), removed: count('D') };
  if (!lines.length) { say(`지금 코드가 이미 ${target} 때와 같아요. 바꾼 것이 없어요.`); return { tag: target, ...changes, committed: false }; }
  if (lib.DRY) {
    say(`연습 모드라 되돌리지 않았어요. 되돌리면 내용이 바뀌는 파일 ${changes.changed}개, 다시 생기는 파일 ${changes.back}개, 없어지는 파일 ${changes.removed}개예요.`);
    return { tag: target, ...changes, committed: false };
  }
  // 기록은 지우지 않는다. 파일을 그때와 같게 만든 뒤 새 저장(커밋)으로 남긴다.
  const read = gitOut(ctx, 'read-tree', '-u', '--reset', `refs/tags/${target}`);
  if (read.code !== 0) {
    gitOut(ctx, 'read-tree', '-u', '--reset', 'HEAD');
    lib.fail('파일을 그때로 되돌리지 못했어요. 폴더는 원래대로 두었어요.');
  }
  const commit = gitOut(ctx, 'commit', '-m', `되돌리기: ${target} 때로 돌아감`);
  if (commit.code !== 0) {
    gitOut(ctx, 'read-tree', '-u', '--reset', 'HEAD');
    lib.fail('되돌린 것을 저장하지 못해서 폴더를 원래대로 두었어요. 깃에 이름과 이메일이 적혀 있는지 Claude 에게 봐 달라고 해 주세요.');
  }
  say(`${target} 때로 되돌렸어요.`);
  say(`내용이 바뀐 파일 ${changes.changed}개, 다시 생긴 파일 ${changes.back}개, 없어진 파일 ${changes.removed}개예요.`);
  say('되돌리기 전의 코드도 기록에 남아 있어요. 깃허브에는 아직 올리지 않았어요.');
  say('데이터베이스는 그대로예요. 글, 상담, 사이트 정보는 이 되돌리기로 바뀌지 않아요.');
  if (lines.some((l) => /\tpackage(-lock)?\.json$/.test(l))) say('설치한 패키지 목록이 달라졌어요. Claude 에게 "npm install 다시 해 줘"라고 말해 주세요.');
  return { tag: target, ...changes, committed: true };
}

// ===== 들어오는 곳 =====

export async function main(lib, cmd, project, args) {
  if (cmd === 'check') return runCheck(lib, project, args);
  if (cmd === 'restore') return runRestore(lib, project, args);
  return lib.fail(`bh-check 는 check 와 restore 만 알아요. 받은 명령: ${cmd}`);
}

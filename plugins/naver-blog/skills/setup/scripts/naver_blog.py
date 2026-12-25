# -*- coding: utf-8 -*-
"""홈페이지(수파베이스) 블로그 글을 네이버 블로그에 올리는 프로그램. AI·API 를 쓰지 않고 정해진 순서대로만 움직인다.

하는 일: 수파베이스에서 공개된 글을 읽고 → 네이버용 모양으로 바꿔 → 네이버 전용 크롬의 글쓰기 화면에
        제목을 넣고 본문을 붙여 넣은 뒤(그림은 '사진' 버튼으로 올림) → 원문과 맞춰 보고 → 발행한다.
        DB 에는 네이버 글 주소와 올린 시각 두 칸만 쓴다.

  python naver_blog.py setup-check                 파이썬·플레이라이트·크롬·설정 파일 확인 (아무것도 바꾸지 않음)
  python naver_blog.py open                        네이버 전용 크롬을 띄운다 (로그인은 사람이 직접)
  python naver_blog.py check                       크롬 연결과 네이버 로그인 확인 (아무것도 바꾸지 않음)
  python naver_blog.py fetch-key <개인 키 파일> <개인 키 변수> <적을 파일> [프로젝트 이름]
                                                   개인 API 키로 프로젝트의 비밀 키를 받아 적을 파일에 SUPABASE_SECRET_KEY 로 적음 (값은 표시 안 함)
  python naver_blog.py schema                      수파베이스의 표와 칸 이름 보기 (설정을 맞출 때)
  python naver_blog.py sample                      설정한 표의 글 한 줄을 칸별로 보기 (설정을 맞출 때)
  python naver_blog.py list                        공개됐고 네이버에 아직 안 올린 글 보기
  python naver_blog.py post next --dry-run         올릴 차례인 첫 글을 붙여 넣고 점검까지만 (발행 안 함)
  python naver_blog.py post <글 번호> [--dry-run]  한 편 올리기 (--dry-run 이면 발행 안 함)
  python naver_blog.py drain                       올릴 차례인 글을 한 편씩 모두 올리고 끝냄 (--max=1 이면 한 편만, --quiet 면 올릴 글이 없을 때 기록하지 않음. 글쓰기 일꾼이 부름)
  python naver_blog.py status                      멈춤 까닭, 최근 실패, 최근 화면 사진, 기록 마지막 줄
  python naver_blog.py resume                      멈춤(로그인·보안 문자 등) 풀기

설정 파일·기록·화면 사진·크롬 프로필은 ~/.naver-blog/ 에 있다 (NAVER_BLOG_HOME 으로 바꿀 수 있음).
로그인 정보는 다루지 않는다. 로그인 화면·보안 문자가 보이면 멈추고 기록만 남긴다.
종료 코드: 0 끝남, 1 멈춤(까닭은 status), 2 명령이 틀림, 3 다른 올리기가 도는 중.
"""
import datetime as dt
import difflib
import html as htmllib
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request

# ───────────────────────── 자리 ─────────────────────────
HOME = os.path.expanduser("~")
DATA_DIR = os.environ.get("NAVER_BLOG_HOME") or os.path.join(HOME, ".naver-blog")
CONFIG_FILE = os.path.join(DATA_DIR, "config.json")
STATE_FILE = os.path.join(DATA_DIR, "state.json")
LOG_FILE = os.path.join(DATA_DIR, "naver-blog.log")
SHOT_DIR = os.path.join(DATA_DIR, "shots")
LOCK_FILE = os.path.join(DATA_DIR, "run.lock")
PROFILE_DIR = os.path.join(DATA_DIR, "chrome-profile")
IS_MAC = sys.platform == "darwin"

DEFAULTS = {
    "port": 9241,            # 네이버 전용 크롬의 원격 조종 포트. 다른 프로그램과 겹치면 설정 파일에서 바꾼다
    "schema": "public",
    "table": "posts",
    "body_format": "markdown",
    "image_width": 500,
    "tag_count": 15,         # 해시태그 전체 수 (꼭 넣는 것 포함)
    "tags": [],
    "consult_text": "",
    "consult_link": "",
    "place": "",
    "category_map": {},
    "storage_bucket": "",
    "drain_gap_sec": [60, 120],
    "fail_pause_hours": 3,
    "max_fails_per_post": 2,
}
COLUMN_KEYS = ("id", "title", "body", "thumbnail", "cover", "cover_alt", "category", "keywords", "faqs",
               "order", "naver_url", "naver_posted_at")
CATEGORY_SIMILAR = 0.6


class Stop(Exception):
    """발행하지 않고 멈춘다. needs_human=True 면 사람이 풀어 줄 때까지 쉰다(로그인·보안 문자)."""

    def __init__(self, message, needs_human=False):
        super().__init__(message)
        self.needs_human = needs_human


# ───────────────────────── 작은 도구 ─────────────────────────
def now():
    return dt.datetime.now(dt.timezone.utc)


def log(message):
    line = f"{dt.datetime.now().isoformat(timespec='seconds')} {message}"
    print(line, flush=True)
    os.makedirs(DATA_DIR, exist_ok=True)
    with open(LOG_FILE, "a", encoding="utf-8") as fh:
        fh.write(line + "\n")


def rest(low=2.0, high=5.0):
    """화면 조작 사이에 쉰다 (사이트 보호)."""
    time.sleep(random.uniform(low, high))


def load_state():
    try:
        with open(STATE_FILE, encoding="utf-8") as fh:
            state = json.load(fh)
    except FileNotFoundError:
        state = {}
    for key in ("posted", "failed", "paused"):
        state.setdefault(key, {})
    return state


def save_state(state):
    os.makedirs(DATA_DIR, exist_ok=True)
    tmp = STATE_FILE + ".tmp"
    with open(tmp, "w", encoding="utf-8") as fh:
        json.dump(state, fh, ensure_ascii=False, indent=1)
    os.replace(tmp, STATE_FILE)


def shot(page, name):
    os.makedirs(SHOT_DIR, exist_ok=True)
    safe = re.sub(r"[^0-9A-Za-z_-]+", "-", str(name))[:60]
    path = os.path.join(SHOT_DIR, f"{dt.datetime.now():%Y%m%d-%H%M%S}-{safe}.png")
    try:
        page.screenshot(path=path)
        return path
    except Exception:
        return None


# ───────────────────────── 설정 ─────────────────────────
def load_config():
    if not os.path.exists(CONFIG_FILE):
        raise Stop(f"설정 파일이 없습니다: {CONFIG_FILE} (/naver-blog:setup 으로 먼저 설정해 주세요)")
    with open(CONFIG_FILE, encoding="utf-8-sig") as fh:
        cfg = json.load(fh)
    for key, value in DEFAULTS.items():
        cfg.setdefault(key, value)
    cols = cfg.setdefault("columns", {})
    for key in COLUMN_KEYS:
        cols.setdefault(key, None)
    missing = [k for k in ("site_url", "blog_id", "env_file") if not cfg.get(k)]
    missing += [f"columns.{k}" for k in ("id", "title", "body", "thumbnail", "naver_url") if not cols.get(k)]
    if not cfg.get("published"):
        missing.append("published")
    if missing:
        raise Stop(f"설정 파일에 빠진 값이 있습니다: {', '.join(missing)}")
    return cfg


def read_env(path):
    out = {}
    with open(path, encoding="utf-8-sig") as fh:
        for line in fh:
            line = line.strip()
            if line.startswith("export "):
                line = line[7:].strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                out[key.strip()] = value.strip().strip('"').strip("'")
    return out


def env_files(cfg):
    """설정의 env_file 은 파일 하나나 여러 개(목록)다. 뒤의 파일이 앞의 값을 덮는다 (Next.js 처럼 .env 다음 .env.local)."""
    files = cfg.get("env_file") or []
    return [files] if isinstance(files, str) else list(files)


def read_envs(cfg):
    env = {}
    for path in env_files(cfg):
        if not os.path.exists(path):
            raise Stop(f".env 파일이 없습니다: {path}")
        env.update(read_env(path))
    return env


def supabase(cfg):
    """(주소, 키). 키 값은 교육생 홈페이지 폴더의 .env 에서 읽기만 하고 출력하지 않는다."""
    env = read_envs(cfg)
    names = cfg.get("env") or {}
    url_name, key_name = names.get("url"), names.get("key")
    if not url_name or not env.get(url_name):
        raise Stop(f".env 에 수파베이스 주소({url_name or '이름 미정'})가 없습니다")
    if not key_name or not env.get(key_name):
        raise Stop(f".env 에 수파베이스 비밀 키({key_name or '이름 미정'})가 없습니다")
    return env[url_name].rstrip("/"), env[key_name]


MANAGEMENT_API = os.environ.get("NAVER_BLOG_SUPABASE_API") or "https://api.supabase.com"


def project_ref(project_url):
    """https://<ref>.supabase.co 에서 <ref> 를 꺼낸다. 다른 모양이면 빈 글자."""
    host = urllib.parse.urlparse(project_url).hostname or ""
    m = re.match(r"^([a-z0-9]{10,40})\.supabase\.(co|in)$", host)
    return m.group(1) if m else ""


def management_get(token, path):
    req = urllib.request.Request(MANAGEMENT_API.rstrip("/") + path,
                                 headers={"Authorization": "Bearer " + token, "Accept": "application/json", "User-Agent": "naver-blog-skill"})
    return http_json(req)


def cmd_fetch_key(token_file, token_var, target, project_name="homepage"):
    """개인 API 키(Access Token)로 수파베이스 관리 API 에서 프로젝트의 비밀 키를 받아 target 파일 끝에
    SUPABASE_SECRET_KEY=… 한 줄로 적는다. 키 값은 화면에 내지 않는다. 이미 그 이름이 있으면 건드리지 않는다."""
    if not os.path.exists(token_file):
        raise Stop(f"개인 키가 든 파일이 없습니다: {token_file}")
    token = read_env(token_file).get(token_var)
    if not token:
        raise Stop(f"{token_file} 에 {token_var} 가 없습니다")
    if os.path.exists(target) and "SUPABASE_SECRET_KEY" in read_env(target):
        print(f"{target} 에 SUPABASE_SECRET_KEY 가 이미 있습니다. 그대로 둡니다")
        return 0
    cfg = partial_config()
    url = read_envs(cfg).get((cfg.get("env") or {}).get("url") or "", "")
    ref = project_ref(url)
    if not ref:                                   # 주소에서 못 꺼내면 프로젝트 목록에서 이름으로 찾는다
        projects = [p for p in management_get(token, "/v1/projects") if p.get("name") == project_name]
        if len(projects) != 1:
            raise Stop(f"수파베이스 프로젝트 '{project_name}' 이(가) 정확히 하나가 아닙니다 ({len(projects)}개)")
        ref = projects[0].get("id") or projects[0].get("ref")
    keys = management_get(token, f"/v1/projects/{ref}/api-keys?reveal=true")
    secret = [k for k in keys if k.get("type") == "secret" and str(k.get("api_key") or "").startswith("sb_secret_")]
    legacy = [k for k in keys if k.get("name") == "service_role" and k.get("api_key")]
    chosen = (secret or legacy or [None])[0]
    if not chosen or "·" in chosen["api_key"] or "*" in chosen["api_key"]:
        raise Stop("관리 API 에서 비밀 키를 받지 못했습니다 (개인 키의 권한이나 프로젝트를 확인해 주세요)")
    tail = ""
    if os.path.exists(target):
        with open(target, "rb") as fh:
            data = fh.read()
        tail = "" if not data or data.endswith(b"\n") else "\n"
    with open(target, "a", encoding="utf-8") as fh:
        fh.write(f"{tail}SUPABASE_SECRET_KEY={chosen['api_key']}\n")
    kind = "새 비밀 키(sb_secret_)" if secret else "예전 service_role 키"
    print(f"{target} 에 SUPABASE_SECRET_KEY 를 적었습니다 ({kind}, 프로젝트 {ref}). 값은 표시하지 않습니다")
    return 0


def headers(cfg, key, write=False):
    h = {"apikey": key, "Accept": "application/json", "Accept-Profile": cfg["schema"]}
    if not key.startswith("sb_"):            # 예전 JWT 키는 Authorization 에도 넣는다. 새 sb_secret_ 키는 apikey 만으로 된다
        h["Authorization"] = "Bearer " + key
    if write:
        h.update({"Content-Profile": cfg["schema"], "Content-Type": "application/json", "Prefer": "return=representation"})
    return h


def http_json(req):
    try:
        with urllib.request.urlopen(req, timeout=30) as res:
            return json.load(res)
    except urllib.error.HTTPError as error:
        body = error.read().decode("utf-8", "replace")[:300]
        raise Stop(f"수파베이스가 {error.code} 로 답했습니다: {body}")


# ───────────────────────── DB ─────────────────────────
def published_filters(cfg):
    stamp = now().isoformat(timespec="seconds").replace("+00:00", "Z")
    return {col: str(cond).replace("{now}", stamp) for col, cond in cfg["published"].items()}


def db_get(cfg, params):
    url, key = supabase(cfg)
    query = urllib.parse.urlencode(params, safe="*.,():{}\"")
    req = urllib.request.Request(f"{url}/rest/v1/{cfg['table']}?{query}", headers=headers(cfg, key))
    return http_json(req)


def select_columns(cfg):
    cols = cfg["columns"]
    names = [cols[k] for k in COLUMN_KEYS if cols.get(k)]
    names += list(cfg["published"].keys())
    return ",".join(dict.fromkeys(names))


def normalize(cfg, row):
    """DB 한 줄을 프로그램이 쓰는 모양으로 바꾼다."""
    cols = cfg["columns"]
    get = lambda k: row.get(cols[k]) if cols.get(k) else None
    keywords = get("keywords") or []
    if isinstance(keywords, str):
        keywords = [w for w in re.split(r"[,\n#]+", keywords) if w.strip()]
    faqs = get("faqs") or []
    if isinstance(faqs, str):
        try:
            faqs = json.loads(faqs)
        except ValueError:
            faqs = []
    faqs = [{"q": f.get("q") or f.get("question") or "", "a": f.get("a") or f.get("answer") or ""}
            for f in faqs if isinstance(f, dict)]
    body = get("body") or ""
    if cfg["body_format"] == "markdown":
        body = md_to_html(body)
    return {"id": get("id"), "title": " ".join(str(get("title") or "").split()), "content": body,
            "thumbnail": get("thumbnail") or "", "hero": get("cover") or "", "hero_alt": get("cover_alt") or "",
            "category_name": str(get("category") or "").strip(), "keywords": keywords, "faqs": faqs,
            "naver_url": get("naver_url") or "", "row": row}


def is_published(cfg, post_id):
    """설정의 공개 조건(지금 시각 기준)에 맞는지 DB 에 다시 물어본다."""
    params = {cfg["columns"]["id"]: f"eq.{post_id}", "select": cfg["columns"]["id"]}
    params.update(published_filters(cfg))
    return len(db_get(cfg, params)) == 1


def get_post(cfg, post_id):
    rows = db_get(cfg, {cfg["columns"]["id"]: f"eq.{post_id}", "select": select_columns(cfg)})
    if len(rows) != 1:
        raise Stop(f"{post_id}번 글이 정확히 하나가 아닙니다 ({len(rows)}개)")
    return normalize(cfg, rows[0])


def waiting_posts(cfg):
    """홈페이지에 공개됐고 네이버 주소 칸이 비어 있는 글 (공개 조건은 설정 파일의 published)."""
    cols = cfg["columns"]
    params = {cols["naver_url"]: "is.null", "select": ",".join(dict.fromkeys([cols["id"], cols["title"], cols["thumbnail"]])),
              "order": f"{cols['order'] or cols['id']}.asc", "limit": "500"}
    params.update(published_filters(cfg))
    return db_get(cfg, params)


def mark_posted(cfg, post_id, naver_url):
    """네이버에 올린 것을 그 글에 적는다. 쓰는 칸은 네이버 주소와 올린 시각 두 칸뿐이고, 주소 칸이 빈 글에만 쓴다."""
    url, key = supabase(cfg)
    cols = cfg["columns"]
    query = urllib.parse.urlencode({cols["id"]: f"eq.{post_id}", cols["naver_url"]: "is.null"}, safe="*.,():")
    body = {cols["naver_url"]: naver_url}
    if cols.get("naver_posted_at"):
        body[cols["naver_posted_at"]] = now().isoformat(timespec="seconds")
    req = urllib.request.Request(f"{url}/rest/v1/{cfg['table']}?{query}", data=json.dumps(body).encode(), method="PATCH",
                                 headers=headers(cfg, key, write=True))
    rows = http_json(req)
    if len(rows) != 1 or rows[0].get(cols["naver_url"]) != naver_url:
        raise Stop(f"DB 에 네이버 주소가 적히지 않았습니다 (바뀐 줄 {len(rows)}개)")


def storage_url(cfg, value):
    """썸네일·표지 칸의 값을 내려받을 주소로 바꾼다. 주소면 그대로, 저장소 안 경로면 저장소 주소를 붙인다."""
    value = str(value or "").strip()
    if not value or re.match(r"^https?://", value, re.I):
        return value, False
    url, _ = supabase(cfg)
    bucket = cfg.get("storage_bucket") or ""
    path = value.lstrip("/")
    if bucket and not path.startswith(bucket + "/"):
        path = f"{bucket}/{path}"
    return f"{url}/storage/v1/object/{path}", True


# ───────────────────────── 마크다운 → HTML ─────────────────────────
def inline_md(text):
    out = htmllib.escape(text, quote=True)
    out = re.sub(r"!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)", r'<img src="\2" alt="\1">', out)
    out = re.sub(r"\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*&quot;)?\)", r'<a href="\2">\1</a>', out)
    out = re.sub(r"\*\*(.+?)\*\*|__(.+?)__", lambda m: f"<strong>{m.group(1) or m.group(2)}</strong>", out)
    out = re.sub(r"(?<![*\w])\*(?!\s)(.+?)(?<!\s)\*(?!\*)", r"<em>\1</em>", out)
    out = re.sub(r"`([^`]+)`", r"<code>\1</code>", out)
    return out


def md_to_html(md):
    """홈페이지 본문(마크다운)을 HTML 로 바꾼다. 소제목·문단·목록·인용·표·구분선·그림·굵게·링크만 다룬다.
    본문이 이미 HTML 이면(태그로 시작하면) 그대로 둔다."""
    text = str(md or "").replace("\r\n", "\n").replace("\r", "\n")
    if re.match(r"^\s*<(p|h[1-6]|div|ul|ol|table|figure|img|blockquote|section|article)\b", text, re.I):
        return text
    lines, out, i = text.split("\n"), [], 0
    is_table_sep = lambda s: re.match(r"^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$", s)
    cells = lambda s: [c.strip() for c in s.strip().strip("|").split("|")]
    while i < len(lines):
        line = lines[i]
        s = line.strip()
        if not s:
            i += 1
            continue
        if s.startswith("```"):
            i += 1
            code = []
            while i < len(lines) and not lines[i].strip().startswith("```"):
                code.append(lines[i])
                i += 1
            i += 1
            out.extend(f"<p>{htmllib.escape(c)}</p>" for c in code if c.strip())
            continue
        m = re.match(r"^(#{1,6})\s+(.*?)\s*#*$", s)
        if m:
            level = max(2, min(len(m.group(1)), 4))
            out.append(f"<h{level}>{inline_md(m.group(2))}</h{level}>")
            i += 1
            continue
        if re.match(r"^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$", s):
            out.append("<hr>")
            i += 1
            continue
        if s.startswith("|") and i + 1 < len(lines) and is_table_sep(lines[i + 1]):
            head = cells(s)
            i += 2
            body = []
            while i < len(lines) and lines[i].strip().startswith("|"):
                body.append(cells(lines[i]))
                i += 1
            rows = "<tr>" + "".join(f"<th>{inline_md(c)}</th>" for c in head) + "</tr>"
            rows += "".join("<tr>" + "".join(f"<td>{inline_md(c)}</td>" for c in r) + "</tr>" for r in body)
            out.append(f"<table>{rows}</table>")
            continue
        if s.startswith(">"):
            quote = []
            while i < len(lines) and lines[i].strip().startswith(">"):
                quote.append(lines[i].strip()[1:].strip())
                i += 1
            out.append("<blockquote>" + "".join(f"<p>{inline_md(q)}</p>" for q in quote if q) + "</blockquote>")
            continue
        if re.match(r"^([-*+]|\d+[.)])\s+", s):
            ordered = bool(re.match(r"^\d+[.)]", s))
            tag = "ol" if ordered else "ul"
            items = []
            while i < len(lines) and re.match(r"^\s*([-*+]|\d+[.)])\s+", lines[i]):
                items.append(re.sub(r"^\s*([-*+]|\d+[.)])\s+", "", lines[i]).strip())
                i += 1
            out.append(f"<{tag}>" + "".join(f"<li>{inline_md(t)}</li>" for t in items) + f"</{tag}>")
            continue
        para = []
        while i < len(lines) and lines[i].strip() and not re.match(r"^(#{1,6}\s|>|```|\||([-*+]|\d+[.)])\s)", lines[i].strip()) \
                and not re.match(r"^(\*\s*){3,}$|^(-\s*){3,}$|^(_\s*){3,}$", lines[i].strip()):
            para.append(lines[i].strip())
            i += 1
        if not para:                     # 어느 규칙에도 맞지 않는 한 줄
            para, i = [s], i + 1
        out.append("<p>" + "<br>".join(inline_md(p) for p in para) + "</p>")
    return "".join(out)


# ───────────────────────── 네이버용 모양 (브라우저 안에서 돈다) ─────────────────────────
# 썸네일 → 본문(표지 그림은 두 번째 소제목 위) → 자주 받는 질문 → 상담 안내 → 해시태그 → 장소.
# 본문 19px 왼쪽 정렬 줄간격 210%, 소제목(h2)은 24px 굵게로 인용에 담아 붙인 뒤 화면에서 '인용구 2'(버티컬 라인)로 바꾼다.
BUILD_JS = r"""([post, siteUrl]) => {
  const BASE = "text-align:left;", LH = "line-height:2.1;", BODY = BASE + "font-size:19px;" + LH;
  const STYLE = { p: BODY, li: BODY, ul: BASE, ol: BASE,
    blockquote: BODY,
    h2: BASE + "font-size:24px;font-weight:bold;" + LH, h3: BASE + "font-size:19px;font-weight:bold;" + LH, h4: BASE + "font-size:19px;font-weight:bold;" + LH,
    table: "border-collapse:collapse;width:100%;", th: BASE + "font-size:16px;border:1px solid #dddddd;padding:8px;background:#f5f5f5;font-weight:bold;" + LH,
    td: BASE + "font-size:16px;border:1px solid #dddddd;padding:8px;" + LH, img: "max-width:100%;", hr: "border:none;border-top:1px solid #dddddd;" };
  const esc = t => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const paras = t => t.split(/\n+/).map(l => l.trim()).filter(Boolean).map(l => `<p>${esc(l)}</p>`).join("");
  const abs = href => { if (!siteUrl || /^(https?:|mailto:|tel:|#)/i.test(href)) return href; try { return new URL(href, siteUrl.endsWith("/") ? siteUrl : siteUrl + "/").toString(); } catch { return href; } };
  const demoteH1 = html => html.replace(/<(\/?)h1(\s[^>]*)?>/gi, "<$1h2$2>");
  const fillAlt = (html, fb) => { let n = 0; return html.replace(/<img\b([^>]*?)\s*\/?>/gi, (tag, attrs) => { n++; const alt = n === 1 ? fb : `${fb} (${n})`;
    if (/\salt\s*=\s*"[^"]+"/i.test(attrs) || /\salt\s*=\s*'[^']+'/i.test(attrs)) return tag;
    const rest = attrs.replace(/\salt\s*=\s*(""|'')/i, ""); return `<img${rest} alt="${alt.replace(/"/g, "&quot;")}"${tag.endsWith("/>") ? " />" : ">"}`; }); };
  const parts = [];
  parts.push(fillAlt(demoteH1(post.content || ""), post.title));
  const faqs = (Array.isArray(post.faqs) ? post.faqs : []).filter(f => f && f.q);
  if (faqs.length) parts.push(`<hr><h2>자주 받는 질문</h2>${faqs.map(f => `<h3>Q. ${esc(f.q)}</h3>${paras(f.a || "")}`).join("<p data-blank></p>")}`);
  if (post.consult) parts.push(`<p data-blank></p><p data-blank></p><p>${post.consultLink ? `<a href="${esc(post.consultLink)}">${esc(post.consult)}</a>` : esc(post.consult)}</p>`);
  const doc = new DOMParser().parseFromString(`<div>${parts.join("")}</div>`, "text/html");
  const root = doc.body.firstElementChild;
  const hero = post.hero;
  if (hero) {
    const heads = Array.from(root.querySelectorAll("h2")).slice(0, faqs.length ? -1 : undefined);
    const holder = doc.createElement("p"); const img = doc.createElement("img");
    img.setAttribute("src", hero); img.setAttribute("alt", post.hero_alt || post.title); holder.appendChild(img);
    const spot = heads[1] || heads[0];
    if (spot) spot.parentNode.insertBefore(holder, spot); else root.insertBefore(holder, root.firstChild);
  }
  for (const h of Array.from(root.querySelectorAll("h2"))) {
    let spot = h; const prev = h.previousElementSibling;
    if (prev && (prev.tagName === "HR" || (prev.tagName === "P" && prev.querySelector("img") && !prev.textContent.trim()))) spot = prev;
    const lines = spot !== h && spot.tagName === "P" ? 3 : 2;
    for (let i = 0; i < lines; i++) { const blank = doc.createElement("p"); blank.setAttribute("data-blank", ""); spot.parentNode.insertBefore(blank, spot); }
  }
  for (const blank of Array.from(root.querySelectorAll("p[data-blank]"))) { blank.removeAttribute("data-blank"); blank.appendChild(doc.createElement("br")); }
  for (const el of Array.from(root.querySelectorAll("*"))) {
    el.removeAttribute("class"); el.removeAttribute("id");
    const st = STYLE[el.tagName.toLowerCase()]; if (st) el.setAttribute("style", st);
    if (el.tagName === "A") { const h = el.getAttribute("href"); if (h) el.setAttribute("href", abs(h)); el.removeAttribute("target"); }
    if (el.tagName === "IMG") { const s = el.getAttribute("src"); if (s) el.setAttribute("src", abs(s)); }
  }
  for (const h of Array.from(root.querySelectorAll("h2"))) {
    const bq = doc.createElement("blockquote"); const p = doc.createElement("p");
    p.setAttribute("style", STYLE.h2); p.textContent = h.textContent.trim(); bq.appendChild(p); bq.setAttribute("data-head", ""); h.replaceWith(bq);
  }
  const heads = Array.from(root.querySelectorAll("blockquote")).map(b => { const is = b.hasAttribute("data-head"); b.removeAttribute("data-head"); return is; });
  const count = sel => root.querySelectorAll(sel).length;
  const ps = [...root.querySelectorAll("p")].map(p => p.textContent.trim()).filter(Boolean);
  const clean = t => t.replace(/\s+/g, "").length;
  const steps = []; let buf = "", before = 0; const imageAt = [];
  const flush = () => { if (buf) { steps.push({ html: buf }); buf = ""; } };
  for (const child of Array.from(root.children)) {
    const imgs = child.tagName === "IMG" ? [child] : Array.from(child.querySelectorAll("img"));
    for (const img of imgs) { flush(); steps.push({ img: img.getAttribute("src") }); imageAt.push(before); if (img !== child) img.remove(); }
    if (child.tagName !== "IMG" && (!imgs.length || child.textContent.trim())) { buf += child.outerHTML; before += clean(child.textContent); }
  }
  flush();
  return { steps, want: { heads, imageAt, chars: root.textContent.replace(/\s+/g, "").length, quote: count("blockquote"), image: imageAt.length, table: count("table"), line: count("hr"), firstP: ps[0] || "", lastP: ps[ps.length - 1] || "" } };
}"""

READ_JS = r"""() => {
  const vis = el => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const comps = [...document.querySelectorAll('.se-component')].filter(c => !c.classList.contains('se-documentTitle'));
  const paras = c => c.classList.contains('se-placesMap') ? [] : [...c.querySelectorAll('.se-text-paragraph')];
  const images = comps.filter(c => c.classList.contains('se-image'));
  const text = c => { const k = c.cloneNode(true); k.querySelectorAll('.se-placeholder, .__se-toolbar-slot, button').forEach(x => x.remove()); return k.textContent; };
  const ps = comps.flatMap(paras).filter(p => !p.closest('.se-cite, .se-caption'));
  const lines = ps.map(p => text(p).trim()).filter(Boolean);
  const count = cls => comps.filter(c => c.classList.contains(cls)).length;
  return {
    title: text(document.querySelector('.se-documentTitle .se-text-paragraph')).trim(),
    chars: comps.flatMap(paras).map(text).join('').replace(/\s+/g, '').length,
    quote: count('se-quotation'), image: count('se-image'), table: count('se-table'), line: count('se-horizontalLine'),
    firstP: lines[0] || '', lastP: lines[lines.length - 1] || '',
    quoteNotLine: comps.filter(c => c.classList.contains('se-quotation') && !c.classList.contains('se-l-quotation_line')).length,
    outsideImages: [...document.querySelectorAll('.se-component.se-image img')].filter(i => { const u = i.currentSrc || i.src; if (u.startsWith('data:')) return false; try { return !new URL(u).host.endsWith('pstatic.net'); } catch { return true; } }).length,
    pendingImages: [...document.querySelectorAll('.se-component.se-image img')].filter(i => (i.currentSrc || i.src).startsWith('data:')).length,
    imageAt: comps.map((c, i) => c.classList.contains('se-image') ? comps.slice(0, i).flatMap(paras).map(text).join('').replace(/\s+/g, '').length : null).filter(v => v !== null),
    brokenImages: [...document.querySelectorAll('.se-component.se-image img')].filter(i => !(i.complete && i.naturalWidth > 0)).length,
    notLeft: ps.filter(p => text(p).trim() && !p.classList.contains('se-text-paragraph-align-left')).length,
    lineHeightOff: ps.filter(p => text(p).trim() && p.style.lineHeight !== '2.1').length,
    gaps: (() => { const rows = [];
      for (const c of comps) { if (c.classList.contains('se-text')) { for (const p of c.querySelectorAll('.se-text-paragraph')) rows.push(text(p).replace(/​/g, '').trim() ? 'text' : 'blank'); }
        else rows.push(c.classList.contains('se-quotation') ? 'quote' : c.classList.contains('se-placesMap') ? 'place' : c.classList.contains('se-image') ? 'image' : c.classList.contains('se-horizontalLine') ? 'line' : 'other'); }
      const above = (i, skip) => { let j = i - 1; if (skip && (rows[j] === 'image' || rows[j] === 'line')) j--; let n = 0; while (j >= 0 && rows[j] === 'blank') { n++; j--; } return n; };
      const pick = kind => rows.map((r, i) => r === kind ? above(i, kind === 'quote') : null).filter(v => v !== null);
      return { quote: pick('quote'), place: pick('place') }; })(),
    imageWidths: images.map(c => Number((c.querySelector('img.se-image-resource') || c.querySelector('img')).getAttribute('width'))),
    places: comps.filter(c => c.classList.contains('se-placesMap')).map(c => (c.innerText || '').trim().split('\n')[0].trim()),
    repImages: images.map((c, i) => c.querySelector('.se-set-rep-image-button.se-is-selected') ? i : null).filter(v => v !== null),
    popups: [...document.querySelectorAll('.se-popup')].filter(vis).map(x => x.innerText.replace(/\s+/g, ' ').slice(0, 100)),
    captcha: [...document.querySelectorAll('iframe[id*=captcha]')].some(vis),
  };
}"""

CLIP_JS = """async (html) => { try { await navigator.clipboard.write([new ClipboardItem({
  'text/html': new Blob([html], {type: 'text/html'}), 'text/plain': new Blob([' '], {type: 'text/plain'})})]); return 'ok'; } catch (e) { return String(e); } }"""

PASTE_KEY = "Meta+V" if IS_MAC else "Control+V"
SELECT_ALL_KEY = "Meta+a" if IS_MAC else "Control+a"


# ───────────────────────── 크롬·화면 ─────────────────────────
def playwright():
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise Stop("플레이라이트가 설치돼 있지 않습니다 (python -m pip install --user playwright)")
    return sync_playwright()


def find_chrome():
    candidates = []
    if IS_MAC:
        candidates.append("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome")
    elif os.name == "nt":
        for base in (os.environ.get("PROGRAMFILES"), os.environ.get("PROGRAMFILES(X86)"), os.environ.get("LOCALAPPDATA")):
            if base:
                candidates.append(os.path.join(base, "Google", "Chrome", "Application", "chrome.exe"))
    else:
        candidates += [shutil.which("google-chrome") or "", shutil.which("chromium") or ""]
    return next((c for c in candidates if c and os.path.exists(c)), None)


def chrome_alive(port):
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=3).read()
        return True
    except Exception:
        return False


def launch_chrome(cfg):
    chrome = find_chrome()
    if not chrome:
        raise Stop("크롬을 찾지 못했습니다. 구글 크롬을 설치해 주세요", needs_human=True)
    os.makedirs(PROFILE_DIR, exist_ok=True)
    subprocess.Popen([chrome, f"--remote-debugging-port={cfg['port']}", f"--user-data-dir={PROFILE_DIR}",
                      "--no-first-run", "--no-default-browser-check", "--disable-features=LocalNetworkAccessChecks",
                      "--new-window", "https://section.blog.naver.com/"])
    for _ in range(20):
        time.sleep(1.5)
        if chrome_alive(cfg["port"]):
            time.sleep(4)
            return
    raise Stop(f"네이버 전용 크롬을 띄우지 못했습니다 (포트 {cfg['port']})", needs_human=True)


def ensure_chrome(cfg):
    if chrome_alive(cfg["port"]):
        return
    launch_chrome(cfg)
    log(f"네이버 전용 크롬을 띄웠습니다 (포트 {cfg['port']})")


def close_chrome(cfg):
    """전용 크롬을 닫는다(메모리를 많이 쓰기 때문). 크롬에게 '닫아라'를 보내 로그인 정보가 저장된 채로 닫히게 한다."""
    if not chrome_alive(cfg["port"]):
        return
    try:
        with playwright() as pw:
            browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{cfg['port']}")
            browser.new_browser_cdp_session().send("Browser.close")
    except Exception:
        pass
    for _ in range(10):
        time.sleep(1)
        if not chrome_alive(cfg["port"]):
            log("네이버 전용 크롬을 닫았습니다")
            return


def here(page):
    try:
        return page.evaluate("location.href")
    except Exception:
        return page.url


def open_write(ctx, cfg):
    """새 글쓰기 화면을 열고 가리는 창을 닫는다. (page, frame) 을 돌려준다."""
    blog = f"https://blog.naver.com/{cfg['blog_id']}"
    page = next((p for p in ctx.pages if here(p).startswith(blog)), None) or ctx.new_page()
    page.bring_to_front()
    page.goto(f"{blog}?Redirect=Write", wait_until="domcontentloaded")
    frame = None
    for _ in range(20):
        time.sleep(2)
        if "nid.naver.com" in here(page):
            raise Stop("네이버 로그인이 풀려 있습니다. 네이버 전용 크롬에서 직접 로그인해 주세요.", needs_human=True)
        frame = page.frame(name="mainFrame")
        if frame and frame.locator(".se-documentTitle").count() == 1:
            break
    else:
        raise Stop("글쓰기 화면이 뜨지 않았습니다. 블로그 아이디가 맞는지 확인해 주세요")
    rest(3, 4)
    popup = frame.locator(".se-popup-alert-confirm")
    if popup.count() == 1 and popup.is_visible() and "작성 중인 글이 있습니다" in popup.inner_text():
        popup.locator("button.se-popup-button-cancel").click()   # 이어 쓰지 않고 새 글로
        rest()
    helper = frame.locator("button.se-help-panel-close-button")
    if helper.count() == 1 and helper.is_visible():
        helper.click()
        rest()
    seen = frame.evaluate(READ_JS)
    if seen["captcha"]:
        raise Stop("보안 문자(자동 입력 방지) 화면이 보입니다", needs_human=True)
    if seen["popups"] or frame.locator(".se-component").count() != 2 or seen["title"]:
        raise Stop(f"빈 글쓰기 화면이 아닙니다 (창: {seen['popups']}, 덩어리 {frame.locator('.se-component').count()}개, 제목 {seen['title']!r})")
    return page, frame


IMAGE_TYPES = {"image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp", "image/bmp": ".bmp"}


def download_image(cfg, src, folder, label):
    """그림을 임시 폴더에 내려받는다 (네이버에 파일로 올리려고). 네이버는 파일 이름을 그림 설명으로 쓰므로 글 제목으로 이름을 짓는다."""
    url, private = storage_url(cfg, src)
    head = {"User-Agent": "Mozilla/5.0"}
    if not private and url.startswith(supabase(cfg)[0] + "/storage/v1/"):   # 표지처럼 이미 주소로 바뀐 저장소 그림도 키를 붙여 받는다
        private = True
    if private:
        _, key = supabase(cfg)
        head["apikey"] = key
        if not key.startswith("sb_"):
            head["Authorization"] = "Bearer " + key
    try:
        with urllib.request.urlopen(urllib.request.Request(url, headers=head), timeout=60) as res:
            kind = (res.headers.get("Content-Type") or "").split(";")[0].strip().lower()
            data = res.read()
    except Exception as error:
        raise Stop(f"그림을 내려받지 못했습니다: {url[:120]} ({type(error).__name__})")
    if kind not in IMAGE_TYPES or not data:
        raise Stop(f"네이버가 받지 않는 그림 형식입니다: {kind or '알 수 없음'} ({url[:120]})")
    name = "".join(ch if ch.isalnum() else "-" for ch in label).strip("-")[:50] or "image"
    path = os.path.join(folder, f"{name}{IMAGE_TYPES[kind]}")
    with open(path, "wb") as fh:
        fh.write(data)
    return path


def settle(frame):
    last = None
    for _ in range(20):
        time.sleep(3)
        seen = frame.evaluate(READ_JS)
        if seen == last:
            return seen
        last = seen
    raise Stop("붙여 넣은 내용이 자리를 잡지 않았습니다")


def to_end(frame, page):
    """글의 맨 끝 문단에 커서를 둔다. 마지막 줄의 왼쪽을 누르고 End 로 그 줄 끝에 선다."""
    last = frame.locator(".se-component").last
    if "se-text" not in (last.get_attribute("class") or "").split():
        raise Stop("글의 마지막이 글 문단이 아니라 이어 붙일 자리가 없습니다")
    paragraph = last.locator(".se-text-paragraph").last
    paragraph.scroll_into_view_if_needed()
    box = paragraph.bounding_box()
    paragraph.click(position={"x": 4, "y": max(box["height"] - 4, 1)})
    page.keyboard.press("End")
    rest(1.5, 2.5)


def blank_lines(frame, page, count):
    to_end(frame, page)
    for _ in range(count):
        page.keyboard.press("Enter")
        rest(1, 2)


def paste_html(page, frame, html):
    result = frame.evaluate(CLIP_JS, html)
    if result != "ok":
        raise Stop(f"클립보드에 넣지 못했습니다: {result}")
    page.keyboard.press(PASTE_KEY)
    settle(frame)


def show_images(frame):
    images = frame.locator(".se-component.se-image img")
    for i in range(images.count()):
        images.nth(i).scroll_into_view_if_needed()
        time.sleep(1.5)


def upload_image(page, frame, path):
    """'사진' 버튼으로 그림 파일을 올린다. 붙여 넣은 그림은 네이버 목록의 대표 그림이 되지 않기 때문이다."""
    images = frame.locator(".se-component.se-image")
    before = images.count()
    button = frame.locator("button[class*='se-image-toolbar-button']")
    if button.count() != 1:
        raise Stop("'사진' 버튼이 정확히 하나가 아닙니다")
    with page.expect_file_chooser(timeout=20000) as chooser:
        button.click()
    chooser.value.set_files(path)
    for _ in range(40):
        time.sleep(2)
        if images.count() == before + 1:
            show_images(frame)
            seen = frame.evaluate(READ_JS)
            if not seen["pendingImages"] and not seen["outsideImages"] and not seen["brokenImages"]:
                settle(frame)
                return
    raise Stop("그림이 네이버에 올라가지 않았습니다")


def hashtags(post, cfg):
    """꼭 넣는 해시태그 + 글의 핵심 검색어 + 분류. 모두 합쳐 tag_count 개까지."""
    tags = []
    for word in list(cfg["tags"]) + list(post["keywords"]) + [post["category_name"]]:
        word = "".join(ch for ch in str(word) if ch.isalnum())
        if word and word not in tags and len(tags) < max(int(cfg["tag_count"]), len(cfg["tags"])):
            tags.append(word)
    return tags


def resize_images(frame, width):
    """글의 모든 그림 폭을 맞춘다 ('크기' → 너비 → '모든사진 적용' → 확인)."""
    images = frame.locator(".se-component.se-image img.se-image-resource")
    first = images.first
    first.scroll_into_view_if_needed()
    first.click()
    rest()
    button = frame.locator("button[data-name='image-resizing']")
    if button.count() != 1:
        raise Stop("그림의 '크기' 버튼이 정확히 하나가 아닙니다")
    button.click()
    rest(1.5, 2.5)
    every = frame.locator("#resizing-apply-all")
    if not every.is_checked():
        frame.locator("label[for='resizing-apply-all']").click()   # 숫자를 넣기 전에 체크한다. 뒤에 체크하면 숫자가 지워진다
        rest(1, 2)
    box = frame.locator("#resizing-input-width")
    box.fill(str(width))
    box.press("Tab")
    rest(1, 2)
    if not every.is_checked() or box.input_value() != str(width):
        raise Stop("그림 크기 창에 값이 들어가지 않았습니다")
    frame.locator("button.se-custom-layer-resizing-apply-button").click()
    rest(3, 4)
    seen = [images.nth(i).get_attribute("width") for i in range(images.count())]
    if any(value != str(width) for value in seen):
        raise Stop(f"그림 폭이 {width} 로 바뀌지 않았습니다: {seen}")


def add_place(page, frame, name):
    """'장소' 버튼으로 장소를 검색해 글 끝에 넣는다. 이름이 꼭 같은 결과가 정확히 하나일 때만 넣는다."""
    places = frame.locator(".se-component.se-placesMap")
    before = places.count()
    blank_lines(frame, page, 3)
    frame.locator("button[data-name='map']").click()
    popup = frame.locator(".se-popup-placesMap")
    rest(3, 4)
    popup.locator("input.react-autosuggest__input").fill(name)
    rest(1.5, 2.5)
    popup.locator("button.se-place-search-button").click()
    rest(3, 5)
    items = popup.locator("li.se-place-map-search-result-item")
    same = [i for i in range(items.count()) if items.nth(i).inner_text().strip().split("\n")[0].strip() == name]
    if len(same) != 1:
        popup.locator("button.se-popup-close-button").click()
        raise Stop(f"장소 '{name}' 이(가) 검색 결과에 정확히 하나가 아닙니다 ({len(same)}개). 설정의 장소 이름을 네이버 지도 이름과 똑같이 맞춰 주세요")
    item = items.nth(same[0])
    item.hover()
    rest(1, 2)
    item.locator("button.se-place-add-button").click()
    rest(1.5, 2.5)
    popup.locator("button.se-popup-button-confirm").click()
    for _ in range(15):
        time.sleep(2)
        if popup.count() == 0 and places.count() == before + 1:
            return
    raise Stop("장소가 글에 들어가지 않았습니다")


def left_align_body(page, frame):
    """본문 문단을 왼쪽 정렬로 맞춘다 (블로그 기본 정렬이 '양끝'이면 붙여 넣은 문단이 양끝 정렬이 된다)."""
    body = frame.locator(".se-component.se-text .se-text-paragraph")
    left = frame.locator(".se-component.se-text .se-text-paragraph-align-left")
    if body.count() == 0 or left.count() == body.count():
        return
    body.first.scroll_into_view_if_needed()
    body.first.click()
    rest()
    page.keyboard.press(SELECT_ALL_KEY)
    rest()
    drop = frame.locator(".se-property-toolbar button[data-name^='align-drop-down']")
    if drop.count() != 1:
        raise Stop("정렬 버튼이 정확히 하나가 아닙니다")
    drop.click()
    rest()
    option = frame.locator("button.se-toolbar-option-align-left-button")
    if option.count() != 1:
        raise Stop("'왼쪽 정렬' 버튼이 정확히 하나가 아닙니다")
    option.click()
    rest()
    body.last.click()
    rest()


def fill(ctx, page, frame, post, cfg):
    """제목 → 썸네일 → 글(붙여 넣기)과 그림(파일 올리기) → 해시태그 → 장소 순서로 넣고 소제목을 버티컬 라인으로 바꾼다.
    원문 기대값을 돌려준다."""
    if not post["thumbnail"]:
        raise Stop(f"{post['id']}번 글에 네이버 썸네일이 없습니다")
    tags = hashtags(post, cfg)
    title_box = frame.locator(".se-documentTitle .se-text-paragraph")
    body_box = frame.locator(".se-component.se-text .se-text-paragraph")
    if title_box.count() != 1 or body_box.count() != 1:
        raise Stop("제목 칸·본문 칸이 정확히 하나가 아닙니다")
    data = {"title": post["title"], "content": post["content"], "faqs": post["faqs"], "hero": storage_url(cfg, post["hero"])[0] if post["hero"] else "",
            "hero_alt": post["hero_alt"], "consult": cfg["consult_text"], "consultLink": cfg["consult_link"]}
    built = frame.evaluate(BUILD_JS, [data, cfg["site_url"]])
    want = built["want"]
    want["title"] = post["title"]
    tag_line = " ".join("#" + tag for tag in tags)
    want["imageAt"] = [0] + want["imageAt"]
    want["image"] = len(want["imageAt"])
    want["repImages"] = [0]
    want["places"] = [cfg["place"]] if cfg["place"] else []
    want["imageWidths"] = [int(cfg["image_width"])] * want["image"]
    want["gaps"] = {"place": [2] if cfg["place"] else []}
    if tag_line:
        want["chars"] += len(tag_line.replace(" ", ""))
        want["lastP"] = tag_line

    title_box.click()
    rest()
    page.keyboard.type(want["title"], delay=40)
    rest()
    ctx.grant_permissions(["clipboard-read", "clipboard-write"], origin="https://blog.naver.com")
    page.bring_to_front()
    os.makedirs(DATA_DIR, exist_ok=True)
    folder = tempfile.mkdtemp(prefix="img-", dir=DATA_DIR)
    try:
        to_end(frame, page)
        upload_image(page, frame, download_image(cfg, post["thumbnail"], folder, post["title"] + "-thumbnail"))   # 처음 올린 그림이 '대표'가 된다
        for number, step in enumerate(built["steps"]):
            to_end(frame, page)
            if "img" in step:
                upload_image(page, frame, download_image(cfg, step["img"], folder, f"{post['title']}-{number:02d}"))
            else:
                paste_html(page, frame, step["html"])
        if tag_line:
            # 글 끝 문단에 바로 붙여 넣으면 그 문단에 이어 붙는다. 새 줄 둘을 넣어 빈 줄 하나를 두고 따로 붙인다 (2026-12-17 시험에서 확인)
            blank_lines(frame, page, 2)
            paste_html(page, frame, f'<p style="text-align:left;font-size:19px;line-height:2.1;">{htmllib.escape(tag_line)}</p>')
        if cfg["place"]:
            add_place(page, frame, cfg["place"])
        resize_images(frame, int(cfg["image_width"]))
    finally:
        shutil.rmtree(folder, ignore_errors=True)

    quotes = frame.locator(".se-component.se-quotation")
    if quotes.count() != want["quote"]:
        raise Stop(f"소제목 수가 다릅니다 (원문 {want['quote']}, 화면 {quotes.count()})")
    for i in range(quotes.count()):
        quote = quotes.nth(i)
        quote.scroll_into_view_if_needed()
        quote.locator(".se-quote .se-text-paragraph").first.click()
        rest(1.5, 2.5)
        button = frame.locator(".se-property-toolbar button[class*='se-quotation-quotation_line-toolbar-button']")
        if button.count() != 1:
            raise Stop("'인용구 2' 버튼이 정확히 하나가 아닙니다")
        button.click()
        rest(1.5, 2.5)
    left_align_body(page, frame)
    return want


def verify(frame, want):
    """붙은 글을 원문과 맞춰 본다. 어긋난 것의 목록을 돌려준다 (비어 있으면 통과)."""
    show_images(frame)
    seen = frame.evaluate(READ_JS)
    problems = []
    labels = {"title": "제목", "chars": "글자 수", "quote": "소제목 수", "image": "그림 수", "imageAt": "그림 자리", "table": "표 수",
              "line": "구분선 수", "firstP": "첫 문단", "lastP": "마지막 문단", "repImages": "대표 그림", "imageWidths": "그림 폭", "places": "장소"}
    for key, label in labels.items():
        if seen[key] != want[key]:
            problems.append(f"{label}: 원문 {str(want[key])[:40]!r} / 화면 {str(seen[key])[:40]!r}")
    if seen["gaps"]["place"] != want["gaps"]["place"]:
        problems.append(f"장소 위의 빈 줄: 규칙 {want['gaps']['place']} / 화면 {seen['gaps']['place']}")
    if len(seen["gaps"]["quote"]) == len(want["heads"]):
        wrong = [i + 1 for i, head in enumerate(want["heads"]) if head and seen["gaps"]["quote"][i] != 2]
        if wrong:
            problems.append(f"소제목 위의 빈 줄이 둘이 아닌 곳: {wrong}번째 인용 (화면 {seen['gaps']['quote']})")
    for key, label in (("quoteNotLine", "버티컬 라인이 아닌 소제목"), ("brokenImages", "안 보이는 그림"), ("outsideImages", "네이버에 올라가지 않은 그림"),
                       ("pendingImages", "아직 올라가는 중인 그림"), ("notLeft", "왼쪽 정렬이 아닌 문단"), ("lineHeightOff", "줄간격 210% 가 아닌 문단")):
        if seen[key]:
            problems.append(f"{label} {seen[key]}곳")
    if seen["popups"]:
        problems.append(f"가리는 창: {seen['popups']}")
    if seen["captcha"]:
        raise Stop("보안 문자(자동 입력 방지) 화면이 보입니다", needs_human=True)
    return problems, seen


def board_name(text):
    """게시판 목록 줄의 글씨에서 이름만 꺼낸다. 하위 게시판은 '하위 카테고리\\n이름' 으로 읽히고, 띄어쓰기가 \\xa0 일 때가 있다 (2026-12-17 확인)."""
    return (text or "").replace("\xa0", " ").strip().split("\n")[-1].strip()


def squeeze(name):
    return "".join(ch for ch in (name or "") if ch.isalnum()).lower()


def choose_category(wanted, boards, default, mapping):
    """홈페이지 분류에 맞는 네이버 게시판을 고른다. 순서: 이름이 같은 게시판 → 정해 둔 짝 → 이름이 닮은 게시판 → 기본 게시판.
    boards 는 화면에 보이는 게시판 이름만 담는다. 없는 이름은 만들어 내지 않는다."""
    if not wanted:
        return default, "홈페이지 분류가 없어 기본 게시판"
    same = [b for b in boards if squeeze(b) == squeeze(wanted)]
    if len(same) == 1:
        return same[0], "분류명과 같은 게시판"
    mapped = mapping.get(wanted)
    if mapped:
        hit = [b for b in boards if squeeze(b) == squeeze(mapped)]
        if len(hit) == 1:
            return hit[0], f"정해 둔 짝 ({wanted} → {mapped})"
    scored = []
    for board in boards:
        a, b = squeeze(wanted), squeeze(board)
        score = difflib.SequenceMatcher(None, a, b).ratio()
        if a and b and (a in b or b in a):
            score = max(score, 0.9)
        scored.append((score, board))
    scored.sort(reverse=True)
    if scored and scored[0][0] >= CATEGORY_SIMILAR and (len(scored) == 1 or scored[0][0] > scored[1][0]):
        return scored[0][1], f"'{wanted}'와 이름이 닮은 게시판 (닮은 정도 {scored[0][0]:.2f})"
    return default, f"'{wanted}'와 같거나 닮은 게시판이 없어 기본 게시판"


def open_publish_layer(frame):
    top = frame.locator("button[class*='publish_btn__']")
    if top.count() != 1:
        raise Stop("발행 버튼이 정확히 하나가 아닙니다")
    top.click()
    rest(3, 4)
    layer = frame.locator("[class*='layer_popup__'][class*='is_show__']")
    confirm = frame.locator("button[class*='confirm_btn__']")
    if layer.count() != 1 or confirm.count() != 1 or confirm.inner_text().strip() != "발행":
        raise Stop("발행 설정 창이 예상과 다릅니다")
    if not frame.locator("#open_public").is_checked() or not frame.locator("#radio_time1").is_checked():
        raise Stop("발행 설정 기본값이 전체공개·현재가 아닙니다 (설정을 건드리지 않고 멈춤)")
    return confirm


def set_category(frame, post, cfg):
    button = frame.locator("button[class*='selectbox_button__']")
    if button.count() != 1:
        raise Stop("게시판 고르는 버튼이 정확히 하나가 아닙니다")
    default = board_name(button.inner_text())
    labels = frame.locator("[class*='option_list_layer__'] li label")
    for _ in range(3):
        if button.get_attribute("aria-expanded") != "true":
            button.click()
        rest()
        if labels.count() and labels.first.is_visible():
            break
    boards = [board_name(labels.nth(i).inner_text()) for i in range(labels.count()) if labels.nth(i).is_visible()]
    if not boards or default not in boards:
        raise Stop(f"게시판 목록을 읽지 못했습니다 (보이는 줄 {boards}, 기본 {default!r})")
    target, why = choose_category(post["category_name"], boards, default, cfg.get("category_map") or {})
    rows = [i for i in range(labels.count()) if labels.nth(i).is_visible() and board_name(labels.nth(i).inner_text()) == target]
    if len(rows) != 1:
        raise Stop(f"게시판 '{target}' 줄이 정확히 하나가 아닙니다 ({len(rows)}개)")
    labels.nth(rows[0]).click()
    rest()
    if button.get_attribute("aria-expanded") == "true":
        button.click()
        rest()
    shown = board_name(button.inner_text())
    if shown != target:
        raise Stop(f"게시판을 '{target}'(으)로 골랐는데 화면에는 '{shown}'(으)로 나옵니다")
    log(f"[{post['id']}] 게시판: {target} ({why}. 홈페이지 분류 '{post['category_name']}', 네이버 게시판 {boards})")
    return target


def close_publish_layer(page, frame):
    page.keyboard.press("Escape")
    rest()
    return frame.locator("[class*='layer_popup__'][class*='is_show__']").count() == 0


def publish(page, frame, cfg, post, dry_run=False):
    confirm = open_publish_layer(frame)
    category = set_category(frame, post, cfg)
    if dry_run:
        closed = close_publish_layer(page, frame)
        return None, category if closed else category + " (발행 창이 닫히지 않음)"
    rest()
    confirm.click()
    prefix = f"https://blog.naver.com/{cfg['blog_id']}/"
    for _ in range(40):
        time.sleep(2)
        url = here(page)
        if "nid.naver.com" in url:
            raise Stop("발행 중 로그인 화면이 나왔습니다", needs_human=True)
        number = url[len(prefix):].split("?")[0] if url.startswith(prefix) else ""
        if number.isdigit():
            return url.split("?")[0], category
    raise Stop("발행을 눌렀지만 글 주소를 읽지 못했습니다. 올라갔는지 블로그에서 직접 확인해 주세요.", needs_human=True)


# ───────────────────────── 한 편 올리기 ─────────────────────────
def post_one(cfg, post_id, dry_run):
    post = get_post(cfg, post_id)
    if not is_published(cfg, post_id):
        raise Stop(f"{post_id}번 글은 홈페이지에 공개 전입니다")
    if post["naver_url"] and not dry_run:
        raise Stop(f"{post_id}번 글은 이미 네이버에 올렸습니다: {post['naver_url']}")
    ensure_chrome(cfg)
    with playwright() as pw:
        browser = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{cfg['port']}")
        ctx = browser.contexts[0]
        page = None
        try:
            page, frame = open_write(ctx, cfg)
            want = fill(ctx, page, frame, post, cfg)
            problems, seen = verify(frame, want)
            if problems:
                picture = shot(page, f"{post_id}-mismatch")
                raise Stop("원문과 다른 곳이 있어 발행하지 않았습니다: " + " | ".join(problems) + f" (화면 사진 {picture})")
            log(f"[{post_id}] 점검 통과: 글자 {seen['chars']}, 소제목 {seen['quote']}, 그림 {seen['image']}, 표 {seen['table']}, 구분선 {seen['line']}")
            if dry_run:
                _, category = publish(page, frame, cfg, post, dry_run=True)
                picture = shot(page, f"{post_id}-dryrun")
                log(f"[{post_id}] 시험 모드라 발행하지 않았습니다. 고른 게시판: {category} (화면 사진 {picture})")
                return None
            url, category = publish(page, frame, cfg, post)
            try:
                mark_posted(cfg, post_id, url)
                marked = True
            except Exception as error:        # 글은 이미 올라갔다. PC 의 기록(state.json)이 같은 글을 다시 올리지 않게 막는다
                marked = False
                log(f"[{post_id}] ★DB 에 네이버 주소를 적지 못했습니다. 관리 화면에서 손으로 적어 주세요: {url} ({str(error)[:150]})")
            log(f"[{post_id}] 발행함: {url} (게시판 {category})")
            return {"url": url, "at": now().isoformat(timespec="seconds"), "title": post["title"], "category": category, "db_marked": marked}
        except Stop:
            raise
        except Exception as error:
            picture = shot(page, f"{post_id}-error") if page else None
            raise Stop(f"예상하지 못한 오류: {type(error).__name__}: {str(error)[:200]} (화면 사진 {picture})")


def candidates(cfg, state):
    """올릴 차례인 글. PC 기록에 올렸다고 적힌 글과 여러 번 실패한 글은 뺀다."""
    cols = cfg["columns"]
    rows = waiting_posts(cfg)
    out = []
    for row in rows:
        key = str(row[cols["id"]])
        if key in state["posted"] or state["failed"].get(key, {}).get("count", 0) >= int(cfg["max_fails_per_post"]):
            continue
        out.append({"id": row[cols["id"]], "title": row.get(cols["title"]) or "", "thumbnail": bool(row.get(cols["thumbnail"]))})
    return out


def paused(cfg, state):
    pause = state["paused"].get("site")
    if not pause:
        return None
    if pause.get("until") and dt.datetime.fromisoformat(pause["until"]) <= now():
        del state["paused"]["site"]
        save_state(state)
        return None
    return pause


def record_stop(cfg, state, post_id, stop):
    key = str(post_id)
    fail = state["failed"].setdefault(key, {"count": 0})
    fail.update(count=fail["count"] + 1, last=str(stop), at=now().isoformat(timespec="seconds"))
    until = None if stop.needs_human else (now() + dt.timedelta(hours=float(cfg["fail_pause_hours"]))).isoformat(timespec="seconds")
    state["paused"]["site"] = {"until": until, "reason": str(stop), "post": key, "at": now().isoformat(timespec="seconds")}
    save_state(state)
    log(f"[{key}] 멈춤: {stop} → " + ("사람이 풀어 줄 때까지 쉽니다 (resume)" if until is None else f"{cfg['fail_pause_hours']}시간 쉽니다"))


def pid_alive(pid):
    if pid <= 0:
        return False
    if os.name == "nt":
        out = subprocess.run(["tasklist", "/FI", f"PID eq {pid}", "/NH"], capture_output=True, text=True).stdout
        return str(pid) in out
    try:
        os.kill(pid, 0)
        return True
    except OSError:
        return False


def take_lock():
    os.makedirs(DATA_DIR, exist_ok=True)
    try:
        handle = os.open(LOCK_FILE, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    except FileExistsError:
        try:
            other = int(open(LOCK_FILE).read() or 0)
        except Exception:
            other = 0
        if pid_alive(other):
            return False
        os.remove(LOCK_FILE)
        handle = os.open(LOCK_FILE, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
    os.write(handle, str(os.getpid()).encode())
    os.close(handle)
    return True


def release_lock():
    try:
        os.remove(LOCK_FILE)
    except FileNotFoundError:
        pass


def run_post(cfg, target, dry_run):
    state = load_state()
    if target == "next":
        ready = [row for row in candidates(cfg, state) if row["thumbnail"]]
        if not ready:
            print("올릴 차례이면서 네이버 썸네일이 있는 글이 없습니다")
            return 0
        target = ready[0]["id"]
        log(f"[{target}] 올릴 차례인 첫 글: {ready[0]['title']}")
    key = str(target)
    if key in state["posted"] and not dry_run:
        raise Stop(f"이미 올린 글입니다: {state['posted'][key]['url']}")
    try:
        result = post_one(cfg, target, dry_run)
    except Stop as stop:
        if not dry_run:
            record_stop(cfg, load_state(), target, stop)
        raise
    if result:
        state = load_state()
        state["posted"][key] = result
        state["failed"].pop(key, None)
        save_state(state)
    return 0


def run_drain(cfg, limit=None, quiet=False):
    """올릴 차례인 글을 한 편씩 올리고 끝낸다 (글쓰기 일꾼은 10분마다 한 편씩 부른다). 멈추면 까닭을 남기고 끝낸다.
    로그인·보안 문자로 멈췄으면 사람이 그 창에서 풀어야 하므로 크롬을 닫지 않는다."""
    state = load_state()
    pause = paused(cfg, state)
    say = print if quiet else log  # 10분마다 같은 말이 기록에 쌓이지 않게 한다
    if pause:
        say("멈춰 있어 올리지 않습니다: " + pause["reason"] + (" (사람이 풀어야 함: resume)" if pause.get("until") is None else f" ({pause['until']} 까지)"))
        return 1
    rows = candidates(cfg, state)
    waiting = [str(r["id"]) for r in rows if not r["thumbnail"]]
    if waiting:
        say(f"네이버 썸네일이 아직 없어 기다리는 글: {', '.join(waiting)}")
    rows = [r for r in rows if r["thumbnail"]][:limit]
    if not rows:
        say("올릴 글이 없습니다")
        return 0
    posted, code = 0, 0
    for n, row in enumerate(rows):
        if n:
            rest(*cfg["drain_gap_sec"])
        log(f"[{row['id']}] 네이버에 아직 안 올린 글을 올립니다: {row['title']}")
        try:
            run_post(cfg, row["id"], False)
            posted += 1
        except Stop as stop:
            code = 1
            break
    needs_human = any(p.get("until") is None for p in load_state()["paused"].values())
    if not needs_human:
        close_chrome(cfg)
    log(f"이번에 올린 글 {posted}편" + (" (멈춤. 까닭은 status)" if code else ""))
    return code


# ───────────────────────── 설정 돕기 ─────────────────────────
def cmd_setup_check():
    print("파이썬:", sys.version.split()[0], "| 운영체제:", sys.platform)
    try:
        import playwright  # noqa: F401
        from importlib.metadata import version
        print("플레이라이트:", version("playwright"))
    except Exception:
        print("플레이라이트: 없음 (python -m pip install --user playwright)")
    print("크롬:", find_chrome() or "없음")
    print("설정 폴더:", DATA_DIR)
    print("설정 파일:", "있음" if os.path.exists(CONFIG_FILE) else "없음")
    return 0


def cmd_schema(cfg_partial):
    """OpenAPI 설명에서 표와 칸 이름·형식만 읽는다 (값은 읽지 않는다)."""
    url, key = supabase(cfg_partial)
    req = urllib.request.Request(f"{url}/rest/v1/", headers={**headers(cfg_partial, key), "Accept": "application/openapi+json"})
    spec = http_json(req)
    tables = spec.get("definitions") or (spec.get("components") or {}).get("schemas") or {}
    for name, body in tables.items():
        props = body.get("properties") or {}
        cols = ", ".join(f"{c}({(p.get('format') or p.get('type') or '?')})" for c, p in props.items())
        print(f"[{cfg_partial['schema']}.{name}] {cols}")
    if not tables:
        print("표를 읽지 못했습니다 (스키마 이름이나 키를 확인해 주세요)")
    return 0


def cmd_sample(cfg_partial):
    """설정한 표의 최근 글 한 줄을 칸별로 짧게 보여 준다 (칸 짝을 맞출 때)."""
    url, key = supabase(cfg_partial)
    req = urllib.request.Request(f"{url}/rest/v1/{cfg_partial['table']}?select=*&limit=1", headers=headers(cfg_partial, key))
    rows = http_json(req)
    if not rows:
        print("글이 없습니다")
        return 0
    for col, value in rows[0].items():
        text = json.dumps(value, ensure_ascii=False) if not isinstance(value, str) else value
        print(f"{col}: {text[:80]!r}")
    return 0


def partial_config():
    """setup 중에는 설정 파일이 덜 채워져 있어도 DB 에 붙을 수 있게 한다."""
    with open(CONFIG_FILE, encoding="utf-8-sig") as fh:
        cfg = json.load(fh)
    for key, value in DEFAULTS.items():
        cfg.setdefault(key, value)
    return cfg


def cmd_check(cfg):
    if not chrome_alive(cfg["port"]):
        print(f"네이버 전용 크롬이 꺼져 있음 (포트 {cfg['port']}). open 으로 띄웁니다")
        return 1
    with playwright() as pw:
        ctx = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{cfg['port']}").contexts[0]
        page = ctx.new_page()
        try:
            page.goto(f"https://blog.naver.com/{cfg['blog_id']}?Redirect=Write", wait_until="domcontentloaded")
            ok = False
            for _ in range(10):
                time.sleep(2)
                if "nid.naver.com" in here(page):
                    break
                frame = page.frame(name="mainFrame")
                if frame and frame.locator(".se-documentTitle").count() == 1:
                    ok = True
                    break
            print("크롬 연결됨, 네이버 로그인 " + ("됨 (글쓰기 화면이 열림)" if ok else "안 됨 (로그인 화면으로 넘어감)"))
        finally:
            page.close()
    return 0 if ok else 1


def cmd_list(cfg):
    state = load_state()
    rows = candidates(cfg, state)
    print(f"공개됐고 네이버에 아직 안 올린 글 {len(rows)}편")
    for row in rows:
        print("  올릴 차례:", row["id"], "썸네일 있음" if row["thumbnail"] else "썸네일 없음(기다림)", row["title"])
    for key, row in state["failed"].items():
        print("  실패:", key, row.get("count"), "번,", row.get("last", "")[:120])
    return 0


def cmd_status():
    state = load_state()
    pause = state["paused"].get("site")
    print("멈춤:", "없음" if not pause else f"{pause['reason']} (글 {pause.get('post')}, {pause.get('at')}, "
          + ("사람이 풀어야 함" if pause.get("until") is None else f"{pause['until']} 까지") + ")")
    print("올린 글(PC 기록):", len(state["posted"]))
    for key, row in list(state["failed"].items())[-5:]:
        print("실패:", key, row.get("count"), "번,", row.get("at"), row.get("last", "")[:200])
    if os.path.isdir(SHOT_DIR):
        shots = sorted(os.listdir(SHOT_DIR))[-3:]
        for name in shots:
            print("화면 사진:", os.path.join(SHOT_DIR, name))
    if os.path.exists(LOG_FILE):
        with open(LOG_FILE, encoding="utf-8") as fh:
            lines = fh.readlines()[-10:]
        print("기록 마지막 줄:")
        print("".join(lines).rstrip())
    return 0


def main(argv):
    try:
        sys.stdout.reconfigure(encoding="utf-8")
    except Exception:
        pass
    dry_run = "--dry-run" in argv
    args = [a for a in argv if not a.startswith("--")]
    command = args[0] if args else ""
    try:
        if command == "setup-check":
            return cmd_setup_check()
        if command == "status":
            return cmd_status()
        if command == "resume":
            state = load_state()
            state["paused"] = {}
            save_state(state)
            log("멈춤을 풀었습니다")
            return 0
        if command == "fetch-key" and len(args) in (4, 5):
            return cmd_fetch_key(*args[1:])
        if command in ("schema", "sample"):
            cfg = partial_config()
            return cmd_schema(cfg) if command == "schema" else cmd_sample(cfg)
        if command == "open":
            cfg = partial_config()
            if not cfg.get("port"):
                raise Stop("설정 파일에 port 가 없습니다")
            ensure_chrome(cfg)
            print(f"네이버 전용 크롬이 떠 있습니다 (포트 {cfg['port']}, 프로필 {PROFILE_DIR})")
            return 0
        cfg = load_config()
        if command == "check":
            return cmd_check(cfg)
        if command == "list":
            return cmd_list(cfg)
        if command == "post" and len(args) == 2:
            if not take_lock():
                print("다른 올리기가 돌고 있습니다")
                return 3
            try:
                return run_post(cfg, args[1], dry_run)
            finally:
                release_lock()
        if command == "drain":
            if not take_lock():
                print("다른 올리기가 돌고 있습니다")
                return 3
            try:
                limit = next((int(a[6:]) for a in argv if re.fullmatch(r"--max=[1-9]\d*", a)), None)
                return run_drain(cfg, limit, "--quiet" in argv)
            finally:
                release_lock()
        print(__doc__)
        return 2
    except Stop as stop:
        log(f"멈춤: {stop}")
        return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

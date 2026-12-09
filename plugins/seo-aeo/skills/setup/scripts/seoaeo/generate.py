"""최적화 파일 만들기: robots.txt, sitemap.xml, llms.txt, 구조화 데이터, 소유확인 태그, IndexNow 키."""
from __future__ import annotations

import email.utils
import json
import re
import secrets
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass
from pathlib import Path
from urllib.parse import urljoin, urlparse
from urllib.robotparser import RobotFileParser
from xml.sax.saxutils import escape as xml_escape

from . import net, platform
from .audit import AI_SEARCH_BOTS, SEARCH_BOTS, VERIFY_META, AuditResult, host_of, is_org_type
from .htmlparse import Page, parse
from .util import now_str, today, write_json

GENERATOR = "SEO·AEO 셋팅 스킬"
# 반드시 접근을 허용해야 하는 로봇 (검색엔진 + AI 검색)
IMPORTANT_BOTS = {b.lower() for b in list(SEARCH_BOTS) + list(AI_SEARCH_BOTS)}
SEARCH_BOT_NAMES = {b.lower() for b in SEARCH_BOTS}
SKIP_EXT = re.compile(
    r"\.(jpe?g|png|gif|webp|svg|ico|bmp|pdf|zip|rar|7z|hwpx?|docx?|xlsx?|pptx?|mp4|mov|avi|mp3|wav|css|js|json|xml|txt|rss)$",
    re.I,
)
SKIP_WORDS = re.compile(r"(logout|login|signin|signup|join|member|cart|admin|wp-admin|/search)", re.I)
TOKEN_RE = re.compile(r"^[A-Za-z0-9_\-]{10,}$")
SCHEMA_TYPE_RE = re.compile(r"^[A-Z][A-Za-z]{2,40}$")

# 결과 파일 안내: key -> (이름, 넣는 곳)
FILE_ORDER = ["verification", "jsonld", "faq", "robots", "sitemap", "llms", "indexnow"]
HOW = {
    "verification": "홈페이지 <head> 안 (빌더는 '사이트 인증'·'소유확인'·'헤더 코드' 메뉴)",
    "jsonld": "홈페이지 <head> 안 (빌더는 '헤더 코드' 메뉴)",
    "faq": "같은 질문·답변이 화면에 보이는 페이지의 <head> 안",
    "robots": "{site}/robots.txt 로 열리게 올리기 (빌더는 robots.txt 설정 칸에 내용 붙여넣기)",
    "sitemap": "{site}/sitemap.xml 로 올리기 (빌더는 사이트맵 자동 생성 기능 켜기)",
    "llms": "{site}/llms.txt 로 올리기 (파일을 못 올리는 빌더는 건너뛰기)",
    "indexnow": "{site}/{key}.txt 로 올리기 (파일을 못 올리는 빌더는 건너뛰기)",
}
NEED_TITLES = {"필수": "■ 꼭 할 것", "권장": "■ 하면 좋은 것", "선택": "■ 선택", "불필요": "■ 안 해도 되는 것"}


@dataclass
class PageInfo:
    url: str
    title: str = ""
    description: str = ""
    lastmod: str = ""


# ---------------------------------------------------------------- robots.txt

def _parse_groups(text: str):
    preamble: list = []
    groups: list = []
    sitemaps: list = []
    cur = None
    last_agent = False
    for raw in text.splitlines():
        key, _, val = raw.strip().partition(":")
        k = key.strip().lower()
        if k == "user-agent":
            if cur is None or not last_agent:
                cur = {"agents": [], "rules": []}
                groups.append(cur)
            cur["agents"].append(val.split("#")[0].strip())
            last_agent = True
            continue
        last_agent = False
        if k == "sitemap":
            sitemaps.append(val.strip())
            continue
        if cur is None:
            preamble.append(raw)
        else:
            cur["rules"].append(raw)
    return preamble, groups, sitemaps


def _root_rule(raw: str, kind: str) -> bool:
    k, _, v = raw.strip().partition(":")
    return k.strip().lower() == kind and v.split("#")[0].strip() in ("/", "/*")


def _blocks_all(rules: list) -> bool:
    return any(_root_rule(x, "disallow") for x in rules) and not any(_root_rule(x, "allow") for x in rules)


def fix_robots(audit: AuditResult):
    """기존 규칙은 최대한 유지하고, 검색엔진·AI 검색 로봇 차단만 풀고 사이트맵 줄을 넣는다.

    반환: (내용, 메모 목록, 필요도 '필수'|'권장'|'불필요')
    """
    sitemap_url = audit.sitemaps[0] if audit.sitemaps else urljoin(audit.site_url, "/sitemap.xml")
    header = f"# {GENERATOR} 권장안 ({today()})"
    if audit.robots_txt is None:
        text = f"{header}\nUser-agent: *\nAllow: /\n\nSitemap: {sitemap_url}\n"
        return text, ["robots.txt가 없어 새로 만들었습니다 (모든 로봇 허용 + 사이트맵 위치 안내)."], "권장"

    notes: list = []
    need = "불필요"
    preamble, groups, sitemaps = _parse_groups(audit.robots_txt)
    kept: list = []
    for g in groups:
        if _blocks_all(g["rules"]):
            if "*" in g["agents"]:
                g["rules"] = [x for x in g["rules"] if not _root_rule(x, "disallow")]
                g["rules"].insert(0, "Allow: /")
                notes.append("모든 로봇을 막던 'User-agent: * / Disallow: /' 를 허용으로 바꿨습니다.")
                need = "필수"
            removed = [a for a in g["agents"] if a.lower() in IMPORTANT_BOTS]
            if removed:
                g["agents"] = [a for a in g["agents"] if a.lower() not in IMPORTANT_BOTS]
                notes.append("차단을 풀었습니다: " + ", ".join(removed))
                if any(a.lower() in SEARCH_BOT_NAMES for a in removed):
                    need = "필수"
                elif need != "필수":
                    need = "권장"
            if not g["agents"]:
                continue
        kept.append(g)

    lines = [header] + [p for p in preamble if not p.strip().startswith(f"# {GENERATOR}")]
    for g in kept:
        lines += [f"User-agent: {a}" for a in g["agents"]]
        rules = list(g["rules"])
        while rules and not rules[-1].strip():
            rules.pop()
        lines += rules
        lines.append("")
    own_maps = [m for m in sitemaps if host_of(m) == audit.host]
    dropped = [m for m in sitemaps if m not in own_maps]
    if dropped:
        notes.append("다른 주소를 가리키던 Sitemap 줄을 뺐습니다: " + ", ".join(dropped))
        if need == "불필요":
            need = "권장"
    all_maps = list(dict.fromkeys(own_maps + [sitemap_url]))
    if sitemap_url not in sitemaps:
        notes.append(f"사이트맵 위치를 추가했습니다: {sitemap_url}")
        if need == "불필요":
            need = "권장"
    lines += [f"Sitemap: {m}" for m in all_maps]
    if not notes:
        notes.append("기존 robots.txt에 고칠 내용이 없습니다.")
    elif audit.noindex and need == "필수":
        notes.append("홈페이지에 noindex도 있어 출시 전에 일부러 막아 둔 것일 수 있습니다. 그렇다면 공개할 때 적용하세요.")
    return "\n".join(lines).strip() + "\n", notes, need


# ---------------------------------------------------------------- 페이지 수집

def _page_meta(url: str, page: Page, resp) -> PageInfo:
    lastmod = ""
    lm = resp.header("last-modified") if resp is not None else ""
    if lm:
        try:
            lastmod = email.utils.parsedate_to_datetime(lm).date().isoformat()
        except Exception:
            lastmod = ""
    return PageInfo(url, page.title or "", page.meta(name="description"), lastmod)


def crawl_site(audit: AuditResult, max_pages: int = 120, time_budget: float = 75.0) -> list:
    """사이트맵이 없을 때 홈페이지부터 링크를 따라가며 페이지를 모은다."""
    rp = RobotFileParser()
    rp.parse((audit.robots_txt or "").splitlines())
    start = audit.final_url.split("#")[0]
    queue = deque([(start, 0)])
    seen = {start}
    pages: list = []
    got: set = set()
    t0 = time.monotonic()
    while queue and len(pages) < max_pages and time.monotonic() - t0 < time_budget:
        url, depth = queue.popleft()
        if not rp.can_fetch("*", url):
            continue
        resp = net.fetch(url, timeout=10)
        if resp.status != 200:
            continue
        if "html" not in resp.header("content-type", "text/html").lower():
            continue
        final = resp.url.split("#")[0]
        if (urlparse(final).hostname or "").lower() != audit.host or final in got:
            continue
        got.add(final)
        page = parse(resp.text)
        robots = f"{page.meta(name='robots')} {resp.header('x-robots-tag')}".lower()
        # noindex 페이지는 사이트맵에서 빼되 링크는 계속 따라간다.
        # 홈페이지부터 noindex(출시 전 사이트 전체 차단)면 공개 뒤에 쓸 수 있게 그대로 넣는다.
        if "noindex" not in robots or audit.noindex:
            pages.append(_page_meta(final, page, resp))
        if depth >= 3:
            continue
        base = urljoin(final, page.base_href) if page.base_href else final
        for href in page.anchors:
            full = urljoin(base, href).split("#")[0]
            p = urlparse(full)
            if p.scheme not in ("http", "https") or (p.hostname or "").lower() != audit.host:
                continue
            # 도메인 이름에 'admin' 등이 들어간 사이트도 있으므로 경로·쿼리만 검사한다
            if SKIP_EXT.search(p.path) or SKIP_WORDS.search(f"{p.path}?{p.query}"):
                continue
            if full not in seen:
                seen.add(full)
                queue.append((full, depth + 1))
        time.sleep(0.2)
    return pages


def fetch_page_meta(urls: list, limit: int = 30) -> list:
    def one(u: str) -> PageInfo:
        resp = net.fetch(u, timeout=10)
        if resp.status != 200:
            return PageInfo(u)
        return _page_meta(u, parse(resp.text), resp)

    with ThreadPoolExecutor(max_workers=6) as ex:
        return list(ex.map(one, urls[:limit]))


def collect_pages(audit: AuditResult):
    """(페이지 목록, 직접 수집했는지). 사이트맵이 있으면 앞쪽 페이지의 제목만 받아 온다."""
    if audit.sitemap_page_urls:
        return fetch_page_meta(audit.sitemap_page_urls), False
    return crawl_site(audit), True


# ---------------------------------------------------------------- 파일 내용

def _as_list(value) -> list:
    if not value:
        return []
    if isinstance(value, (list, tuple)):
        return [str(x).strip() for x in value if str(x).strip()]
    return [s.strip() for s in re.split(r"[,\n]", str(value)) if s.strip()]


def _text(biz: dict, *keys) -> str:
    for k in keys:
        v = biz.get(k)
        if v is not None and str(v).strip():
            return str(v).strip()
    return ""


def _lang(audit: AuditResult) -> str:
    lang = (audit.lang or "").strip()
    if not lang or lang.lower().startswith("ko"):
        return "ko-KR"
    return lang


def build_sitemap(pages: list) -> str:
    rows = ['<?xml version="1.0" encoding="UTF-8"?>', '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">']
    for p in pages:
        rows.append("  <url>")
        rows.append(f"    <loc>{xml_escape(p.url)}</loc>")
        rows.append(f"    <lastmod>{p.lastmod or today()}</lastmod>")
        rows.append("  </url>")
    rows.append("</urlset>")
    return "\n".join(rows) + "\n"


def _faq_items(biz: dict) -> list:
    out = []
    for qa in biz.get("faq") or []:
        if not isinstance(qa, dict):
            continue
        q = _text(qa, "q", "question")
        a = _text(qa, "a", "answer")
        if q and a:
            out.append((q, a))
    return out


def build_llms(audit: AuditResult, pages: list, biz: dict) -> str:
    name = _text(biz, "name") or audit.site_name or audit.host
    summary = _text(biz, "description") or audit.description or audit.title or f"{name} 공식 웹사이트"
    out = [f"# {name}", "", f"> {summary}", "", f"{name}의 공식 웹사이트입니다. 아래에 기본 정보와 주요 페이지를 정리했습니다.", ""]
    out += ["## 기본 정보", "", f"- 웹사이트: {audit.site_url}"]
    for label, keys in (("전화", ("telephone", "phone")), ("이메일", ("email",)), ("주소", ("address",)),
                        ("영업시간", ("opening_hours",)), ("서비스 지역", ("area_served",))):
        value = ", ".join(_as_list(biz.get(keys[0]))) if keys[0] == "opening_hours" else _text(biz, *keys)
        if value:
            out.append(f"- {label}: {value}")
    for link in _as_list(biz.get("same_as")):
        out.append(f"- 관련 채널: {link}")
    out.append("")
    services = _as_list(biz.get("services"))
    if services:
        out += ["## 주요 서비스", ""] + [f"- {s}" for s in services] + [""]
    listed = [p for p in pages if p.url]
    if listed:
        out += ["## 주요 페이지", ""]
        for p in listed[:30]:
            label = p.title or urlparse(p.url).path or p.url
            line = f"- [{label}]({p.url})"
            if p.description:
                line += f": {p.description}"
            out.append(line)
        out.append("")
    faq = _faq_items(biz)
    if faq:
        out += ["## 자주 묻는 질문", ""]
        for q, a in faq:
            out += [f"### {q}", "", a, ""]
    return "\n".join(out)


def _schema_type(value) -> str:
    v = str(value or "").strip()
    return v if SCHEMA_TYPE_RE.match(v) else "Organization"


def _script(data: dict, comment: str) -> str:
    body = json.dumps(data, ensure_ascii=False, indent=2).replace("</", "<\\/")
    return f"<!-- {comment} ({GENERATOR} 생성) -->\n<script type=\"application/ld+json\">\n{body}\n</script>\n"


def build_jsonld(audit: AuditResult, biz: dict) -> str:
    site = audit.site_url
    org_id = site + "#organization"
    name = _text(biz, "name") or audit.site_name or audit.host
    org: dict = {"@type": _schema_type(biz.get("type")), "@id": org_id, "name": name, "url": site}
    desc = _text(biz, "description") or audit.description
    if desc:
        org["description"] = desc
    logo = _text(biz, "logo") or audit.image
    image = _text(biz, "image") or audit.image
    if logo:
        org["logo"] = logo
    if image:
        org["image"] = image
    tel = _text(biz, "telephone", "phone")
    if tel:
        org["telephone"] = tel
    if _text(biz, "email"):
        org["email"] = _text(biz, "email")
    if _text(biz, "address"):
        addr = {"@type": "PostalAddress", "streetAddress": _text(biz, "address"), "addressCountry": _text(biz, "country") or "KR"}
        if _text(biz, "postal_code"):
            addr["postalCode"] = _text(biz, "postal_code")
        org["address"] = addr
    hours = _as_list(biz.get("opening_hours"))
    if hours:
        org["openingHours"] = hours if len(hours) > 1 else hours[0]
    if _text(biz, "area_served"):
        org["areaServed"] = _text(biz, "area_served")
    services = _as_list(biz.get("services"))
    if services:
        org["knowsAbout"] = services
    same = _as_list(biz.get("same_as"))
    if same:
        org["sameAs"] = same
    website = {
        "@type": "WebSite",
        "@id": site + "#website",
        "url": site,
        "name": name,
        "inLanguage": _lang(audit),
        "publisher": {"@id": org_id},
    }
    return _script({"@context": "https://schema.org", "@graph": [org, website]},
                   "구조화 데이터(사업장 정보): 홈페이지 <head> 안에 붙여넣으세요")


def build_faq_jsonld(biz: dict) -> str:
    items = [{"@type": "Question", "name": q, "acceptedAnswer": {"@type": "Answer", "text": a}} for q, a in _faq_items(biz)]
    if not items:
        return ""
    return _script({"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": items},
                   "FAQ 구조화 데이터: 같은 질문·답변이 화면에 보이는 페이지의 <head> 안에만 넣으세요")


def verification_snippet(tokens: dict) -> str:
    lines = [f"<!-- 검색엔진 소유확인 태그 ({GENERATOR} 생성): 홈페이지 <head> 안에 붙여넣으세요 -->"]
    for key in ("google", "naver", "bing"):
        if tokens.get(key):
            lines.append(f'<meta name="{VERIFY_META[key]}" content="{tokens[key]}" />')
    return "\n".join(lines) + "\n"


def extract_token(value: str, meta_name: str):
    """코드 값 또는 meta 태그 전체에서 코드만 꺼낸다. 다른 검색엔진의 태그면 None."""
    v = (value or "").strip().strip('"').strip("'")
    if "<" in v or "content" in v.lower():
        n = re.escape(meta_name)
        if re.search(r"\bname\s*=", v, re.I):
            m = re.search(rf"""name\s*=\s*["']?{n}["']?[^>]*?content\s*=\s*["']?([A-Za-z0-9_\-]{{10,}})""", v, re.I) or re.search(
                rf"""content\s*=\s*["']?([A-Za-z0-9_\-]{{10,}})["']?[^>]*?name\s*=\s*["']?{n}""", v, re.I
            )
            return m.group(1) if m else None
        m = re.search(r"""content\s*=\s*["']?([A-Za-z0-9_\-]{10,})""", v, re.I)
        return m.group(1) if m else None
    return v if TOKEN_RE.match(v) else None


def new_indexnow_key() -> str:
    return secrets.token_hex(16)


# ---------------------------------------------------------------- 안내문·일괄 생성

def ordered(files: dict) -> list:
    return sorted(files.items(), key=lambda kv: FILE_ORDER.index(kv[0]) if kv[0] in FILE_ORDER else 99)


def write_guide(files_dir: Path, audit: AuditResult, files: dict, key: str | None = None) -> Path:
    site = audit.site_url.rstrip("/")
    plat = platform.summary(audit.platform) or "확인 못 함"
    lines = [f"[홈페이지에 적용할 내용]  {audit.site_url}  ({now_str()[:16]})", f"제작 도구(추정): {plat}", ""]
    root = next((c for c in audit.checks if c.title == "사이트 기본 주소" and c.status in ("fail", "warn")), None)
    if root:
        lines += ["※ 먼저 볼 것: 사이트 기본 주소", f"  {root.detail}", f"  {root.fix}", ""]
    if audit.noindex:
        lines += ["※ 홈페이지에 noindex(검색 제외 표시)가 있습니다.",
                  "  출시 전이라 일부러 막아 둔 것이면 소유확인 태그만 먼저 넣고, 공개할 때 noindex를 푸세요.",
                  "  실수로 들어간 것이라면 점검 결과에 나온 방법대로 지금 푸세요.", ""]
    for need, title in NEED_TITLES.items():
        items = [(k, v) for k, v in ordered(files) if v.get("need") == need]
        if not items:
            continue
        lines.append(title)
        for k, v in items:
            name = v.get("file") or ""
            lines.append(f"  - {v.get('label', k)}{f' [{name}]' if name else ''}: {v.get('note', '')}")
            if need != "불필요" and name and k in HOW:
                lines.append("      넣는 곳: " + HOW[k].format(site=site, key=key or ""))
        lines.append("")
    lines += [
        "빌더에 '인증 코드'만 넣는 칸이 따로 있으면 태그 전체 대신 content=\"...\" 안의 값만 넣으세요.",
        "다 넣은 뒤 Claude에게 \"다 넣었어\"라고 말하면 홈페이지에 반영됐는지 확인하고 다음 단계를 진행합니다.",
    ]
    files_dir.mkdir(parents=True, exist_ok=True)
    path = files_dir / "적용방법.txt"
    path.write_text("\n".join(lines) + "\n", "utf-8")
    return path


def generate_all(audit: AuditResult, biz: dict, files_dir: Path, indexnow_key: str, tokens: dict | None = None) -> dict:
    """파일을 만들고 {'files': {key: {file, label, need, note}}, 'notes': [...], 'pages': [...], 'crawled': bool}"""
    files_dir.mkdir(parents=True, exist_ok=True)
    files: dict = {}
    notes: list = []

    if tokens:
        (files_dir / "verification-tags.html").write_text(verification_snippet(tokens), "utf-8")
        files["verification"] = {"file": "verification-tags.html", "label": "검색엔진 소유확인 태그", "need": "필수",
                                 "note": "검색엔진 등록(소유확인)에 꼭 필요합니다."}

    robots_text, robots_notes, robots_need = fix_robots(audit)
    (files_dir / "robots.txt").write_text(robots_text, "utf-8")
    files["robots"] = {"file": "robots.txt", "label": "검색로봇 접근 규칙(robots.txt)", "need": robots_need,
                       "note": " ".join(robots_notes)}

    try:
        pages, crawled = collect_pages(audit)
    except Exception as e:
        notes.append(f"페이지를 모으다 오류가 나서 홈페이지만 넣었습니다: {type(e).__name__}: {e}")
        pages, crawled = [], True
    if not pages:
        pages = [PageInfo(audit.site_url, audit.title, audit.description)]
    write_json(files_dir.parent / "pages.json", [asdict(p) for p in pages])

    offhost = audit.sitemap_offhost or {}
    off_hosts = ", ".join(h or "도메인이 빠진 주소" for h in offhost)
    how = "홈페이지 링크를 따라가며 모은" if crawled else "찾은"
    if not audit.sitemaps:
        (files_dir / "sitemap.xml").write_text(build_sitemap(pages), "utf-8")
        files["sitemap"] = {"file": "sitemap.xml", "label": "사이트맵(sitemap.xml)", "need": "필수",
                            "note": f"사이트맵이 없어 {how} 페이지 {len(pages)}개로 만들었습니다. 검색엔진에 제출하려면 있어야 합니다."}
    elif offhost and not audit.sitemap_page_urls:
        (files_dir / "sitemap.xml").write_text(build_sitemap(pages), "utf-8")
        files["sitemap"] = {"file": "sitemap.xml", "label": "사이트맵(sitemap.xml)", "need": "필수",
                            "note": f"지금 사이트맵({audit.sitemaps[0]})의 페이지 주소가 모두 다른 주소({off_hosts})라 검색엔진이 받지 않습니다. "
                                    "사이트 기본 주소 설정을 고치면 기존 사이트맵이 바로잡히니 그 방법이 먼저입니다. "
                                    f"그럴 수 없을 때만 이 파일({how} 페이지 {len(pages)}개)로 바꾸세요."}
    elif offhost:
        files["sitemap"] = {"file": "", "label": "사이트맵(sitemap.xml)", "need": "권장",
                            "note": f"지금 사이트맵({audit.sitemaps[0]})의 페이지 {sum(offhost.values())}개가 다른 주소({off_hosts})입니다. "
                                    "사이트 기본 주소 설정을 고치세요."}
    else:
        files["sitemap"] = {"file": "", "label": "사이트맵(sitemap.xml)", "need": "불필요",
                            "note": f"이미 사이트맵이 있습니다: {audit.sitemaps[0]}"}

    (files_dir / "structured-data.html").write_text(build_jsonld(audit, biz), "utf-8")
    has_org = any(is_org_type(t) for t in audit.jsonld_types)
    wrong_url = next((x["url"] for x in audit.address_issues or [] if x.get("place") == "jsonld"), "")
    if has_org and wrong_url:
        need, note = "권장", (f"이미 사업장 구조화 데이터가 있지만 사이트 주소가 다른 주소({wrong_url})로 되어 있습니다. "
                             "사이트 기본 주소 설정을 고치면 함께 바뀝니다. 그럴 수 없으면 이 파일로 바꿔 넣으세요.")
    elif has_org:
        need, note = "선택", "이미 사업장 구조화 데이터가 있습니다. 내용이 틀렸을 때만 바꿔 넣으세요."
    else:
        need, note = "권장", "검색엔진·AI가 상호·연락처·업종을 정확히 이해하게 합니다."
    files["jsonld"] = {"file": "structured-data.html", "label": "사업장 정보(구조화 데이터)", "need": need, "note": note}

    faq_html = build_faq_jsonld(biz)
    if faq_html:
        (files_dir / "faq-structured-data.html").write_text(faq_html, "utf-8")
        files["faq"] = {"file": "faq-structured-data.html", "label": "FAQ 구조화 데이터", "need": "선택",
                        "note": "같은 질문·답변이 홈페이지 화면에 보일 때만 넣으세요. 화면에 없는 FAQ를 넣으면 검색엔진 규정 위반이 될 수 있습니다."}

    (files_dir / "llms.txt").write_text(build_llms(audit, pages, biz), "utf-8")
    files["llms"] = {
        "file": "llms.txt", "label": "AI 안내 문서(llms.txt)", "need": "불필요" if audit.has_llms_txt else "선택",
        "note": "이미 llms.txt가 있습니다 (새 파일은 참고용)." if audit.has_llms_txt
        else "AI가 사이트를 이해하도록 돕는 안내 문서입니다 (아직 표준은 아님).",
    }

    (files_dir / f"{indexnow_key}.txt").write_text(indexnow_key, "utf-8")
    files["indexnow"] = {"file": f"{indexnow_key}.txt", "label": "IndexNow 키", "need": "선택",
                         "note": "올려 두면 새 글·수정한 글을 빙·네이버에 바로 알릴 수 있습니다."}

    write_guide(files_dir, audit, files, indexnow_key)
    return {"files": files, "notes": notes, "pages": pages, "crawled": crawled}

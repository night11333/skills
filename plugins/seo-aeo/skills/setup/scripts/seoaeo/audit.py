"""홈페이지 SEO·AEO 점검.

브라우저 없이 홈페이지·robots.txt·사이트맵을 받아서 검색엔진과 AI 답변 엔진이
사이트를 제대로 찾고 읽을 수 있는지 확인한다.
"""
from __future__ import annotations

import html as htmllib
import json
import re
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import asdict, dataclass, field, fields
from urllib.parse import unquote, urljoin, urlparse
from urllib.robotparser import RobotFileParser

from . import net, platform
from .htmlparse import Page, parse
from .util import normalize_url, now_str, short

SEARCH_BOTS = {"Googlebot": "구글", "Yeti": "네이버", "Bingbot": "빙", "Daumoa": "다음"}
AI_SEARCH_BOTS = {
    "OAI-SearchBot": "ChatGPT 검색",
    "ChatGPT-User": "ChatGPT 사용자 요청",
    "Claude-SearchBot": "Claude 검색",
    "Claude-User": "Claude 사용자 요청",
    "PerplexityBot": "Perplexity 검색",
    "Perplexity-User": "Perplexity 사용자 요청",
}
AI_TRAINING_BOTS = {
    "GPTBot": "OpenAI 학습",
    "ClaudeBot": "Anthropic 학습",
    "Google-Extended": "Gemini 학습·답변 활용",
    "Applebot-Extended": "Apple AI 학습",
    "CCBot": "Common Crawl",
}
VERIFY_META = {"google": "google-site-verification", "naver": "naver-site-verification", "bing": "msvalidate.01"}
ENGINE_NAMES = {"google": "구글", "naver": "네이버", "bing": "빙"}
CATEGORIES = ["검색엔진 수집", "기본 SEO", "AEO (AI 검색)", "기술"]
# 사업장·단체를 나타내는 schema.org 유형 (이름의 일부로 판단)
ORG_HINTS = (
    "Organization", "LocalBusiness", "Service", "Corporation", "Store", "Shop", "Clinic", "Dentist",
    "Physician", "Hospital", "Pharmacy", "Restaurant", "Cafe", "Bakery", "Attorney", "Notary", "Agency",
    "School", "College", "University", "Hotel", "Lodging", "Salon", "Spa", "Gym", "Office", "Contractor",
    "Dealer", "Center",
)


def is_org_type(name: str) -> bool:
    return any(h in str(name) for h in ORG_HINTS)


# 사이트 주소 대신 다른 주소를 가리킬 수 있는 곳: key -> (보여 줄 이름, 무게)
# 무게 2: 검색 수집에 바로 영향 · 1: 함께 살펴볼 신호 · 0: 다른 곳도 같은 주소일 때만 근거로 보여 줌
ADDRESS_PLACES = {
    "canonical": ("canonical(대표 주소)", 2),
    "sitemap": ("사이트맵 안 페이지 주소", 2),
    "robots": ("robots.txt의 Sitemap 줄", 1),
    "og": ("og:url(공유 미리보기 주소)", 1),
    "jsonld": ("구조화 데이터의 사이트 주소", 1),
    "llms": ("llms.txt의 링크", 0),
}
# 호스팅·빌더가 기본으로 주는 주소 (예: xxx.vercel.app, xxx.imweb.me)
PROVIDED_HOST_SUFFIXES = tuple(s for s, *_ in platform.HOST_SUFFIXES if s.startswith("."))
FAQ_WORDS = re.compile(r"자주\s*(?:묻는|하는)\s*질문|(?<![A-Za-z])FAQs?(?![A-Za-z])|질문과\s*답변", re.I)
FAQ_PATH = re.compile(r"(?:^|[/_.\-])(?:faqs?|자주\s*묻는\s*질문)(?:$|[/_.\-])", re.I)


def host_of(url: str) -> str:
    try:
        return (urlparse(url or "").hostname or "").lower()
    except ValueError:
        return ""


def bare_host(host: str) -> str:
    return host[4:] if host.startswith("www.") else host


@dataclass
class Check:
    category: str
    title: str
    status: str  # pass | warn | fail | info
    detail: str = ""
    fix: str = ""


@dataclass
class AuditResult:
    input_url: str
    final_url: str = ""
    site_url: str = ""  # 예: https://www.example.com/
    host: str = ""
    reachable: bool = False
    status_code: int = 0
    elapsed_ms: int = 0
    checked_at: str = ""
    title: str = ""
    description: str = ""
    site_name: str = ""
    image: str = ""
    lang: str = ""
    robots_txt: str | None = None
    robots_status: int = 0
    robots_sitemaps: list = field(default_factory=list)
    sitemaps: list = field(default_factory=list)
    sitemap_page_urls: list = field(default_factory=list)
    rss_url: str = ""
    jsonld_types: list = field(default_factory=list)
    org_info: dict = field(default_factory=dict)
    phones: list = field(default_factory=list)
    verification: dict = field(default_factory=dict)
    bot_status: dict = field(default_factory=dict)
    platform: list = field(default_factory=list)
    has_llms_txt: bool = False
    text_chars: int = 0
    insecure_ssl: bool = False
    canonical: str = ""
    og_url: str = ""
    noindex: bool = False
    faq_url: str = ""  # 홈페이지와 따로 있는 FAQ 페이지
    sitemap_offhost: dict = field(default_factory=dict)  # 사이트맵 안 다른 주소: {도메인: 개수}
    address_issues: list = field(default_factory=list)  # 다른 주소를 가리키는 곳: [{place, url}]
    links: list = field(default_factory=list)
    checks: list = field(default_factory=list)

    def add(self, category: str, title: str, status: str, detail: str = "", fix: str = "") -> None:
        self.checks.append(Check(category, title, status, detail, fix))

    def note_foreign(self, place: str, url: str) -> None:
        """이 사이트가 아닌 주소를 가리키는 곳을 적어 둔다 (곳·도메인마다 예시 하나)."""
        h = host_of(url)
        if not h or not self.host or h == self.host:
            return
        if not any(x["place"] == place and host_of(x["url"]) == h for x in self.address_issues):
            self.address_issues.append({"place": place, "url": url})

    @property
    def score(self) -> int:
        scored = [c for c in self.checks if c.status in ("pass", "warn", "fail")]
        if not scored:
            return 0
        pts = sum(1.0 if c.status == "pass" else 0.5 if c.status == "warn" else 0.0 for c in scored)
        return round(100 * pts / len(scored))

    def counts(self) -> dict:
        out = {"pass": 0, "warn": 0, "fail": 0, "info": 0}
        for c in self.checks:
            out[c.status] = out.get(c.status, 0) + 1
        return out

    def to_dict(self) -> dict:
        d = asdict(self)
        d["score"] = self.score
        d["counts"] = self.counts()
        return d

    @classmethod
    def from_dict(cls, data: dict) -> "AuditResult":
        d = dict(data)
        checks = [Check(**c) for c in d.pop("checks", []) if isinstance(c, dict)]
        known = {f.name for f in fields(cls)}
        r = cls(**{k: v for k, v in d.items() if k in known and k != "checks"})
        r.checks = checks
        return r


# ---------------------------------------------------------------- 진입점

def run_audit(raw_url: str) -> AuditResult:
    url = normalize_url(raw_url)
    r = AuditResult(input_url=url, checked_at=now_str())

    resp = net.fetch(url)
    if resp.status == 0 and url.startswith("https://"):
        alt = net.fetch("http://" + url[len("https://"):])
        if alt.status:
            resp = alt
    if resp.status == 0:
        r.add("기술", "홈페이지 접속", "fail", f"{url} 에 접속할 수 없습니다. ({resp.error})",
              "주소가 맞는지, 사이트가 열려 있는지 확인하세요.")
        return r

    r.reachable = True
    r.final_url = resp.url
    p = urlparse(resp.url)
    r.host = (p.hostname or "").lower()
    r.site_url = f"{p.scheme}://{p.netloc.lower()}/"
    r.status_code = resp.status
    r.elapsed_ms = resp.elapsed_ms
    r.insecure_ssl = resp.insecure

    html = resp.text
    page = parse(html)
    for step in (_check_technical, _check_basic, _check_crawl, _check_aeo, _check_site_address):
        try:
            step(r, resp, page, html)
        except Exception as e:  # 한 영역이 실패해도 나머지 점검은 계속한다
            r.add("기술", f"점검 오류 ({step.__name__})", "info", f"{type(e).__name__}: {e}")
    return r


def _base(r: AuditResult, page: Page) -> str:
    return urljoin(r.final_url, page.base_href) if page.base_href else r.final_url


# ---------------------------------------------------------------- 기술

def _check_technical(r: AuditResult, resp, page: Page, html: str) -> None:
    cat = "기술"
    if r.final_url.startswith("https://"):
        r.add(cat, "HTTPS 보안 연결", "pass", r.site_url)
        alt = net.fetch("http://" + r.final_url[len("https://"):], timeout=10)
        if alt.status and not alt.url.startswith("https://"):
            r.add(cat, "http → https 자동 이동", "warn", "http:// 로 접속하면 https:// 로 넘어가지 않습니다.",
                  "호스팅·빌더 설정에서 'HTTPS 강제 이동(리디렉션)'을 켜세요.")
        elif alt.status:
            r.add(cat, "http → https 자동 이동", "pass")
    else:
        r.add(cat, "HTTPS 보안 연결", "fail", "https가 아닌 http로 열립니다.",
              "SSL 인증서를 설치해 https로 열리게 하세요. 네이버·구글 모두 https를 권장합니다.")

    if r.insecure_ssl:
        if net.local_ssl_broken():
            r.add(cat, "SSL 인증서 체인", "info", "이 컴퓨터의 파이썬이 인증서를 확인하지 못해 이 항목은 건너뛰었습니다.",
                  "맥이라면 파이썬 설치 폴더의 'Install Certificates.command'를 실행하면 해결됩니다.")
        else:
            r.add(cat, "SSL 인증서 체인", "warn", "인증서 체인(중간 인증서)에 문제가 있어 일부 프로그램에서 보안 오류가 납니다.",
                  "호스팅 업체에 'SSL 인증서 체인(중간 인증서) 설치 점검'을 요청하세요.")

    if r.status_code == 200:
        r.add(cat, "응답 상태", "pass", "200 OK")
    else:
        r.add(cat, "응답 상태", "fail", f"HTTP {r.status_code}", "홈페이지가 정상(200)으로 응답해야 수집됩니다.")

    if r.elapsed_ms < 1000:
        r.add(cat, "응답 속도", "pass", f"{r.elapsed_ms}ms")
    else:
        r.add(cat, "응답 속도", "warn", f"{r.elapsed_ms}ms (1초 이상)", "이미지 용량 줄이기, 캐시 사용 등으로 속도를 개선하세요.")

    if any(m.get("name", "").strip().lower() == "viewport" for m in page.metas):
        r.add(cat, "모바일 화면 설정(viewport)", "pass")
    else:
        r.add(cat, "모바일 화면 설정(viewport)", "fail", "viewport 메타태그가 없습니다.",
              '<meta name="viewport" content="width=device-width, initial-scale=1"> 를 넣으세요.')

    r.lang = page.lang
    if page.lang:
        r.add(cat, "문서 언어(lang)", "pass", page.lang)
    else:
        r.add(cat, "문서 언어(lang)", "warn", "<html lang> 이 없습니다.", '<html lang="ko"> 로 지정하세요.')

    r.platform = platform.detect(html, resp.headers, r.host)
    r.add(cat, "사이트 제작 도구(추정)", "info", platform.summary(r.platform) or "확인하지 못했습니다.")


# ---------------------------------------------------------------- 기본 SEO

def _check_basic(r: AuditResult, resp, page: Page, html: str) -> None:
    cat = "기본 SEO"
    base = _base(r, page)
    title = page.title or ""
    r.title = title
    if not title:
        r.add(cat, "제목(title)", "fail", "title 태그가 없습니다.", "페이지마다 상호와 핵심 키워드가 들어간 제목을 넣으세요.")
    elif len(title) < 10:
        r.add(cat, "제목(title)", "warn", f"너무 짧습니다: {title}", "상호 + 대표 서비스가 드러나게 10~40자로 쓰세요.")
    elif len(title) > 60:
        r.add(cat, "제목(title)", "warn", f"{len(title)}자로 길어 검색결과에서 잘릴 수 있습니다.", "40자 안팎으로 줄이세요.")
    else:
        r.add(cat, "제목(title)", "pass", short(title))

    desc = page.meta(name="description")
    r.description = desc
    if not desc:
        r.add(cat, "설명(meta description)", "fail", "검색결과에 표시될 설명이 없습니다.",
              "사이트를 한두 문장으로 소개하는 설명(40~150자)을 넣으세요.")
    elif len(desc) < 20:
        r.add(cat, "설명(meta description)", "warn", f"너무 짧습니다: {desc}", "40~150자로 늘리세요.")
    elif len(desc) > 160:
        r.add(cat, "설명(meta description)", "warn", f"{len(desc)}자로 깁니다.", "150자 이내로 줄이세요.")
    else:
        r.add(cat, "설명(meta description)", "pass", short(desc))

    canonical = next((link for link in page.links_rel("canonical") if link.get("href", "").strip()), None)
    if canonical:
        href = urljoin(base, canonical["href"].strip())
        r.canonical = href
        chost = host_of(href)
        if chost and chost != r.host:
            r.note_foreign("canonical", href)
            if bare_host(chost) == bare_host(r.host):
                r.add(cat, "대표 주소(canonical)", "warn", f"www 유무가 다른 주소를 가리킵니다: {href}",
                      "www 있는 주소와 없는 주소 중 하나를 대표로 정해 canonical을 맞추고, 다른 쪽은 대표 주소로 넘어가게(리디렉션) 하세요. "
                      "검색엔진 등록도 대표 주소로 합니다.")
            else:
                r.add(cat, "대표 주소(canonical)", "fail", f"다른 도메인을 가리킵니다: {href}",
                      "이대로면 검색엔진이 이 사이트 대신 그 주소를 검색결과에 올립니다. '사이트 기본 주소' 항목을 보고 원인 설정을 고치세요.")
        else:
            r.add(cat, "대표 주소(canonical)", "pass", href)
    else:
        r.add(cat, "대표 주소(canonical)", "warn", "canonical 태그가 없습니다.",
              f'<link rel="canonical" href="{r.site_url}"> 처럼 대표 주소를 지정하세요.')

    og = {k: page.meta(prop=f"og:{k}") for k in ("title", "description", "image", "url")}
    r.site_name = page.meta(prop="og:site_name") or short(title, 40)
    r.image = urljoin(base, og["image"]) if og["image"] else ""
    if og["url"]:
        r.og_url = urljoin(base, og["url"])
        r.note_foreign("og", r.og_url)
    missing = [f"og:{k}" for k, v in og.items() if not v]
    if not missing:
        r.add(cat, "공유 미리보기(오픈그래프)", "pass", "og:title·description·image·url 모두 있음")
    else:
        r.add(cat, "공유 미리보기(오픈그래프)", "warn", "빠진 항목: " + ", ".join(missing),
              "네이버는 오픈그래프 정보를 검색·공유 미리보기에 씁니다. 빠진 og 태그를 넣으세요.")

    h1s = page.h1s
    if len(h1s) == 1:
        r.add(cat, "대표 제목(h1)", "pass", short(h1s[0]))
    elif not h1s:
        r.add(cat, "대표 제목(h1)", "warn", "h1 제목이 없습니다.", "페이지의 핵심 주제를 h1 제목 하나로 표시하세요.")
    else:
        r.add(cat, "대표 제목(h1)", "warn", f"h1이 {len(h1s)}개입니다.", "h1은 한 페이지에 하나만 쓰는 것이 좋습니다.")

    imgs = page.imgs
    no_alt = [i for i in imgs if not i.get("alt", "").strip()]
    if not imgs:
        r.add(cat, "이미지 대체텍스트(alt)", "info", "이미지가 없습니다.")
    elif no_alt:
        r.add(cat, "이미지 대체텍스트(alt)", "warn", f"이미지 {len(imgs)}개 중 {len(no_alt)}개에 alt가 없습니다.",
              "이미지를 설명하는 alt 문구를 넣으세요. 검색엔진과 AI가 이미지 내용을 이해합니다.")
    else:
        r.add(cat, "이미지 대체텍스트(alt)", "pass", f"이미지 {len(imgs)}개 모두 alt 있음")

    if page.links_rel("icon", contains=True):
        r.add(cat, "파비콘", "pass")
    else:
        fav = net.fetch(urljoin(r.site_url, "/favicon.ico"), timeout=8)
        if fav.status == 200 and fav.body and not net.looks_like_html(fav.body[:600].decode("latin-1", "ignore")):
            r.add(cat, "파비콘", "pass", "/favicon.ico")
        else:
            r.add(cat, "파비콘", "warn", "파비콘이 없습니다.", "네이버·구글 검색결과에 사이트 아이콘이 표시되도록 파비콘을 넣으세요.")

    # 사이트 내부 링크(사이트맵이 없을 때 수집용)와 전화 링크(사업장 정보용)
    links: list = []
    phones: list = []
    for href in page.anchors:
        low = href.lower()
        if low.startswith("tel:"):
            num = unquote(href[4:]).strip()
            if num and num not in phones:
                phones.append(num)
            continue
        if low.startswith(("mailto:", "javascript:", "#", "sms:")):
            continue
        full = urljoin(base, href).split("#")[0]
        if (urlparse(full).hostname or "").lower() == r.host and full not in links:
            links.append(full)
    r.links = links[:300]
    r.phones = phones[:5]


# ---------------------------------------------------------------- 검색엔진 수집

NOINDEX_FIX = {
    "wordpress": "워드프레스 관리자 > 설정 > 읽기의 '검색 엔진이 이 사이트를 색인하지 않도록 합니다' 체크를 끄세요. "
                 "SEO 플러그인(Yoast·Rank Math 등)의 검색 노출 설정도 확인하세요.",
    "wix": "윅스 대시보드의 SEO 설정에서 '검색 엔진이 사이트를 색인하도록 허용'을 켜고, 페이지별 SEO 설정도 확인하세요.",
    "shopify": "쇼피파이는 비밀번호로 잠긴(공개 전) 스토어를 검색에서 막습니다. 온라인 스토어 환경설정의 비밀번호 보호를 끄세요.",
    "nextjs": "코드에서 robots 설정(metadata의 robots: { index: false }, noindex 메타태그 등)을 찾아 고치고 다시 배포하세요.",
}


def _noindex_fix(r: AuditResult, header_only: bool) -> str:
    keys = [f["key"] for f in r.platform]
    if header_only:
        how = "X-Robots-Tag 헤더는 서버·호스팅 설정(vercel.json, netlify.toml·_headers, .htaccess, nginx 등)에서 붙습니다. 그 설정을 지우세요."
        if "vercel" in keys:
            how += " Vercel은 미리보기(Preview) 배포에 noindex 헤더를 자동으로 붙이니, 이 도메인이 Production 배포에 연결됐는지도 확인하세요."
    else:
        how = next((NOINDEX_FIX[k] for k in keys if k in NOINDEX_FIX), "")
        if not how:
            kinds = {f["kind"] for f in r.platform}
            how = ("빌더 관리 화면의 '검색엔진 노출 허용'(검색 허용) 설정을 켜고, 페이지별 검색 노출 설정도 확인하세요." if "builder" in kinds
                   else "코드나 설정에서 noindex를 넣는 부분을 찾아 지우고 다시 배포하세요." if "framework" in kinds
                   else "사이트 관리 화면의 '검색엔진 노출 허용' 설정을 켜거나, 홈페이지 <head>의 noindex 태그를 지우세요.")
    return ("출시 전이라 일부러 막아 둔 것이면 지금은 그대로 두고 공개할 때 푸세요. "
            "소유확인과 사이트맵 제출은 noindex 상태에서도 할 수 있습니다. 실수로 들어간 것이라면: " + how)


def _check_crawl(r: AuditResult, resp, page: Page, html: str) -> None:
    cat = "검색엔진 수집"

    robots_meta = " ".join(m.get("content", "") for m in page.meta_all("robots")).lower()
    x_robots = resp.header("x-robots-tag").lower()
    where = [label for label, value in (('<meta name="robots">', robots_meta), ("X-Robots-Tag 응답 헤더", x_robots))
             if "noindex" in value]
    if where:
        r.noindex = True
        r.add(cat, "검색 차단 표시(noindex)", "fail",
              f"홈페이지에 noindex(검색 제외 표시)가 있어 지금은 검색에 나오지 않습니다. 위치: {', '.join(where)}",
              _noindex_fix(r, header_only=where == ["X-Robots-Tag 응답 헤더"]))
    else:
        r.add(cat, "검색 차단 표시(noindex)", "pass", "noindex 없음")

    # robots.txt
    robots_url = urljoin(r.site_url, "/robots.txt")
    rr = net.fetch(robots_url, timeout=10)
    rp = RobotFileParser()
    if rr.status == 0:
        r.add(cat, "robots.txt", "warn", "robots.txt를 받지 못했습니다.")
        rp.parse([])
    else:
        r.robots_status = rr.status
        body = rr.text if rr.status == 200 else ""
        if rr.status == 200 and not net.looks_like_html(body):
            r.robots_txt = body
            r.add(cat, "robots.txt", "pass", robots_url)
            rp.parse(body.splitlines())
        elif rr.status >= 500:
            r.add(cat, "robots.txt", "fail", f"robots.txt가 서버 오류(HTTP {rr.status})를 냅니다.",
                  "서버 오류가 계속되면 구글은 사이트 수집을 멈춥니다. 호스팅 상태를 확인하세요.")
            rp.parse(["User-agent: *", "Disallow: /"])
        else:
            r.add(cat, "robots.txt", "warn", "robots.txt가 없습니다. (모두 허용으로 간주)",
                  "생성된 robots.txt를 올리면 사이트맵 위치도 함께 알릴 수 있습니다.")
            rp.parse([])

    if not rp.can_fetch("*", r.site_url):
        r.add(cat, "전체 검색로봇 접근", "fail", "robots.txt가 모든 로봇의 접근을 막고 있습니다 (Disallow: /).",
              "생성된 robots.txt로 교체하세요.")
    blocked_search = [f"{label}({bot})" for bot, label in SEARCH_BOTS.items() if not rp.can_fetch(bot, r.site_url)]
    if blocked_search:
        r.add(cat, "검색엔진 로봇 접근", "fail", "차단됨: " + ", ".join(blocked_search),
              "robots.txt에서 해당 로봇의 Disallow 규칙을 지우세요.")
    else:
        r.add(cat, "검색엔진 로봇 접근", "pass", "구글·네이버·빙·다음 모두 허용")

    # 사이트맵. 검색엔진 등록 화면에는 이 사이트 주소 아래의 사이트맵과 페이지 주소만 낼 수 있다.
    try:
        r.robots_sitemaps = list(rp.site_maps() or [])
    except Exception:
        r.robots_sitemaps = []
    off_declared = [s for s in r.robots_sitemaps if host_of(s) != r.host]
    for s in off_declared:
        r.note_foreign("robots", s)
    own_declared = [s for s in r.robots_sitemaps if s not in off_declared]
    candidates = list(dict.fromkeys(own_declared + [urljoin(r.site_url, "/sitemap.xml"), urljoin(r.site_url, "/sitemap_index.xml")]))
    deadline = time.monotonic() + 45
    offhost: dict = {}
    for sm in candidates:
        urls = read_sitemap(sm, deadline=deadline)
        if urls is not None:
            r.sitemaps.append(sm)
            for u in urls:
                h = host_of(u)
                if h == r.host:
                    if u not in r.sitemap_page_urls:
                        r.sitemap_page_urls.append(u)
                else:
                    offhost[h] = offhost.get(h, 0) + 1
                    r.note_foreign("sitemap", u)
            if len(r.sitemap_page_urls) + sum(offhost.values()) >= 2000:
                break
            if sm not in own_declared:
                break  # robots에 없던 기본 위치는 하나만 찾으면 충분
        if time.monotonic() > deadline:
            break
    r.sitemap_offhost = offhost
    own_n, off_n = len(r.sitemap_page_urls), sum(offhost.values())
    if r.sitemaps:
        where = f"{r.sitemaps[0]} · 페이지 {own_n + off_n}개"
        if not off_n:
            r.add(cat, "사이트맵(sitemap.xml)", "pass", where)
        else:
            hosts = ", ".join(h or "도메인이 빠진 주소" for h in offhost)
            r.add(cat, "사이트맵(sitemap.xml)", "warn" if own_n else "fail",
                  f"{where} 중 {off_n}개가 다른 주소({hosts})입니다." if own_n
                  else f"{where} 모두 이 사이트가 아닌 다른 주소({hosts})입니다.",
                  "검색엔진은 사이트맵 안의 다른 주소를 받지 않습니다('허용되지 않는 URL'). '사이트 기본 주소' 항목을 보고 원인 설정을 고치세요.")
        if off_declared:
            r.add(cat, "robots.txt의 사이트맵 안내", "warn", f"Sitemap 줄이 다른 주소를 가리킵니다: {off_declared[0]}",
                  f"이 사이트의 사이트맵 주소({r.sitemaps[0]})로 바꾸세요.")
        elif not r.robots_sitemaps:
            r.add(cat, "robots.txt의 사이트맵 안내", "warn", "robots.txt에 Sitemap 줄이 없습니다.",
                  f"robots.txt 맨 아래에 'Sitemap: {r.sitemaps[0]}' 를 추가하세요.")
        else:
            r.add(cat, "robots.txt의 사이트맵 안내", "pass")
    else:
        detail = "사이트맵을 찾지 못했습니다."
        if off_declared:
            detail = f"이 사이트 주소에서는 사이트맵을 찾지 못했습니다. robots.txt의 Sitemap 줄은 다른 주소를 가리킵니다: {off_declared[0]}"
        r.add(cat, "사이트맵(sitemap.xml)", "warn", detail,
              "생성된 sitemap.xml을 올리거나, 빌더의 사이트맵 기능을 켜세요. 검색엔진 등록 때 제출합니다.")

    # RSS (네이버 서치어드바이저 제출용)
    base = _base(r, page)
    feeds = [
        urljoin(base, link["href"].strip())
        for link in page.links
        if re.search(r"application/(rss|atom)\+xml", link.get("type", ""), re.I) and link.get("href", "").strip()
    ]
    same_host = [f for f in feeds if (urlparse(f).hostname or "").lower() == r.host]
    if same_host:
        r.rss_url = same_host[0]  # 네이버는 같은 사이트의 RSS만 받는다
        r.add(cat, "RSS 피드", "pass", r.rss_url)
    elif feeds:
        r.add(cat, "RSS 피드", "info", f"다른 도메인의 RSS만 있습니다: {feeds[0]}", "네이버에는 이 사이트 도메인의 RSS만 제출할 수 있습니다.")
    else:
        r.add(cat, "RSS 피드", "info", "RSS가 없습니다.", "공지·블로그형 게시판이 있다면 RSS를 켜서 네이버에 제출하면 새 글이 빨리 수집됩니다.")

    # 소유확인 태그
    for key, meta_name in VERIFY_META.items():
        token = page.meta(name=meta_name)
        r.verification[key] = token
        if token:
            r.add(cat, f"{ENGINE_NAMES[key]} 소유확인 태그", "pass", "있음")
        else:
            r.add(cat, f"{ENGINE_NAMES[key]} 소유확인 태그", "info", "없음 (등록 단계에서 만듭니다)")


def _clean_loc(text: str) -> str:
    text = htmllib.unescape(text).strip()
    m = re.match(r"^<!\[CDATA\[(.*)\]\]>$", text, re.S)
    return (m.group(1) if m else text).strip()


def read_sitemap(url: str, depth: int = 0, deadline: float | None = None):
    """사이트맵에서 페이지 주소 목록을 읽는다. 사이트맵이 아니면 None."""
    resp = net.fetch(url, timeout=15)
    if resp.status != 200:
        return None
    text = resp.text
    low = text[:5000].lower()
    if "<urlset" not in low and "<sitemapindex" not in low:
        return None
    locs = [_clean_loc(m) for m in re.findall(r"<loc>\s*(.*?)\s*</loc>", text, re.S | re.I)]
    if "<sitemapindex" in low:
        pages: list = []
        if depth >= 1:
            return pages
        for child in locs[:20]:
            if deadline is not None and time.monotonic() > deadline:
                break
            sub = read_sitemap(child, depth + 1, deadline)
            if sub:
                pages.extend(sub)
            if len(pages) >= 2000:
                break
        return pages
    return locs


# ---------------------------------------------------------------- AEO

def _collect_types(node, out: list) -> None:
    if isinstance(node, dict):
        t = node.get("@type")
        if isinstance(t, str):
            out.append(t)
        elif isinstance(t, list):
            out.extend(str(x) for x in t)
        for v in node.values():
            _collect_types(v, out)
    elif isinstance(node, list):
        for v in node:
            _collect_types(v, out)


def _collect_orgs(node, out: list) -> None:
    if isinstance(node, dict):
        t = node.get("@type")
        types = [t] if isinstance(t, str) else [str(x) for x in t] if isinstance(t, list) else []
        if any(is_org_type(x) for x in types):
            out.append(node)
        for v in node.values():
            _collect_orgs(v, out)
    elif isinstance(node, list):
        for v in node:
            _collect_orgs(v, out)


def _collect_self_urls(node, out: list) -> None:
    """사이트 자신을 나타내는 노드(WebSite·○○Page·사업장)의 url과 @id"""
    if isinstance(node, dict):
        t = node.get("@type")
        types = [t] if isinstance(t, str) else [str(x) for x in t] if isinstance(t, list) else []
        if any(x == "WebSite" or x.endswith("Page") or is_org_type(x) for x in types):
            for key in ("url", "@id"):
                v = node.get(key)
                if isinstance(v, str) and v.strip().lower().startswith(("http://", "https://")):
                    out.append(v.strip())
        for v in node.values():
            _collect_self_urls(v, out)
    elif isinstance(node, list):
        for v in node:
            _collect_self_urls(v, out)


def read_ldjson(page: Page):
    """(읽은 JSON-LD 목록, 읽지 못한 개수)"""
    items: list = []
    bad = 0
    for raw in page.ldjson:
        raw = re.sub(r"^\s*<!--|-->\s*$", "", raw.strip()).strip()
        if not raw:
            continue
        try:
            items.append(json.loads(raw, strict=False))
        except Exception:
            bad += 1
    return items, bad


def page_types(page: Page) -> list:
    """페이지의 구조화 데이터 유형 (JSON-LD + 마이크로데이터)"""
    types: list = []
    for data in read_ldjson(page)[0]:
        _collect_types(data, types)
    for itemtype in page.itemtypes:
        for one in itemtype.split():
            types.append(one.rstrip("/").split("/")[-1])
    return list(dict.fromkeys(types))


def _org_info(nodes: list) -> dict:
    """기존 구조화 데이터에 있는 사업장 정보 (사업장 정보 입력 때 미리 채우는 용도)."""
    info: dict = {}
    for n in nodes:
        for key in ("name", "telephone", "email", "url"):
            v = n.get(key)
            if isinstance(v, str) and v.strip() and key not in info:
                info[key] = v.strip()
        addr = n.get("address")
        if "address" not in info:
            if isinstance(addr, str) and addr.strip():
                info["address"] = addr.strip()
            elif isinstance(addr, dict):
                parts = [addr.get(k) for k in ("addressRegion", "addressLocality", "streetAddress")]
                text = " ".join(str(p).strip() for p in parts if isinstance(p, str) and p.strip())
                if text:
                    info["address"] = text
        same = n.get("sameAs")
        if same and "sameAs" not in info:
            info["sameAs"] = same if isinstance(same, list) else [same]
    return info


def _check_aeo(r: AuditResult, resp, page: Page, html: str) -> None:
    cat = "AEO (AI 검색)"
    cloudflare = platform.uses(r.platform, "cloudflare")
    cf_hint = " Cloudflare를 쓰는 사이트는 대시보드의 AI 봇 차단(Block AI bots)·관리형 robots.txt 설정도 확인하세요." if cloudflare else ""

    # robots.txt의 AI 로봇 규칙
    rp = RobotFileParser()
    rp.parse((r.robots_txt or "").splitlines())
    blocked_ai = [f"{label}({bot})" for bot, label in AI_SEARCH_BOTS.items() if not rp.can_fetch(bot, r.site_url)]
    if blocked_ai:
        r.add(cat, "AI 검색 로봇 접근", "warn", "차단됨: " + ", ".join(blocked_ai),
              "AI 답변(ChatGPT·Claude·Perplexity 검색)에 나오려면 이 로봇들을 허용하세요. 생성된 robots.txt에 반영됩니다." + cf_hint)
    else:
        r.add(cat, "AI 검색 로봇 접근", "pass", "ChatGPT·Claude·Perplexity 검색 로봇 허용")
    blocked_train = [f"{label}({bot})" for bot, label in AI_TRAINING_BOTS.items() if not rp.can_fetch(bot, r.site_url)]
    if blocked_train:
        r.add(cat, "AI 학습용 로봇", "info", "차단됨: " + ", ".join(blocked_train),
              "학습용 로봇 차단은 선택 사항입니다. 검색·답변 노출에는 영향이 적습니다.")

    # 서버·보안 설정에서 봇을 막는지 (robots.txt와 별개)
    def probe(item):
        bot, ua = item
        return bot, net.fetch(r.final_url, ua=ua, timeout=12).status

    with ThreadPoolExecutor(max_workers=4) as ex:
        r.bot_status = dict(ex.map(probe, net.BOT_UAS.items()))
    refused = {b: c for b, c in r.bot_status.items() if c in (0, 401, 403, 406, 429, 451, 503) and r.status_code == 200}
    if refused:
        detail = ", ".join(f"{b}({c or '연결 끊김'})" for b, c in refused.items())
        fix = ("호스팅·CDN의 봇 차단·AI 크롤러 차단 설정을 확인하세요. 진짜 검색로봇이 아닌 이 컴퓨터에서 로봇 이름만 흉내 낸 것이라, "
               "가짜 봇을 막는 보안 기능 때문일 수도 있습니다.")
        if cloudflare:
            fix = "Cloudflare 대시보드의 보안 > 봇 설정(AI 봇 차단, 봇 파이트 모드)을 확인하세요. " + fix
        r.add(cat, "서버의 로봇 차단", "warn", f"로봇 이름으로 접속하면 거부됩니다: {detail}", fix)
    else:
        r.add(cat, "서버의 로봇 차단", "pass", "검색엔진·AI 로봇 이름으로도 정상 접속")

    # 구조화 데이터
    org_nodes: list = []
    self_urls: list = []
    items, bad_json = read_ldjson(page)
    for data in items:
        _collect_orgs(data, org_nodes)
        _collect_self_urls(data, self_urls)
    r.jsonld_types = page_types(page)
    r.org_info = _org_info(org_nodes)
    for u in self_urls:
        r.note_foreign("jsonld", u)
    if bad_json:
        r.add(cat, "구조화 데이터 오류", "warn", f"읽을 수 없는 JSON-LD가 {bad_json}개 있습니다.", "문법 오류를 고치세요.")
    if not r.jsonld_types:
        r.add(cat, "구조화 데이터(schema.org)", "warn", "구조화 데이터가 없습니다.",
              "생성된 structured-data.html(사업장 정보)을 홈페이지에 넣으세요. AI가 상호·연락처·업종을 정확히 이해합니다.")
    elif any(is_org_type(t) for t in r.jsonld_types):
        r.add(cat, "구조화 데이터(schema.org)", "pass", ", ".join(r.jsonld_types[:8]))
    else:
        r.add(cat, "구조화 데이터(schema.org)", "warn", "있음: " + ", ".join(r.jsonld_types[:8]) + " (사업장 정보 없음)",
              "Organization/LocalBusiness 같은 사업장 정보를 추가하세요.")

    text = page.visible_text()
    r.text_chars = len(text)
    _check_faq(r, page, text)

    llms = net.fetch(urljoin(r.site_url, "/llms.txt"), timeout=8)
    if llms.status == 200 and llms.body and not net.looks_like_html(llms.text):
        r.has_llms_txt = True
        r.add(cat, "llms.txt", "pass", "있음")
        known = {host_of(x["url"]) for x in r.address_issues}
        for u in re.findall(r"https?://[^\s)\]>\"'<]+", llms.text):
            if host_of(u) in known:
                r.note_foreign("llms", u)
    else:
        r.add(cat, "llms.txt", "info", "없습니다.", "AI에게 사이트를 안내하는 llms.txt를 올리면 좋습니다 (아직 표준화 전, 선택 사항).")

    if r.text_chars < 300:
        r.add(cat, "원본 HTML의 본문 양", "warn", f"글자 {r.text_chars}자 (매우 적음)",
              "자바스크립트로만 내용을 그리는 사이트는 AI 크롤러가 내용을 못 읽을 수 있습니다. 핵심 소개 문구를 HTML에 직접 넣으세요.")
    else:
        r.add(cat, "원본 HTML의 본문 양", "pass", f"글자 {r.text_chars:,}자")


def _faq_on_page(page: Page, text: str) -> bool:
    """FAQ 제목이 있고 질문이 여러 개 보이면 FAQ가 있는 페이지로 본다 (메뉴의 'FAQ' 글자만으로는 아님)."""
    titled = any(FAQ_WORDS.search(h) for h in page.headings + page.h1s)
    questions = len(re.findall(r"\?(?=\s|$)", text))
    return titled and (questions >= 2 or page.details >= 2)


def _faq_link(r: AuditResult, page: Page) -> str:
    """홈페이지와 따로 있는 FAQ 페이지 주소 (링크 주소나 링크 글자로 찾는다)."""
    base = _base(r, page)
    home = r.final_url.split("#")[0]
    for href, label in page.anchor_links:
        full = urljoin(base, href).split("#")[0]
        if host_of(full) != r.host or full == home:
            continue
        if FAQ_PATH.search(unquote(urlparse(full).path)) or FAQ_WORDS.search(label or ""):
            return full
    return ""


def _check_faq(r: AuditResult, page: Page, text: str) -> None:
    cat, title = "AEO (AI 검색)", "자주 묻는 질문(FAQ)"
    if "FAQPage" in r.jsonld_types:
        r.add(cat, title, "pass", "홈페이지에 FAQ 구조화 데이터 있음")
        return
    on_home = _faq_on_page(page, text)
    link = "" if on_home else _faq_link(r, page)
    if link:
        resp = net.fetch(link, timeout=10)
        if resp.status == 200 and host_of(resp.url) == r.host:
            r.faq_url = resp.url
            if "FAQPage" in page_types(parse(resp.text)):
                r.add(cat, title, "pass", f"FAQ 페이지에 FAQ 구조화 데이터 있음: {r.faq_url}")
            else:
                r.add(cat, title, "info", f"FAQ 페이지가 있지만 FAQ 구조화 데이터가 없습니다: {r.faq_url}",
                      "그 페이지의 질문·답변을 FAQPage 구조화 데이터로도 표시하면 AI 답변에 인용되기 쉽습니다 (FAQ 페이지의 <head>에 넣습니다).")
            return
    if on_home:
        r.add(cat, title, "info", "홈페이지에 FAQ 내용이 있지만 FAQ 구조화 데이터가 없습니다.",
              "질문·답변을 FAQPage 구조화 데이터로도 표시하면 AI 답변에 인용되기 쉽습니다.")
    else:
        r.add(cat, title, "info", "FAQ가 보이지 않습니다.",
              "고객이 실제로 묻는 질문과 짧고 명확한 답변을 정리한 FAQ를 추가하세요. AI 답변 노출에 효과적입니다.")


# ---------------------------------------------------------------- 사이트 기본 주소

def _provided_host(host: str) -> bool:
    return any(host.endswith(s) for s in PROVIDED_HOST_SUFFIXES)


def _base_url_fix(r: AuditResult, foreign: str) -> str:
    site = r.site_url.rstrip("/")
    kinds = {f["kind"] for f in r.platform}
    if platform.uses(r.platform, "nextjs"):
        how = (f"Next.js 코드의 사이트 주소 설정(metadataBase, 사이트 설정 파일의 url 값, NEXT_PUBLIC_SITE_URL 같은 환경변수)을 "
               f"{site} 로 바꾸고 다시 배포하세요.")
    elif "framework" in kinds:
        how = f"사이트 설정 파일의 사이트 주소 값(site·siteUrl·baseURL·url 등)을 {site} 로 바꾸고 다시 빌드·배포하세요."
    elif platform.uses(r.platform, "wordpress"):
        how = (f"워드프레스 관리자 > 설정 > 일반의 'WordPress 주소'와 '사이트 주소'가 {site} 인지 확인하세요 (바꾸기 전에 백업). "
               "SEO 플러그인의 사이트 주소 설정도 확인하세요.")
    elif "builder" in kinds:
        how = f"빌더의 도메인 연결 설정에서 {r.host} 를 대표(기본) 도메인으로 지정하세요."
    else:
        how = f"사이트의 기본 주소(사이트 URL) 설정을 {site} 로 바꾸세요."
    text = f"원인은 보통 한 곳, 사이트의 '기본 주소' 설정입니다. {how} 그러면 canonical·사이트맵·구조화 데이터가 함께 바뀝니다."
    if _provided_host(foreign):
        text += f" ({foreign} 는 호스팅·빌더가 기본으로 주는 주소로 보입니다.)"
    else:
        text += f" 반대로 {foreign} 가 진짜 대표 주소라면 검색엔진 등록도 그 주소로 하세요."
    return text


def _check_site_address(r: AuditResult, resp, page: Page, html: str) -> None:
    """canonical·사이트맵·구조화 데이터 등이 이 사이트가 아닌 주소를 가리키면 원인을 한 번에 알려 준다."""
    cat, title = "검색엔진 수집", "사이트 기본 주소"
    by_host: dict = {}
    for x in r.address_issues:
        by_host.setdefault(host_of(x["url"]), []).append(x)

    def weight(xs: list) -> int:
        return max(ADDRESS_PLACES.get(x["place"], ("", 0))[1] for x in xs)

    scored = {h: xs for h, xs in by_host.items() if weight(xs) >= 1}
    if not scored:
        checked = [name for name, value in (("canonical", r.canonical), ("og:url", r.og_url), ("사이트맵", r.sitemap_page_urls))
                   if value]
        if checked:
            r.add(cat, title, "pass", f"{'·'.join(checked)}의 주소가 모두 이 사이트 주소입니다")
        return
    host, xs = max(scored.items(), key=lambda kv: (weight(kv[1]), len(kv[1])))
    places = ", ".join(ADDRESS_PLACES[x["place"]][0] for x in xs if x["place"] in ADDRESS_PLACES)
    detail = f"이 사이트({r.host})가 아닌 {host} 를 가리키는 곳: {places} (예: {xs[0]['url']})"
    others = [h for h in scored if h != host]
    if others:
        detail += " · 그 밖의 다른 주소: " + ", ".join(others)
    if bare_host(host) == bare_host(r.host):
        r.add(cat, title, "warn", detail,
              "www 있는 주소와 없는 주소 중 하나를 대표로 정하고, 다른 쪽은 대표 주소로 넘어가게(리디렉션) 하세요. "
              "사이트의 기본 주소 설정과 검색엔진 등록도 대표 주소로 맞춥니다.")
    else:
        r.add(cat, title, "fail" if weight(xs) >= 2 else "warn", detail, _base_url_fix(r, host))
    r.checks.insert(0, r.checks.pop())  # 원인 항목이라 맨 앞에 보여 준다

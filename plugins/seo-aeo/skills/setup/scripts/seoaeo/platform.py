"""사이트 제작 도구·호스팅 추정. 안내 문구를 맞추기 위한 참고용이라 틀릴 수 있다."""
from __future__ import annotations

# (key, 이름, 홈페이지 HTML에서 찾을 문자열 - 소문자). 위에 있을수록 우선한다.
BUILDERS = [
    ("wordpress", "워드프레스(WordPress)", ("/wp-content/", "/wp-includes/", 'content="wordpress')),
    ("wix", "윅스(Wix)", ("static.wixstatic.com", "parastorage.com", "wix.com website builder")),
    ("imweb", "아임웹(imweb)", ("imweb.me",)),
    ("cafe24", "카페24(Cafe24)", ("echosting.cafe24.com", "cafe24.com")),
    ("godomall", "고도몰(NHN커머스)", ("godomall",)),
    ("makeshop", "메이크샵", ("makeshop.co.kr",)),
    ("sixshop", "식스샵", ("sixshop.com",)),
    ("shopify", "쇼피파이(Shopify)", ("cdn.shopify.com", "shopify.theme")),
    ("squarespace", "스퀘어스페이스(Squarespace)", ("static1.squarespace.com", "squarespace-cdn.com")),
    ("webflow", "웹플로(Webflow)", ("data-wf-site", "website-files.com")),
    ("framer", "프레이머(Framer)", ("framerusercontent.com",)),
    ("tistory", "티스토리(Tistory)", ("tistory_admin",)),
    ("blogger", "블로거(Blogger)", ('content="blogger"', "blogger.com/static")),
    ("google_sites", "구글 사이트 도구(Google Sites)", ("gstatic.com/_/atari",)),
    ("oopy", "우피(oopy·노션)", ("oopy.lazyrockets.com",)),
    ("weebly", "위블리(Weebly)", ("editmysite.com",)),
    ("ghost", "고스트(Ghost)", ('content="ghost',)),
]

FRAMEWORKS = [
    ("nextjs", "Next.js", ("/_next/static/", "__next_data__")),
    ("nuxt", "Nuxt", ("/_nuxt/", "__nuxt")),
    ("gatsby", "Gatsby", ("___gatsby",)),
    ("astro", "Astro", ("/_astro/", 'content="astro')),
    ("hugo", "Hugo", ('content="hugo',)),
    ("jekyll", "Jekyll", ('content="jekyll',)),
]

# 주소만 보고 알 수 있는 곳: (끝부분, 종류, key, 이름)
HOST_SUFFIXES = [
    ("blog.naver.com", "builder", "naver_blog", "네이버 블로그"),
    ("sites.google.com", "builder", "google_sites", "구글 사이트 도구(Google Sites)"),
    (".notion.site", "builder", "notion", "노션(Notion)"),
    (".tistory.com", "builder", "tistory", "티스토리(Tistory)"),
    (".blogspot.com", "builder", "blogger", "블로거(Blogger)"),
    (".wixsite.com", "builder", "wix", "윅스(Wix)"),
    (".imweb.me", "builder", "imweb", "아임웹(imweb)"),
    (".cafe24.com", "builder", "cafe24", "카페24(Cafe24)"),
    (".oopy.io", "builder", "oopy", "우피(oopy·노션)"),
    (".framer.website", "builder", "framer", "프레이머(Framer)"),
    (".webflow.io", "builder", "webflow", "웹플로(Webflow)"),
    (".myshopify.com", "builder", "shopify", "쇼피파이(Shopify)"),
    (".squarespace.com", "builder", "squarespace", "스퀘어스페이스(Squarespace)"),
    (".github.io", "hosting", "github_pages", "GitHub Pages"),
    (".netlify.app", "hosting", "netlify", "Netlify"),
    (".vercel.app", "hosting", "vercel", "Vercel"),
]


def detect(html: str, headers: dict, host: str) -> list:
    """[{kind: builder|framework|hosting|cdn, key, label, evidence}] 형태로 돌려준다."""
    low = (html or "").lower()
    h = {str(k).lower(): str(v).lower() for k, v in (headers or {}).items()}
    host = (host or "").lower()
    found: list = []

    def add(kind: str, key: str, label: str, evidence: str) -> None:
        if not any(f["key"] == key for f in found):
            found.append({"kind": kind, "key": key, "label": label, "evidence": evidence})

    for suffix, kind, key, label in HOST_SUFFIXES:
        if host == suffix.lstrip(".") or host.endswith(suffix if suffix.startswith(".") else "." + suffix):
            add(kind, key, label, "주소")
    for key, label, sigs in BUILDERS:
        hit = next((s for s in sigs if s in low), None)
        if hit:
            add("builder", key, label, hit)
    if "x-wix-request-id" in h:
        add("builder", "wix", "윅스(Wix)", "x-wix-request-id")
    if "x-shopify-stage" in h or "x-shopid" in h:
        add("builder", "shopify", "쇼피파이(Shopify)", "x-shopify")
    for key, label, sigs in FRAMEWORKS:
        hit = next((s for s in sigs if s in low), None)
        if hit:
            add("framework", key, label, hit)
    if "next.js" in h.get("x-powered-by", ""):
        add("framework", "nextjs", "Next.js", "x-powered-by")
    server = h.get("server", "")
    if server == "github.com":
        add("hosting", "github_pages", "GitHub Pages", "server")
    if "netlify" in server or "x-nf-request-id" in h:
        add("hosting", "netlify", "Netlify", "server")
    if "vercel" in server or "x-vercel-id" in h:
        add("hosting", "vercel", "Vercel", "server")
    if "cloudflare" in server or "cf-ray" in h:
        add("cdn", "cloudflare", "Cloudflare", "server")
    return found


def summary(found: list) -> str:
    builders = [f["label"] for f in found if f["kind"] == "builder"]
    frameworks = [f["label"] for f in found if f["kind"] == "framework"]
    others = [f["label"] for f in found if f["kind"] in ("hosting", "cdn")]
    parts = builders[:1] or frameworks[:1]
    return " · ".join(parts + others)


def uses(found: list, key: str) -> bool:
    return any(f.get("key") == key for f in found or [])

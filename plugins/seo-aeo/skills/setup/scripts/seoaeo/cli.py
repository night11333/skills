"""명령줄 진입점. Claude가 단계마다 호출한다.

종료 코드: 0 성공 · 1 오류 · 3 아직 안 됨 (태그·사이트맵·키 파일이 홈페이지에서 아직 안 보임,
작업용 브라우저가 아직 준비되지 않음)
"""
from __future__ import annotations

import argparse
import sys
import time
import traceback
import webbrowser
from pathlib import Path
from urllib.parse import urljoin

from . import __version__, browser, generate, indexnow, net, platform, report
from .audit import ENGINE_NAMES, VERIFY_META, AuditResult, host_of, read_sitemap, run_audit
from .htmlparse import parse
from .state import State
from .util import (
    normalize_url,
    now_str,
    read_json,
    remember_alias,
    root_url,
    site_dir,
    today,
    write_json,
)

NOT_YET = 3
ENGINES = ("google", "naver", "bing")
ENGINE_LABELS = {"google": "구글 서치콘솔", "naver": "네이버 서치어드바이저", "bing": "빙 웹마스터 도구"}
FIELDS = ("registered", "verified", "sitemap_submitted", "rss_submitted", "indexing_requested")
FIELD_LABELS = {
    "registered": "사이트 등록",
    "verified": "소유확인",
    "sitemap_submitted": "사이트맵 제출",
    "rss_submitted": "RSS 제출",
    "indexing_requested": "색인 요청",
}
STATUS_TITLES = (("fail", "× 문제"), ("warn", "△ 개선"), ("info", "i 참고"))


class UserError(Exception):
    """사용자(Claude)에게 그대로 보여 줄 문제."""


# ---------------------------------------------------------------- 공통

def _say(line: str = "") -> None:
    print(line, flush=True)


def _setup_output() -> None:
    # 윈도우에서 출력이 cp949로 깨지지 않도록 UTF-8로 맞춘다
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def _load(args, need_audit: bool = True):
    d = site_dir(args.url, args.out)
    data = read_json(d / "audit.json")
    audit = AuditResult.from_dict(data) if isinstance(data, dict) else None
    if audit is None and need_audit:
        raise UserError(f"점검 결과가 없습니다. 먼저 audit 명령을 실행하세요 (결과 폴더: {d}).")
    return d, audit, State(d / "state.json")


def _site_url(args, audit, st: State) -> str:
    if audit is not None and audit.site_url:
        return audit.site_url
    if st.get("site_url"):
        return st.get("site_url")
    return root_url(args.url)


def _tokens(st: State) -> dict:
    engines = st.data.get("engines") or {}
    return {e: engines[e]["token"] for e in ENGINES if isinstance(engines.get(e), dict) and engines[e].get("token")}


def _relative(site_url: str, url: str) -> str:
    return url[len(site_url):] if url.startswith(site_url) else url


# ---------------------------------------------------------------- audit

def _print_audit(r: AuditResult) -> None:
    c = r.counts()
    _say(f"\n[점검 완료] {r.site_url}")
    _say(f"최종 주소(site_url): {r.site_url}   ← 다음 명령과 검색엔진 등록에 이 주소를 그대로 쓰세요")
    if root_url(r.input_url) != r.site_url:
        _say(f"  (입력한 주소 {r.input_url} 는 {r.site_url} 로 열립니다)")
    _say(f"제작 도구(추정): {platform.summary(r.platform) or '확인 못 함'}")
    _say(f"점수: {r.score} / 100  (× 문제 {c['fail']} · △ 개선 {c['warn']} · ○ 양호 {c['pass']} · i 참고 {c['info']})")
    for status, title in STATUS_TITLES:
        items = [x for x in r.checks if x.status == status]
        if not items:
            continue
        _say(f"\n{title} ({len(items)})")
        for x in items:
            _say(f"  - [{x.category}] {x.title}" + (f": {x.detail}" if x.detail else ""))
            if x.fix:
                _say(f"      방법: {x.fix}")
    passed = [x.title for x in r.checks if x.status == "pass"]
    if passed:
        _say(f"\n○ 양호 ({len(passed)}): " + ", ".join(passed))

    _say("\n[사이트 정보]")
    _say(f"- 제목: {r.title or '(없음)'}")
    _say(f"- 설명: {r.description or '(없음)'}")
    _say(f"- 사이트 이름: {r.site_name or '(없음)'}")
    if r.image:
        _say(f"- 대표 이미지: {r.image}")
    if r.phones:
        _say(f"- 전화 링크: {', '.join(r.phones)}")
    if r.org_info:
        shown = {k: v for k, v in r.org_info.items() if k != "sameAs"}
        if shown:
            _say("- 기존 사업장 구조화 데이터: " + ", ".join(f"{k}={v}" for k, v in shown.items()))
        if r.org_info.get("sameAs"):
            _say("- 기존 관련 채널: " + ", ".join(str(x) for x in r.org_info["sameAs"])[:300])
    if r.sitemaps:
        off = sum((r.sitemap_offhost or {}).values())
        extra = f" + 다른 주소 {off}개" if off else ""
        _say(f"- 사이트맵: {r.sitemaps[0]} (이 사이트 페이지 {len(r.sitemap_page_urls)}개{extra})")
    else:
        _say("- 사이트맵: 없음")
    if r.faq_url:
        _say(f"- FAQ 페이지: {r.faq_url}")
    _say(f"- RSS: {r.rss_url or '없음'}")
    _say("- 소유확인 태그: " + ", ".join(f"{ENGINE_NAMES[k]} {'있음' if v else '없음'}" for k, v in r.verification.items()))


def cmd_audit(args) -> int:
    _say(f"점검 중: {normalize_url(args.url)} (보통 20~60초)")
    r = run_audit(args.url)
    if not r.reachable:
        for c in r.checks:
            _say(f"× {c.title}: {c.detail}")
        return 1
    d = site_dir(r.site_url, args.out)
    write_json(d / "audit.json", r.to_dict())
    remember_alias(args.url, r.site_url, d.parent)
    st = State(d / "state.json")
    st.data.update({"site_url": r.site_url, "audited_at": r.checked_at, "score": r.score})
    st.save()
    _print_audit(r)
    _say(f"\n저장 위치: {d}")
    return 0


# ---------------------------------------------------------------- generate

def _print_files(files: dict, files_dir: Path, notes=()) -> None:
    _say(f"\n[파일 생성 완료] {files_dir}")
    for need, title in generate.NEED_TITLES.items():
        items = [v for _k, v in generate.ordered(files) if v.get("need") == need]
        if not items:
            continue
        _say(title)
        for v in items:
            name = f" [{v['file']}]" if v.get("file") else ""
            _say(f"  - {v.get('label')}{name}: {v.get('note', '')}")
    for n in notes:
        _say(f"메모: {n}")
    _say(f"넣는 방법 정리: {files_dir / '적용방법.txt'}")


def cmd_generate(args) -> int:
    d, audit, st = _load(args)
    biz_path = Path(args.business).expanduser() if args.business else d / "business.json"
    biz = None
    if biz_path.exists():
        biz = read_json(biz_path)
        if not isinstance(biz, dict):
            raise UserError(f"사업장 정보 파일을 읽지 못했습니다 (JSON 형식을 확인하세요): {biz_path}")
    elif args.business:
        raise UserError(f"사업장 정보 파일이 없습니다: {biz_path}")
    if biz is None:
        biz = st.get("business") or {}
        if not biz:
            _say("i 사업장 정보(business.json)가 없어 홈페이지에서 읽은 정보로만 만듭니다.")
    key = st.get("indexnow_key") or generate.new_indexnow_key()
    _say("페이지 정보를 모아 파일을 만드는 중입니다... (최대 2분)")
    result = generate.generate_all(audit, biz, d / "files", key, tokens=_tokens(st))
    st.data.update({
        "business": biz,
        "indexnow_key": key,
        "files": result["files"],
        "generated_at": now_str(),
        "page_count": len(result["pages"]),
    })
    st.save()
    _print_files(result["files"], d / "files", result["notes"])
    return 0


# ---------------------------------------------------------------- tags · check-tags

def cmd_tags(args) -> int:
    d, audit, st = _load(args, need_audit=False)
    given = {e: getattr(args, e) for e in ENGINES if getattr(args, e)}
    if not given and not args.show:
        raise UserError("--google, --naver, --bing 중 하나 이상에 코드(또는 meta 태그 전체)를 넣으세요. 저장된 태그만 보려면 --show")
    for e, value in given.items():
        token = generate.extract_token(value, VERIFY_META[e])
        if not token:
            raise UserError(f"{ENGINE_LABELS[e]} 코드를 읽지 못했습니다. content=\"...\" 안의 값만 넣어 보세요: {value[:120]}")
        eng = st.engine(e)
        if eng.get("token") and eng["token"] != token:
            _say(f"i {ENGINE_LABELS[e]}: 코드가 바뀌었습니다 ({eng['token']} → {token}). 홈페이지에도 새 코드를 넣어야 합니다.")
        eng.update({"token": token, "registered": True, "token_at": now_str()})
    if not st.get("site_url"):
        st.data["site_url"] = _site_url(args, audit, st)
    st.save()
    tokens = _tokens(st)
    if not tokens:
        _say("저장된 소유확인 코드가 없습니다.")
        _say("- 고른 검색엔진이 모두 이미 소유확인됐다면 태그는 넣지 않아도 됩니다 (files/적용방법.txt의 '꼭 할 것' 파일은 그대로 넣습니다).")
        _say("- 아직 코드를 받기 전이면 검색엔진 화면에서 받은 코드를 --google/--naver/--bing 으로 넣으세요.")
        return 0

    files_dir = d / "files"
    files_dir.mkdir(parents=True, exist_ok=True)
    snippet = generate.verification_snippet(tokens)
    (files_dir / "verification-tags.html").write_text(snippet, "utf-8")
    files = st.get("files") or {}
    files["verification"] = {"file": "verification-tags.html", "label": "검색엔진 소유확인 태그", "need": "필수",
                             "note": "검색엔진 등록(소유확인)에 꼭 필요합니다."}
    st.set("files", files)
    if audit is not None:
        generate.write_guide(files_dir, audit, files, st.get("indexnow_key"))

    _say("[소유확인 태그] 홈페이지 <head> 안에 아래를 그대로 넣습니다.\n")
    _say(snippet.rstrip())
    _say("\n빌더에 인증 코드만 넣는 칸이 있으면 아래 값만 넣습니다.")
    for e, t in tokens.items():
        _say(f"  - {ENGINE_NAMES[e]}: {t}")
    _say(f"\n저장: {files_dir / 'verification-tags.html'}")
    return 0


def live_tags(site_url: str):
    """홈페이지에 실제로 들어가 있는 소유확인 태그: {engine: [(값, 본문에 있는지)]}"""
    sep = "&" if "?" in site_url else "?"
    hdrs = {"Cache-Control": "no-cache", "Pragma": "no-cache"}
    resp = net.fetch(f"{site_url}{sep}seoaeo={int(time.time())}", headers=hdrs)
    if resp.status != 200:
        resp = net.fetch(site_url, headers=hdrs)
    if resp.status == 0:
        return None, resp
    page = parse(resp.text)
    found = {e: [(m.get("content", "").strip(), bool(m.get("_in_body"))) for m in page.meta_all(VERIFY_META[e])] for e in ENGINES}
    return found, resp


def cmd_check_tags(args) -> int:
    d, audit, st = _load(args, need_audit=False)
    site_url = _site_url(args, audit, st)
    expected = _tokens(st)
    found, resp = live_tags(site_url)
    if found is None:
        _say(f"× 홈페이지를 열지 못했습니다: {resp.error}")
        return 1
    _say(f"[소유확인 태그 확인] {site_url}  ({now_str()})")
    ok = True
    for e in ENGINES:
        vals = found.get(e, [])
        exp = expected.get(e)
        label = ENGINE_LABELS[e]
        if exp:
            hits = [v for v in vals if v[0] == exp]
            if hits:
                where = " (주의: <head>가 아니라 본문에 들어가 있습니다. 인식이 안 되면 <head>로 옮기세요)" if all(h[1] for h in hits) else ""
                _say(f"○ {label}: 홈페이지에서 확인됨{where}")
            else:
                ok = False
                other = f" (지금 홈페이지에 있는 다른 값: {', '.join(v[0] for v in vals)})" if vals else ""
                _say(f"× {label}: 아직 안 보입니다{other}")
        elif vals:
            _say(f"i {label}: 받은 코드 없음 (홈페이지에 이미 있는 값: {', '.join(v[0] for v in vals)})")
        else:
            _say(f"- {label}: 받은 코드 없음")
    if not expected:
        _say("저장된 코드가 없습니다. 소유확인이 이미 끝난 검색엔진뿐이면 이 확인은 필요 없습니다. "
             "아직이면 검색엔진 화면에서 코드를 받아 tags 명령으로 먼저 저장하세요.")
        return NOT_YET
    if not ok:
        _say("\n확인할 것:")
        _say("  - 편집기에서 '저장'뿐 아니라 '게시(발행)'까지 했는지")
        _say("  - 새 브랜치나 미리보기(Preview) 배포에만 반영되고 실제 주소에는 아직 안 올라갔는지 (기본 브랜치에 합쳐야 반영됨)")
        _say("  - 캐시 때문일 수 있으니 1~5분 뒤 다시 확인 (CDN을 쓰면 캐시 비우기)")
        _say("  - 태그를 <head> 안에 넣었는지")
        _say("  - www가 있는 주소와 없는 주소가 서로 다른 사이트로 운영되는지")
        return NOT_YET
    _say("\n모든 태그가 확인됩니다. 이제 각 검색엔진 화면에서 소유확인 버튼을 누르면 됩니다.")
    return 0


# ---------------------------------------------------------------- check-sitemap

def find_sitemaps(site_url: str):
    """(이 사이트 주소의 사이트맵 [{url, pages, offhost, declared}], robots.txt에 적힌 다른 주소의 사이트맵 [주소])

    pages: 이 사이트 주소인 페이지 수 · offhost: 다른 주소인 페이지 수 {도메인: 개수}
    """
    host = host_of(site_url)
    declared: list = []
    rr = net.fetch(urljoin(site_url, "/robots.txt"), timeout=10, headers={"Cache-Control": "no-cache"})
    if rr.status == 200:
        body = rr.text
        if not net.looks_like_html(body):
            for line in body.splitlines():
                k, _, v = line.partition(":")
                if k.strip().lower() == "sitemap" and v.strip():
                    declared.append(v.strip())
    off_declared = [u for u in declared if host_of(u) != host]
    own_declared = [u for u in declared if u not in off_declared]
    defaults = [urljoin(site_url, p) for p in ("/sitemap.xml", "/sitemap_index.xml", "/wp-sitemap.xml")]
    found: list = []
    for url in list(dict.fromkeys(own_declared + defaults)):
        urls = read_sitemap(url)
        if urls is not None:
            offhost: dict = {}
            for u in urls:
                h = host_of(u)
                if h != host:
                    offhost[h] = offhost.get(h, 0) + 1
            found.append({"url": url, "pages": len(urls) - sum(offhost.values()), "offhost": offhost,
                          "declared": url in own_declared})
            if len(found) >= 3 or url not in own_declared:
                break
    return found, off_declared


def cmd_check_sitemap(args) -> int:
    d, audit, st = _load(args, need_audit=False)
    site_url = _site_url(args, audit, st)
    found, off_declared = find_sitemaps(site_url)
    _say(f"[사이트맵 확인] {site_url}")
    for u in off_declared:
        _say(f"△ robots.txt의 Sitemap 줄이 다른 주소를 가리킵니다: {u}")
        _say("  검색엔진 등록 화면에는 이 사이트 주소의 사이트맵만 제출할 수 있습니다.")
    if not found:
        _say(f"× {site_url} 에서 사이트맵을 찾지 못했습니다.")
        _say("  생성한 sitemap.xml을 사이트 최상위에 올리거나, 빌더의 사이트맵 기능을 켠 뒤 다시 확인하세요.")
        return NOT_YET
    usable: list = []
    for sm in found:
        note = " · robots.txt에 적혀 있음" if sm["declared"] else ""
        off = sum(sm["offhost"].values())
        hosts = ", ".join(h or "도메인이 빠진 주소" for h in sm["offhost"])
        if not off:
            _say(f"○ {sm['url']} (페이지 {sm['pages']}개{note})")
            usable.append(sm)
        elif sm["pages"]:
            _say(f"△ {sm['url']} (페이지 {sm['pages'] + off}개 중 {off}개가 다른 주소: {hosts}{note})")
            usable.append(sm)
        else:
            _say(f"× {sm['url']} (페이지 {off}개 모두 이 사이트가 아닌 다른 주소: {hosts}{note})")
    if not usable:
        _say("\n이 사이트맵은 지금 제출해도 검색엔진이 받지 않습니다('허용되지 않는 URL').")
        _say(f"  사이트의 기본 주소 설정을 고쳐 사이트맵 안 주소가 {site_url} 로 시작하게 한 뒤 다시 확인하세요.")
        return NOT_YET
    best = usable[0]["url"]
    st.set("sitemap_url", best)
    _say(f"\n제출할 사이트맵: {best}")
    _say(f"  구글 서치콘솔·네이버 입력칸에는 도메인 뒷부분만: {_relative(site_url, best)}")
    _say(f"  빙에는 전체 주소: {best}")
    if usable[0]["offhost"]:
        _say("  주의: 다른 주소인 페이지는 검색엔진이 빼고 받습니다. 사이트 기본 주소 설정을 고치세요.")
    return 0


# ---------------------------------------------------------------- mark · indexnow

def cmd_mark(args) -> int:
    d, audit, st = _load(args, need_audit=False)
    eng = st.engine(args.engine)
    value = not args.off
    eng[args.field] = value
    eng[f"{args.field}_at"] = now_str() if value else ""
    if value and args.field != "registered":
        eng["registered"] = True
    if not st.get("site_url"):
        st.data["site_url"] = _site_url(args, audit, st)
    st.save()
    _say(f"○ {ENGINE_LABELS[args.engine]} · {FIELD_LABELS[args.field]}: {'완료' if value else '취소'}로 기록했습니다.")
    return 0


def _urls_for_indexnow(d: Path, audit, st: State, site_url: str) -> list:
    sm = st.get("sitemap_url")
    if sm:
        urls = read_sitemap(sm)
        if urls:
            return urls
    if audit is not None and audit.sitemap_page_urls:
        return audit.sitemap_page_urls
    pages = read_json(d / "pages.json", []) or []
    urls = [p.get("url") for p in pages if isinstance(p, dict) and p.get("url")]
    return urls or [site_url]


def cmd_indexnow(args) -> int:
    d, audit, st = _load(args, need_audit=False)
    site_url = _site_url(args, audit, st)
    key = st.get("indexnow_key")
    if not key:
        raise UserError("IndexNow 키가 없습니다. 먼저 generate 명령을 실행하세요.")
    if st.get("indexnow_sent") == today() and not args.force:
        _say(f"i 오늘({today()}) 이미 보냈습니다. 다시 보내려면 --force 를 붙이세요.")
        return 0
    if not indexnow.key_is_live(site_url, key):
        _say(f"× 키 파일이 홈페이지에 없습니다: {indexnow.key_url(site_url, key)}")
        _say(f"  결과 폴더의 files/{key}.txt 를 사이트 최상위에 올린 뒤 다시 실행하세요.")
        _say("  파일을 올릴 수 없는 빌더(아임웹·윅스 등)라면 이 단계는 건너뛰어도 됩니다.")
        return NOT_YET
    urls = _urls_for_indexnow(d, audit, st, site_url)
    results, n = indexnow.submit(site_url, key, urls)
    _say(f"[IndexNow] 페이지 주소 {n}개를 알렸습니다.")
    for name, res in results.items():
        _say(f"{'○' if res['ok'] else '×'} {name}: {res['text']} (HTTP {res['code']})")
    if any(res["ok"] for res in results.values()):
        st.data.update({"indexnow_sent": today(), "indexnow_results": results})
        st.save()
        return 0
    return 1


# ---------------------------------------------------------------- report · status

def cmd_report(args) -> int:
    d, audit, st = _load(args, need_audit=not args.refresh)
    if args.refresh:
        url = audit.site_url if audit is not None else args.url
        _say(f"다시 점검하는 중: {normalize_url(url)} (보통 20~60초)")
        fresh = run_audit(url)
        if fresh.reachable:
            if audit is None:
                d = site_dir(fresh.site_url, args.out)
                remember_alias(args.url, fresh.site_url, d.parent)
                st = State(d / "state.json")
            audit = fresh
            write_json(d / "audit.json", audit.to_dict())
            st.data.update({"site_url": audit.site_url, "audited_at": audit.checked_at, "score": audit.score})
            st.save()
        elif audit is None:
            _say("× 홈페이지에 접속하지 못했습니다.")
            return 1
        else:
            _say("△ 다시 점검하지 못해 이전 점검 결과로 리포트를 만듭니다.")
    path = report.save_report(audit, d, st.data)
    c = audit.counts()
    _say(f"○ 리포트: {path}")
    _say(f"  점수 {audit.score} / 100 (× 문제 {c['fail']} · △ 개선 {c['warn']} · ○ 양호 {c['pass']} · i 참고 {c['info']})")
    if args.open:
        try:
            webbrowser.open(path.resolve().as_uri())
        except Exception:
            _say("  (브라우저로 열지 못했습니다. 위 파일을 직접 열어 주세요)")
    return 0


def _next_step(audit, st: State) -> str:
    if audit is None:
        return "audit (홈페이지 점검)"
    if not st.get("generated_at"):
        return "사업장 정보 확인 → generate (파일 만들기)"
    engines = st.data.get("engines") or {}

    def e(key):
        v = engines.get(key)
        return v if isinstance(v, dict) else {}

    started = [k for k in ENGINES if e(k).get("token") or e(k).get("verified")]
    unverified = [ENGINE_LABELS[k] for k in ENGINES if e(k).get("token") and not e(k).get("verified")]
    unsent = [ENGINE_LABELS[k] for k in ENGINES if e(k).get("verified") and not e(k).get("sitemap_submitted")]
    not_started = [ENGINE_LABELS[k] for k in ENGINES if k not in started]
    if not started:
        return "등록 허락 받기 → 검색엔진에 사이트 등록하고 소유확인 코드 받기"
    if unverified:
        return "홈페이지에 태그 넣기 → check-tags → 소유확인: " + ", ".join(unverified)
    if unsent:
        return "check-sitemap → 사이트맵 제출: " + ", ".join(unsent)
    if not_started:
        return "(원하면) 남은 검색엔진 등록: " + ", ".join(not_started) + " / 아니면 report --refresh"
    if not st.get("indexnow_sent"):
        return "(선택) IndexNow → report --refresh"
    return "report --refresh (마무리 리포트)"


def cmd_status(args) -> int:
    d, audit, st = _load(args, need_audit=False)
    site_url = _site_url(args, audit, st)
    _say(f"[진행 상황] {site_url}")
    _say(f"결과 폴더: {d}")
    _say(f"- 점검: {audit.checked_at} · 점수 {audit.score} / 100" if audit is not None else "- 점검: 아직 안 함")
    _say(f"- 파일 생성: {st.get('generated_at') or '아직 안 함'}")
    engines = st.data.get("engines") or {}
    for key in ENGINES:
        eng = engines.get(key) if isinstance(engines.get(key), dict) else {}
        parts = [f"코드 {'○' if eng.get('token') else '-'}"]
        parts += [f"{FIELD_LABELS[f]} {'○' if eng.get(f) else '-'}" for f in ("verified", "sitemap_submitted", "indexing_requested")]
        if key == "naver":
            parts.append(f"RSS 제출 {'○' if eng.get('rss_submitted') else '-'}")
        _say(f"- {ENGINE_LABELS[key]}: " + " · ".join(parts))
    sitemap = st.get("sitemap_url") or (audit.sitemaps[0] if audit is not None and audit.sitemaps else "")
    _say(f"- 사이트맵: {sitemap or '없음'}")
    _say(f"- IndexNow: {st.get('indexnow_sent') or '보낸 적 없음'}")
    _say(f"다음 할 일: {_next_step(audit, st)}")
    return 0


# ---------------------------------------------------------------- 작업용 브라우저

def cmd_browser_status(args) -> int:
    return browser.print_status(_say)


def cmd_browser_setup(args) -> int:
    if not args.yes:
        return browser.print_plan(_say, args.dir)
    return browser.install(_say, args.dir)


def cmd_browser(args) -> int:  # main()에서 바로 처리한다 (CLI 인자를 그대로 넘기기 위해)
    return browser.run(list(args.cli_args or []), _say)


# ---------------------------------------------------------------- 명령 정의

def build_parser() -> argparse.ArgumentParser:
    p = argparse.ArgumentParser(prog="seo_aeo.py", description="홈페이지 SEO·AEO 셋팅 도구 (Claude Code 스킬용)")
    p.add_argument("--version", action="version", version=__version__)
    sub = p.add_subparsers(dest="cmd", required=True, metavar="<명령>")

    def add(name: str, func, help_text: str):
        sp = sub.add_parser(name, help=help_text, description=help_text)
        sp.add_argument("url", help="홈페이지 주소 (점검 뒤에는 출력된 site_url)")
        sp.add_argument("--out", help="결과 폴더 (기본: 사용자 폴더의 seo-aeo-output)")
        sp.set_defaults(func=func)
        return sp

    add("audit", cmd_audit, "홈페이지 점검")
    g = add("generate", cmd_generate, "최적화 파일 만들기 (robots.txt·sitemap.xml·llms.txt·구조화 데이터·IndexNow 키)")
    g.add_argument("--business", help="사업장 정보 JSON 파일 (기본: 결과 폴더의 business.json)")
    t = add("tags", cmd_tags, "검색엔진 소유확인 코드 저장 + 태그 만들기")
    for e in ENGINES:
        t.add_argument(f"--{e}", help=f"{ENGINE_LABELS[e]} 코드 또는 meta 태그 전체")
    t.add_argument("--show", action="store_true", help="저장된 태그만 다시 보여 주기")
    add("check-tags", cmd_check_tags, "홈페이지에 소유확인 태그가 들어갔는지 확인 (모두 확인되면 0, 아니면 3)")
    add("check-sitemap", cmd_check_sitemap, "제출할 사이트맵 찾기 (제출할 수 있으면 0, 없거나 안의 주소가 다른 주소면 3)")
    m = add("mark", cmd_mark, "검색엔진 화면 작업 결과 기록")
    m.add_argument("engine", choices=ENGINES)
    m.add_argument("field", choices=FIELDS)
    m.add_argument("--off", action="store_true", help="기록 취소")
    i = add("indexnow", cmd_indexnow, "IndexNow로 빙·네이버에 페이지 알리기 (키 파일이 홈페이지에 있어야 함)")
    i.add_argument("--force", action="store_true", help="오늘 이미 보냈어도 다시 보내기")
    r = add("report", cmd_report, "점검 리포트(report.html) 만들기")
    r.add_argument("--refresh", action="store_true", help="홈페이지를 다시 점검한 뒤 만들기")
    r.add_argument("--open", action="store_true", help="만든 리포트를 브라우저로 열기")
    add("status", cmd_status, "진행 상황과 다음 할 일 보기")

    bs = sub.add_parser("browser-status", help="작업용 브라우저 준비 상태 (준비됐으면 0, 아니면 3)",
                        description="Node.js·크롬·Playwright CLI가 준비됐는지 확인합니다. 아무것도 내려받지 않습니다.")
    bs.add_argument("--out", help=argparse.SUPPRESS)  # 사이트 명령처럼 붙여도 오류가 나지 않게 (쓰지 않음)
    bs.set_defaults(func=cmd_browser_status)
    su = sub.add_parser("browser-setup", help="작업용 브라우저 내려받기 계획 보기 (--yes: 허락받은 뒤 실제로 내려받기)",
                        description=f"--yes 없이: 무엇을 어디서 얼마나 내려받는지 보여 주기만 합니다 (종료 코드 3). "
                                    f"--yes: npm 공식 저장소에서 Playwright CLI {browser.VERSION}을 내려받습니다. "
                                    f"사용자가 채팅에서 허락한 뒤에만 --yes를 붙이세요.")
    su.add_argument("--yes", action="store_true", help="사용자 허락을 받았으니 실제로 내려받기")
    su.add_argument("--dir", help="설치 폴더 (사용자에게 물어본 폴더. 없으면 기본 위치 ~/.seo-aeo-skill 또는 전에 고른 폴더)")
    su.add_argument("--out", help=argparse.SUPPRESS)
    su.set_defaults(func=cmd_browser_setup)
    br = sub.add_parser("browser", help="작업용 브라우저 조작 (Playwright CLI 명령을 그대로 전달. 예: browser open <주소>, browser snapshot)",
                        description="Playwright CLI 명령을 작업용 세션·전용 프로필로 실행합니다. 명령 목록: browser --help")
    br.add_argument("cli_args", nargs=argparse.REMAINDER)
    br.set_defaults(func=cmd_browser)
    return p


def main(argv=None) -> int:
    _setup_output()
    argv = list(sys.argv[1:] if argv is None else argv)
    if argv and argv[0] == "browser":
        # 'browser' 뒤의 인자는 Playwright CLI에 그대로 넘긴다 (--help 등을 여기서 가로채지 않도록)
        try:
            return int(browser.run(argv[1:], _say) or 0)
        except KeyboardInterrupt:
            _say("중단했습니다.")
            return 130
    args = build_parser().parse_args(argv)
    try:
        return int(args.func(args) or 0)
    except UserError as e:
        _say(f"× {e}")
        return 1
    except KeyboardInterrupt:
        _say("중단했습니다.")
        return 130
    except Exception as e:  # 원인을 찾을 수 있게 전체 오류를 보여 준다
        _say(f"× 예상하지 못한 오류: {type(e).__name__}: {e}")
        traceback.print_exc()
        return 1

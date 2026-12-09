"""HTTP 요청 도우미 (파이썬 기본 urllib만 사용)."""
from __future__ import annotations

import codecs
import gzip
import json
import re
import ssl
import time
import urllib.error
import urllib.request
import zlib
from dataclasses import dataclass, field
from functools import lru_cache

BROWSER_UA = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
)

# 서버·보안 설정이 검색엔진/AI 크롤러를 막는지 확인할 때 쓰는 공개 User-Agent
BOT_UAS = {
    "Googlebot": "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
    "Yeti": "Mozilla/5.0 (compatible; Yeti/1.1; +https://naver.me/spd)",
    "Bingbot": "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)",
    "GPTBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; GPTBot/1.2; +https://openai.com/gptbot)",
    "OAI-SearchBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot)",
    "ClaudeBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; ClaudeBot/1.0; +claudebot@anthropic.com)",
    "PerplexityBot": "Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)",
}

TIMEOUT = 15
MAX_BYTES = 8 * 1024 * 1024


@dataclass
class Response:
    url: str
    status: int = 0  # 0 = 접속 실패
    headers: dict = field(default_factory=dict)  # 키는 소문자
    body: bytes = b""
    elapsed_ms: int = 0
    insecure: bool = False  # 인증서 검증을 끄고 받았는지
    error: str = ""

    def header(self, name: str, default: str = "") -> str:
        return self.headers.get(name.lower(), default)

    @property
    def text(self) -> str:
        return decode_body(self.body, self.header("content-type"))


@lru_cache(maxsize=2)
def _context(verify: bool) -> ssl.SSLContext:
    ctx = ssl.create_default_context()
    if not verify:
        ctx.check_hostname = False
        ctx.verify_mode = ssl.CERT_NONE
        return ctx
    try:  # certifi가 설치돼 있으면 함께 쓴다 (맥 python.org 설치본 등)
        import certifi  # type: ignore

        ctx.load_verify_locations(certifi.where())
    except Exception:
        pass
    strict = int(getattr(ssl, "VERIFY_X509_STRICT", 0))
    if strict:  # 파이썬 3.13의 엄격 검사를 꺼서 브라우저와 비슷하게 판단한다
        ctx.verify_flags = int(ctx.verify_flags) & ~strict
    return ctx


@lru_cache(maxsize=2)
def _opener(verify: bool) -> urllib.request.OpenerDirector:
    return urllib.request.build_opener(urllib.request.HTTPSHandler(context=_context(verify)))


def _ms(t0: float) -> int:
    return int((time.monotonic() - t0) * 1000)


def _decompress(data: bytes, encoding: str) -> bytes:
    enc = (encoding or "").lower()
    try:
        if "gzip" in enc or data[:2] == b"\x1f\x8b":
            return gzip.decompress(data)
        if "deflate" in enc:
            try:
                return zlib.decompress(data)
            except zlib.error:
                return zlib.decompress(data, -zlib.MAX_WBITS)
    except Exception:
        pass
    return data


def _is_ssl_error(exc: BaseException) -> bool:
    if isinstance(exc, (ssl.SSLError, ssl.CertificateError)):
        return True
    return isinstance(getattr(exc, "reason", None), (ssl.SSLError, ssl.CertificateError))


def _from_http_error(e: urllib.error.HTTPError, url: str, t0: float, verify: bool) -> Response:
    try:
        body = e.read(MAX_BYTES)
    except Exception:
        body = b""
    hd = {k.lower(): v for k, v in (e.headers.items() if e.headers else [])}
    return Response(e.geturl() or url, e.code, hd, _decompress(body, hd.get("content-encoding", "")), _ms(t0), not verify)


def request(url: str, *, ua: str = BROWSER_UA, method: str = "GET", data: bytes | None = None,
            headers: dict | None = None, timeout: float = TIMEOUT, verify: bool = True) -> Response:
    """요청을 보내고 Response를 돌려준다. 예외를 던지지 않는다 (실패하면 status=0).

    인증서 중간 체인이 빠진 사이트는 브라우저에선 열려도 파이썬에선 실패하므로,
    한 번 더 검증 없이 받아 점검은 계속하고 insecure=True로 표시한다.
    """
    hdrs = {
        "User-Agent": ua,
        "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8",
        "Accept-Encoding": "gzip, deflate",
    }
    if headers:
        hdrs.update(headers)
    t0 = time.monotonic()
    try:
        req = urllib.request.Request(url, data=data, headers=hdrs, method=method)
        resp = _opener(verify).open(req, timeout=timeout)
    except urllib.error.HTTPError as e:
        return _from_http_error(e, url, t0, verify)
    except Exception as e:  # 접속 실패, 인증서 오류, 잘못된 주소 등
        if verify and _is_ssl_error(e):
            r = request(url, ua=ua, method=method, data=data, headers=headers, timeout=timeout, verify=False)
            r.insecure = True
            return r
        return Response(url, 0, {}, b"", _ms(t0), not verify, f"{type(e).__name__}: {e}")
    elapsed = _ms(t0)
    try:
        with resp:
            try:
                body = resp.read(MAX_BYTES)
            except Exception as e:  # 응답이 중간에 끊긴 경우 받은 만큼만 쓴다
                body = getattr(e, "partial", b"") or b""
            hd = {k.lower(): v for k, v in resp.headers.items()}
            return Response(resp.geturl(), resp.status, hd, _decompress(body, hd.get("content-encoding", "")), elapsed, not verify)
    except Exception as e:
        return Response(url, 0, {}, b"", elapsed, not verify, f"{type(e).__name__}: {e}")


def fetch(url: str, ua: str = BROWSER_UA, timeout: float = TIMEOUT, headers: dict | None = None) -> Response:
    return request(url, ua=ua, timeout=timeout, headers=headers)


def post_json(url: str, payload: dict, timeout: float = 20) -> Response:
    body = json.dumps(payload).encode("utf-8")
    return request(url, method="POST", data=body, timeout=timeout,
                   headers={"Content-Type": "application/json; charset=utf-8", "Accept": "*/*"})


@lru_cache(maxsize=1)
def local_ssl_broken() -> bool:
    """이 컴퓨터의 파이썬이 인증서를 아예 확인하지 못하는지 (맥 python.org 설치 직후 등)."""
    insecure = 0
    for test in ("https://www.google.com/robots.txt", "https://www.microsoft.com/robots.txt"):
        r = request(test, timeout=10)
        if r.status and not r.insecure:
            return False
        if r.status and r.insecure:
            insecure += 1
    return insecure == 2


# ---------------------------------------------------------------- 본문 글자 해석

_CHARSET_HEADER = re.compile(r"charset\s*=\s*[\"']?([\w\-:.]+)", re.I)
_META_CHARSET = re.compile(rb"""<meta[^>]+charset\s*=\s*["']?\s*([A-Za-z0-9_\-:.]+)""", re.I)
_ALIASES = {
    "euc-kr": "cp949", "euc_kr": "cp949", "euckr": "cp949", "ks_c_5601-1987": "cp949", "ksc5601": "cp949",
    "x-windows-949": "cp949", "windows-949": "cp949", "unicode": "utf-8", "utf8": "utf-8",
}


def _encoding(name: str) -> str | None:
    n = (name or "").strip().strip("\"'").lower()
    n = _ALIASES.get(n, n)
    if not n:
        return None
    try:
        codecs.lookup(n)
        return n
    except LookupError:
        return None


def decode_body(data: bytes, content_type: str = "") -> str:
    if not data:
        return ""
    if data[:2] == b"\x1f\x8b":
        try:
            data = gzip.decompress(data)
        except Exception:
            pass
    if data[:3] == b"\xef\xbb\xbf":
        return data[3:].decode("utf-8", errors="replace")
    enc = None
    m = _CHARSET_HEADER.search(content_type or "")
    if m:
        enc = _encoding(m.group(1))
    if not enc:
        m2 = _META_CHARSET.search(data[:4096])
        if m2:
            enc = _encoding(m2.group(1).decode("ascii", "ignore"))
    if enc:
        return data.decode(enc, errors="replace")
    for cand in ("utf-8", "cp949"):
        try:
            return data.decode(cand)
        except UnicodeDecodeError:
            continue
    return data.decode("utf-8", errors="replace")


def looks_like_html(text: str) -> bool:
    head = (text or "")[:600].lower()
    return "<html" in head or "<!doctype html" in head or "<head" in head

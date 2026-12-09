"""경로·시간·JSON 등 공통 도우미."""
from __future__ import annotations

import datetime as _dt
import json
import os
import re
from pathlib import Path
from urllib.parse import urlparse


def now_str() -> str:
    return _dt.datetime.now().strftime("%Y-%m-%d %H:%M:%S")


def today() -> str:
    return _dt.date.today().isoformat()


def short(text: str, n: int = 60) -> str:
    text = (text or "").strip()
    return text if len(text) <= n else text[: n - 1] + "…"


def safe_name(text: str) -> str:
    return re.sub(r"[^0-9A-Za-z._-]+", "_", text or "").strip("_") or "site"


def normalize_url(raw: str) -> str:
    """사용자가 입력한 주소를 https://host/path 형태로 맞춘다."""
    raw = (raw or "").strip().strip('"').strip("'")
    if not re.match(r"^https?://", raw, re.I):
        raw = "https://" + raw
    p = urlparse(raw)
    path = p.path or "/"
    return f"{p.scheme.lower()}://{p.netloc.lower()}{path}" + (f"?{p.query}" if p.query else "")


def root_url(url: str) -> str:
    p = urlparse(normalize_url(url))
    return f"{p.scheme}://{p.netloc}/"


def site_key(url: str) -> str:
    """결과 폴더 이름. www 유무가 달라도 같은 폴더를 쓴다. 한글 도메인은 퓨니코드(xn--…)로 바꾼다."""
    host = (urlparse(normalize_url(url)).hostname or "site").lower()
    if host.startswith("www."):
        host = host[4:]
    try:
        host = host.encode("idna").decode("ascii")
    except UnicodeError:
        pass
    return safe_name(host)


def read_json(path, default=None):
    try:
        return json.loads(Path(path).read_text("utf-8-sig"))  # 메모장·PowerShell이 붙이는 BOM도 읽는다
    except Exception:
        return default


def write_json(path, data) -> None:
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), "utf-8")


def output_base(out: str | None = None) -> Path:
    """결과 폴더 위치: --out > 환경변수 SEO_AEO_OUTPUT > 사용자 폴더/seo-aeo-output
    (Claude Code를 어느 폴더에서 열어도 같은 곳을 쓰도록 사용자 폴더를 기본으로 한다)"""
    chosen = out or os.environ.get("SEO_AEO_OUTPUT")
    if chosen:
        return Path(chosen).expanduser().resolve()
    return (Path.home() / "seo-aeo-output").resolve()


def _has_record(d: Path) -> bool:
    return (d / "audit.json").exists() or (d / "state.json").exists()


def _find_existing(base: Path, key: str) -> Path | None:
    direct = base / key
    if _has_record(direct):
        return direct
    alias = read_json(base / "aliases.json", {}) or {}
    if key in alias and _has_record(base / safe_name(alias[key])):
        return base / safe_name(alias[key])
    return None


def site_dir(url: str, out: str | None = None) -> Path:
    """사이트 결과 폴더. 기록이 있는 폴더를 먼저 찾는다.
    예전 버전이 쓰던 '현재 폴더/seo-aeo-output'에만 기록이 있으면 그 폴더를 이어서 쓴다."""
    base = output_base(out)
    key = site_key(url)
    found = _find_existing(base, key)
    if found:
        return found
    if not out and not os.environ.get("SEO_AEO_OUTPUT"):
        legacy = (Path.cwd() / "seo-aeo-output").resolve()
        if legacy != base:
            found = _find_existing(legacy, key)
            if found:
                return found
    return base / key


def remember_alias(input_url: str, final_url: str, base) -> None:
    """입력한 주소와 실제 주소의 도메인이 다르면 연결해 둔다 (다음 명령에서 어느 주소를 써도 찾도록).
    base: 사이트 폴더가 들어 있는 결과 폴더"""
    a, b = site_key(input_url), site_key(final_url)
    if a == b:
        return
    path = Path(base) / "aliases.json"
    data = read_json(path, {}) or {}
    data[a] = b
    write_json(path, data)

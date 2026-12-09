"""점검 결과 HTML 리포트."""
from __future__ import annotations

from html import escape
from pathlib import Path

from . import platform
from .audit import CATEGORIES, AuditResult
from .generate import ordered
from .util import now_str

ICONS = {"pass": ("○", "양호"), "warn": ("△", "개선"), "fail": ("×", "문제"), "info": ("i", "참고")}
ENGINE_LABELS = {"google": "구글 서치콘솔", "naver": "네이버 서치어드바이저", "bing": "빙 웹마스터 도구"}
NEED_CLASS = {"필수": "fail", "권장": "warn", "선택": "info", "불필요": "pass"}

CSS = """
:root{--bg:#f6f7f9;--card:#fff;--text:#1d2129;--muted:#667085;--line:#e4e7ec;
--pass:#12805c;--warn:#b54708;--fail:#c4320a;--info:#3e63dd;--accent:#1f4fd1}
@media (prefers-color-scheme:dark){:root{--bg:#111318;--card:#1a1d24;--text:#e6e8ec;--muted:#98a2b3;
--line:#2c313c;--pass:#3ccb7f;--warn:#fdb022;--fail:#f97066;--info:#84adff;--accent:#84adff}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--text);font:15px/1.6 "Malgun Gothic","Apple SD Gothic Neo",system-ui,sans-serif}
main{max-width:960px;margin:0 auto;padding:28px 16px 60px}
h1{font-size:22px;margin:0 0 4px}
h2{font-size:17px;margin:32px 0 10px}
.muted{color:var(--muted)}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px 20px}
.top{display:flex;gap:20px;align-items:center;flex-wrap:wrap}
.score{font-size:44px;font-weight:700;line-height:1;color:var(--accent)}
.score small{font-size:16px;color:var(--muted);font-weight:400}
.chips{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}
.chip{border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:13px}
table{width:100%;border-collapse:collapse}
th,td{text-align:left;padding:10px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{font-size:13px;color:var(--muted);font-weight:600}
tr:last-child td{border-bottom:none}
.st{font-weight:700;white-space:nowrap}
.pass{color:var(--pass)}.warn{color:var(--warn)}.fail{color:var(--fail)}.info{color:var(--info)}
.fix{margin-top:4px;font-size:13.5px;color:var(--muted)}
.fix b{color:var(--text);font-weight:600}
code{font-family:Consolas,monospace;font-size:13px;word-break:break-all}
a{color:var(--accent);word-break:break-all}
"""


def _check_rows(audit: AuditResult, category: str) -> str:
    rows = []
    order = {"fail": 0, "warn": 1, "info": 2, "pass": 3}
    for c in sorted((c for c in audit.checks if c.category == category), key=lambda c: order.get(c.status, 9)):
        icon, label = ICONS.get(c.status, ("?", c.status))
        fix = f'<div class="fix"><b>방법</b> {escape(c.fix)}</div>' if c.fix and c.status != "pass" else ""
        rows.append(
            f'<tr><td class="st {c.status}">{icon} {label}</td>'
            f"<td><b>{escape(c.title)}</b><div>{escape(c.detail)}</div>{fix}</td></tr>"
        )
    if not rows:
        return ""
    return f'<h2>{escape(category)}</h2><div class="card"><table>{"".join(rows)}</table></div>'


def _engine_table(state: dict | None) -> str:
    engines = (state or {}).get("engines") or {}
    if not any(isinstance(v, dict) and v for v in engines.values()):
        return ""

    def mark(v):
        return '<span class="pass">○ 완료</span>' if v else '<span class="muted">-</span>'

    rows = []
    for key, label in ENGINE_LABELS.items():
        e = engines.get(key) or {}
        extra = [name for flag, name in (("rss_submitted", "RSS 제출"), ("indexing_requested", "색인 요청")) if e.get(flag)]
        rows.append(
            f"<tr><td><b>{label}</b></td><td>{mark(e.get('registered') or e.get('token') or e.get('verified'))}</td>"
            f"<td>{mark(e.get('verified'))}</td><td>{mark(e.get('sitemap_submitted'))}</td>"
            f"<td>{escape(', '.join(extra)) or '-'}</td></tr>"
        )
    return (
        '<h2>검색엔진 등록 현황</h2><div class="card"><table>'
        "<tr><th>검색엔진</th><th>사이트 등록</th><th>소유확인</th><th>사이트맵 제출</th><th>기타</th></tr>"
        f'{"".join(rows)}</table></div>'
    )


def _bot_table(audit: AuditResult) -> str:
    if not audit.bot_status:
        return ""
    cells = []
    for bot, code in audit.bot_status.items():
        cls = "pass" if code == 200 and audit.status_code == 200 else "warn"
        cells.append(f'<tr><td>{escape(bot)}</td><td class="{cls}">{code or "연결 끊김"}</td></tr>')
    return (
        '<h2>로봇 이름으로 접속했을 때 응답</h2><div class="card"><table>'
        f'<tr><th>로봇</th><th>응답 코드</th></tr>{"".join(cells)}</table>'
        '<div class="fix">200이 아니면 서버·CDN 보안 설정이 해당 로봇을 막고 있을 수 있습니다.</div></div>'
    )


def _files_list(state: dict | None, out_dir: Path) -> str:
    files = (state or {}).get("files") or {}
    if not files:
        return ""
    rows = []
    for _key, v in ordered(files):
        name = v.get("file") or ""
        exists = bool(name) and (out_dir / "files" / name).exists()
        link = f'<a href="files/{escape(name)}">{escape(name)}</a>' if exists else escape(name or "")
        need = v.get("need", "")
        rows.append(
            f'<tr><td class="st {NEED_CLASS.get(need, "info")}">{escape(need)}</td>'
            f'<td><b>{escape(v.get("label", ""))}</b> {link}<div class="fix">{escape(v.get("note", ""))}</div></td></tr>'
        )
    guide = '<div class="fix">넣는 방법: <a href="files/적용방법.txt">적용방법.txt</a></div>' if (out_dir / "files" / "적용방법.txt").exists() else ""
    return f'<h2>홈페이지에 적용할 파일</h2><div class="card"><table>{"".join(rows)}</table>{guide}</div>'


def save_report(audit: AuditResult, out_dir: Path, state: dict | None = None) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    counts = audit.counts()
    chips = "".join(
        f'<span class="chip {k}">{ICONS[k][0]} {ICONS[k][1]} {counts.get(k, 0)}</span>' for k in ("fail", "warn", "pass", "info")
    )
    sections = "".join(_check_rows(audit, cat) for cat in CATEGORIES)
    plat = platform.summary(audit.platform)
    plat_line = f'<div class="muted">제작 도구(추정): {escape(plat)}</div>' if plat else ""
    page = f"""<!DOCTYPE html>
<html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>SEO·AEO 점검 리포트 - {escape(audit.host or audit.input_url)}</title>
<style>{CSS}</style></head>
<body><main>
<h1>SEO·AEO 점검 리포트</h1>
<div class="muted">{escape(audit.site_url or audit.input_url)} · 점검 {escape(audit.checked_at or now_str())}</div>
{plat_line}
<div class="card top" style="margin-top:16px">
  <div class="score">{audit.score}<small> / 100</small></div>
  <div><div><b>{escape(audit.title or "(제목 없음)")}</b></div>
  <div class="muted">{escape(audit.description or "")}</div>
  <div class="chips">{chips}</div></div>
</div>
{_engine_table(state)}
{sections}
{_bot_table(audit)}
{_files_list(state, out_dir)}
<p class="muted" style="margin-top:28px">점수는 확인 항목 중 양호 1점, 개선 0.5점으로 계산한 참고 지표입니다.
검색 노출 순위는 콘텐츠 품질과 신뢰도가 함께 좌우합니다.</p>
</main></body></html>
"""
    path = out_dir / "report.html"
    path.write_text(page, "utf-8")
    return path

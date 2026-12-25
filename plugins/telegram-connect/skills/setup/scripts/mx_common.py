"""미니AX 스킬 공통 부품.

원본은 저장소의 shared/mx_common.py 하나다. 스킬마다 scripts/ 안에 같은 파일을 복사해 두고,
고친 뒤에는 `python tools/sync_common.py` 로 다시 복사한다. 스킬 폴더의 사본을 직접 고치지 않는다.

들어 있는 것
- .env 읽고 쓰기 (값은 화면에 내지 않는다)
- 키 입력 창: 새 검은 창을 띄워 키를 가려서(****) 받고 .env 에 바로 적는다
- 작업용 브라우저: 플레이라이트로 평소 크롬과 따로 뜨는 창을 열고 누르고 채운다
"""
from __future__ import annotations

import json
import os
import re
import shutil
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path

IS_WIN = os.name == "nt"
IS_MAC = sys.platform == "darwin"

# 미니AX 스킬들이 함께 쓰는 폴더. 작업용 브라우저의 로그인 정보도 여기 남아서 스킬끼리 같이 쓴다.
HOME = Path.home() / ".miniax-skills"
JOBS = HOME / "jobs"
PROFILE_DIR = HOME / "browser-profile"
WEB_STATE = HOME / "web.json"
# 작업용 브라우저 포트. 9330~9339(네이버 올리기 등이 쓰는 자리)와 naver-blog 의 9241 을 피한다.
WEB_PORTS = list(range(9251, 9260))
UA = "miniax-skills/1.0"


class Stop(Exception):
    """사용자에게 그대로 보여 줄 까닭과 함께 멈춘다."""


def say(msg: str = "") -> None:
    print(msg, flush=True)


def run_main(handlers: dict, argv: list[str] | None = None) -> None:
    """`스크립트 <명령> [인자...]` 모양을 받아 handlers[명령](인자 목록)을 부른다."""
    if IS_WIN:
        for s in (sys.stdout, sys.stderr):
            try:
                s.reconfigure(encoding="utf-8")
            except Exception:
                pass
    args = list(sys.argv[1:] if argv is None else argv)
    if not args or args[0] not in handlers:
        say("명령: " + ", ".join(sorted(k for k in handlers if not k.startswith("_"))))
        sys.exit(2)
    try:
        code = handlers[args[0]](args[1:])
    except Stop as e:
        say(f"멈춤: {e}")
        sys.exit(3)
    sys.exit(code or 0)


# ───────────────────────── .env ─────────────────────────
LINE_RE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$")


def env_path(folder: str | os.PathLike) -> Path:
    return Path(folder).expanduser().resolve() / ".env"


def read_env(path: Path) -> dict[str, str]:
    """값까지 읽는다. 이 값은 절대 출력하지 않는다."""
    out: dict[str, str] = {}
    if not path.exists():
        return out
    for line in path.read_text(encoding="utf-8-sig", errors="replace").splitlines():
        m = LINE_RE.match(line)
        if not m:
            continue
        v = m.group(2).strip()
        if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
            v = v[1:-1]
        out[m.group(1)] = v
    return out


def upsert_env(path: Path, updates: dict[str, str]) -> None:
    """있는 줄은 그 자리에서 바꾸고, 없는 이름은 끝에 더한다. 다른 줄은 그대로 둔다."""
    lines = path.read_text(encoding="utf-8-sig", errors="replace").splitlines() if path.exists() else []
    left = dict(updates)
    out = []
    for line in lines:
        m = LINE_RE.match(line)
        if m and m.group(1) in updates:
            if m.group(1) in left:  # 첫 줄은 그 자리에서 바꾸고, 같은 이름의 뒤 줄은 지운다
                out.append(f"{m.group(1)}={left.pop(m.group(1))}")
            continue
        out.append(line)
    lines = out
    if left and lines and lines[-1].strip():
        lines.append("")
    lines += [f"{k}={v}" for k, v in left.items()]
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def env_report(path: Path, names: list[str]) -> list[str]:
    """이름마다 '있음/없음'만 알려 준다 (값은 내지 않는다)."""
    env = read_env(path)
    return [f"{n}: {'있음' if env.get(n) else '없음'}" for n in names]


def ensure_gitignore(folder: str | os.PathLike, entries=(".env", ".env.local", ".env*.local")) -> list[str]:
    """키 파일이 깃허브에 올라가지 않게 .gitignore 에 넣는다. 새로 넣은 줄을 돌려준다."""
    gi = Path(folder).expanduser().resolve() / ".gitignore"
    have = gi.read_text(encoding="utf-8-sig", errors="replace").splitlines() if gi.exists() else []
    added = [e for e in entries if e not in (h.strip() for h in have)]
    if added:
        body = "\n".join(have).rstrip("\n")
        body = (body + "\n\n" if body else "") + "# 키 파일은 올리지 않는다\n" + "\n".join(added) + "\n"
        gi.write_text(body, encoding="utf-8")
    return added


# ───────────────────────── HTTP ─────────────────────────
def http(method: str, url: str, headers: dict | None = None, data=None, timeout: int = 20):
    """(상태 코드, 응답 헤더, 본문 JSON 또는 글자) 를 돌려준다. 오류 코드도 예외 없이 돌려준다."""
    h = {"User-Agent": UA, "Accept": "application/json"}
    h.update(headers or {})
    body = None
    if isinstance(data, dict):
        if h.get("Content-Type", "").startswith("application/json"):
            body = json.dumps(data).encode()
        else:
            body = urllib.parse.urlencode(data).encode()
            h.setdefault("Content-Type", "application/x-www-form-urlencoded;charset=utf-8")
    elif isinstance(data, (bytes, str)):
        body = data.encode() if isinstance(data, str) else data
    req = urllib.request.Request(url, data=body, headers=h, method=method)
    try:
        with urllib.request.urlopen(req, timeout=timeout) as r:
            status, hdrs, raw = r.status, dict(r.headers), r.read()
    except urllib.error.HTTPError as e:
        status, hdrs, raw = e.code, dict(e.headers or {}), e.read()
    except urllib.error.URLError as e:
        raise Stop(f"인터넷 연결 오류 ({e.reason})")
    text = raw.decode("utf-8", errors="replace")
    try:
        return status, hdrs, json.loads(text)
    except ValueError:
        return status, hdrs, text


# ───────────────────────── 가리기 ─────────────────────────
SECRET_RE = re.compile(
    r"(ghp_|gho_|ghu_|ghs_|github_pat_|sbp_|sb_secret_|vcp_|vck_)[A-Za-z0-9_]{8,}"
    r"|(?<![A-Za-z0-9_\-])(?=[A-Za-z0-9_\-]*\d)(?=[A-Za-z0-9_\-]*[A-Za-z])[A-Za-z0-9_\-]{28,}(?![A-Za-z0-9_\-])"
)


def mask(text: str) -> str:
    """키처럼 보이는 긴 글자를 가린다. 화면 내용을 Claude 에게 보여 주기 전에 꼭 거친다."""
    return SECRET_RE.sub("[가린 값]", text)


# ───────────────────────── 키 입력 창 ─────────────────────────
def ask_secrets(env_file: Path, items: list[dict], title: str = "키 입력") -> str:
    """새 검은 창을 띄워 items 의 키를 하나씩 받는다. 곧바로 작업 번호를 돌려준다.

    items: [{"name": "GITHUB_TOKEN", "label": "깃허브 키", "hint": "ghp_ 로 시작", "prefix": ["ghp_"],
             "min": 20, "optional": False, "secret": True}]
    창이 .env 에 직접 적으므로 키 값은 이 프로그램(=Claude)의 출력에 나오지 않는다.
    """
    JOBS.mkdir(parents=True, exist_ok=True)
    job = uuid.uuid4().hex[:8]
    spec = {"env": str(env_file), "items": items, "title": title, "status": str(JOBS / f"{job}.status.json")}
    (JOBS / f"{job}.spec.json").write_text(json.dumps(spec, ensure_ascii=False), encoding="utf-8")
    me = str(Path(__file__).resolve())
    py = sys.executable
    manual = f'"{py}" "{me}" _window {job}'
    if IS_WIN:
        try:
            subprocess.Popen([py, me, "_window", job], creationflags=subprocess.CREATE_NEW_CONSOLE, close_fds=True)
        except OSError as e:
            raise Stop(f"입력 창을 띄우지 못했습니다 ({e}). PowerShell 을 열고 이 명령을 붙여 넣어 주세요: & {manual}")
    elif IS_MAC:
        cmd = f"{shlex_quote(py)} {shlex_quote(me)} _window {job}; exit"
        script = f'tell application "Terminal" to do script "{cmd}"\ntell application "Terminal" to activate'
        subprocess.Popen(["osascript", "-e", script])
    else:
        term = shutil.which("x-terminal-emulator") or shutil.which("gnome-terminal")
        if not term:
            raise Stop(f"새 창을 띄우지 못했습니다. 터미널에서 직접 실행해 주세요: {py} {me} _window {job}")
        subprocess.Popen([term, "--", py, me, "_window", job])
    return job


def shlex_quote(s: str) -> str:
    return "'" + s.replace("'", "'\\''") + "'"


def wait_secrets(job: str, timeout: int = 540) -> dict:
    """창이 끝날 때까지 기다린다. {"done": bool, "saved": [...], "skipped": [...], "cancelled": bool}"""
    st = JOBS / f"{job}.status.json"
    end = time.time() + timeout
    while time.time() < end:
        if st.exists():
            try:
                data = json.loads(st.read_text(encoding="utf-8"))
            except ValueError:
                data = None
            if data and data.get("done"):
                for f in (st, JOBS / f"{job}.spec.json"):
                    try:
                        f.unlink()
                    except OSError:
                        pass
                return data
        time.sleep(1)
    return {"done": False}


def _read_masked(prompt: str) -> str | None:
    """글자를 * 로 가려 받는다. Esc·Ctrl+C 면 None."""
    sys.stdout.write(prompt)
    sys.stdout.flush()
    if not IS_WIN:
        import getpass
        try:
            return getpass.getpass("")
        except (KeyboardInterrupt, EOFError):
            return None
    import msvcrt
    buf: list[str] = []
    while True:
        ch = msvcrt.getwch()
        if ch in ("\r", "\n"):
            sys.stdout.write("\n")
            return "".join(buf)
        if ch in ("\x03", "\x1b"):
            sys.stdout.write("\n")
            return None
        if ch == "\x08":
            if buf:
                buf.pop()
                sys.stdout.write("\b \b")
        elif ch == "\x16":  # Ctrl+V 가 글자로 들어온 경우: 클립보드를 직접 읽는다
            pasted = _clipboard_text()
            buf += list(pasted)
            sys.stdout.write("*" * len(pasted))
        elif ch in ("\x00", "\xe0"):
            msvcrt.getwch()  # 화살표 같은 특수 키는 버린다
        elif ch >= " ":
            buf.append(ch)
            sys.stdout.write("*")
        sys.stdout.flush()


def _clipboard_text() -> str:
    try:
        out = subprocess.run(["powershell", "-NoProfile", "-Command", "Get-Clipboard -Raw"],
                             capture_output=True, text=True, encoding="utf-8", timeout=10)
        return (out.stdout or "").strip()
    except Exception:
        return ""


def _clean(v: str) -> str:
    v = v.strip().strip("\u200b").strip()
    if len(v) >= 2 and v[0] == v[-1] and v[0] in "\"'":
        v = v[1:-1].strip()
    if "=" in v and LINE_RE.match(v):  # 'GITHUB_TOKEN=ghp_...' 처럼 줄째 붙여 넣은 경우
        v = LINE_RE.match(v).group(2).strip()
    return v


def _check(item: dict, v: str) -> str | None:
    """틀려 보이면 까닭을 돌려준다."""
    if any(c.isspace() for c in v):
        return "중간에 빈칸이나 줄바꿈이 들어 있어요"
    if len(v) < int(item.get("min", 1)):
        return f"너무 짧아요 ({len(v)}글자). 키 전체를 복사했는지 확인해 주세요"
    pre = item.get("prefix")
    if pre and not any(v.startswith(p) for p in pre):
        return f"보통 {' 또는 '.join(pre)} 로 시작해요"
    pat = item.get("pattern")
    if pat and not re.fullmatch(pat, v):
        return item.get("pattern_hint", "모양이 예상과 달라요")
    return None


def window_main(job: str) -> None:
    """새로 뜬 검은 창 안에서 도는 부분."""
    spec = json.loads((JOBS / f"{job}.spec.json").read_text(encoding="utf-8"))
    env_file = Path(spec["env"])
    status = Path(spec["status"])
    if IS_WIN:
        try:
            import ctypes
            ctypes.windll.kernel32.SetConsoleTitleW(spec.get("title", "키 입력"))
        except Exception:
            pass
    saved, skipped, cancelled = [], [], False
    items = spec["items"]
    say("=" * 56)
    say(f"  {spec.get('title', '키 입력')}")
    say("=" * 56)
    say("  복사한 키를 붙여 넣고 Enter 를 누릅니다.")
    say("  붙여 넣기: Ctrl+V 또는 마우스 오른쪽 클릭")
    say("  글자는 * 로 가려져 보여요. 키는 채팅에 남지 않아요.")
    say(f"  저장할 곳: {env_file}")
    say("")
    try:
        for n, item in enumerate(items, 1):
            say(f"[{n}/{len(items)}] {item['label']}")
            if item.get("hint"):
                say(f"      {item['hint']}")
            if item.get("optional"):
                say("      없으면 그냥 Enter 를 누릅니다.")
            while True:
                raw = _read_masked("      > ")
                if raw is None:
                    cancelled = True
                    break
                v = _clean(raw)
                if not v:
                    if item.get("optional") or input_yes("      비워 두고 다음으로 넘어갈까요? (y/n) "):
                        skipped.append(item["name"])
                        break
                    continue
                why = _check(item, v)
                if why and not input_yes(f"      {why}. 그래도 저장할까요? (y/n) "):
                    say("      다시 붙여 넣어 주세요.")
                    continue
                upsert_env(env_file, {item["name"]: v})
                saved.append(item["name"])
                say(f"      저장했어요 ({len(v)}글자)")
                break
            if cancelled:
                break
            say("")
    finally:
        status.write_text(json.dumps({"done": True, "saved": saved, "skipped": skipped, "cancelled": cancelled},
                                     ensure_ascii=False), encoding="utf-8")
    say("취소했어요." if cancelled else "다 됐어요. 클로드 코드 화면으로 돌아가세요.")
    say("이 창은 5초 뒤에 저절로 닫혀요.")
    time.sleep(5)


def input_yes(prompt: str) -> bool:
    sys.stdout.write(prompt)
    sys.stdout.flush()
    try:
        return input().strip().lower() in ("y", "yes", "ㅛ", "네", "예", "응")
    except EOFError:
        return False


def cmd_ask_wait(job: str, timeout: int = 540) -> int:
    """기다린 결과를 사람이 읽을 말로 보여 준다."""
    r = wait_secrets(job, timeout)
    if not r.get("done"):
        say(f"아직 입력 창이 끝나지 않았습니다. 다시 기다리려면: wait {job}")
        return 4
    if r.get("cancelled"):
        say("입력 창을 취소했습니다.")
    say("저장함: " + (", ".join(r["saved"]) if r["saved"] else "없음"))
    if r.get("skipped"):
        say("비워 둠: " + ", ".join(r["skipped"]))
    return 0 if r["saved"] else 5


# ───────────────────────── 실행 준비 확인 ─────────────────────────
def find_browser() -> str | None:
    """이 컴퓨터의 크롬, 없으면 엣지."""
    cands = []
    if IS_MAC:
        cands += ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
                  "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    elif IS_WIN:
        bases = [os.environ.get(k) for k in ("PROGRAMFILES", "PROGRAMFILES(X86)", "LOCALAPPDATA")]
        cands += [os.path.join(b, "Google", "Chrome", "Application", "chrome.exe") for b in bases if b]
        cands += [os.path.join(b, "Microsoft", "Edge", "Application", "msedge.exe") for b in bases if b]
    else:
        cands += [shutil.which(n) or "" for n in ("google-chrome", "chromium", "microsoft-edge")]
    return next((c for c in cands if c and os.path.exists(c)), None)


def has_playwright() -> str | None:
    try:
        import importlib.metadata as md
        import playwright  # noqa: F401
        return md.version("playwright")
    except Exception:
        return None


def cmd_ready(_args) -> int:
    say(f"파이썬: {sys.version.split()[0]} ({sys.executable})")
    v = has_playwright()
    say(f"플레이라이트: {v if v else '없음'}")
    b = find_browser()
    say(f"브라우저: {b if b else '없음'}")
    return 0 if (v and b) else 3


# ───────────────────────── 작업용 브라우저 ─────────────────────────
def _alive(port: int) -> bool:
    try:
        urllib.request.urlopen(f"http://127.0.0.1:{port}/json/version", timeout=2).read()
        return True
    except Exception:
        return False


def _port_free(port: int) -> bool:
    with socket.socket() as s:
        s.settimeout(0.5)
        return s.connect_ex(("127.0.0.1", port)) != 0


def _state() -> dict:
    try:
        return json.loads(WEB_STATE.read_text(encoding="utf-8"))
    except Exception:
        return {}


def web_port() -> int | None:
    p = _state().get("port")
    return p if p and _alive(p) else None


def web_start(url: str | None = None) -> int:
    port = web_port()
    if port:
        if url:
            web_goto(url, new_tab=True)
        return port
    exe = find_browser()
    if not exe:
        raise Stop("크롬이나 엣지를 찾지 못했습니다. 구글 크롬을 설치해 주세요")
    port = next((p for p in WEB_PORTS if _port_free(p)), None)
    if not port:
        raise Stop("작업용 브라우저에 쓸 빈 포트(9251~9259)가 없습니다")
    PROFILE_DIR.mkdir(parents=True, exist_ok=True)
    args = [exe, f"--remote-debugging-port={port}", f"--user-data-dir={PROFILE_DIR}",
            "--no-first-run", "--no-default-browser-check", "--new-window", url or "about:blank"]
    flags = subprocess.DETACHED_PROCESS | subprocess.CREATE_NEW_PROCESS_GROUP if IS_WIN else 0
    subprocess.Popen(args, creationflags=flags, close_fds=True,
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    for _ in range(30):
        time.sleep(1)
        if _alive(port):
            HOME.mkdir(parents=True, exist_ok=True)
            WEB_STATE.write_text(json.dumps({"port": port, "exe": exe}), encoding="utf-8")
            time.sleep(2)
            return port
    raise Stop("작업용 브라우저를 띄우지 못했습니다")


class _Page:
    """작업용 브라우저에 붙어 마지막 탭을 다룬다. with 문으로 쓴다."""

    def __enter__(self):
        port = web_port()
        if not port:
            raise Stop("작업용 브라우저가 떠 있지 않습니다. 먼저 web start 를 실행합니다")
        try:
            from playwright.sync_api import sync_playwright
        except ImportError:
            raise Stop("플레이라이트가 설치돼 있지 않습니다")
        self._pw = sync_playwright().start()
        self.browser = self._pw.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
        self.ctx = self.browser.contexts[0]
        self.page = _front_page(self.ctx)
        return self

    def __exit__(self, *exc):
        try:
            self._pw.stop()  # 연결만 끊는다. 창은 그대로 남는다.
        except Exception:
            pass


def _tab_id(ctx, page) -> str | None:
    try:
        s = ctx.new_cdp_session(page)
        tid = s.send("Target.getTargetInfo")["targetInfo"]["targetId"]
        s.detach()
        return tid
    except Exception:
        return None


def _remember(ctx, page) -> None:
    """마지막으로 다룬 탭을 적어 둔다. 다음 명령은 그 탭에서 이어 한다."""
    st = _state()
    st["tab"] = _tab_id(ctx, page)
    WEB_STATE.write_text(json.dumps(st), encoding="utf-8")


def _front_page(ctx):
    """마지막으로 다룬 탭을 고른다. 그 탭이 닫혔으면 마지막 탭."""
    pages = [p for p in ctx.pages if not p.url.startswith("devtools://")]
    if not pages:
        return ctx.new_page()
    want = _state().get("tab")
    if want:
        for p in pages:
            if _tab_id(ctx, p) == want:
                return p
    return pages[-1]


def locate(page, sel: str):
    """짧은 표기를 플레이라이트 찾기로 바꾼다.
    role:button:Generate token / label:Note / placeholder:이름 / text:만들기 / 그 밖은 플레이라이트 선택자 그대로."""
    kind, _, rest = sel.partition(":")
    if kind == "role":
        role, _, name = rest.partition(":")
        return page.get_by_role(role, name=name, exact=False) if name else page.get_by_role(role)
    if kind == "label":
        return page.get_by_label(rest, exact=False)
    if kind == "placeholder":
        return page.get_by_placeholder(rest, exact=False)
    if kind == "text":
        return page.get_by_text(rest, exact=False)
    return page.locator(sel)


def _here(page) -> str:
    u = urllib.parse.urlsplit(page.url)
    q = urllib.parse.parse_qsl(u.query, keep_blank_values=True)
    q = [(k, "[가린 값]" if len(v) > 16 else v) for k, v in q]
    return urllib.parse.urlunsplit((u.scheme, u.netloc, u.path, urllib.parse.urlencode(q), ""))


def web_goto(url: str, new_tab: bool = False) -> None:
    with _Page() as w:
        page = w.ctx.new_page() if new_tab else w.page
        page.goto(url, wait_until="domcontentloaded", timeout=45000)
        page.bring_to_front()
        _remember(w.ctx, page)
        _settle(page)
        say(f"열었습니다: {_here(page)}")


def _settle(page, ms: int = 1500) -> None:
    try:
        page.wait_for_load_state("networkidle", timeout=8000)
    except Exception:
        pass
    page.wait_for_timeout(ms)


def web_snap(limit: int = 9000) -> None:
    with _Page() as w:
        p = w.page
        say(f"주소: {_here(p)}")
        say(f"제목: {p.title()}")
        try:
            tree = p.locator("body").aria_snapshot(timeout=15000)
        except Exception:
            tree = p.locator("body").inner_text(timeout=15000)
        tree = mask(tree)
        if len(tree) > limit:
            tree = tree[:limit] + f"\n… ({len(tree) - limit}글자 줄임. find 로 찾습니다)"
        say(tree)


def web_find(text: str) -> None:
    with _Page() as w:
        body = mask(w.page.locator("body").inner_text(timeout=15000))
        hits = [ln.strip() for ln in body.splitlines() if text.lower() in ln.lower()]
        say(f"'{text}' {len(hits)}곳" + (":" if hits else ""))
        for h in hits[:20]:
            say(f"  - {h[:200]}")


def web_act(action: str, sel: str, value: str | None = None) -> None:
    with _Page() as w:
        loc = locate(w.page, sel)
        n = loc.count()
        if n == 0:
            raise Stop(f"화면에서 찾지 못했습니다: {sel}")
        target = loc.first
        if action == "click":
            target.click(timeout=10000)
        elif action == "fill":
            target.fill(value or "", timeout=10000)
        elif action == "check":
            target.check(timeout=10000)
        elif action == "uncheck":
            target.uncheck(timeout=10000)
        elif action == "select":
            target.select_option(label=value, timeout=10000)
        elif action == "press":
            target.press(value or "Enter", timeout=10000)
        _remember(w.ctx, w.page)
        _settle(w.page, 800)
        say(f"{action} 했습니다 ({sel}{'' if n == 1 else f', 같은 것 {n}개 중 첫 번째'}) → {_here(w.page)}")


def web_wait_url(pattern: str, timeout: int = 300) -> int:
    """주소에 pattern 이 들어갈 때까지 기다린다 (로그인을 마칠 때까지 등)."""
    end = time.time() + timeout
    while time.time() < end:
        with _Page() as w:
            for p in w.ctx.pages:
                if re.search(pattern, p.url):
                    say(f"도착했습니다: {_here(p)}")
                    return 0
        time.sleep(3)
    say(f"{timeout}초 동안 그 화면이 나오지 않았습니다")
    return 4


def web_stop() -> None:
    port = web_port()
    if not port:
        say("작업용 브라우저가 떠 있지 않습니다")
        return
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as pw:
            b = pw.chromium.connect_over_cdp(f"http://127.0.0.1:{port}")
            b.new_browser_cdp_session().send("Browser.close")
    except Exception:
        pass
    for _ in range(10):
        time.sleep(1)
        if not _alive(port):
            say("작업용 브라우저를 닫았습니다 (로그인 정보는 남아 있습니다)")
            return
    say("작업용 브라우저가 닫히지 않았습니다. 창을 직접 닫아 주세요")


def cmd_web(args: list[str]) -> int:
    """web start [주소] | goto 주소 | tab 주소 | tabs | use 번호 | snap | find 글자 | click 대상 | fill 대상 값 |
    check 대상 | select 대상 보기 | press 대상 키 | wait-url 무늬 [초] | stop"""
    if not args:
        say(cmd_web.__doc__)
        return 2
    try:
        return _web(args[0], args[1:])
    except Stop:
        raise
    except Exception as e:  # 플레이라이트 오류는 첫 줄만 보여 준다
        first = (str(e).strip().splitlines() or [""])[0]
        raise Stop(f"화면 조작 실패 ({type(e).__name__}): {mask(first)[:300]}")


def _web(sub: str, rest: list[str]) -> int:
    if sub == "start":
        port = web_start(rest[0] if rest else None)
        say(f"작업용 브라우저가 떠 있습니다 (평소 크롬과 따로인 창, 포트 {port})")
    elif sub in ("goto", "tab"):
        web_goto(rest[0], new_tab=(sub == "tab"))
    elif sub == "snap":
        web_snap()
    elif sub == "find":
        web_find(rest[0])
    elif sub in ("click", "check", "uncheck"):
        web_act(sub, rest[0])
    elif sub in ("fill", "select", "press"):
        web_act(sub, rest[0], rest[1] if len(rest) > 1 else None)
    elif sub == "tabs":
        with _Page() as w:
            pages = [p for p in w.ctx.pages if not p.url.startswith("devtools://")]
            for i, p in enumerate(pages, 1):
                say(f"{i}. {'(지금) ' if p == w.page else ''}{_here(p)}")
    elif sub == "use":
        with _Page() as w:
            pages = [p for p in w.ctx.pages if not p.url.startswith("devtools://")]
            p = pages[int(rest[0]) - 1]
            p.bring_to_front()
            _remember(w.ctx, p)
            say(f"이 탭을 씁니다: {_here(p)}")
    elif sub == "wait-url":
        return web_wait_url(rest[0], int(rest[1]) if len(rest) > 1 else 300)
    elif sub == "stop":
        web_stop()
    else:
        say(cmd_web.__doc__)
        return 2
    return 0


def open_default_browser(url: str) -> None:
    """작업용 브라우저 없이 평소 브라우저로 연다."""
    import webbrowser
    webbrowser.open(url)


if __name__ == "__main__" and len(sys.argv) >= 3 and sys.argv[1] == "_window":
    if IS_WIN:
        try:
            sys.stdout.reconfigure(encoding="utf-8")
        except Exception:
            pass
    window_main(sys.argv[2])

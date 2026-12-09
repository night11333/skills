"""작업용 브라우저(Playwright CLI) 준비와 실행.

- 아무것도 저절로 내려받지 않는다. `browser-setup`은 계획만 보여 주고, `--yes`를 붙였을 때만
  (사용자가 채팅에서 허락한 뒤) npm 공식 저장소에서 Playwright CLI를 내려받는다.
- 브라우저는 이 컴퓨터에 설치된 크롬(윈도우에서 크롬이 없으면 엣지)을 쓴다. 브라우저를 따로 받지 않는다.
- 모든 파일은 한 폴더(설치 폴더)에만 둔다. 설치 폴더는 내려받기 전에 사용자에게 묻는다 (기본 ~/.seo-aeo-skill).
  다른 폴더를 고르면 그 위치를 ~/.seo-aeo-skill.json 에 기록해 다음에도 찾는다. 설치 폴더를 지우면 모두 사라진다.
"""
from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

PACKAGE = "@playwright/cli"
VERSION = "0.1.25"
SIZE_TEXT = "약 19MB"
REGISTRY = "https://registry.npmjs.org"
SESSION = "seo-aeo"
NODE_MIN = 20
# -s(세션)를 붙이지 않는 전체 관리 명령
GLOBAL_COMMANDS = {"list", "close-all", "kill-all", "show"}
# 무언가를 내려받는 명령: 허락 없이 내려받지 않도록 이 스크립트에서 막는다
BLOCKED_COMMANDS = {"install", "install-browser"}


CONFIG_NAME = ".seo-aeo-skill.json"  # 사용자가 고른 설치 폴더를 기억하는 파일 (사용자 폴더에 둠)
SUBFOLDER = "seo-aeo-browser"  # 고른 폴더에 다른 파일이 있으면 그 안에 새로 만드는 폴더


def default_home() -> Path:
    return Path.home() / ".seo-aeo-skill"


def config_file() -> Path:
    return Path.home() / CONFIG_NAME


def _same_path(a: Path, b: Path) -> bool:
    try:
        return os.path.normcase(str(Path(a).resolve())) == os.path.normcase(str(Path(b).resolve()))
    except OSError:
        return str(a) == str(b)


def recorded_home() -> Path | None:
    """~/.seo-aeo-skill.json 에 기록된 설치 폴더 (그 폴더가 지금 있는지와 상관없이)."""
    try:
        data = json.loads(config_file().read_text("utf-8-sig"))
    except (OSError, ValueError):
        return None
    chosen = data.get("home") if isinstance(data, dict) else None
    return Path(chosen) if isinstance(chosen, str) and chosen.strip() else None


def saved_home() -> Path | None:
    """사용자가 고른 설치 폴더 (기록이 없거나 그 폴더가 없어졌으면 None → 기본 위치를 본다)."""
    p = recorded_home()
    return p if p and p.is_dir() else None


def lost_home_note() -> str | None:
    """기록된 폴더를 찾지 못했을 때 알릴 문구."""
    p = recorded_home()
    if p and not saved_home() and not os.environ.get("SEO_AEO_HOME"):
        return f"전에 고른 설치 폴더 {p} 를 찾지 못해 기본 위치를 봅니다 (폴더를 지웠거나 그 드라이브가 연결되지 않음)"
    return None


def home_dir() -> Path:
    """설치 폴더: 환경변수 SEO_AEO_HOME > 사용자가 고른 폴더(~/.seo-aeo-skill.json) > ~/.seo-aeo-skill"""
    chosen = os.environ.get("SEO_AEO_HOME")
    if chosen:
        return Path(chosen).expanduser().resolve()
    return saved_home() or default_home()


def home_source() -> str:
    if os.environ.get("SEO_AEO_HOME"):
        return "환경변수 SEO_AEO_HOME"
    if saved_home():
        return f"사용자가 고른 폴더, 기록: {config_file()}"
    return "기본 위치"


def _is_empty_dir(p: Path) -> bool:
    try:
        return p.is_dir() and not any(p.iterdir())
    except OSError:
        return False


def _looks_like_install(p: Path) -> bool:
    """이미 이 스킬이 쓰던 설치 폴더인지."""
    return (p / "playwright").is_dir() or (p / "browser-profile").is_dir()


def resolve_install_dir(raw: str) -> Path:
    """사용자가 말한 폴더 → 실제 설치 폴더.
    없는 폴더·빈 폴더·전에 쓰던 설치 폴더면 그대로 쓰고, 다른 파일이 이미 든 폴더면 그 안에
    seo-aeo-browser 폴더를 새로 만든다 (나중에 '설치 폴더를 지우면 된다'고 안내해도 사용자의 다른 파일이 지워지지 않도록)."""
    text = os.path.expandvars(str(raw or "").strip().strip('"').strip("'"))
    if not text:
        raise ValueError("설치 폴더가 비어 있습니다.")
    p = Path(text).expanduser()
    if not p.is_absolute():
        p = Path.home() / p
    p = p.resolve()
    if p.anchor and not Path(p.anchor).exists():
        raise ValueError(f"{p.anchor} 드라이브(위치)를 찾을 수 없습니다: {p}")
    if p.exists() and not p.is_dir():
        raise ValueError(f"폴더가 아니라 파일입니다: {p}")
    if not p.exists() or _is_empty_dir(p) or _looks_like_install(p):
        return p
    sub = p / SUBFOLDER
    if sub.exists() and not (_is_empty_dir(sub) or _looks_like_install(sub)):
        raise ValueError(f"{sub} 에 이미 다른 파일이 있습니다. 다른 폴더를 정해 주세요.")
    return sub


def remember_home(home: Path) -> None:
    """고른 설치 폴더를 기록한다. 기본 위치로 돌아오면 기록을 지운다."""
    cfg = config_file()
    if _same_path(home, default_home()):
        try:
            cfg.unlink()
        except OSError:
            pass
        return
    cfg.write_text(json.dumps({"home": str(home)}, ensure_ascii=False, indent=2), "utf-8")


def sync_folder_warning(p: Path) -> str | None:
    """클라우드 동기화 폴더(OneDrive·Dropbox 등)면 주의 문구."""
    low = str(p).lower()
    roots = [os.environ.get(k) for k in ("OneDrive", "OneDriveConsumer", "OneDriveCommercial")]
    in_sync = any(r and low.startswith(str(Path(r)).lower()) for r in roots)
    names = {"dropbox", "google drive", "googledrive", "icloud drive", "mobile documents"}
    in_sync = in_sync or any(part.lower().startswith("onedrive") or part.lower() in names for part in p.parts)
    if in_sync:
        return ("클라우드 동기화 폴더(OneDrive·Dropbox 등)로 보입니다. 작업용 창의 로그인 정보가 클라우드로 올라가고, "
                "브라우저 파일이 동기화 중 충돌할 수 있어 권하지 않습니다. 동기화되지 않는 폴더를 고르세요.")
    return None


def prefix_dir(home: Path | None = None) -> Path:
    return (home or home_dir()) / "playwright"


def profile_dir(home: Path | None = None) -> Path:
    return (home or home_dir()) / "browser-profile"


def work_dir(home: Path | None = None) -> Path:
    return (home or home_dir()) / "work"


# ---------------------------------------------------------------- 찾기

def _first_file(paths) -> Path | None:
    for p in paths:
        try:
            if p and Path(p).is_file():
                return Path(p)
        except OSError:
            continue
    return None


def _node_candidates() -> list:
    found = shutil.which("node")
    out = [found] if found else []
    if sys.platform == "win32":
        for env in ("ProgramFiles", "ProgramFiles(x86)"):
            base = os.environ.get(env)
            if base:
                out.append(Path(base) / "nodejs" / "node.exe")
        local = os.environ.get("LOCALAPPDATA")
        if local:
            out.append(Path(local) / "Programs" / "nodejs" / "node.exe")
    else:
        out += ["/opt/homebrew/bin/node", "/usr/local/bin/node", "/usr/bin/node"]
    return out


def node_version(node) -> tuple | None:
    try:
        r = subprocess.run([str(node), "--version"], capture_output=True, text=True, timeout=20,
                           stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return None
    m = re.search(r"v?(\d+)\.(\d+)\.(\d+)", r.stdout or "")
    return tuple(int(x) for x in m.groups()) if m else None


def find_node():
    """(node 경로, 버전) — 못 찾으면 (None, None). PATH에 없어도 기본 설치 위치를 본다
    (방금 설치해서 Claude Code를 다시 시작하기 전이어도 찾도록)."""
    for cand in _node_candidates():
        p = _first_file([cand])
        if p:
            ver = node_version(p)
            if ver:
                return p, ver
    return None, None


def npm_command(node: Path) -> list | None:
    """npm 실행 명령. 가능하면 node로 npm-cli.js를 직접 실행한다 (윈도우 .cmd 실행 문제를 피함)."""
    bases = [node.parent]
    try:
        bases.append(node.resolve().parent)
    except OSError:
        pass
    cands = []
    for b in bases:
        cands += [b / "node_modules" / "npm" / "bin" / "npm-cli.js",
                  b.parent / "lib" / "node_modules" / "npm" / "bin" / "npm-cli.js"]
    cli = _first_file(cands)
    if cli:
        return [str(node), str(cli)]
    npm = shutil.which("npm")
    return [npm] if npm else None


def find_browser():
    """(채널, 경로): 크롬을 먼저, 윈도우에서 크롬이 없으면 엣지. 못 찾으면 (None, None)."""
    chrome, edge = [], []
    if sys.platform == "win32":
        bases = [os.environ.get(k) for k in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
        for b in filter(None, bases):
            chrome.append(Path(b) / "Google" / "Chrome" / "Application" / "chrome.exe")
            edge.append(Path(b) / "Microsoft" / "Edge" / "Application" / "msedge.exe")
    elif sys.platform == "darwin":
        for b in (Path("/Applications"), Path.home() / "Applications"):
            chrome.append(b / "Google Chrome.app" / "Contents" / "MacOS" / "Google Chrome")
            edge.append(b / "Microsoft Edge.app" / "Contents" / "MacOS" / "Microsoft Edge")
    else:
        chrome += [shutil.which(n) for n in ("google-chrome", "google-chrome-stable")] + ["/opt/google/chrome/chrome"]
        edge += [shutil.which(n) for n in ("microsoft-edge", "microsoft-edge-stable")]
    p = _first_file(chrome)
    if p:
        return "chrome", p
    p = _first_file(edge)
    if p:
        return "msedge", p
    return None, None


def installed_cli(home: Path | None = None):
    """(실행 파일 playwright-cli.js 경로, 버전) — 아직 안 받았으면 (None, None)."""
    pkg_dir = prefix_dir(home) / "node_modules" / "@playwright" / "cli"
    try:
        meta = json.loads((pkg_dir / "package.json").read_text("utf-8"))
    except (OSError, ValueError):
        return None, None
    bin_field = meta.get("bin")
    rel = bin_field.get("playwright-cli") if isinstance(bin_field, dict) else bin_field
    cli = _first_file([pkg_dir / (rel or "playwright-cli.js")])
    return (cli, meta.get("version") or "?") if cli else (None, None)


# ---------------------------------------------------------------- 상태 · 계획

BROWSER_LABEL = {"chrome": "크롬", "msedge": "엣지"}
BROWSER_OBJ = {"chrome": "크롬을", "msedge": "엣지를"}
BROWSER_WITH = {"chrome": "크롬으로", "msedge": "엣지로"}


def node_install_hint() -> str:
    if sys.platform == "win32":
        return "winget install -e --id OpenJS.NodeJS.LTS (또는 https://nodejs.org 의 LTS 설치 파일)"
    if sys.platform == "darwin":
        return "brew install node (또는 https://nodejs.org 의 LTS 설치 파일)"
    return "배포판 패키지 관리자 또는 https://nodejs.org 의 LTS"


def status(home: Path | None = None) -> dict:
    node, ver = find_node()
    channel, bpath = find_browser()
    cli, cli_ver = installed_cli(home)
    node_ok = bool(ver and ver[0] >= NODE_MIN)
    return {
        "node": node, "node_version": ver, "node_ok": node_ok,
        "browser": channel, "browser_path": bpath,
        "cli": cli, "cli_version": cli_ver,
        "ready": bool(node_ok and channel and cli),
    }


def print_status(say) -> int:
    s = status()
    say("[작업용 브라우저 상태]")
    if s["node_ok"]:
        say(f"○ Node.js {'.'.join(map(str, s['node_version']))} ({s['node']})")
    elif s["node_version"]:
        say(f"× Node.js {'.'.join(map(str, s['node_version']))}: {NODE_MIN} 이상이 필요합니다 → 설치(업데이트): {node_install_hint()}")
    else:
        say(f"× Node.js: 찾지 못했습니다 → 설치: {node_install_hint()}")
    if s["browser"]:
        say(f"○ 브라우저: {BROWSER_LABEL[s['browser']]} ({s['browser_path']})")
    else:
        say("× 브라우저: 크롬을 찾지 못했습니다 → 크롬 설치(https://www.google.com/chrome) 또는 Claude in Chrome·안내 모드")
    if s["cli"]:
        note = "" if s["cli_version"] == VERSION else f" (이 스킬이 정한 버전은 {VERSION}. 다시 받으려면 허락받고 browser-setup --yes)"
        say(f"○ Playwright CLI {s['cli_version']}{note}")
    else:
        say("× Playwright CLI: 아직 내려받지 않았습니다 → 설치 폴더를 사용자에게 묻고 browser-setup [--dir <폴더>] 로 계획을 보여 준 뒤, "
            "허락을 받으면 같은 옵션에 --yes")
    say(f"설치 폴더: {home_dir()} ({home_source()}) — 로그인 정보: {profile_dir().name}, 화면 기록: {work_dir().name}")
    lost = lost_home_note()
    if lost:
        say(f"! {lost}")
    if s["ready"]:
        say("준비 완료. 'browser open <주소>'로 작업용 창을 엽니다.")
        return 0
    return 3


def _target_home(target: str | None) -> Path:
    if not target:
        return home_dir()
    home = resolve_install_dir(target)
    env = os.environ.get("SEO_AEO_HOME")
    if env and not _same_path(home, Path(env).expanduser()):
        raise ValueError(f"환경변수 SEO_AEO_HOME({env})이 정해져 있어 그 폴더를 씁니다. "
                         "다른 폴더를 쓰려면 환경변수를 지우거나 --dir 없이 실행하세요.")
    return home


def _records_location(home: Path) -> bool:
    """이 설치 폴더를 ~/.seo-aeo-skill.json 에 기록해야(했어야) 하는지."""
    return not _same_path(home, default_home()) and not os.environ.get("SEO_AEO_HOME")


def print_plan(say, target: str | None = None) -> int:
    try:
        home = _target_home(target)
    except ValueError as e:
        say(f"× {e}")
        return 1
    s = status(home)
    again = f' --dir "{target}"' if target else ""
    say(f"[작업용 브라우저 준비 계획] 아래를 사용자에게 그대로 알리고 허락을 받은 뒤 browser-setup --yes{again} 를 실행하세요.")
    say(f"- 내려받을 것: Playwright CLI {VERSION} ({PACKAGE}, 마이크로소프트가 만든 브라우저 자동화 도구)와 필요한 부품(playwright)")
    say(f"- 어디서: npm 공식 저장소 ({REGISTRY})")
    say(f"- 크기: {SIZE_TEXT} (설치된 뒤 크기)")
    if not target:
        lost = lost_home_note()
        if lost:
            say(f"! {lost}")
    where = "" if target else (" (기본 위치)" if _same_path(home, default_home()) else f" ({home_source()})")
    say(f"- 설치 폴더: {home}{where}")
    say(f"  그 안에 프로그램({prefix_dir(home).name}), 작업용 창의 로그인 정보({profile_dir(home).name}), 화면 기록({work_dir(home).name})을 둡니다")
    if _records_location(home):
        say(f"  이 폴더 위치를 {config_file()} 에 기록해 다음에도 이 폴더를 씁니다")
    warn = sync_folder_warning(home)
    if warn:
        say(f"! 주의: {warn}")
    if s["browser"]:
        say(f"- 브라우저: 이 컴퓨터의 {BROWSER_OBJ[s['browser']]} 씁니다 (브라우저는 따로 내려받지 않음)")
    else:
        say("- 브라우저: 크롬을 찾지 못했습니다. 크롬을 먼저 설치해야 작업용 창을 열 수 있습니다")
    say("- 작업용 창의 로그인 정보는 평소 크롬과 별개로 위 폴더에만 저장됩니다")
    say("- 하지 않는 것: 관리자 권한 요청, 시스템 설정 변경, 설치 스크립트 실행")
    rm = f"- 지우는 법: {home} 폴더를 지우면 내려받은 프로그램(임시 파일 포함)과 작업용 창의 로그인 정보가 모두 사라집니다"
    if _records_location(home):
        rm += f". 설치 위치 기록 파일 {config_file()}도 함께 지우세요"
    say(rm)
    if not s["node_ok"]:
        say(f"! 먼저 Node.js {NODE_MIN} 이상이 필요합니다 (따로 허락받고 설치): {node_install_hint()}")
    return 3


# ---------------------------------------------------------------- 설치

def install(say, target: str | None = None) -> int:
    try:
        home = _target_home(target)
    except ValueError as e:
        say(f"× {e}")
        return 1
    old_home = home_dir()
    node, ver = find_node()
    if not ver or ver[0] < NODE_MIN:
        say(f"× Node.js {NODE_MIN} 이상이 필요합니다. 사용자 허락을 받아 먼저 설치하세요: {node_install_hint()}")
        return 3
    npm = npm_command(node)
    if not npm:
        say("× npm을 찾지 못했습니다. Node.js를 다시 설치하세요 (npm이 함께 설치됩니다).")
        return 1
    prefix = prefix_dir(home)
    try:
        prefix.mkdir(parents=True, exist_ok=True)
    except OSError as e:
        say(f"× 설치 폴더를 만들 수 없습니다: {prefix} ({e}). 다른 폴더를 정해 주세요.")
        return 1
    pkg_json = prefix / "package.json"
    if not pkg_json.exists():
        pkg_json.write_text(json.dumps({"name": "seo-aeo-browser", "private": True}, indent=2), "utf-8")
    cmd = npm + ["install", "--prefix", str(prefix), "--cache", str(home / "npm-cache"),
                 "--no-audit", "--no-fund", "--ignore-scripts",
                 "--save-exact", "--loglevel=error", f"--registry={REGISTRY}/", f"{PACKAGE}@{VERSION}"]
    env = dict(os.environ, PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD="1")
    say(f"Playwright CLI {VERSION} 내려받는 중... (보통 1분 이내)")
    sys.stdout.flush()
    try:
        r = subprocess.run(cmd, cwd=str(prefix), env=env, stdin=subprocess.DEVNULL, timeout=600)
    except subprocess.TimeoutExpired:
        say("× 10분이 지나도 끝나지 않아 멈췄습니다. 인터넷 연결을 확인하고 다시 시도하세요.")
        return 1
    except OSError as e:
        say(f"× npm을 실행하지 못했습니다: {e}")
        return 1
    cli, cli_ver = installed_cli(home)
    if r.returncode != 0 or not cli:
        say(f"× 내려받기에 실패했습니다 (npm 종료 코드 {r.returncode}). 위 오류 문구를 확인하세요.")
        return 1
    profile_dir(home).mkdir(parents=True, exist_ok=True)
    work_dir(home).mkdir(parents=True, exist_ok=True)
    recorded = True
    if not os.environ.get("SEO_AEO_HOME"):
        try:
            remember_home(home)
        except OSError as e:
            recorded = False
            say(f"! 설치 폴더 위치를 {config_file()} 에 기록하지 못했습니다 ({e}). "
                "다음에 이 폴더를 찾지 못하면 같은 폴더로 browser-setup --yes --dir 를 다시 실행하세요")
    say(f"○ Playwright CLI {cli_ver} 준비 완료. 설치 폴더: {home}")
    if recorded and _records_location(home):
        say(f"  설치 폴더 위치를 {config_file()} 에 기록했습니다 (다음에도 이 폴더를 씁니다)")
    if not _same_path(old_home, home) and installed_cli(old_home)[0]:
        say(f"  예전 설치 폴더 {old_home} 는 그대로 있습니다. 더 쓰지 않으면 지워도 됩니다 (그 안의 작업용 창 로그인 정보도 함께 지워짐)")
    channel, _ = find_browser()
    if channel:
        say(f"  작업용 창은 이 컴퓨터의 {BROWSER_WITH[channel]} 열립니다. 이제 'browser open <주소>'를 쓰면 됩니다.")
    else:
        say("  크롬을 찾지 못했습니다. 크롬을 설치한 뒤 'browser open <주소>'를 쓰세요.")
    return 0


# ---------------------------------------------------------------- 실행

def _has(args, *names) -> bool:
    return any(a == n or a.startswith(n + "=") for a in args for n in names)


def build_args(args: list, channel: str | None) -> list:
    """세션 이름과 작업용 창 기본값(보이는 창·설치된 크롬·전용 프로필)을 붙인 CLI 인자."""
    args = list(args)
    cmd = next((a for a in args if not a.startswith("-")), "")
    wants_help = "--help" in args or "-h" in args
    if cmd == "open" and not wants_help:
        if not _has(args, "--headed", "--headless"):
            args.append("--headed")
        if channel and not _has(args, "--browser"):
            args.append(f"--browser={channel}")
        if not _has(args, "--profile", "--persistent"):
            args.append(f"--profile={profile_dir()}")
    if cmd not in GLOBAL_COMMANDS and not _has(args, "-s", "--session") and "--help" not in args[:1] \
            and "-h" not in args[:1] and "--version" not in args[:1]:
        args.insert(0, f"-s={SESSION}")
    return args


def run(args: list, say) -> int:
    if not args:
        say("사용법: browser <명령> [인자]  예) browser open https://search.google.com/search-console")
        say("명령 목록: browser --help")
        return 1
    node, ver = find_node()
    cli, _ = installed_cli()
    if not ver or ver[0] < NODE_MIN or not cli:
        say("× 작업용 브라우저가 아직 준비되지 않았습니다. browser-status 로 확인하고, "
            "필요한 내려받기·설치는 사용자 허락을 받은 뒤 하세요 (browser-setup).")
        return 3
    cmd = next((a for a in args if not a.startswith("-")), "")
    if cmd in BLOCKED_COMMANDS:
        say(f"× '{cmd}' 명령은 프로그램이나 브라우저를 내려받기 때문에 이 스킬에서는 쓰지 않습니다. "
            "작업용 창은 이 컴퓨터에 설치된 크롬을 씁니다. 크롬이 없으면 사용자에게 설치를 요청하세요.")
        return 1
    channel, _ = find_browser()
    final = build_args(args, channel)
    work = work_dir()
    work.mkdir(parents=True, exist_ok=True)
    say(f"(작업 폴더: {work} — 출력의 .playwright-cli/ 경로는 이 폴더 기준)")
    sys.stdout.flush()
    out_dir = work / ".seo-aeo-out"
    out_dir.mkdir(exist_ok=True)
    out_file = out_dir / f"run-{os.getpid()}.txt"
    try:
        # 출력은 파일로 받는다: 브라우저를 띄우는 백그라운드 프로세스가 출력 통로를 붙잡아도 끝을 기다리지 않도록
        with open(out_file, "wb") as fh:
            rc = subprocess.run([str(node), str(cli)] + final, cwd=str(work), stdin=subprocess.DEVNULL,
                                stdout=fh, stderr=subprocess.STDOUT).returncode
    except OSError as e:
        say(f"× Playwright CLI를 실행하지 못했습니다: {e}")
        return 1
    try:
        text = out_file.read_bytes().decode("utf-8", errors="replace")
    except OSError:
        text = ""
    try:
        out_file.unlink()
    except OSError:
        pass
    if text:
        sys.stdout.write(text if text.endswith("\n") else text + "\n")
    if cmd == "snapshot" and "[ref=" not in text:
        # 화면 정보를 파일로만 저장했으면 내용을 이어서 보여 준다 (작업 폴더 밖 파일을 따로 열지 않아도 되게)
        snap = _snapshot_file(text, work)
        if snap:
            say(f"--- 화면 정보 ({snap.name}) ---")
            try:
                sys.stdout.write(snap.read_text("utf-8", errors="replace"))
            except OSError as e:
                say(f"(화면 정보 파일을 읽지 못했습니다: {e})")
    sys.stdout.flush()
    return rc


def _snapshot_file(text: str, work: Path) -> Path | None:
    """CLI 출력에 나온 화면 정보 파일(.playwright-cli/….yml) 경로."""
    for rel in re.findall(r"(\.playwright-cli[\\/][^\s)\]\"'`]+\.ya?ml)", text):
        p = work / rel
        if p.is_file():
            return p
    return None

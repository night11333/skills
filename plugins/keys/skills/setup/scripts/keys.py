"""깃허브·버셀·수파베이스 키를 입력 창으로 받아 .env 에 적고, 키마다 실제로 붙는지 확인한다.

PY keys.py ready                         파이썬·플레이라이트·브라우저 확인
PY keys.py tools                         노드(Node.js)·깃(Git)이 있는지, 노드가 20.19 이상인지
PY keys.py check <폴더>                  .env 에 키 이름이 있는지 (값은 내지 않음)
PY keys.py ask <폴더> [github vercel supabase]   키 입력 창 띄우기 (곧바로 작업 번호를 돌려줌)
PY keys.py wait <작업 번호>              입력 창이 끝날 때까지 기다리기
PY keys.py verify <폴더> [github vercel supabase] 키로 서비스에 붙어 보기
PY keys.py link <폴더>                   버셀이 깃허브 저장소를 볼 수 있게 허락됐는지 확인
PY keys.py web …                         작업용 브라우저 (mx_common.cmd_web 참고)
"""
import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mx_common as mx  # noqa: E402

SERVICES = {
    "github": {
        "name": "GITHUB_TOKEN", "label": "깃허브 키 (GitHub)",
        "hint": "ghp_ 로 시작해요. 깃허브 화면의 초록 칸 옆 복사 단추를 누른 뒤 붙여 넣습니다.",
        "prefix": ["ghp_", "github_pat_"], "min": 30,
    },
    "vercel": {
        "name": "VERCEL_TOKEN", "label": "버셀 키 (Vercel)",
        "hint": "버셀 화면에 한 번만 보이는 키를 복사해 붙여 넣습니다.", "min": 20,
    },
    "supabase": {
        "name": "SUPABASE_ACCESS_TOKEN", "label": "수파베이스 키 (Supabase)",
        "hint": "sbp_ 로 시작해요.", "prefix": ["sbp_"], "min": 30,
    },
}
GITHUB_SCOPES = ["repo", "workflow", "read:org"]
NODE_MIN = (20, 19)  # 홈페이지(Next.js)를 만드는 데 필요한 노드 버전


def pick(args):
    names = [a.lower() for a in args] or list(SERVICES)
    bad = [n for n in names if n not in SERVICES]
    if bad:
        raise mx.Stop("모르는 서비스: " + ", ".join(bad) + " (github, vercel, supabase 중에서)")
    return names


def folder_of(args):
    if not args:
        raise mx.Stop("폴더 경로가 필요합니다")
    f = Path(args[0]).expanduser().resolve()
    if not f.is_dir():
        raise mx.Stop(f"폴더가 없습니다: {f}")
    return f, args[1:]


def cmd_check(args):
    f, _ = folder_of(args)
    env = mx.env_path(f)
    mx.say(f".env: {'있음' if env.exists() else '없음'} ({env})")
    if (f / ".env.txt").exists():
        mx.say("주의: .env.txt 가 있습니다 (메모장으로 저장하다 생긴 파일일 수 있어요)")
    for line in mx.env_report(env, [s["name"] for s in SERVICES.values()]):
        mx.say("  " + line)
    gi = f / ".gitignore"
    ok = gi.exists() and ".env" in [x.strip() for x in gi.read_text(encoding="utf-8-sig", errors="replace").splitlines()]
    mx.say(f".gitignore 에 .env: {'있음' if ok else '없음'}")
    return 0


def cmd_ask(args):
    f, rest = folder_of(args)
    added = mx.ensure_gitignore(f)
    if added:
        mx.say(".gitignore 에 더함: " + ", ".join(added))
    items = [SERVICES[n] for n in pick(rest)]
    job = mx.ask_secrets(mx.env_path(f), items, title="키 연결: 키 입력 창")
    mx.say(f"키 입력 창을 띄웠습니다 (작업 번호 {job}). 다음: wait {job}")
    return 0


def cmd_wait(args):
    if not args:
        raise mx.Stop("작업 번호가 필요합니다")
    return mx.cmd_ask_wait(args[0], int(args[1]) if len(args) > 1 else 540)


def check_github(tok):
    st, h, body = mx.http("GET", "https://api.github.com/user",
                          {"Authorization": f"Bearer {tok}", "Accept": "application/vnd.github+json"})
    if st != 200:
        return False, f"연결 안 됨 ({st}). 키가 틀렸거나 만료됐어요"
    scopes = [s.strip() for s in (h.get("X-OAuth-Scopes") or h.get("x-oauth-scopes") or "").split(",") if s.strip()]
    login = body.get("login", "?") if isinstance(body, dict) else "?"
    if tok.startswith("github_pat_"):
        return True, f"연결됨 (계정 {login}). 세부 권한 키라 권한 목록은 확인하지 못했어요"
    have = set(scopes)
    # admin:org 를 고르면 read:org 가 따라온다
    if "admin:org" in have or "write:org" in have:
        have.add("read:org")
    missing = [s for s in GITHUB_SCOPES if s not in have]
    if missing:
        return False, f"연결됨 (계정 {login}). 빠진 권한: {', '.join(missing)}. 키를 다시 만들어야 해요"
    return True, f"연결됨 (계정 {login}, 권한 {', '.join(GITHUB_SCOPES)} 있음)"


def check_vercel(tok):
    st, _, body = mx.http("GET", "https://api.vercel.com/v2/user", {"Authorization": f"Bearer {tok}"})
    if st != 200:
        return False, f"연결 안 됨 ({st}). 키가 틀렸거나 만료됐어요"
    user = body.get("user", {}) if isinstance(body, dict) else {}
    return True, f"연결됨 (계정 {user.get('username', '?')})"


def check_supabase(tok):
    st, _, body = mx.http("GET", "https://api.supabase.com/v1/projects", {"Authorization": f"Bearer {tok}"})
    if st != 200:
        return False, f"연결 안 됨 ({st}). 키가 틀렸거나 만료됐어요"
    projects = body if isinstance(body, list) else []
    names = ", ".join(p.get("name", "?") for p in projects[:5])
    return True, f"연결됨 (프로젝트 {len(projects)}개{': ' + names if names else ''})"


CHECKS = {"github": check_github, "vercel": check_vercel, "supabase": check_supabase}


def cmd_verify(args):
    f, rest = folder_of(args)
    env = mx.read_env(mx.env_path(f))
    bad = 0
    for n in pick(rest):
        tok = env.get(SERVICES[n]["name"])
        if not tok:
            mx.say(f"{n}: ❌ .env 에 {SERVICES[n]['name']} 가 없어요")
            bad += 1
            continue
        ok, msg = CHECKS[n](tok)
        mx.say(f"{n}: {'✅' if ok else '❌'} {msg}")
        bad += 0 if ok else 1
    return 0 if bad == 0 else 5


def cmd_link(args):
    """버셀이 깃허브 저장소를 볼 수 있는지 본다. 끝 코드: 0 허락됨, 5 허락 필요, 6 확인하지 못함."""
    f, _ = folder_of(args)
    env = mx.read_env(mx.env_path(f))
    gh, vc = (env.get(SERVICES[n]["name"]) for n in ("github", "vercel"))
    if not gh or not vc:
        raise mx.Stop("깃허브 키와 버셀 키가 .env 에 모두 있어야 확인할 수 있어요")
    auth = {"Authorization": f"Bearer {gh}", "Accept": "application/vnd.github+json"}
    st, _, me = mx.http("GET", "https://api.github.com/user", auth)
    login = me.get("login") if st == 200 and isinstance(me, dict) else None
    if not login:
        mx.say(f"버셀 저장소 허락: ❓ 깃허브 계정을 확인하지 못했어요 ({st})")
        return 6
    # 저장소가 이미 있는 계정이면 전체를 허락하기 전에 알려야 한다
    st, _, repos = mx.http("GET", "https://api.github.com/user/repos?affiliation=owner&per_page=100", auth)
    if st == 200 and isinstance(repos, list):
        mx.say(f"깃허브 계정 {login} 의 저장소: {len(repos)}개{' 이상' if len(repos) == 100 else ''}")
    else:
        mx.say(f"깃허브 계정 {login} 의 저장소: 개수를 확인하지 못했어요")
    st, _, spaces = mx.http("GET", "https://api.vercel.com/v1/integrations/git-namespaces?provider=github",
                            {"Authorization": f"Bearer {vc}"})
    if st != 200 or not isinstance(spaces, list):
        mx.say(f"버셀 저장소 허락: ❓ 버셀에서 확인하지 못했어요 ({st})")
        return 6
    spaces = [s for s in spaces if isinstance(s, dict)]
    mine = next((s for s in spaces if str(s.get("slug", "")).lower() == login.lower()), None)
    if mine and mine.get("requireReauth") is True:
        mx.say("버셀 저장소 허락: ❌ 버셀이 깃허브에 다시 로그인하라고 해요")
        return 5
    if mine and mine.get("installationId"):
        mx.say(f"버셀 저장소 허락: ✅ 허락됨 (깃허브 계정 {login})")
        return 0
    mx.say(f"버셀 저장소 허락: ❌ 아직 허락하지 않았어요 (깃허브 계정 {login})")
    return 5


def usual_places(name):
    """PATH 에 없을 때 찾아볼, 설치 프로그램이 기본으로 두는 자리."""
    if mx.IS_WIN:
        pf = [os.environ.get(k) for k in ("PROGRAMFILES", "PROGRAMFILES(X86)", "PROGRAMW6432")]
        local = os.environ.get("LOCALAPPDATA")
        if name == "node":
            return [os.path.join(b, "nodejs", "node.exe") for b in pf if b]
        return [os.path.join(b, "Git", "cmd", "git.exe") for b in pf if b] + \
            ([os.path.join(local, "Programs", "Git", "cmd", "git.exe")] if local else [])
    if name == "node":
        return ["/usr/local/bin/node", "/opt/homebrew/bin/node"]
    return ["/usr/local/bin/git", "/opt/homebrew/bin/git"]


def first_line(cmd):
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=20, stdin=subprocess.DEVNULL)
    except (OSError, subprocess.SubprocessError):
        return None
    lines = (r.stdout or "").strip().splitlines()
    return lines[0].strip() if r.returncode == 0 and lines else None


def tool_version(name):
    """(버전 숫자 묶음, 이 대화에서 바로 쓸 수 있는지). 없으면 (None, False)."""
    exe = shutil.which(name)
    # 맥의 /usr/bin/git 은 개발 도구가 없으면 설치 창만 띄우는 껍데기다. 부르기 전에 먼저 본다
    if exe and mx.IS_MAC and name == "git" and os.path.realpath(exe) == "/usr/bin/git" \
            and first_line(["xcode-select", "-p"]) is None:
        exe = None
    on_path = bool(exe)
    if not exe:
        exe = next((c for c in usual_places(name) if os.path.exists(c)), None)
    m = re.search(r"\d+(?:\.\d+)+", first_line([exe, "--version"]) or "") if exe else None
    if not m:
        return None, False
    return tuple(int(x) for x in m.group(0).split(".")[:3]), on_path


def cmd_tools(_args):
    need, reopen = [], []
    for name, label, short in (("node", "노드(Node.js)", "노드"), ("git", "깃(Git)", "깃")):
        ver, on_path = tool_version(name)
        if not ver:
            mx.say(f"{label}: 없음")
            need.append(short)
            continue
        text = ("v" if name == "node" else "") + ".".join(str(x) for x in ver)
        if name == "node" and ver[:2] < NODE_MIN:
            mx.say(f"{label}: {text} ({NODE_MIN[0]}.{NODE_MIN[1]} 이상이 필요해요)")
            need.append(short)
        elif not on_path:
            mx.say(f"{label}: {text} (깔려 있지만 이 대화에서는 아직 쓸 수 없어요)")
            reopen.append(short)
        else:
            mx.say(f"{label}: {text}")
    if need:
        mx.say("설치 필요: " + ", ".join(need))
    elif reopen:
        mx.say("앱 다시 열기 필요: " + ", ".join(reopen))
    else:
        mx.say("준비됨")
    return 0


if __name__ == "__main__":
    mx.run_main({"ready": mx.cmd_ready, "tools": cmd_tools, "check": cmd_check, "ask": cmd_ask, "wait": cmd_wait,
                 "verify": cmd_verify, "link": cmd_link, "web": mx.cmd_web})

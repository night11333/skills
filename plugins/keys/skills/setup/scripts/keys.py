"""깃허브·버셀·수파베이스 키를 입력 창으로 받아 .env 에 적고, 키마다 실제로 붙는지 확인한다.

PY keys.py ready                         파이썬·플레이라이트·브라우저 확인
PY keys.py check <폴더>                  .env 에 키 이름이 있는지 (값은 내지 않음)
PY keys.py ask <폴더> [github vercel supabase]   키 입력 창 띄우기 (곧바로 작업 번호를 돌려줌)
PY keys.py wait <작업 번호>              입력 창이 끝날 때까지 기다리기
PY keys.py verify <폴더> [github vercel supabase] 키로 서비스에 붙어 보기
PY keys.py web …                         작업용 브라우저 (mx_common.cmd_web 참고)
"""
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


if __name__ == "__main__":
    mx.run_main({"ready": mx.cmd_ready, "check": cmd_check, "ask": cmd_ask, "wait": cmd_wait,
                 "verify": cmd_verify, "web": mx.cmd_web})

"""구글 캘린더와 지메일을 연결한다. 클라이언트 값은 내려받은 파일이나 입력 창으로 받고, 허락은 내 PC 에서 받아 .env 에 적는다.

PY google.py ready                      파이썬 확인 (작업용 브라우저는 꼭 필요하지 않음)
PY google.py check <폴더>               .env 의 구글 값이 있는지 (값은 내지 않음)
PY google.py open <setup|calendar|gmail|clients|access>   구글 화면을 평소 브라우저로 연다
PY google.py json <폴더> [파일]         내려받은 클라이언트 JSON 파일을 읽어 .env 에 적는다 (파일을 안 주면 다운로드 폴더에서 찾음)
PY google.py ask <폴더>                 클라이언트 ID 와 시크릿 입력 창 (곧바로 작업 번호를 돌려줌)
PY google.py wait <작업 번호>           입력 창이 끝날 때까지 기다리기
PY google.py login <폴더> [초] [--no-mail]   구글 동의 화면을 열고, 허락하면 토큰을 받아 .env 에 적는다
PY google.py refresh <폴더>             토큰 새로 받기
PY google.py test <폴더>                캘린더와 메일을 읽어 본다 (건수만 보여 줌)
PY google.py web …                      작업용 브라우저 (mx_common.cmd_web 참고)
"""
import base64
import datetime as dt
import hashlib
import http.server
import json
import re
import secrets
import socket
import sys
import threading
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mx_common as mx  # noqa: E402

AUTH = "https://accounts.google.com/o/oauth2/v2/auth"
TOKEN = "https://oauth2.googleapis.com/token"
CAL = "https://www.googleapis.com/calendar/v3/calendars/primary/events"
GMAIL = "https://gmail.googleapis.com/gmail/v1/users/me"
SCOPE_CAL = "https://www.googleapis.com/auth/calendar.events"
SCOPE_READ = "https://www.googleapis.com/auth/gmail.readonly"
SCOPE_COMPOSE = "https://www.googleapis.com/auth/gmail.compose"
SCOPE_LABEL = {SCOPE_CAL: "캘린더 일정 보고 올리기", SCOPE_READ: "받은 메일 보기", SCOPE_COMPOSE: "메일 초안 넣기"}
NAMES = ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN", "GOOGLE_ACCESS_TOKEN",
         "GOOGLE_ACCESS_TOKEN_EXPIRES_AT", "GOOGLE_SCOPES"]
ID_RE = r"[0-9]+-[0-9a-z]+\.apps\.googleusercontent\.com"
ITEMS = [
    {"name": "GOOGLE_CLIENT_ID", "label": "구글 클라이언트 ID",
     "hint": "구글 클라우드 화면에서 클라이언트를 만든 뒤 뜨는 창의 '클라이언트 ID'예요.",
     "pattern": ID_RE, "pattern_hint": "보통 숫자로 시작하고 .apps.googleusercontent.com 으로 끝나요", "min": 30},
    {"name": "GOOGLE_CLIENT_SECRET", "label": "구글 클라이언트 보안 비밀번호",
     "hint": "같은 창의 '클라이언트 보안 비밀번호(Client secret)'예요. 창을 닫으면 다시 볼 수 없어요.",
     "min": 10},
]
# 구글 화면 주소. 공식 문서에 적힌 주소다.
PAGES = {
    "setup": "https://console.cloud.google.com/auth/overview/personal",
    "calendar": "https://console.cloud.google.com/apis/enableflow;apiid=calendar-json.googleapis.com",
    "gmail": "https://console.cloud.google.com/apis/enableflow;apiid=gmail.googleapis.com",
    "clients": "https://console.cloud.google.com/auth/clients",
    "access": "https://myaccount.google.com/connections",
}


def now():
    return dt.datetime.now(dt.timezone.utc)


def iso(t):
    return t.astimezone().isoformat(timespec="seconds")


def parse(s):
    try:
        return dt.datetime.fromisoformat(s)
    except (TypeError, ValueError):
        return None


def folder_of(args):
    if not args:
        raise mx.Stop("폴더 경로가 필요합니다")
    f = Path(args[0]).expanduser().resolve()
    if not f.is_dir():
        raise mx.Stop(f"폴더가 없습니다: {f}")
    return f, args[1:]


def cmd_check(args):
    f, _ = folder_of(args)
    env = mx.read_env(mx.env_path(f))
    for n in NAMES:
        if n == "GOOGLE_ACCESS_TOKEN_EXPIRES_AT":
            mx.say(f"{n}: {env.get(n) or '없음'}")  # 날짜는 비밀이 아니다
        elif n == "GOOGLE_SCOPES":
            got = [SCOPE_LABEL.get(s, s.rsplit('/', 1)[-1]) for s in (env.get(n) or "").split()]
            mx.say(f"{n}: {', '.join(got) if got else '없음'}")
        else:
            mx.say(f"{n}: {'있음' if env.get(n) else '없음'}")
    return 0


def cmd_open(args):
    if not args or args[0] not in PAGES:
        raise mx.Stop("열 화면을 적습니다: " + ", ".join(PAGES))
    mx.open_default_browser(PAGES[args[0]])
    mx.say(f"평소 브라우저에 열었습니다: {PAGES[args[0]]}")
    return 0


def cmd_json(args):
    f, rest = folder_of(args)
    if rest:
        src = Path(rest[0]).expanduser()
    else:
        found = sorted((Path.home() / "Downloads").glob("client_secret*.json"), key=lambda p: p.stat().st_mtime)
        if not found:
            raise mx.Stop("다운로드 폴더에 client_secret 으로 시작하는 JSON 파일이 없습니다. "
                          "파일 경로를 함께 주거나 ask 로 직접 넣습니다")
        src = found[-1]
    if not src.is_file():
        raise mx.Stop(f"파일이 없습니다: {src}")
    try:
        data = json.loads(src.read_text(encoding="utf-8-sig"))
    except ValueError:
        raise mx.Stop("JSON 파일을 읽지 못했습니다. 구글 화면에서 다시 내려받습니다")
    kind = next((k for k in ("installed", "web") if isinstance(data.get(k), dict)), None)
    if not kind or not data[kind].get("client_id"):
        raise mx.Stop("이 파일에는 클라이언트 ID 가 없습니다. 클라이언트를 만든 뒤 뜨는 창에서 내려받은 파일인지 확인합니다")
    if kind == "web":
        raise mx.Stop("이 클라이언트는 '웹 애플리케이션' 종류입니다. '데스크톱 앱' 종류로 새로 만들어야 합니다 "
                      "(웹 종류는 내 PC 로 돌아오는 주소를 받지 않습니다)")
    cid, sec = data[kind]["client_id"], data[kind].get("client_secret") or ""
    if not re.fullmatch(ID_RE, cid):
        raise mx.Stop("클라이언트 ID 의 모양이 예상과 다릅니다. 파일을 다시 내려받습니다")
    path = mx.env_path(f)
    mx.upsert_env(path, {"GOOGLE_CLIENT_ID": cid, "GOOGLE_CLIENT_SECRET": sec})
    added = mx.ensure_gitignore(f)
    if added:
        mx.say(".gitignore 에 더함: " + ", ".join(added))
    mx.say(f"✅ 클라이언트 값을 .env 에 적었습니다 (파일: {src.name}, 값은 보여 주지 않음)")
    mx.say("   내려받은 JSON 파일에도 같은 값이 들어 있습니다. 다 쓴 뒤에는 사용자가 직접 지우는 것이 안전합니다")
    return 0


def cmd_ask(args):
    f, _ = folder_of(args)
    added = mx.ensure_gitignore(f)
    if added:
        mx.say(".gitignore 에 더함: " + ", ".join(added))
    job = mx.ask_secrets(mx.env_path(f), ITEMS, title="구글 연결: 클라이언트 값 입력 창")
    mx.say(f"구글 클라이언트 값 입력 창을 띄웠습니다 (작업 번호 {job}). 다음: wait {job}")
    return 0


def cmd_wait(args):
    if not args:
        raise mx.Stop("작업 번호가 필요합니다")
    return mx.cmd_ask_wait(args[0], int(args[1]) if len(args) > 1 else 540)


def google_error(body):
    if isinstance(body, dict):
        err = body.get("error")
        if isinstance(err, dict):  # API 오류는 error 가 묶음이다
            reason = ""
            for d in err.get("details") or []:
                if isinstance(d, dict) and d.get("reason"):
                    reason = d["reason"]
            return f"{err.get('status') or err.get('code')} {reason} {err.get('message') or ''}".strip()
        return f"{err or ''} {body.get('error_description') or ''}".strip()
    return str(body)[:200]


EXPLAIN = {
    "redirect_uri_mismatch": "클라이언트 종류가 '데스크톱 앱'이 아닙니다. 데스크톱 앱 종류로 새로 만들고 json 이나 ask 로 다시 넣습니다",
    "client_user_mismatch": "개인용으로 만든 연결은 그것을 만든 구글 계정으로만 허락할 수 있습니다. 같은 계정으로 login 을 다시 합니다",
    "access_denied": "동의 화면에서 취소했거나, 이 계정이 테스트 사용자에 없습니다. 구글 화면의 '대상'에서 내 계정을 테스트 사용자로 넣고 login 을 다시 합니다",
    "invalid_client": "클라이언트 ID 나 보안 비밀번호가 틀렸습니다. json 이나 ask 로 다시 넣습니다",
    "deleted_client": "이 클라이언트는 지워졌습니다. 새로 만들고 json 이나 ask 로 다시 넣습니다",
    "invalid_grant": "허락이 끝났거나 거둬졌습니다. login 을 다시 합니다 "
                     "(테스트 상태의 연결은 7일마다 끝나고, 구글 비밀번호를 바꿔도 끝납니다)",
    "admin_policy_enforced": "회사나 학교 계정의 관리자가 이 연결을 막았습니다. 개인 구글 계정으로 하거나 관리자에게 묻습니다",
    "SERVICE_DISABLED": "이 API 를 아직 켜지 않았습니다. open calendar 와 open gmail 로 화면을 열어 '사용'을 누릅니다",
    "accessNotConfigured": "이 API 를 아직 켜지 않았습니다. open calendar 와 open gmail 로 화면을 열어 '사용'을 누릅니다",
    "ACCESS_TOKEN_SCOPE_INSUFFICIENT": "허락한 범위에 이 일이 없습니다. login 을 다시 하고 동의 화면의 칸을 모두 켭니다",
}


def explain(err):
    for k, v in EXPLAIN.items():
        if k in err:
            return v
    return ""


def save_tokens(path, tok):
    """토큰 응답을 .env 에 적는다. 새 refresh_token 이 없으면 있던 것을 그대로 둔다."""
    up = {"GOOGLE_ACCESS_TOKEN": tok["access_token"],
          "GOOGLE_ACCESS_TOKEN_EXPIRES_AT": iso(now() + dt.timedelta(seconds=int(tok.get("expires_in", 0))))}
    if tok.get("refresh_token"):
        up["GOOGLE_REFRESH_TOKEN"] = tok["refresh_token"]
    if tok.get("scope"):
        up["GOOGLE_SCOPES"] = " ".join(s for s in tok["scope"].split() if s in SCOPE_LABEL)
    mx.upsert_env(path, up)
    return up


def free_port():
    """내 PC 안에서만 쓰는 빈 포트. 9330~9339 는 다른 프로그램 자리라 피한다."""
    for _ in range(20):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
            s.bind(("127.0.0.1", 0))
            port = s.getsockname()[1]
        if not 9330 <= port <= 9339:
            return port
    raise mx.Stop("쓸 수 있는 포트를 찾지 못했습니다. 잠시 뒤 다시 합니다")


def cmd_login(args):
    f, rest = folder_of(args)
    no_mail = "--no-mail" in rest
    rest = [a for a in rest if not a.startswith("--")]
    path = mx.env_path(f)
    env = mx.read_env(path)
    cid = env.get("GOOGLE_CLIENT_ID")
    if not cid:
        raise mx.Stop(".env 에 GOOGLE_CLIENT_ID 가 없습니다. json 이나 ask 로 먼저 넣습니다")
    timeout = int(rest[0]) if rest else 300
    scopes = [SCOPE_CAL] if no_mail else [SCOPE_CAL, SCOPE_READ, SCOPE_COMPOSE]
    port = free_port()
    uri = f"http://127.0.0.1:{port}"
    state = secrets.token_urlsafe(16)
    verifier = secrets.token_urlsafe(64)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).rstrip(b"=").decode()
    got = {}
    done = threading.Event()

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            q = urllib.parse.urlsplit(self.path)
            params = dict(urllib.parse.parse_qsl(q.query))
            if q.path != "/" or not (params.get("code") or params.get("error")):
                self.send_response(404)
                self.end_headers()
                return
            got.update(params)
            ok = params.get("code") and params.get("state") == state
            msg = "구글 연결을 받았어요. 이 창은 닫고 클로드 화면으로 돌아가세요." if ok else \
                "연결하지 못했어요. 클로드 화면에서 까닭을 확인하세요."
            page = f"<!doctype html><meta charset=utf-8><title>구글 연결</title>" \
                   f"<p style='font:20px sans-serif;margin:3em'>{msg}</p>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(page.encode())
            done.set()

        def log_message(self, *a):
            pass

    server = http.server.HTTPServer(("127.0.0.1", port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    # prompt=consent: 전에 허락한 적이 있어도 다시 받기용 토큰을 새로 받는다
    url = AUTH + "?" + urllib.parse.urlencode({
        "client_id": cid, "redirect_uri": uri, "response_type": "code", "scope": " ".join(scopes), "state": state,
        "code_challenge": challenge, "code_challenge_method": "S256", "access_type": "offline", "prompt": "consent"})
    try:
        # 구글은 자동으로 움직이는 브라우저의 로그인을 막을 수 있어서 평소 브라우저로 연다
        mx.open_default_browser(url)
        mx.say("평소 브라우저에 구글 동의 화면을 열었습니다. 사용자가 계정을 고르고 허락합니다")
        mx.say(f"허락을 기다립니다 (최대 {timeout}초)")
        if not done.wait(timeout):
            mx.say("시간 안에 허락이 오지 않았습니다. login 을 다시 합니다")
            return 4
    finally:
        server.shutdown()
        server.server_close()
    if got.get("error"):
        mx.say(f"❌ 구글이 거절했어요: {got.get('error')}")
        if explain(got.get("error", "")):
            mx.say("   " + explain(got["error"]))
        return 5
    if got.get("state") != state or not got.get("code"):
        mx.say("❌ 받은 답이 이 연결의 것이 아닙니다. login 을 다시 합니다")
        return 5
    data = {"grant_type": "authorization_code", "client_id": cid, "redirect_uri": uri, "code": got["code"],
            "code_verifier": verifier}
    if env.get("GOOGLE_CLIENT_SECRET"):
        data["client_secret"] = env["GOOGLE_CLIENT_SECRET"]
    st, _, body = mx.http("POST", TOKEN, data=data)
    if st != 200 or not isinstance(body, dict) or "access_token" not in body:
        err = google_error(body)
        mx.say(f"❌ 토큰을 받지 못했어요 ({st}): {mx.mask(err)}")
        if explain(err):
            mx.say("   " + explain(err))
        return 5
    if not body.get("refresh_token"):
        mx.say("❌ 다시 받기용 토큰이 오지 않았어요. 서버가 스스로 이어 갈 수 없습니다. "
               "클라이언트 종류가 '데스크톱 앱'인지 확인하고 login 을 다시 합니다")
        return 5
    up = save_tokens(path, body)
    granted = (up.get("GOOGLE_SCOPES") or "").split()
    mx.say("✅ 허락을 받아 .env 에 저장했습니다 (값은 보여 주지 않음)")
    for s in scopes:
        mx.say(f"   {SCOPE_LABEL[s]}: {'허락함' if s in granted else '허락하지 않음'}")
    missing = [s for s in scopes if s not in granted]
    if missing:
        mx.say("⚠️ 동의 화면에서 켜지 않은 칸이 있습니다. 그 기능은 되지 않습니다. 모두 쓰려면 login 을 다시 하고 칸을 모두 켭니다")
        return 0 if SCOPE_CAL in granted or SCOPE_READ in granted else 5
    return 0


def refresh(path, env):
    if not env.get("GOOGLE_REFRESH_TOKEN") or not env.get("GOOGLE_CLIENT_ID"):
        raise mx.Stop("다시 받기용 토큰이 없습니다. login 을 합니다")
    data = {"grant_type": "refresh_token", "client_id": env["GOOGLE_CLIENT_ID"],
            "refresh_token": env["GOOGLE_REFRESH_TOKEN"]}
    if env.get("GOOGLE_CLIENT_SECRET"):
        data["client_secret"] = env["GOOGLE_CLIENT_SECRET"]
    st, _, body = mx.http("POST", TOKEN, data=data)
    if st != 200 or not isinstance(body, dict) or "access_token" not in body:
        err = google_error(body)
        raise mx.Stop(f"토큰을 새로 받지 못했습니다 ({st}): {mx.mask(err)}. {explain(err) or 'login 을 다시 합니다'}")
    body.pop("scope", None)  # 범위는 login 때 적은 것을 둔다
    return save_tokens(path, body)


def cmd_refresh(args):
    f, _ = folder_of(args)
    path = mx.env_path(f)
    up = refresh(path, mx.read_env(path))
    mx.say(f"✅ 토큰을 새로 받았습니다. 만료: {up['GOOGLE_ACCESS_TOKEN_EXPIRES_AT']}")
    return 0


def cmd_test(args):
    """캘린더와 메일을 읽어 본다. 건수만 보여 주고 제목, 보낸 사람, 내용은 내지 않는다."""
    f, _ = folder_of(args)
    path = mx.env_path(f)
    env = mx.read_env(path)
    if not env.get("GOOGLE_REFRESH_TOKEN"):
        raise mx.Stop("허락을 아직 받지 않았습니다. login 을 먼저 합니다")
    exp = parse(env.get("GOOGLE_ACCESS_TOKEN_EXPIRES_AT"))
    if not env.get("GOOGLE_ACCESS_TOKEN") or not exp or exp - now() < dt.timedelta(minutes=5):
        refresh(path, env)
        env = mx.read_env(path)
        mx.say("토큰이 끝나 가서 새로 받았습니다")
    head = {"Authorization": f"Bearer {env['GOOGLE_ACCESS_TOKEN']}"}
    granted = (env.get("GOOGLE_SCOPES") or "").split()
    bad = 0
    if SCOPE_CAL in granted:
        kst = dt.timezone(dt.timedelta(hours=9))
        day = dt.datetime.now(kst).replace(hour=0, minute=0, second=0, microsecond=0)
        q = urllib.parse.urlencode({"timeMin": day.isoformat(), "timeMax": (day + dt.timedelta(days=1)).isoformat(),
                                    "singleEvents": "true", "maxResults": "50", "fields": "items(id)"})
        st, _, body = mx.http("GET", f"{CAL}?{q}", head)
        if st == 200 and isinstance(body, dict):
            mx.say(f"✅ 캘린더: 읽었습니다. 오늘 일정 {len(body.get('items') or [])}건")
        else:
            bad += 1
            err = google_error(body)
            mx.say(f"❌ 캘린더를 읽지 못했어요 ({st}): {mx.mask(err)[:160]}")
            if explain(err):
                mx.say("   " + explain(err))
    else:
        mx.say("캘린더: 허락하지 않음")
    if SCOPE_READ in granted:
        q = urllib.parse.urlencode({"q": "in:inbox", "maxResults": "5", "fields": "messages(id)"})
        st, _, body = mx.http("GET", f"{GMAIL}/messages?{q}", head)
        if st == 200 and isinstance(body, dict):
            mx.say(f"✅ 메일: 받은편지함을 읽었습니다 (최근 {len(body.get('messages') or [])}통의 번호만 확인)")
        else:
            bad += 1
            err = google_error(body)
            mx.say(f"❌ 메일을 읽지 못했어요 ({st}): {mx.mask(err)[:160]}")
            if explain(err):
                mx.say("   " + explain(err))
    else:
        mx.say("메일: 허락하지 않음")
    return 5 if bad else 0


if __name__ == "__main__":
    mx.run_main({"ready": mx.cmd_ready, "check": cmd_check, "open": cmd_open, "json": cmd_json, "ask": cmd_ask,
                 "wait": cmd_wait, "login": cmd_login, "refresh": cmd_refresh, "test": cmd_test, "web": mx.cmd_web})

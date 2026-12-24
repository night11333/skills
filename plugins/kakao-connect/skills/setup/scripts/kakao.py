"""카카오톡 '나에게 보내기'를 연결한다. 키는 입력 창으로 받고, 토큰은 내 PC 에서 받아 .env 에 적는다.

PY kakao.py ready                  파이썬·플레이라이트·브라우저 확인
PY kakao.py check <폴더>           .env 의 카카오 값이 있는지 (값은 내지 않음)
PY kakao.py uri <폴더> [포트]      리다이렉트 URI 를 정해 .env 에 적고 보여 준다
PY kakao.py ask <폴더>             REST API 키와 클라이언트 시크릿 입력 창 (곧바로 작업 번호를 돌려줌)
PY kakao.py wait <작업 번호>       입력 창이 끝날 때까지 기다리기
PY kakao.py login <폴더> [초]      카카오 동의 화면을 열고, 동의하면 토큰을 받아 .env 에 적는다
PY kakao.py send <폴더> [글] [--link 주소]   나에게 카톡 보내기 (토큰이 끝났으면 먼저 새로 받음)
PY kakao.py refresh <폴더>         토큰 새로 받기
PY kakao.py server-push <폴더>     카카오 값을 홈페이지 서버(수파베이스 kakao_tokens 표)로 옮긴다
PY kakao.py server-check <폴더>    서버에 카카오 값이 있는지와 만료 날짜 (토큰은 읽지 않음)
PY kakao.py server-log <폴더> [줄 수]   서버가 남긴 알림 기록(notify_log) 보기
PY kakao.py web …                  작업용 브라우저 (mx_common.cmd_web 참고)
"""
import datetime as dt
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

AUTH = "https://kauth.kakao.com/oauth/authorize"
TOKEN = "https://kauth.kakao.com/oauth/token"
MEMO = "https://kapi.kakao.com/v2/api/talk/memo/default/send"
CALLBACK_PATH = "/kakao/callback"
# 9330~9339 는 네이버 올리기 등이 쓰는 자리라 피한다
DEFAULT_PORT = 8765
NAMES = ["KAKAO_REST_API_KEY", "KAKAO_CLIENT_SECRET", "KAKAO_REDIRECT_URI", "KAKAO_ACCESS_TOKEN",
         "KAKAO_ACCESS_TOKEN_EXPIRES_AT", "KAKAO_REFRESH_TOKEN", "KAKAO_REFRESH_TOKEN_EXPIRES_AT"]
ITEMS = [
    {"name": "KAKAO_REST_API_KEY", "label": "카카오 REST API 키",
     "hint": "카카오 개발자 화면 [앱] > [플랫폼 키] > [REST API 키] 에 있는 32글자 값이에요.",
     "pattern": r"[0-9a-f]{32}", "pattern_hint": "보통 숫자와 a~f 로 된 32글자예요", "min": 20},
    {"name": "KAKAO_CLIENT_SECRET", "label": "카카오 클라이언트 시크릿",
     "hint": "같은 REST API 키 화면의 [클라이언트 시크릿] 코드예요. 꺼 두었으면 비워 둡니다.",
     "optional": True, "min": 20},
]


def folder_of(args):
    if not args:
        raise mx.Stop("폴더 경로가 필요합니다")
    f = Path(args[0]).expanduser().resolve()
    if not f.is_dir():
        raise mx.Stop(f"폴더가 없습니다: {f}")
    return f, args[1:]


def now():
    return dt.datetime.now(dt.timezone.utc)


def iso(t):
    return t.astimezone().isoformat(timespec="seconds")


def parse(s):
    try:
        return dt.datetime.fromisoformat(s)
    except (TypeError, ValueError):
        return None


def cmd_check(args):
    f, _ = folder_of(args)
    env = mx.read_env(mx.env_path(f))
    for n in NAMES:
        if n.endswith("_EXPIRES_AT") or n == "KAKAO_REDIRECT_URI":
            mx.say(f"{n}: {env.get(n) or '없음'}")  # 날짜와 주소는 비밀이 아니다
        else:
            mx.say(f"{n}: {'있음' if env.get(n) else '없음'}")
    return 0


def cmd_uri(args):
    f, rest = folder_of(args)
    env = mx.read_env(mx.env_path(f))
    if env.get("KAKAO_REDIRECT_URI") and not rest:
        mx.say(f"리다이렉트 URI: {env['KAKAO_REDIRECT_URI']}")
        return 0
    port = int(rest[0]) if rest else DEFAULT_PORT
    if 9330 <= port <= 9339:
        raise mx.Stop("9330~9339 는 쓰지 않습니다. 다른 번호를 고릅니다")
    while not mx._port_free(port) or 9330 <= port <= 9339:
        port += 1
    uri = f"http://localhost:{port}{CALLBACK_PATH}"
    mx.upsert_env(mx.env_path(f), {"KAKAO_REDIRECT_URI": uri})
    mx.ensure_gitignore(f)
    mx.say(f"리다이렉트 URI: {uri}")
    mx.say("이 주소를 카카오 개발자 화면에 글자 하나 다르지 않게 등록합니다 (끝에 / 를 붙이지 않음)")
    return 0


def cmd_ask(args):
    f, _ = folder_of(args)
    added = mx.ensure_gitignore(f)
    if added:
        mx.say(".gitignore 에 더함: " + ", ".join(added))
    job = mx.ask_secrets(mx.env_path(f), ITEMS, title="카톡 연결: 카카오 키 입력 창")
    mx.say(f"카카오 키 입력 창을 띄웠습니다 (작업 번호 {job}). 다음: wait {job}")
    return 0


def cmd_wait(args):
    if not args:
        raise mx.Stop("작업 번호가 필요합니다")
    return mx.cmd_ask_wait(args[0], int(args[1]) if len(args) > 1 else 540)


def save_tokens(path, tok):
    """토큰 응답을 .env 에 적는다. 새 refresh_token 이 없으면 있던 것을 그대로 둔다."""
    up = {"KAKAO_ACCESS_TOKEN": tok["access_token"],
          "KAKAO_ACCESS_TOKEN_EXPIRES_AT": iso(now() + dt.timedelta(seconds=int(tok.get("expires_in", 0))))}
    if tok.get("refresh_token"):
        up["KAKAO_REFRESH_TOKEN"] = tok["refresh_token"]
        if tok.get("refresh_token_expires_in"):
            up["KAKAO_REFRESH_TOKEN_EXPIRES_AT"] = iso(
                now() + dt.timedelta(seconds=int(tok["refresh_token_expires_in"])))
    mx.upsert_env(path, up)
    return up


def kakao_error(body):
    if isinstance(body, dict):
        code = body.get("error_code") or body.get("code") or body.get("error")
        msg = body.get("error_description") or body.get("msg") or ""
        return f"{code} {msg}".strip()
    return str(body)[:200]


EXPLAIN = {
    "KOE006": "리다이렉트 URI 가 등록한 것과 다릅니다. REST API 키 화면의 리다이렉트 URI 를 확인합니다",
    "KOE004": "카카오 로그인이 꺼져 있습니다. [카카오 로그인] > [사용 설정] 을 켭니다",
    "KOE010": "클라이언트 시크릿이 틀렸거나 빠졌습니다. ask 로 다시 넣습니다",
    "KOE101": "REST API 키가 틀렸습니다. ask 로 다시 넣습니다",
    "KOE320": "동의 화면에서 받은 코드가 만료됐거나 이미 썼습니다. login 을 다시 합니다",
    "invalid_client": "REST API 키나 클라이언트 시크릿이 틀렸습니다. ask 로 다시 넣습니다",
    "-401": "토큰이 끝났습니다. refresh 를 합니다",
    "-402": "'카카오톡 메시지 전송' 동의가 없습니다. 동의항목을 켜고 login 을 다시 합니다",
    "-3": "카카오 개발자 화면에서 필요한 설정이 빠졌습니다 (동의항목, 카카오 로그인)",
}


def explain(err):
    for k, v in EXPLAIN.items():
        if k in err:
            return v
    return ""


def cmd_login(args):
    f, rest = folder_of(args)
    path = mx.env_path(f)
    env = mx.read_env(path)
    key, uri = env.get("KAKAO_REST_API_KEY"), env.get("KAKAO_REDIRECT_URI")
    if not key:
        raise mx.Stop(".env 에 KAKAO_REST_API_KEY 가 없습니다. ask 로 먼저 넣습니다")
    if not uri:
        raise mx.Stop(".env 에 KAKAO_REDIRECT_URI 가 없습니다. uri 로 먼저 정합니다")
    timeout = int(rest[0]) if rest else 300
    u = urllib.parse.urlsplit(uri)
    port = u.port or 80
    state = secrets.token_urlsafe(16)
    got = {}
    done = threading.Event()

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_GET(self):
            q = urllib.parse.urlsplit(self.path)
            if q.path != u.path:
                self.send_response(404)
                self.end_headers()
                return
            params = dict(urllib.parse.parse_qsl(q.query))
            got.update(params)
            ok = params.get("code") and params.get("state") == state
            msg = "카카오 연결을 받았어요. 이 창은 닫고 클로드 화면으로 돌아가세요." if ok else \
                "연결하지 못했어요. 클로드 화면에서 까닭을 확인하세요."
            page = f"<!doctype html><meta charset=utf-8><title>카톡 연결</title>" \
                   f"<p style='font:20px sans-serif;margin:3em'>{msg}</p>"
            self.send_response(200)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.end_headers()
            self.wfile.write(page.encode())
            done.set()

        def log_message(self, *a):
            pass

    servers = []
    try:
        servers.append(http.server.HTTPServer(("127.0.0.1", port), Handler))
    except OSError:
        raise mx.Stop(f"포트 {port} 를 다른 프로그램이 쓰고 있습니다. uri <폴더> {port + 1} 로 바꾸고, "
                      "카카오 화면의 리다이렉트 URI 도 같이 바꿉니다")

    class V6(http.server.HTTPServer):
        address_family = socket.AF_INET6

    try:  # 브라우저가 localhost 를 ::1 로 찾아갈 때를 위해 내 PC 안에서만 하나 더 연다
        servers.append(V6(("::1", port), Handler))
    except OSError:
        pass
    for s in servers:
        threading.Thread(target=s.serve_forever, daemon=True).start()
    url = AUTH + "?" + urllib.parse.urlencode({"client_id": key, "redirect_uri": uri, "response_type": "code",
                                               "scope": "talk_message", "state": state})
    try:
        if mx.web_port():
            mx.web_goto(url, new_tab=True)
        else:
            mx.open_default_browser(url)
            mx.say("평소 브라우저에 카카오 동의 화면을 열었습니다")
        mx.say(f"동의를 기다립니다 (최대 {timeout}초)")
        if not done.wait(timeout):
            mx.say("시간 안에 동의가 오지 않았습니다. login 을 다시 합니다")
            return 4
    finally:
        for s in servers:
            s.shutdown()
            s.server_close()
    if got.get("error"):
        mx.say(f"❌ 카카오가 거절했어요: {got.get('error')} {got.get('error_description', '')}")
        return 5
    if got.get("state") != state or not got.get("code"):
        mx.say("❌ 받은 답이 이 연결의 것이 아닙니다. login 을 다시 합니다")
        return 5
    data = {"grant_type": "authorization_code", "client_id": key, "redirect_uri": uri, "code": got["code"]}
    if env.get("KAKAO_CLIENT_SECRET"):
        data["client_secret"] = env["KAKAO_CLIENT_SECRET"]
    st, _, body = mx.http("POST", TOKEN, data=data)
    if st != 200 or not isinstance(body, dict) or "access_token" not in body:
        err = kakao_error(body)
        mx.say(f"❌ 토큰을 받지 못했어요 ({st}): {mx.mask(err)}")
        if explain(err):
            mx.say("   " + explain(err))
        return 5
    scopes = (body.get("scope") or "").split()
    up = save_tokens(path, body)
    mx.say("✅ 토큰을 받아 .env 에 저장했습니다")
    mx.say(f"   토큰 만료: {up['KAKAO_ACCESS_TOKEN_EXPIRES_AT']}")
    if "KAKAO_REFRESH_TOKEN_EXPIRES_AT" in up:
        mx.say(f"   다시 받기용 토큰 만료: {up['KAKAO_REFRESH_TOKEN_EXPIRES_AT']}")
    if scopes and "talk_message" not in scopes:
        mx.say("⚠️ '카카오톡 메시지 전송' 동의가 빠졌습니다. 동의항목을 켜고 login 을 다시 합니다")
        return 5
    return 0


def refresh(path, env):
    if not env.get("KAKAO_REFRESH_TOKEN"):
        raise mx.Stop("다시 받기용 토큰이 없습니다. login 을 합니다")
    data = {"grant_type": "refresh_token", "client_id": env["KAKAO_REST_API_KEY"],
            "refresh_token": env["KAKAO_REFRESH_TOKEN"]}
    if env.get("KAKAO_CLIENT_SECRET"):
        data["client_secret"] = env["KAKAO_CLIENT_SECRET"]
    st, _, body = mx.http("POST", TOKEN, data=data)
    if st != 200 or not isinstance(body, dict) or "access_token" not in body:
        err = kakao_error(body)
        raise mx.Stop(f"토큰을 새로 받지 못했습니다 ({st}): {mx.mask(err)}. 2달이 지났으면 login 을 다시 합니다")
    return save_tokens(path, body)


def cmd_refresh(args):
    f, _ = folder_of(args)
    path = mx.env_path(f)
    up = refresh(path, mx.read_env(path))
    mx.say(f"✅ 토큰을 새로 받았습니다. 만료: {up['KAKAO_ACCESS_TOKEN_EXPIRES_AT']}")
    if "KAKAO_REFRESH_TOKEN" in up:
        mx.say("   다시 받기용 토큰도 새로 받았습니다")
    return 0


def cmd_send(args):
    f, rest = folder_of(args)
    link = None
    if "--link" in rest:
        i = rest.index("--link")
        link = rest[i + 1] if i + 1 < len(rest) else None
        rest = rest[:i] + rest[i + 2:]
    text = rest[0] if rest else "카톡 연결이 됐어요. 이 메시지는 클로드 코드가 보냈어요."
    path = mx.env_path(f)
    env = mx.read_env(path)
    if not env.get("KAKAO_ACCESS_TOKEN"):
        raise mx.Stop("토큰이 없습니다. login 을 먼저 합니다")
    exp = parse(env.get("KAKAO_ACCESS_TOKEN_EXPIRES_AT"))
    if not exp or exp - now() < dt.timedelta(minutes=5):
        refresh(path, env)
        env = mx.read_env(path)
        mx.say("토큰이 끝나 가서 새로 받았습니다")
    link = link or env.get("KAKAO_LINK_URL") or "https://developers.kakao.com"
    tpl = {"object_type": "text", "text": text[:200], "link": {"web_url": link, "mobile_web_url": link}}
    st, _, body = mx.http("POST", MEMO, {"Authorization": f"Bearer {env['KAKAO_ACCESS_TOKEN']}"},
                          {"template_object": json.dumps(tpl, ensure_ascii=False)})
    if st == 200 and isinstance(body, dict) and body.get("result_code") == 0:
        mx.say("✅ 나에게 카톡을 보냈습니다. 휴대폰 카카오톡의 '나와의 채팅'을 확인합니다")
        return 0
    err = kakao_error(body)
    mx.say(f"❌ 보내지 못했어요 ({st}): {mx.mask(err)}")
    if explain(err):
        mx.say("   " + explain(err))
    return 5


# ───────────── 홈페이지 서버(수파베이스)로 옮기기 ─────────────
ADMIN_FIRST = "홈페이지에 관리 화면이 아직 없는 것 같아요. /bizlic-home-admin:setup 을 먼저 합니다"


def supabase_of(f):
    """(수파베이스 주소, 비밀 키). .env.local 이 먼저고, 없으면 .env 에서 읽는다."""
    local, env = mx.read_env(f / ".env.local"), mx.read_env(mx.env_path(f))
    url = (local.get("NEXT_PUBLIC_SUPABASE_URL") or env.get("NEXT_PUBLIC_SUPABASE_URL") or "").rstrip("/")
    key = local.get("SUPABASE_SECRET_KEY") or env.get("SUPABASE_SECRET_KEY")
    missing = [n for n, v in (("NEXT_PUBLIC_SUPABASE_URL", url), ("SUPABASE_SECRET_KEY", key)) if not v]
    if missing:
        raise mx.Stop(f".env.local 에 {', '.join(missing)} 가 없습니다. {ADMIN_FIRST}")
    u = urllib.parse.urlsplit(url)
    if u.scheme != "https" and not (u.scheme == "http" and u.hostname in ("localhost", "127.0.0.1", "::1")):
        raise mx.Stop("NEXT_PUBLIC_SUPABASE_URL 이 https:// 로 시작하지 않습니다. 비밀 키를 보내지 않았습니다")
    return url, key


def supabase_rest(method, url, key, table, query="", rows=None):
    headers = {"apikey": key, "Authorization": f"Bearer {key}"}
    data = None
    if rows is not None:
        headers.update({"Content-Type": "application/json", "Prefer": "resolution=merge-duplicates,return=minimal"})
        data = json.dumps(rows)
    return mx.http(method, f"{url}/rest/v1/{table}{query}", headers, data)


def rest_error(st, body, table, hide=()):
    """수파베이스가 거절한 까닭을 쉬운 말로. 키와 토큰 값은 내지 않는다."""
    code = str(body.get("code") or "") if isinstance(body, dict) else ""
    msg = str(body.get("message") or "") if isinstance(body, dict) else str(body)
    if code == "42501":
        return (f"서버의 비밀 키로도 {table} 표를 쓸 권한이 없어요 (42501). "
                "/bizlic-home-admin:setup 을 다시 해서 표의 권한(grant)을 넣습니다")
    if st in (401, 403):
        return (f"수파베이스가 비밀 키를 받아 주지 않았어요 ({st}). .env.local 의 SUPABASE_SECRET_KEY 가 "
                "틀렸거나 다른 프로젝트의 것입니다")
    if st == 404 or code in ("PGRST205", "42P01") or "does not exist" in msg:
        return f"수파베이스에 {table} 표가 없어요 ({code or st}). {ADMIN_FIRST}"
    for v in hide:  # 응답에 우리가 보낸 값이 섞여 나오는 일을 막는다
        if v:
            msg = msg.replace(v, "[가린 값]")
    return f"수파베이스가 거절했어요 ({st} {code}): {mx.mask(msg)[:200]}".replace(" )", ")")


def parse_server(s):
    """수파베이스가 준 시각. 소수 초 자릿수가 들쭉날쭉해서 떼고 읽는다."""
    if not isinstance(s, str):
        return None
    t = parse(re.sub(r"\.\d+", "", s.strip()).replace("Z", "+00:00"))
    return t.replace(tzinfo=dt.timezone.utc) if t and t.tzinfo is None else t


def utc(t):
    return t.astimezone(dt.timezone.utc).isoformat(timespec="seconds") if t else None


def show(t):
    return iso(t) if t else "모름"


def cmd_server_push(args):
    f, rest_args = folder_of(args)
    force = "--force" in rest_args
    path = mx.env_path(f)
    env = mx.read_env(path)
    missing = [n for n in ("KAKAO_REST_API_KEY", "KAKAO_ACCESS_TOKEN", "KAKAO_REFRESH_TOKEN") if not env.get(n)]
    if missing:
        raise mx.Stop(f".env 에 {', '.join(missing)} 가 없습니다. 앞 단계(ask, login, send)를 먼저 끝냅니다")
    url, key = supabase_of(f)
    exp = parse(env.get("KAKAO_ACCESS_TOKEN_EXPIRES_AT"))
    if not exp or exp - now() < dt.timedelta(minutes=30):
        refresh(path, env)
        env = mx.read_env(path)
        exp = parse(env.get("KAKAO_ACCESS_TOKEN_EXPIRES_AT"))
        mx.say("토큰이 끝나 가서 새로 받았습니다")
    rexp = parse(env.get("KAKAO_REFRESH_TOKEN_EXPIRES_AT"))
    hide = [key] + [env.get(n) for n in NAMES if not n.endswith("_EXPIRES_AT") and n != "KAKAO_REDIRECT_URI"]
    # 서버가 스스로 새로 받은 값이 더 새것이면 옛 값으로 덮어쓰지 않는다
    st, _, body = supabase_rest("GET", url, key, "kakao_tokens", "?select=refresh_expires_at&id=eq.1")
    if st != 200 or not isinstance(body, list):
        mx.say("❌ " + rest_error(st, body, "kakao_tokens", hide))
        return 5
    there = parse_server(body[0].get("refresh_expires_at")) if body else None
    if there and rexp and there - rexp > dt.timedelta(minutes=1) and not force:
        mx.say("서버에 이미 더 새 카카오 값이 있어서 옮기지 않았어요 (서버가 스스로 새로 받은 값)")
        mx.say(f"   서버의 다시 받기용 토큰 만료: {show(there)}")
        mx.say("   알림이 잘 오면 그대로 둡니다. 알림이 멈췄으면 login 을 다시 한 뒤 server-push 를 합니다")
        return 0
    row = {"id": 1, "rest_api_key": env["KAKAO_REST_API_KEY"], "client_secret": env.get("KAKAO_CLIENT_SECRET") or None,
           "access_token": env["KAKAO_ACCESS_TOKEN"], "access_expires_at": utc(exp),
           "refresh_token": env["KAKAO_REFRESH_TOKEN"], "refresh_expires_at": utc(rexp), "updated_at": utc(now())}
    st, _, body = supabase_rest("POST", url, key, "kakao_tokens", "?on_conflict=id", [row])
    if st not in (200, 201, 204):
        mx.say("❌ " + rest_error(st, body, "kakao_tokens", hide))
        return 5
    mx.say("✅ 서버(수파베이스 kakao_tokens)에 카카오 값을 옮겼어요")
    mx.say(f"   토큰 만료: {show(exp)}")
    mx.say(f"   다시 받기용 토큰 만료: {show(rexp)}")
    return 0


def cmd_server_check(args):
    f, _ = folder_of(args)
    url, key = supabase_of(f)
    # 토큰 칸은 고르지 않는다. 날짜만 읽는다
    st, _, body = supabase_rest("GET", url, key, "kakao_tokens",
                       "?select=access_expires_at,refresh_expires_at,updated_at&id=eq.1")
    if st != 200 or not isinstance(body, list):
        mx.say("❌ " + rest_error(st, body, "kakao_tokens", [key]))
        return 5
    if not body:
        mx.say("서버의 카카오 값: 없음. server-push 를 합니다")
        return 0
    a, r, u = (parse_server(body[0].get(k)) for k in ("access_expires_at", "refresh_expires_at", "updated_at"))
    mx.say("서버의 카카오 값: 있음")
    mx.say(f"   토큰 만료: {show(a)} (끝나면 서버가 스스로 새로 받아요)")
    mx.say(f"   다시 받기용 토큰 만료: {show(r)}")
    mx.say(f"   마지막으로 바뀐 때: {show(u)}")
    if r and r <= now():
        mx.say("⚠️ 다시 받기용 토큰이 끝났어요. login 을 다시 한 뒤 server-push 를 합니다")
    elif r and r - now() < dt.timedelta(days=14):
        mx.say("⚠️ 다시 받기용 토큰이 14일 안에 끝나요. 알림이 멈추면 login 을 다시 한 뒤 server-push 를 합니다")
    return 0


def cmd_server_log(args):
    f, rest_args = folder_of(args)
    try:
        n = max(1, min(50, int(rest_args[0]))) if rest_args else 5
    except ValueError:
        raise mx.Stop("줄 수는 숫자로 적습니다 (1~50)")
    url, key = supabase_of(f)
    st, _, body = supabase_rest("GET", url, key, "notify_log",
                       f"?select=kind,ok,detail,created_at&order=created_at.desc&limit={n}")
    if st != 200 or not isinstance(body, list):
        mx.say("❌ " + rest_error(st, body, "notify_log", [key]))
        return 5
    if not body:
        mx.say("알림 기록이 아직 없어요. 홈페이지에서 상담을 한 건 남긴 뒤 다시 봅니다")
        return 0
    mx.say("시각 | 종류 | 결과 | 내용 (새것부터)")
    for row in body:
        t = parse_server(row.get("created_at"))
        when = t.astimezone().strftime("%Y-%m-%d %H:%M:%S") if t else "모름"
        detail = mx.mask(" ".join(str(row.get("detail") or "").split()))[:120]
        mx.say(f"{when} | {row.get('kind') or '?'} | {'됨' if row.get('ok') is True else '안 됨'} | {detail}")
    return 0


if __name__ == "__main__":
    mx.run_main({"ready": mx.cmd_ready, "check": cmd_check, "uri": cmd_uri, "ask": cmd_ask, "wait": cmd_wait,
                 "login": cmd_login, "send": cmd_send, "refresh": cmd_refresh, "server-push": cmd_server_push,
                 "server-check": cmd_server_check, "server-log": cmd_server_log, "web": mx.cmd_web})

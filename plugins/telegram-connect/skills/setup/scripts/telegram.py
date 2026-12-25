"""텔레그램 봇을 연결한다. 봇 만들기는 작업용 브라우저에서 대신 진행하고(telegram_web.py), 주인의 대화방은 여섯 자리 숫자로 확인한다.

PY telegram.py ready                  파이썬, 플레이라이트, 브라우저가 있는지
PY telegram.py check <폴더>           .env 의 텔레그램 값이 있는지 (값은 내지 않음)
PY telegram.py ask <폴더>             봇 키 입력 창 (곧바로 작업 번호를 돌려줌)
PY telegram.py wait <작업 번호>       입력 창이 끝날 때까지 기다리기
PY telegram.py me <폴더>              봇 키가 맞는지 보고 봇의 주소를 알려 준다
PY telegram.py code <폴더>            봇에게 보낼 여섯 자리 숫자를 만든다
PY telegram.py pair <폴더> [초]       그 숫자가 봇에게 오기를 기다렸다가, 보낸 사람의 방을 주인의 방으로 적는다
PY telegram.py send <폴더> [글]       주인의 방으로 메시지를 보낸다

작업용 브라우저에서 대신 하기 (사람은 QR 로그인만 한다. 화면의 글은 내보내지 않는다)
PY telegram.py tg-open <폴더>                  텔레그램 웹을 연다
PY telegram.py tg-login <폴더> [초]            로그인이 끝나기를 기다린다
PY telegram.py tg-newbot <폴더> <아이디> <이름>  BotFather 에 /newbot, 이름, 아이디를 보내고 봇 키를 .env 에 적는다
PY telegram.py tg-username <폴더> <아이디>      아이디가 안 됐을 때 다른 아이디를 보낸다
PY telegram.py tg-code <폴더>                  내 봇과의 대화에서 시작을 누르고 확인 숫자를 보낸다
PY telegram.py tg-logout <폴더>                작업용 브라우저의 텔레그램 로그인을 끝낸다
끝 번호: 0 됨, 4 아직 안 됨, 6 아이디를 이미 누가 씀, 7 쓸 수 없는 아이디, 8 화면이 예상과 다름(직접 하는 순서로)
"""
import hashlib
import json
import os
import re
import secrets
import sys
import tempfile
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mx_common as mx  # noqa: E402

NAMES = ["TELEGRAM_BOT_TOKEN", "TELEGRAM_BOT_USERNAME", "TELEGRAM_CHAT_ID"]
ITEMS = [
    {"name": "TELEGRAM_BOT_TOKEN", "label": "텔레그램 봇 키",
     "hint": "BotFather 가 'Use this token to access the HTTP API' 아래에 보여 준 값이에요. 숫자, 쌍점(:), 긴 글자로 되어 있어요.",
     "pattern": r"\d{6,12}:[A-Za-z0-9_-]{30,}", "pattern_hint": "숫자:긴 글자 꼴이에요. 예: 123456789:AAH...", "min": 40},
]
CODE_MINUTES = 15


def api_base():
    """시험할 때만 내 컴퓨터의 가짜 서버로 돌린다. 그 밖의 주소는 받지 않는다."""
    test = os.environ.get("TELEGRAM_API_BASE", "")
    return test if re.match(r"^http://127\.0\.0\.1:\d+$", test) else "https://api.telegram.org"


def folder_of(args):
    if not args:
        raise mx.Stop("폴더 경로가 필요합니다")
    f = Path(args[0]).expanduser().resolve()
    if not f.is_dir():
        raise mx.Stop(f"폴더가 없습니다: {f}")
    return f, args[1:]


def token_of(f):
    env = mx.read_env(mx.env_path(f))
    token = env.get("TELEGRAM_BOT_TOKEN", "")
    if not token:
        raise mx.Stop("봇 키가 없습니다. ask 를 먼저 합니다")
    return token, env


def call(token, method, payload=None, timeout=20):
    """(됨, 결과, 상태 번호, 까닭) 을 돌려준다. 까닭에는 텔레그램이 준 짧은 글만 담고 봇 키는 넣지 않는다."""
    st, _, body = mx.http("POST", f"{api_base()}/bot{token}/{method}", {"Content-Type": "application/json"},
                          json.dumps(payload or {}), timeout=timeout)
    if isinstance(body, dict) and body.get("ok") is True:
        return True, body.get("result"), st, ""
    why = body.get("description", "") if isinstance(body, dict) else ""
    return False, None, st, mx.mask(str(why).replace(token, "[가린 값]"))[:120]


def explain(st, why):
    if st == 401:
        return "봇 키가 맞지 않아요. BotFather 에서 키를 다시 복사해 ask 로 넣습니다"
    if st == 403:
        return "봇이 이 방에 글을 보낼 수 없어요. 텔레그램에서 봇과의 대화를 열고 '시작'을 누른 뒤 pair 를 다시 합니다"
    if st == 409:
        return "봇이 서버에 연결된 채라 여기서 글을 받지 못했어요. 잠시 뒤 다시 합니다"
    if st == 429:
        return "텔레그램이 잠시 쉬라고 했어요. 1분 뒤 다시 합니다"
    return why or "까닭을 알 수 없어요"


def cmd_check(args):
    f, _ = folder_of(args)
    path = mx.env_path(f)
    for line in mx.env_report(path, NAMES):
        mx.say(line)
    name = mx.read_env(path).get("TELEGRAM_BOT_USERNAME", "")
    if name:
        mx.say(f"봇 주소: https://t.me/{name}")
    return 0


def cmd_ask(args):
    f, _ = folder_of(args)
    added = mx.ensure_gitignore(f)
    if added:
        mx.say(".gitignore 에 더함: " + ", ".join(added))
    job = mx.ask_secrets(mx.env_path(f), ITEMS, title="텔레그램 연결: 봇 키 입력 창")
    mx.say(f"봇 키 입력 창을 띄웠습니다 (작업 번호 {job}). 다음: wait {job}")
    return 0


def cmd_wait(args):
    if not args:
        raise mx.Stop("작업 번호가 필요합니다")
    return mx.cmd_ask_wait(args[0], int(args[1]) if len(args) > 1 else 540)


def cmd_me(args):
    f, _ = folder_of(args)
    token, _ = token_of(f)
    ok, me, st, why = call(token, "getMe")
    if not ok:
        mx.say(f"❌ 봇을 확인하지 못했어요 ({st}): {explain(st, why)}")
        return 5
    name = str((me or {}).get("username", ""))
    if not re.fullmatch(r"[A-Za-z0-9_]{3,64}", name):
        raise mx.Stop("봇의 이름을 읽지 못했습니다")
    mx.upsert_env(mx.env_path(f), {"TELEGRAM_BOT_USERNAME": name})
    mx.say(f"✅ 봇 키가 맞아요. 봇 주소: https://t.me/{name} (텔레그램에서 @{name} 으로 찾을 수 있어요)")
    return 0


def code_file(f):
    return Path(tempfile.gettempdir()) / f"telegram-pair-{hashlib.sha256(str(f).encode()).hexdigest()[:12]}.json"


def cmd_code(args):
    f, _ = folder_of(args)
    _, env = token_of(f)
    code = f"{secrets.randbelow(900000) + 100000}"
    code_file(f).write_text(json.dumps({"code": code, "at": time.time()}), encoding="utf-8")
    name = env.get("TELEGRAM_BOT_USERNAME", "")
    mx.say(f"확인 숫자: {code} ({CODE_MINUTES}분 동안 쓸 수 있어요)")
    if name:
        mx.say(f"텔레그램에서 @{name} 과의 대화를 열고 이 숫자를 보내면 됩니다. 다음: pair <폴더>")
    else:
        mx.say("봇과의 대화를 열고 이 숫자를 보내면 됩니다. 다음: pair <폴더>")
    return 0


def cmd_pair(args):
    f, rest = folder_of(args)
    token, _ = token_of(f)
    seconds = max(20, min(540, int(rest[0]))) if rest else 300
    try:
        saved = json.loads(code_file(f).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise mx.Stop("확인 숫자가 없습니다. code 를 먼저 합니다")
    if time.time() - float(saved.get("at", 0)) > CODE_MINUTES * 60:
        raise mx.Stop("확인 숫자가 오래됐습니다. code 를 다시 합니다")
    code = str(saved["code"])
    # 봇이 서버에 연결돼 있으면 여기서 글을 받지 못한다. 연결을 잠시 푼다(끝난 뒤 서버 쪽 setup 을 다시 한다).
    ok, info, st, why = call(token, "getWebhookInfo")
    if not ok:
        mx.say(f"❌ 봇을 확인하지 못했어요 ({st}): {explain(st, why)}")
        return 5
    if (info or {}).get("url"):
        call(token, "deleteWebhook")
        mx.say("봇이 서버에 연결돼 있어서 잠시 풀었습니다. 끝난 뒤 서버 연결(setup)을 다시 합니다")
    end = time.time() + seconds
    offset = None
    chat = None
    others = 0
    while time.time() < end and chat is None:
        wait = int(max(1, min(20, end - time.time())))
        payload = {"timeout": wait, "allowed_updates": ["message"]}
        if offset is not None:
            payload["offset"] = offset
        ok, updates, st, why = call(token, "getUpdates", payload, timeout=wait + 15)
        if not ok:
            mx.say(f"❌ 봇이 받은 글을 읽지 못했어요 ({st}): {explain(st, why)}")
            return 5
        for u in updates or []:
            offset = int(u.get("update_id", 0)) + 1
            msg = u.get("message") or {}
            room = msg.get("chat") or {}
            if room.get("type") == "private" and str(msg.get("text", "")).strip() == code:
                chat = room.get("id")
            else:
                others += 1
    if offset is not None:
        call(token, "getUpdates", {"offset": offset, "timeout": 0})  # 읽은 글은 다시 오지 않게 한다
    if chat is None:
        tail = f" 다른 글 {others}개는 숫자가 달라서 넘겼어요." if others else ""
        raise mx.Stop(f"{seconds}초 동안 확인 숫자가 오지 않았습니다.{tail} 봇과의 1:1 대화에 숫자만 보냈는지 확인하고 pair 를 다시 합니다")
    mx.upsert_env(mx.env_path(f), {"TELEGRAM_CHAT_ID": str(chat)})
    try:
        code_file(f).unlink()
    except OSError:
        pass
    ok, _, st, why = call(token, "sendMessage", {"chat_id": chat, "text": "확인했어요. 이제 이 방이 주인의 방이에요."})
    mx.say("✅ 주인의 방을 확인해 .env 에 적었습니다 (방 번호는 보여 주지 않아요)")
    if not ok:
        mx.say(f"   다만 확인 답장을 보내지 못했어요 ({st}): {explain(st, why)}")
    return 0


def cmd_send(args):
    f, rest = folder_of(args)
    token, env = token_of(f)
    chat = env.get("TELEGRAM_CHAT_ID", "")
    if not chat:
        raise mx.Stop("주인의 방을 아직 모릅니다. code 와 pair 를 먼저 합니다")
    text = rest[0] if rest else "텔레그램 연결이 됐어요. 이 메시지는 클로드 코드가 보냈어요."
    ok, _, st, why = call(token, "sendMessage", {"chat_id": chat, "text": text[:3500]})
    if ok:
        mx.say("✅ 텔레그램으로 보냈습니다. 휴대폰의 텔레그램에서 봇과의 대화를 확인합니다")
        return 0
    mx.say(f"❌ 보내지 못했어요 ({st}): {explain(st, why)}")
    return 5


if __name__ == "__main__":
    import telegram_web
    mx.run_main({"ready": mx.cmd_ready, "check": cmd_check, "ask": cmd_ask, "wait": cmd_wait, "me": cmd_me,
                 "code": cmd_code, "pair": cmd_pair, "send": cmd_send, **telegram_web.HANDLERS})

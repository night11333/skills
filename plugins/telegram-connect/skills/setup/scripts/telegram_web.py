"""작업용 브라우저의 텔레그램 웹에서 봇 만들기를 대신 진행한다. 사람이 하는 것은 QR 로그인뿐이다.

지키는 것
- 여는 대화는 둘뿐이다: @BotFather 와 방금 만든 봇. 주소로 바로 연다.
- 화면에서 읽는 곳은 열어 둔 대화의 가운데 칸(#column-center)뿐이다. 대화 목록은 읽지도 누르지도 않는다.
- 화면의 글을 내보내지 않는다. 알려 주는 것은 단계 이름과 됨/안 됨뿐이다. 오류가 나도 같다.
- 봇 키는 이번에 보낸 글 뒤에 온 BotFather 의 답에서만 꺼내고, getMe 로 아이디가 맞는지 본 뒤 .env 에만 적는다.
- 화면이 예상과 다르면 누르지 않고 멈춘다(끝 번호 8). 그러면 직접 하는 순서로 넘어간다.
"""
import json
import os
import re
import time

import mx_common as mx

WEB_REAL = "https://web.telegram.org/k/"
FATHER = "BotFather"
SCREEN = 8  # 화면이 예상과 다름
TAKEN = 6   # 아이디를 이미 누가 씀
BAD_ID = 7  # 아이디를 쓸 수 없음
START_WORDS = {"start", "시작", "시작하기"}
TOKEN_RE = re.compile(r"(?<![0-9A-Za-z_-])(\d{6,12}:[A-Za-z0-9_-]{30,})")
ID_RE = re.compile(r"[A-Za-z][A-Za-z0-9_]{1,28}[Bb][Oo][Tt]")

# 가운데 칸만 본다. 화면의 뼈대는 텔레그램 웹(K)의 것이고, 없으면 known 이 거짓이 된다.
JS_STATE = """() => {
  const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const chats = document.querySelector('#page-chats');
  const center = document.querySelector('#column-center');
  const first = (sel) => center ? [...center.querySelectorAll(sel)].find(vis) : null;
  const title = first('.chat-info .peer-title') || first('.topbar .peer-title') || first('.peer-title');
  const start = first('.chat-input-control-button');
  return {
    known: !!chats && !!center,
    loggedIn: vis(chats) && !document.body.classList.contains('has-auth-pages'),
    title: title ? (title.textContent || '').trim() : '',
    input: !!first('.input-message-input[contenteditable="true"]:not(.input-field-input-fake)'),
    start: start ? (start.textContent || '').trim().toLowerCase() : '',
  };
}"""

# 열어 둔 대화의 말풍선을 차례대로 돌려준다. [받은 것인지, 글]
JS_BUBBLES = """() => {
  const center = document.querySelector('#column-center');
  if (!center) return null;
  const vis = (e) => e.getClientRects().length > 0;
  return [...center.querySelectorAll('.bubbles-inner .bubble')].filter(vis)
    .filter((b) => b.classList.contains('is-in') || b.classList.contains('is-out'))
    .map((b) => [b.classList.contains('is-in'), ((b.querySelector('.message') || b).textContent || '').slice(0, 1500)]);
}"""

INPUT_SEL = '#column-center .input-message-input[contenteditable="true"]:not(.input-field-input-fake):visible'
START_SEL = "#column-center .chat-input-control-button:visible"


class Screen(Exception):
    """화면이 예상과 달라 멈춘다. 단계 이름만 담는다."""


def web_base():
    """시험할 때만 내 컴퓨터의 가짜 화면으로 돌린다. 그 밖의 주소는 받지 않는다."""
    test = os.environ.get("TELEGRAM_WEB_BASE", "")
    return test if re.match(r"^http://127\.0\.0\.1:\d+/k/$", test) else WEB_REAL


def _origin():
    return re.match(r"^https?://[^/]+", web_base()).group(0)


def _guard(step, fn):
    """화면 일은 모두 이 안에서 한다. 플레이라이트의 오류 글에는 화면의 글이 섞일 수 있어서 내보내지 않는다."""
    try:
        return fn()
    except (mx.Stop, Screen):
        raise
    except Exception as e:
        raise Screen(f"{step} ({type(e).__name__})")


def _tg_page(w):
    """텔레그램 웹이 열린 탭. 없으면 새 탭을 연다."""
    for p in w.ctx.pages:
        if p.url.startswith(web_base()):
            return p
    return w.ctx.new_page()


def _state(page):
    return page.evaluate(JS_STATE)


def _wait(page, test, seconds, every=0.5):
    end = time.time() + seconds
    while time.time() < end:
        got = test()
        if got:
            return got
        page.wait_for_timeout(int(every * 1000))
    return None


def _plain(s):
    """글자와 숫자만 남긴다. 그림 글자는 화면에서 그림으로 바뀌어 글로 읽히지 않는다."""
    return re.sub(r"[\W_]+", "", s or "").lower()


def _open_chat(page, username, title=None):
    """주소로 대화를 연다. 화면을 새로 불러 그 대화 하나만 열리게 한다."""
    page.goto("about:blank")
    page.goto(f"{web_base()}#@{username}", wait_until="domcontentloaded", timeout=45000)
    page.bring_to_front()
    st = _wait(page, lambda: (lambda s: s if s["known"] else None)(_state(page)), 30)
    if not st:
        raise Screen("텔레그램 웹 열기")
    if not _wait(page, lambda: _state(page)["loggedIn"], 15):
        raise mx.Stop("텔레그램에 로그인돼 있지 않습니다. tg-open 과 tg-login 을 먼저 합니다")
    st = _wait(page, lambda: (lambda s: s if s["title"] and (s["input"] or s["start"]) else None)(_state(page)), 30)
    if not st:
        raise Screen("대화 열기")
    if title is not None and _plain(st["title"]) != _plain(title):
        raise Screen("대화 이름 확인")
    return st


def _ready_to_type(page):
    """글을 쓸 칸이 보이게 한다. 처음 여는 봇이면 '시작'을 누른다. 다른 버튼이면 누르지 않는다."""
    st = _state(page)
    if st["input"]:
        return
    if st["start"] not in START_WORDS:
        raise Screen("시작 버튼 찾기")
    page.locator(START_SEL).first.click(timeout=10000)
    if not _wait(page, lambda: _state(page)["input"], 15):
        raise Screen("시작 누른 뒤 입력 칸")


def _bubbles(page):
    got = page.evaluate(JS_BUBBLES)
    if got is None:
        raise Screen("대화 읽기")
    return got


def _send(page, text):
    """글을 보내고, 그 뒤에 받은 말풍선을 읽을 자리(보낸 말풍선의 차례)를 돌려준다."""
    before = sum(1 for is_in, body in _bubbles(page) if not is_in and text in body)
    box = page.locator(INPUT_SEL).first
    box.click(timeout=10000)
    page.keyboard.insert_text(text)
    page.keyboard.press("Enter")

    def sent():
        rows = _bubbles(page)
        mine = [i for i, (is_in, body) in enumerate(rows) if not is_in and text in body]
        return mine[-1] + 1 if len(mine) > before else None

    at = _wait(page, sent, 15)
    if not at:
        raise Screen("글 보내기")
    return at


def _answers(page, at):
    """at 번째 말풍선 뒤에 받은 글들. 밖으로 내보내지 않는다."""
    return [body for is_in, body in _bubbles(page)[at:] if is_in]


def _say_and_listen(page, text, seconds=40):
    at = _send(page, text)
    got = _wait(page, lambda: _answers(page, at), seconds)
    if not got:
        raise Screen("BotFather 의 답 기다리기")
    page.wait_for_timeout(1200)  # 답이 둘로 나뉘어 올 때를 기다린다
    return " \n".join(_answers(page, at))


def flow_file(f):
    import telegram as tg
    return tg.code_file(f).with_name(tg.code_file(f).name.replace("telegram-pair-", "telegram-newbot-"))


def _check_names(username, name=None):
    if not ID_RE.fullmatch(username or "") or not 5 <= len(username) <= 32:
        raise mx.Stop("봇 아이디는 영어로 시작하고 영어, 숫자, 밑줄(_)만 쓰며 bot 으로 끝나야 합니다 (5~32자)")
    if name is not None and (not name.strip() or len(name) > 64 or "\n" in name or name.strip().startswith("/")):
        raise mx.Stop("봇 이름은 한 줄, 64자까지입니다. 빗금(/)으로 시작할 수 없습니다")


def _take_key(f, answer, username):
    """BotFather 의 답에서 봇 키를 꺼내 맞는지 본 뒤 .env 에 적는다. 키는 어디에도 내보내지 않는다."""
    import telegram as tg
    for token in TOKEN_RE.findall(answer):
        ok, me, _, _ = tg.call(token, "getMe")
        if ok and str((me or {}).get("username", "")).lower() == username.lower():
            added = mx.ensure_gitignore(f)
            if added:
                mx.say(".gitignore 에 더함: " + ", ".join(added))
            mx.upsert_env(mx.env_path(f), {"TELEGRAM_BOT_TOKEN": token, "TELEGRAM_BOT_USERNAME": str(me["username"])})
            return str(me["username"])
    return None


def _finish_username(f, page, username, answer):
    """아이디를 보낸 뒤의 답을 가린다."""
    made = _take_key(f, answer, username)
    if made:
        state = _read_flow(f)
        flow_file(f).write_text(json.dumps({"stage": "made", "name": state.get("name", ""), "at": time.time()}), encoding="utf-8")
        mx.say(f"✅ 봇을 만들고 봇 키를 .env 에 적었습니다 (키는 보여 주지 않아요). 봇 주소: https://t.me/{made}")
        return 0
    low = answer.lower()
    if "taken" in low:
        mx.say("아이디 안 됨: 이미 다른 사람이 쓰는 아이디입니다. 다른 아이디로 tg-username 을 합니다")
        return TAKEN
    if "invalid" in low or "must end" in low or "not valid" in low:
        mx.say("아이디 안 됨: 텔레그램이 받지 않는 아이디입니다. 다른 아이디로 tg-username 을 합니다")
        return BAD_ID
    if TOKEN_RE.search(answer):
        raise mx.Stop("받은 봇 키가 방금 만든 봇의 것인지 확인하지 못해 적지 않았습니다. 직접 하는 순서(ask)로 넘어갑니다")
    raise Screen("아이디 보낸 뒤의 답")


def _read_flow(f):
    try:
        got = json.loads(flow_file(f).read_text(encoding="utf-8"))
        return got if time.time() - float(got.get("at", 0)) < 3600 else {}
    except (OSError, ValueError):
        return {}


def _run(step, work):
    """작업용 브라우저에 붙어 work(page) 를 한다. 화면이 달라 멈추면 단계 이름만 알린다."""
    try:
        with mx._Page() as w:
            page = _guard(step, lambda: _tg_page(w))
            return _guard(step, lambda: work(page, w))
    except Screen as e:
        mx.say(f"화면 다름: '{e}' 단계에서 화면이 예상과 달라 멈췄습니다. 아무것도 더 누르지 않았습니다. 직접 하는 순서로 넘어갑니다")
        return SCREEN


def cmd_open(args):
    """tg-open <폴더>: 작업용 브라우저에 텔레그램 웹을 연다."""
    import telegram as tg
    tg.folder_of(args)
    try:
        mx.web_start(web_base())
    except mx.Stop:
        raise
    except Exception as e:
        raise mx.Stop(f"작업용 브라우저를 열지 못했습니다 ({type(e).__name__})")
    mx.say("작업용 브라우저에 텔레그램 웹을 열었습니다. 화면의 QR 을 휴대폰 텔레그램으로 찍습니다. 다음: tg-login <폴더>")
    return 0


def cmd_login(args):
    """tg-login <폴더> [초]: 로그인이 끝나기를 기다린다. 전화번호, 인증 번호, 비밀번호는 받지도 넣지도 않는다."""
    import telegram as tg
    _, rest = tg.folder_of(args)
    seconds = max(10, min(540, int(rest[0]))) if rest else 300

    def work(page, _w):
        if not page.url.startswith(web_base()):
            page.goto(web_base(), wait_until="domcontentloaded", timeout=45000)
        if not _wait(page, lambda: _state(page)["known"], 30):
            raise Screen("텔레그램 웹 열기")
        if _wait(page, lambda: _state(page)["loggedIn"], seconds, every=2):
            mx.say("✅ 로그인됨")
            return 0
        mx.say(f"아직 로그인 안 됨: {seconds}초 동안 로그인이 끝나지 않았습니다. QR 을 찍었는지 확인하고 tg-login 을 다시 합니다")
        return 4

    return _run("로그인 기다리기", work)


def cmd_newbot(args):
    """tg-newbot <폴더> <아이디> <이름> [--new]: BotFather 에 /newbot, 이름, 아이디를 차례로 보내고 봇 키를 .env 에 적는다."""
    import telegram as tg
    f, rest = tg.folder_of(args)
    again = "--new" in rest
    rest = [a for a in rest if a != "--new"]
    if len(rest) < 2:
        raise mx.Stop("아이디와 이름이 필요합니다: tg-newbot <폴더> <아이디> <이름>")
    username, name = rest[0], " ".join(rest[1:]).strip()
    _check_names(username, name)
    if mx.read_env(mx.env_path(f)).get("TELEGRAM_BOT_TOKEN") and not again:
        raise mx.Stop("이 폴더에는 이미 봇 키가 있습니다. 그 봇을 그대로 씁니다. 새 봇을 하나 더 만들 때만 --new 를 붙입니다")

    def work(page, _w):
        _open_chat(page, FATHER, title=FATHER)
        _ready_to_type(page)
        first = _say_and_listen(page, "/newbot").lower()
        if "20 bots" in first or "cannot do" in first:
            raise mx.Stop("이 텔레그램 계정은 봇을 더 만들 수 없다고 합니다(한 계정에 20개까지). 있는 봇은 건드리지 않았습니다")
        if "too many" in first or "try again" in first:
            raise mx.Stop("텔레그램이 잠시 쉬라고 했습니다. 몇 분 뒤 다시 합니다")
        if "name" not in first:
            raise Screen("/newbot 뒤의 답")
        second = _say_and_listen(page, name).lower()
        if "username" not in second:
            raise Screen("이름 보낸 뒤의 답")
        flow_file(f).write_text(json.dumps({"stage": "username", "name": name, "at": time.time()}), encoding="utf-8")
        return _finish_username(f, page, username, _say_and_listen(page, username))

    return _run("봇 만들기", work)


def cmd_username(args):
    """tg-username <폴더> <아이디>: 아이디가 안 됐을 때 다른 아이디를 보낸다. BotFather 가 아이디를 기다리는 동안만 쓴다."""
    import telegram as tg
    f, rest = tg.folder_of(args)
    if not rest:
        raise mx.Stop("아이디가 필요합니다")
    _check_names(rest[0])
    if _read_flow(f).get("stage") != "username":
        raise mx.Stop("BotFather 가 아이디를 기다리는 중이 아닙니다. tg-newbot 부터 다시 합니다")

    def work(page, _w):
        _open_chat(page, FATHER, title=FATHER)
        _ready_to_type(page)
        return _finish_username(f, page, rest[0], _say_and_listen(page, rest[0]))

    return _run("아이디 다시 보내기", work)


def cmd_code(args):
    """tg-code <폴더>: 내 봇과의 대화를 열어 '시작'을 누르고 확인 숫자를 보낸다."""
    import secrets
    import telegram as tg
    f, _ = tg.folder_of(args)
    _, env = tg.token_of(f)
    username = env.get("TELEGRAM_BOT_USERNAME", "")
    if not username:
        raise mx.Stop("봇의 아이디를 모릅니다. me 를 먼저 합니다")
    code = f"{secrets.randbelow(900000) + 100000}"
    tg.code_file(f).write_text(json.dumps({"code": code, "at": time.time()}), encoding="utf-8")
    name = _read_flow(f).get("name") or None

    def work(page, _w):
        _open_chat(page, username, title=name)
        _ready_to_type(page)
        _send(page, code)
        mx.say("✅ 내 봇에게 확인 숫자를 보냈습니다. 다음: pair <폴더> 60")
        return 0

    return _run("확인 숫자 보내기", work)


def cmd_logout(args):
    """tg-logout <폴더>: 작업용 브라우저의 텔레그램 로그인을 끝내고 남은 자료를 지운다. 다른 기기의 로그인은 건드리지 않는다."""
    import telegram as tg
    tg.folder_of(args)
    if not mx.web_port():
        mx.say("작업용 브라우저가 떠 있지 않습니다. 텔레그램 로그인이 남아 있을 수 있으니, 휴대폰 텔레그램의 설정 > 기기에서 방금 연 브라우저를 끊습니다")
        return 4

    def work(page, w):
        out = False
        try:
            if not page.url.startswith(web_base()):
                page.goto(web_base(), wait_until="domcontentloaded", timeout=45000)
            _wait(page, lambda: _state(page)["known"], 20)
            if _state(page)["loggedIn"]:
                # 화면의 '로그아웃'이 하는 일과 같다. 이 브라우저의 로그인 하나만 끝낸다.
                page.evaluate("() => { const m = window.rootScope && window.rootScope.managers; "
                              "if (m && m.apiManager && m.apiManager.logOut) { m.apiManager.logOut(); return true } return false }")
                out = bool(_wait(page, lambda: _safe_logged_out(page), 20))
            else:
                out = True
        except Exception:
            out = False
        cleared = False
        try:
            s = w.ctx.new_cdp_session(page)
            s.send("Storage.clearDataForOrigin", {"origin": _origin(), "storageTypes": "all"})
            s.detach()
            cleared = True
        except Exception:
            pass
        try:
            page.close()
        except Exception:
            pass
        if out and cleared:
            mx.say("✅ 작업용 브라우저의 텔레그램 로그인을 끝내고 남은 자료를 지웠습니다")
            return 0
        if cleared:
            mx.say("작업용 브라우저에 남은 텔레그램 자료는 지웠지만, 로그아웃이 끝났는지 확인하지 못했습니다. "
                   "휴대폰 텔레그램의 설정 > 기기에서 방금 연 브라우저를 눌러 끊습니다")
            return 4
        mx.say("로그아웃 안 됨: 작업용 브라우저에서 텔레그램 로그인을 끝내지 못했습니다. "
               "휴대폰 텔레그램의 설정 > 기기에서 방금 연 브라우저를 눌러 끊습니다")
        return 4

    return _run("로그아웃", work)


def _safe_logged_out(page):
    try:
        st = _state(page)
        return st["known"] and not st["loggedIn"]
    except Exception:
        return False  # 화면을 새로 부르는 중


HANDLERS = {"tg-open": cmd_open, "tg-login": cmd_login, "tg-newbot": cmd_newbot, "tg-username": cmd_username,
            "tg-code": cmd_code, "tg-logout": cmd_logout}

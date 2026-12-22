"""법제처 OPEN API 인증값(OC)을 입력 창으로 받아 .env 에 적고, 실제로 법령 검색이 되는지 확인한다.

PY law.py ready              파이썬·플레이라이트·브라우저 확인
PY law.py check <폴더>       .env 에 LAW_OC 가 있는지 (값은 내지 않음)
PY law.py ask <폴더>         OC 입력 창 띄우기 (곧바로 작업 번호를 돌려줌)
PY law.py wait <작업 번호>   입력 창이 끝날 때까지 기다리기
PY law.py test <폴더> [법령 이름]   OC 로 법령 검색을 한 번 해 보기
PY law.py web …              작업용 브라우저 (mx_common.cmd_web 참고)
"""
import sys
import urllib.parse
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import mx_common as mx  # noqa: E402

OC_ITEM = {
    "name": "LAW_OC", "label": "법제처 OPEN API 인증값 (OC)",
    "hint": "가입할 때 'API인증키(OC)' 칸에 직접 정한 값이에요. 마이페이지 > API인증키관리에서도 보여요.",
    "pattern": r"[A-Za-z0-9_.\-]{2,40}", "pattern_hint": "영문·숫자로 된 짧은 값이에요", "min": 2,
}
SEARCH = "https://www.law.go.kr/DRF/lawSearch.do"


def folder_of(args):
    if not args:
        raise mx.Stop("폴더 경로가 필요합니다")
    f = Path(args[0]).expanduser().resolve()
    if not f.is_dir():
        raise mx.Stop(f"폴더가 없습니다: {f}")
    return f, args[1:]


def cmd_check(args):
    f, _ = folder_of(args)
    for line in mx.env_report(mx.env_path(f), ["LAW_OC"]):
        mx.say(line)
    return 0


def cmd_ask(args):
    f, _ = folder_of(args)
    added = mx.ensure_gitignore(f)
    if added:
        mx.say(".gitignore 에 더함: " + ", ".join(added))
    job = mx.ask_secrets(mx.env_path(f), [OC_ITEM], title="법제처 연결: OC 입력 창")
    mx.say(f"OC 입력 창을 띄웠습니다 (작업 번호 {job}). 다음: wait {job}")
    return 0


def cmd_wait(args):
    if not args:
        raise mx.Stop("작업 번호가 필요합니다")
    return mx.cmd_ask_wait(args[0], int(args[1]) if len(args) > 1 else 540)


def search(oc, query):
    q = urllib.parse.urlencode({"OC": oc, "target": "law", "type": "JSON", "query": query, "display": 3})
    return mx.http("GET", f"{SEARCH}?{q}")


def cmd_test(args):
    f, rest = folder_of(args)
    oc = mx.read_env(mx.env_path(f)).get("LAW_OC")
    if not oc:
        mx.say("❌ .env 에 LAW_OC 가 없어요. ask 로 먼저 넣습니다")
        return 5
    query = rest[0] if rest else "주택임대차보호법"
    st, _, body = search(oc, query)
    if isinstance(body, dict) and "LawSearch" in body:
        laws = body["LawSearch"].get("law") or []
        if isinstance(laws, dict):
            laws = [laws]
        total = body["LawSearch"].get("totalCnt", len(laws))
        mx.say(f"✅ OC 로 법령 검색이 됩니다. '{query}' 검색 결과 {total}건")
        for law in laws[:3]:
            mx.say(f"  - {law.get('법령명한글', '?')} (시행 {law.get('시행일자', '?')})")
        return 0
    if isinstance(body, dict) and body.get("result"):
        mx.say(f"❌ 법제처가 거절했어요: {body.get('result')}")
        if body.get("msg"):
            mx.say(f"   {body['msg']}")
        mx.say("   OC 값이 가입 때 정한 값과 같은지, OPEN API 신청이 승인됐는지 확인합니다")
        return 5
    mx.say(f"❌ 예상하지 못한 답이에요 (상태 {st}). 잠시 뒤 다시 해 봅니다")
    return 5


MCP_URL = "https://www.law.go.kr/lawmcp"


def cmd_ping(_args):
    """법제처 MCP 서버가 답하는지 본다 (MCP 첫 인사만 보내고 끝낸다)."""
    hello = {"jsonrpc": "2.0", "id": 1, "method": "initialize",
             "params": {"protocolVersion": "2025-06-18", "capabilities": {},
                        "clientInfo": {"name": "miniax-law-mcp-check", "version": "1.0"}}}
    st, hdrs, body = mx.http("POST", MCP_URL, {"Content-Type": "application/json",
                                               "Accept": "application/json, text/event-stream"}, hello)
    text = body if isinstance(body, str) else ""
    if isinstance(body, dict):
        info = (body.get("result") or {}).get("serverInfo") or {}
    else:  # 이벤트 스트림 모양이면 data: 줄의 JSON 을 읽는다
        import json
        info = {}
        for line in text.splitlines():
            if line.startswith("data:"):
                try:
                    info = (json.loads(line[5:]).get("result") or {}).get("serverInfo") or {}
                except ValueError:
                    pass
    if st == 200 and info:
        mx.say(f"✅ 법제처 MCP 서버가 답합니다 ({info.get('name', '?')} {info.get('version', '')})")
        return 0
    mx.say(f"❌ 법제처 MCP 서버가 예상대로 답하지 않았어요 (상태 {st}). 잠시 뒤 다시 해 봅니다")
    return 5


if __name__ == "__main__":
    mx.run_main({"ready": mx.cmd_ready, "check": cmd_check, "ask": cmd_ask, "wait": cmd_wait,
                 "test": cmd_test, "ping": cmd_ping, "web": mx.cmd_web})

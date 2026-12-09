"""IndexNow: 새 글·수정한 글을 빙의 IndexNow 주소로 알린다 (키 파일이 홈페이지 최상위에 있어야 함).
IndexNow는 한 곳에 보내면 네이버 등 참여 검색엔진에 함께 전달되므로 빙 한 곳에만 보낸다."""
from __future__ import annotations

from urllib.parse import urljoin, urlparse

from . import net

ENDPOINTS = {
    "빙 (네이버 등 IndexNow 참여 검색엔진에 함께 전달)": "https://www.bing.com/indexnow",
}
MEANING = {
    200: "접수됨",
    202: "접수됨 (키 확인 중)",
    400: "요청 형식 오류",
    403: "키 확인 실패 (키 파일을 확인하세요)",
    422: "주소가 사이트와 맞지 않음",
    429: "요청이 너무 많음 (잠시 후 다시)",
}


def key_url(site_url: str, key: str) -> str:
    return urljoin(site_url, f"/{key}.txt")


def key_is_live(site_url: str, key: str) -> bool:
    resp = net.fetch(key_url(site_url, key), timeout=10, headers={"Cache-Control": "no-cache"})
    return resp.status == 200 and resp.text.strip().lstrip("﻿") == key


def submit(site_url: str, key: str, urls: list):
    """반환: ({검색엔진: {ok, code, text}}, 보낸 주소 개수)"""
    host = urlparse(site_url).hostname
    url_list = [u for u in dict.fromkeys(urls) if urlparse(u).hostname == host][:10000] or [site_url]
    payload = {"host": host, "key": key, "keyLocation": key_url(site_url, key), "urlList": url_list}
    results = {}
    for name, endpoint in ENDPOINTS.items():
        resp = net.post_json(endpoint, payload)
        if resp.status == 0:
            results[name] = {"ok": False, "code": 0, "text": f"전송 실패 ({resp.error})"}
        else:
            results[name] = {"ok": resp.status in (200, 202), "code": resp.status,
                             "text": MEANING.get(resp.status, f"응답 {resp.status}")}
    return results, len(url_list)

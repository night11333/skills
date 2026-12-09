"""HTML 읽기 (파이썬 기본 html.parser). 점검에 필요한 태그만 모은다."""
from __future__ import annotations

import re
from html.parser import HTMLParser

_SKIP_TEXT = {"script", "style", "noscript", "template", "svg"}


def _norm(text: str) -> str:
    return re.sub(r"\s+", " ", text or "").strip()


class Page(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.lang = ""
        self.title: str | None = None
        self.metas: list = []  # 속성 dict. 본문(<body>) 안에 있으면 "_in_body": True
        self.links: list = []
        self.h1s: list = []
        self.headings: list = []  # h2~h4 제목 글자
        self.imgs: list = []
        self.anchors: list = []
        self.anchor_links: list = []  # (href, 링크 글자)
        self.details = 0  # <details> 개수 (접었다 펴는 질문·답변에 흔히 쓴다)
        self.ldjson: list = []
        self.itemtypes: list = []
        self.base_href = ""
        self._text: list = []
        self._skip = 0
        self._svg = 0
        self._in_body = False
        self._title_buf: list | None = None
        self._h1_depth = 0
        self._h1_buf: list = []
        self._hx: tuple | None = None  # (태그, 글자 목록)
        self._a: tuple | None = None  # (href, 글자 목록)
        self._script_type: str | None = None
        self._script_buf: list = []

    # -------------------------------------------------- 파서 콜백

    def handle_starttag(self, tag, attrs):
        a = {k.lower(): (v if v is not None else "") for k, v in attrs}
        if tag == "html":
            if not self.lang:
                self.lang = a.get("lang", "").strip()
        elif tag == "body":
            self._in_body = True
        elif tag == "meta":
            a["_in_body"] = self._in_body
            self.metas.append(a)
        elif tag == "link":
            self.links.append(a)
        elif tag == "base":
            if not self.base_href:
                self.base_href = a.get("href", "").strip()
        elif tag == "img":
            self.imgs.append(a)
        elif tag == "a":
            self._close_anchor()
            if a.get("href", "").strip():
                self.anchors.append(a["href"].strip())
                self._a = (a["href"].strip(), [])
        elif tag == "details":
            self.details += 1
        if a.get("itemtype"):
            self.itemtypes.append(a["itemtype"])
        if tag == "svg":
            self._svg += 1
        if tag in _SKIP_TEXT:
            self._skip += 1
        if tag == "script":
            self._script_type = a.get("type", "").strip().lower()
            self._script_buf = []
        elif tag == "title" and self.title is None and self._title_buf is None and not self._svg:
            self._title_buf = []
        elif tag == "h1":
            self._h1_depth += 1
            if self._h1_depth == 1:
                self._h1_buf = []
        elif tag in ("h2", "h3", "h4") and self._hx is None:
            self._hx = (tag, [])

    def _close_anchor(self) -> None:
        if self._a is not None:
            self.anchor_links.append((self._a[0], _norm("".join(self._a[1]))))
            self._a = None

    def handle_endtag(self, tag):
        if tag == "script" and self._script_type is not None:
            if "ld+json" in self._script_type:
                self.ldjson.append("".join(self._script_buf))
            self._script_type = None
            self._script_buf = []
        if tag in _SKIP_TEXT and self._skip > 0:
            self._skip -= 1
        if tag == "svg" and self._svg > 0:
            self._svg -= 1
        if tag == "title" and self._title_buf is not None:
            self.title = _norm("".join(self._title_buf))
            self._title_buf = None
        if tag == "h1" and self._h1_depth > 0:
            self._h1_depth -= 1
            if self._h1_depth == 0:
                self.h1s.append(_norm("".join(self._h1_buf)))
        if self._hx is not None and tag == self._hx[0]:
            self.headings.append(_norm("".join(self._hx[1])))
            self._hx = None
        if tag == "a":
            self._close_anchor()

    def handle_data(self, data):
        if self._script_type is not None:
            self._script_buf.append(data)
            return
        if self._title_buf is not None:
            self._title_buf.append(data)
        if self._h1_depth:
            self._h1_buf.append(data)
        if not self._skip:
            self._text.append(data)
            if self._hx is not None:
                self._hx[1].append(data)
            if self._a is not None:
                self._a[1].append(data)

    # -------------------------------------------------- 조회

    def meta(self, name: str | None = None, prop: str | None = None) -> str:
        """meta 태그 content. og 태그는 property 대신 name으로 쓴 사이트도 있어 둘 다 본다."""
        key = (name or prop or "").lower()
        attrs = ("name",) if name else ("property", "name")
        for attr in attrs:
            for m in self.metas:
                if m.get(attr, "").strip().lower() == key and m.get("content", "").strip():
                    return m["content"].strip()
        return ""

    def meta_all(self, name: str) -> list:
        key = name.lower()
        return [m for m in self.metas if m.get("name", "").strip().lower() == key]

    def links_rel(self, word: str, contains: bool = False) -> list:
        out = []
        for link in self.links:
            rels = link.get("rel", "").lower().split()
            if (contains and any(word in r for r in rels)) or (not contains and word in rels):
                out.append(link)
        return out

    def visible_text(self) -> str:
        return _norm(" ".join(self._text))


def parse(text: str) -> Page:
    page = Page()
    try:
        page.feed(text or "")
        page.close()
    except Exception:  # 깨진 HTML이어도 읽은 데까지는 쓴다
        pass
    page._close_anchor()
    return page

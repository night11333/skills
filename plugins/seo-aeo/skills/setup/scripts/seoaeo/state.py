"""진행 상태 저장. 다시 실행하면 끝난 단계는 건너뛰고 이어서 진행한다."""
from __future__ import annotations

from pathlib import Path

from .util import now_str, read_json, write_json


class State:
    def __init__(self, path: Path):
        self.path = path
        data = read_json(path, {})
        self.data: dict = data if isinstance(data, dict) else {}

    def engine(self, key: str) -> dict:
        engines = self.data.setdefault("engines", {})
        if not isinstance(engines.get(key), dict):
            engines[key] = {}
        return engines[key]

    def get(self, key: str, default=None):
        return self.data.get(key, default)

    def set(self, key: str, value) -> None:
        self.data[key] = value
        self.save()

    def save(self) -> None:
        self.data["updated_at"] = now_str()
        write_json(self.path, self.data)

"""shared/mx_common.py 를 미니AX 스킬마다 복사한다.

python tools/sync_common.py          복사
python tools/sync_common.py --check  복사본이 원본과 같은지만 본다 (다르면 1로 끝남)
"""
import filecmp
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "shared" / "mx_common.py"
TARGETS = [
    ROOT / "plugins" / "keys" / "skills" / "setup" / "scripts",
    ROOT / "plugins" / "kakao-connect" / "skills" / "setup" / "scripts",
    ROOT / "plugins" / "law-mcp" / "skills" / "setup" / "scripts",
    ROOT / "plugins" / "google-connect" / "skills" / "setup" / "scripts",
    ROOT / "plugins" / "telegram-connect" / "skills" / "setup" / "scripts",
]


def main() -> int:
    check = "--check" in sys.argv
    bad = 0
    for t in TARGETS:
        dst = t / "mx_common.py"
        same = dst.exists() and filecmp.cmp(SRC, dst, shallow=False)
        if check:
            print(f"{'같음' if same else '다름'}: {dst.relative_to(ROOT)}")
            bad += 0 if same else 1
        elif not same:
            t.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(SRC, dst)
            print(f"복사함: {dst.relative_to(ROOT)}")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

#!/usr/bin/env python3
"""SEO·AEO 셋팅 스킬 실행 파일.

사용법: python seo_aeo.py <명령> <홈페이지 주소> [옵션]
명령 목록: python seo_aeo.py --help
"""
import os
import sys

if sys.version_info < (3, 8):
    sys.stderr.write("파이썬 3.8 이상이 필요합니다. 현재 버전: %s\n" % sys.version.split()[0])
    sys.exit(1)

sys.dont_write_bytecode = True  # 플러그인 폴더에 캐시 파일을 남기지 않는다
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from seoaeo.cli import main  # noqa: E402

if __name__ == "__main__":
    sys.exit(main())

# night11333 스킬 모음

직접 만든 배포용 Claude Code 스킬(플러그인) 모음입니다. 필요한 스킬만 골라 설치해 쓰세요.

## 설치

Claude Code 채팅창에 아래처럼 붙여 넣으면 Claude가 설치해 줍니다. 명령 실행 허락 창이 뜨면 허락하세요. (예: seo-aeo 스킬)

```
이 플러그인을 설치해 줘: claude plugin marketplace add night11333/skills 그다음 claude plugin install seo-aeo@night11333-skills
```

터미널(PowerShell 등)에서 직접 입력해도 됩니다.

```
claude plugin marketplace add night11333/skills
claude plugin install seo-aeo@night11333-skills
```

- 첫 줄(목록 등록)은 처음 한 번만 하면 됩니다. 다른 스킬은 `claude plugin install <스킬 이름>@night11333-skills`로 설치합니다.
- 설치한 뒤에는 **새 대화를 열어야** 스킬이 보입니다.

## 스킬 목록

| 스킬 | 하는 일 | 실행 |
|---|---|---|
| [seo-aeo](plugins/seo-aeo/README.md) | 홈페이지 SEO·AEO 점검과 최적화 파일 만들기, 구글 서치콘솔·빙 웹마스터 도구 등록, 네이버 서치어드바이저 단계별 안내 | `/seo-aeo:setup 홈페이지주소` |
| [naver-blog](plugins/naver-blog/README.md) | 홈페이지(Next.js + 수파베이스)에 공개한 블로그 글을 네이버 블로그에 올리기. 원문과 비교해 같을 때만 발행 | `/naver-blog:setup 홈페이지주소` |
| [prepare](plugins/prepare/README.md) | 작업 폴더 만들기. 위치·이름·권한 모드·CLAUDE.md 를 물어 폴더와 설정 파일을 만듦 | `/prepare:setup` |
| [keys](plugins/keys/README.md) | 깃허브·버셀·수파베이스 키를 입력 창으로 받아 `.env` 만들고 연결 확인 | `/keys:setup` |
| [kakao-connect](plugins/kakao-connect/README.md) | 카카오톡 나에게 보내기 연결. 키를 받아 리다이렉트 URI 를 알려 주고 토큰 저장, 시험 카톡 | `/kakao-connect:setup` |
| [law-mcp](plugins/law-mcp/README.md) | 법제처 MCP 연결과 법제처 OPEN API 인증값(OC) 받기 | `/law-mcp:setup` |
| [hospital-base](plugins/hospital-base/README.md) | 병원 프로그램 바탕(아이디 로그인, 역할, 직원 명부, 병원 설정) 넣고 깃허브·수파베이스·버셀에 올리기. 병원사람들 12시간 과정 1파트 | `/hospital-base:setup` |
| [hospital-attendance](plugins/hospital-attendance/README.md) | 근태관리(직원 엑셀, 근무표, 휴가·연차, 필수 인원, 월 근태). 따라잡기: PIN 출퇴근과 지문기 파일, 근무표 자동 작성. 2파트 | `/hospital-attendance:setup` |
| [hospital-stock](plugins/hospital-stock/README.md) | 재고관리(재고 현황, 입고·출고, 발주, 실사, 시술별 재료). 따라잡기: 진료 목록으로 빼기, 거래명세서 입고. 3파트 | `/hospital-stock:setup` |
| [hospital-reviews](plugins/hospital-reviews/README.md) | 후기관리(후기 넣기, 번호 가리기, 분류, 시술·시간대 뽑기, 모아 보기)와 후기 수집기. 4파트 | `/hospital-reviews:setup` |

## 업데이트·삭제

```
claude plugin marketplace update night11333-skills
claude plugin update <스킬 이름>@night11333-skills
claude plugin uninstall <스킬 이름>@night11333-skills
```

첫 줄은 목록을 새로 고칩니다. 새 스킬이 추가됐을 때도 먼저 실행하세요. 업데이트한 뒤에는 새 대화를 열어 주세요.

## 새 스킬 추가하기 (관리용)

1. `plugins/<스킬 이름>/` 폴더를 만들고 `.claude-plugin/plugin.json`(이름·버전·설명·`"license": "MIT"`), `skills/<스킬>/SKILL.md`, `LICENSE`(최상위 LICENSE 복사)를 넣는다.
2. `.claude-plugin/marketplace.json`의 `plugins` 목록에 한 항목을 추가한다 (`name`, `source`: `./plugins/<스킬 이름>`, `description`).
3. 검사한다: `claude plugin validate . --strict`, `claude plugin validate ./plugins/<스킬 이름> --strict`
4. 스킬을 고칠 때마다 그 스킬의 `plugin.json`에서 `version`을 올린다. 버전이 그대로면 이미 설치한 사람에게 바뀐 내용이 전달되지 않는다.
5. keys·kakao-connect·law-mcp 는 같은 공통 부품(`shared/mx_common.py`: 키 입력 창, 작업용 브라우저)을 쓴다. 원본만 고치고 `python tools/sync_common.py` 로 세 스킬에 복사한다. `--check` 를 붙이면 사본이 원본과 같은지만 본다.
6. 이 저장소는 공개 저장소다. 고객 정보·사무소 내부 자료·비밀번호처럼 공개하면 안 되는 내용이 든 스킬은 넣지 않는다.

## 라이선스

[MIT](LICENSE). 누구나 자유롭게 쓰고 고치고 나눠 줄 수 있으며, 저작권 표시와 라이선스 문구를 함께 남기면 됩니다.

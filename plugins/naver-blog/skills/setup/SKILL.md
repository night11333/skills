---
name: setup
description: 내 홈페이지(Next.js + 수파베이스)의 블로그 글을 네이버 블로그에 자동으로 올리는 프로그램을 설정한다. 수파베이스의 표와 칸을 읽어 맞추고, 네이버 블로그 아이디·해시태그 수·상담 안내 문장·장소·게시판 짝을 묻고, 네이버 전용 크롬을 띄운다. 로그인은 사용자가 직접 한다. "/naver-blog:setup 홈페이지주소", "네이버 올리기 설정해 줘", "네이버 블로그 자동 올리기 준비" 같은 요청에 쓴다. 설정이 끝난 뒤 시험 모드·발행·밀린 글 올리기, 일꾼에게 맡겨 자동으로 올리기는 같은 플러그인의 post 스킬을 따른다.
argument-hint: "[홈페이지 주소]"
---

# 네이버 블로그 올리기 설정

사용자의 홈페이지 블로그 글을 네이버 블로그에 올릴 수 있게 설정한다. 프로그램은 `scripts/naver_blog.py` 하나이고, 정해진 순서대로만 움직인다(AI 를 부르지 않는다). 설정이 끝나면 사용자가 네이버 전용 크롬에서 직접 로그인하고, 그다음은 post 스킬(`../post/SKILL.md`)을 따른다.

## 꼭 지킬 것

- **네이버 로그인은 사용자가 한다.** 로그인 화면, 아이디·비밀번호 칸, 보안 문자, 인증 절차에 아무것도 입력하지 않는다. 사용자가 채팅에 비밀번호를 적으려 하면 말린다.
- **비밀 키는 출력하지 않는다.** 수파베이스 비밀 키는 사용자 홈페이지 폴더의 `.env` 파일에만 있다. 키 값을 화면에 보이거나, 채팅에 적거나, 설정 파일·코드·커밋에 넣지 않는다. `.env` 를 읽을 때는 변수 이름만 본다.
- **설치·내려받기는 하기 직전에 묻는다.** 무엇을, 어디서, 얼마나 받는지 알리고 사용자가 "네"라고 한 뒤에만 한다. 한 번 받은 허락은 그 일에만 쓴다.
- **DB 는 칸 두 개만 더한다.** 네이버 주소와 올린 시각 칸이 없을 때 더하는 것 말고는 표를 바꾸지 않는다. 더하기 전에 SQL 을 보여 주고 허락을 받는다.
- **글 내용은 고치지 않는다.** 이 스킬은 읽고 올리기만 한다.
- 설정 중에는 아무 글도 발행하지 않는다.

## 명령 쓰는 법

```
PY "${CLAUDE_SKILL_DIR}/scripts/naver_blog.py" <명령>
```

- `${CLAUDE_SKILL_DIR}` 가 실제 경로로 바뀌어 있지 않으면, 이 문서와 함께 표시된 이 스킬의 Base directory 경로를 대신 쓴다.
- `PY` 는 1단계에서 찾은 파이썬이다. 경로에 빈칸이 있으면 큰따옴표로 감싼다.
- 설정 파일, 기록, 화면 사진, 네이버 전용 크롬 프로필은 사용자 폴더의 `.naver-blog` 에 있다(`~/.naver-blog/config.json`). 이 폴더는 깃 저장소 밖이다.

| 명령 | 하는 일 |
|---|---|
| `setup-check` | 파이썬·플레이라이트·크롬·설정 파일이 있는지 본다 (아무것도 바꾸지 않음) |
| `schema` | 수파베이스의 표 이름과 칸 이름·형식을 보여 준다 (값은 읽지 않음) |
| `sample` | 설정한 표의 글 한 줄을 칸별로 앞부분만 보여 준다 |
| `open` | 네이버 전용 크롬을 띄운다 |
| `check` | 전용 크롬 연결과 네이버 로그인 상태를 본다 |
| `list` | 공개됐고 네이버에 아직 안 올린 글을 보여 준다 |

## 0단계: 시작 전에 알릴 것

사용자에게 짧게 알린다.

1. 네이버 이용약관은 네이버의 허락 없이 자동화된 수단으로 게시물을 올리는 것을 막고 있다. 자동으로 올린 글은 제한될 수 있다. 쓸지는 사용자가 약관(https://policy.naver.com/rules/service.html)을 읽고 정한다.
2. 이 프로그램은 사용자가 로그인해 둔 전용 크롬 창에서 사람이 하던 순서를 대신한다. 로그인과 보안 문자는 사람이 한다.

인자로 받은 홈페이지 주소가 없으면 묻는다. 주소는 `https://` 로 시작하게 맞춘다.

## 1단계: 실행 준비 확인

### 파이썬 찾기

윈도우는 `py -3 --version` → `python --version` → `python3 --version` 순서로, 맥은 `python3 --version` 으로 실행해 **3.9 이상이 나오는 첫 번째 것**을 `PY` 로 쓴다. 윈도우의 `python`·`python3` 는 설치 안내용 가짜 실행 파일일 수 있다(버전 대신 아무것도 안 나오거나 오류 9009·49). 그러면 다음 후보로 넘어간다.

셋 다 안 되면 파이썬 설치를 묻는다.

- 윈도우: `winget install -e --id Python.Python.3.12 --source winget` (약 30MB, 파이썬 재단 공식 배포). 관리자 권한 창이 뜨면 사용자가 '예'를 누른다. winget 이 약관 동의 옵션을 붙이라고 하면 어떤 약관인지 알리고 따로 동의를 받는다. winget 이 없거나 막히면 https://www.python.org/downloads/ 에서 받아 설치하면서 "Add python.exe to PATH" 에 표시하도록 안내한다.
- 맥: https://www.python.org/downloads/ 의 설치 파일을 안내한다.
- 설치 뒤 `py -3 --version` 으로 다시 확인한다. 못 찾으면 Claude Code 를 다시 열고 `/naver-blog:setup 주소` 로 이어서 하게 한다.

### 플레이라이트와 크롬

`PY "${CLAUDE_SKILL_DIR}/scripts/naver_blog.py" setup-check` 를 실행한다.

- **플레이라이트: 없음** → 설치를 묻는다. `PY -m pip install --user playwright` (마이크로소프트가 만든 브라우저 자동화 도구, 약 40MB, 파이썬 공식 패키지 저장소). 브라우저는 내려받지 않는다. `playwright install` 은 실행하지 않는다. 이미 설치된 크롬에 붙어서 쓰기 때문이다.
- **크롬: 없음** → 구글 크롬(https://www.google.com/chrome/)을 사용자가 직접 설치하게 안내한다.

## 2단계: 수파베이스 연결

1. 지금 폴더가 홈페이지 프로젝트(보통 `homepage` 폴더)인지 본다. `package.json` 과 `.env`·`.env.local` 같은 환경 파일이 있어야 한다. 다른 폴더면 사용자에게 홈페이지 폴더 경로를 묻는다.
2. 환경 파일에서 **변수 이름만** 본다. 값을 출력하지 않는 명령을 쓴다.
   - 윈도우 PowerShell: `Select-String -Path .env.local,.env -Pattern '^\s*([A-Za-z0-9_]+)\s*=' -ErrorAction SilentlyContinue | ForEach-Object { "$($_.Filename): $($_.Matches[0].Groups[1].Value)" }`
   - 맥·리눅스: `grep -oE '^[A-Za-z0-9_]+=' .env.local .env 2>/dev/null`
3. 수파베이스 주소 변수(`NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_URL` 등)와 **비밀 키** 변수(`SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`, 이름에 `SERVICE_ROLE`·`SECRET` 이 든 것)를 고른다. 공개 키(`ANON`, `PUBLISHABLE`)는 쓰지 않는다. 네이버 주소를 DB 에 적으려면 비밀 키가 있어야 한다.
4. 비밀 키 변수가 없으면 **사용자에게 묻지 않고** 개인 API 키로 받아 온다.
   1. 환경 파일에서 수파베이스 개인 API 키 변수를 찾는다. 계정 화면(Account → Access Tokens)에서 만든 키라 값이 보통 `sbp_` 로 시작하고, 이름은 사람마다 다르다(`SUPABASE_ACCESS_TOKEN`, `SUPABASE_PERSONAL_TOKEN`, 이름에 `ACCESS_TOKEN`·`PERSONAL`·`PAT` 이 든 것 등). 값이 `sbp_` 로 시작하는지는 값을 출력하지 않고 확인한다(PowerShell: `Select-String -Path .env -Pattern '^\s*이름\s*=\s*"?sbp_' -Quiet`, 맥: `grep -qE '^이름=\"?sbp_' .env && echo yes`).
   2. 찾았으면 실행한다: `PY "${CLAUDE_SKILL_DIR}/scripts/naver_blog.py" fetch-key "<개인 키가 든 파일>" <개인 키 변수> "<홈페이지 폴더>/.env.local"`. 이 명령은 설정 파일의 수파베이스 주소로 프로젝트를 찾고(주소에서 못 찾으면 이름이 `homepage` 인 프로젝트), 수파베이스 관리 API 에서 비밀 키(`sb_secret_`, 없으면 예전 `service_role`)를 받아 `.env.local` 끝에 `SUPABASE_SECRET_KEY=…` 로 적는다. 키 값은 화면에 나오지 않는다. 그래서 6번의 설정 파일 첫 모양을 먼저 쓰고 실행한다.
   3. 끝나면 `env_file` 에 `.env.local` 이 들어 있게 하고(목록으로 여러 파일을 적을 수 있다), `env.key` 를 `SUPABASE_SECRET_KEY` 로 적는다.
5. 개인 API 키가 없거나 `fetch-key` 가 멈추면 그때만 사용자가 직접 넣게 안내한다. 키를 채팅에 붙여 넣지 말라고 먼저 말한다.
   1. 수파베이스 화면에서 `homepage` 프로젝트 → `Project Settings` → `API Keys` 를 연다.
   2. `Secret keys` (예전 화면은 `service_role`)의 키를 복사한다.
   3. 홈페이지 폴더의 `.env.local` 맨 아래에 `SUPABASE_SECRET_KEY=복사한키` 한 줄을 직접 더하고 저장한다.
   4. 다 했다고 알려 주면 2번부터 다시 확인한다.
6. 설정 파일 첫 모양을 쓴다(`~/.naver-blog/config.json`, 폴더가 없으면 만든다). `env_file` 은 환경 파일의 절대 경로이고, 주소와 키가 다른 파일에 있으면 `[".env", ".env.local"]` 처럼 목록으로 적는다(뒤 파일이 앞 파일을 덮는다).
7. 키가 든 환경 파일이 모두 `.gitignore` 에 들어 있는지 본다. 없으면 깃허브에 키가 올라갈 수 있다고 알리고, `.gitignore` 에 더할지 묻는다.

```json
{
  "site_url": "https://내홈페이지주소",
  "blog_id": "",
  "port": 9241,
  "env_file": "C:/Users/.../homepage/.env.local",
  "env": {"url": "NEXT_PUBLIC_SUPABASE_URL", "key": "SUPABASE_SECRET_KEY"},
  "schema": "public",
  "table": "posts"
}
```

8. 포트 9241 을 다른 프로그램이 쓰고 있으면(윈도우 `Get-NetTCPConnection -LocalPort 9241 -State Listen -ErrorAction SilentlyContinue`, 맥 `lsof -i :9241`) 9242, 9243 … 가운데 빈 번호로 바꾼다.

## 3단계: 표와 칸 맞추기

`schema` 를 실행해 표 목록을 본다. 블로그 글이 든 표(보통 `posts`)를 고르고 `table` 에 적은 뒤 `sample` 로 한 줄을 본다. 다른 스키마에 있으면 `schema` 값을 바꿔 다시 본다.

아래 표를 채운다. 칸 이름은 사람마다 다르니 이름과 실제 값을 함께 보고 고른다. 헷갈리면 홈페이지 코드(글 목록·관리 화면이 어느 칸을 읽는지)를 읽어 확인한다.

| 설정 (`columns.`) | 뜻 | 꼭 | 흔한 이름 |
|---|---|---|---|
| `id` | 글 번호 | ✔ | `id` |
| `title` | 제목 | ✔ | `title` |
| `body` | 본문 | ✔ | `content`, `body` |
| `thumbnail` | 네이버 썸네일(정사각형) 그림 주소나 저장소 경로 | ✔ | `naver_thumbnail_url`, `naver_thumbnail` |
| `cover` | 홈페이지 표지 그림 (두 번째 소제목 위에 넣음) | | `cover_image_url`, `cover_url` |
| `cover_alt` | 표지 그림 설명 | | `cover_alt` |
| `category` | 분류 이름 (글자 칸) | | `category` |
| `keywords` | 핵심 검색어 (해시태그로 씀. 목록이나 쉼표로 나눈 글자) | | `keywords`, `seo_keywords` |
| `faqs` | 자주 받는 질문 (`[{q, a}]` 모양) | | `faqs` |
| `order` | 올리는 순서 (오래된 것부터) | | `published_at`, `created_at` |
| `naver_url` | 네이버 글 주소 (프로그램이 씀) | ✔ | `naver_url` |
| `naver_posted_at` | 네이버에 올린 시각 (프로그램이 씀) | ✔ | `naver_posted_at` |

함께 정할 것:

- `body_format`: 본문이 마크다운이면 `"markdown"`, HTML 이면 `"html"`. `sample` 의 본문 앞부분을 보고 정한다(`##`·`**` 가 보이면 마크다운).
- `published`: "홈페이지에 공개된 글"의 조건. 수파베이스 주소 뒤에 붙는 필터 모양으로 적는다. `{now}` 는 지금 시각으로 바뀐다.
  - 공개 여부 칸이 참·거짓이면: `{"is_published": "eq.true"}`
  - 상태 글자 칸이면: `{"status": "eq.published"}`
  - 예약 공개 시각 칸이 있으면 함께: `{"is_published": "eq.true", "published_at": "lte.{now}"}`
- `storage_bucket`: 썸네일·표지 칸에 `https://` 주소가 아니라 저장소 안 경로(예: `thumbs/12.png`)가 들어 있으면 그 저장소(bucket) 이름. 주소가 들어 있으면 비워 둔다.
- 분류가 다른 표에 있고 글에는 번호만 있으면 `category` 는 비워 둔다(모든 글이 네이버 기본 게시판으로 간다). 사용자에게 그렇다고 알린다.

채운 짝을 표로 보여 주고 맞는지 확인받는다.

### 네이버 칸 더하기

`naver_url`·`naver_posted_at` 칸이 없으면 아래 SQL 을 보여 주고 허락을 받는다. 표·스키마 이름은 실제 것으로 바꾼다.

```sql
alter table public.posts
  add column if not exists naver_url text,
  add column if not exists naver_posted_at timestamptz;
```

- 수파베이스 MCP 가 연결돼 있거나 수파베이스 CLI 가 이 프로젝트에 연결돼 있으면, 허락을 받은 뒤 그것으로 실행한다.
- 아니면 사용자가 직접 한다: 수파베이스 화면 → `homepage` 프로젝트 → `SQL Editor` → 붙여 넣기 → `Run`.
- 끝나면 `schema` 를 다시 실행해 두 칸이 생겼는지 확인한다. 관리 화면에 네이버 주소를 보이고 싶으면 그건 따로 홈페이지 코드를 고칠 일이라고 알린다(이 스킬은 하지 않는다).

## 4단계: 네이버 모양 묻기

아래를 **차례로 하나씩** 묻는다. 모르면 기본값을 권한다.

1. **네이버 블로그 아이디** → `blog_id`. `https://blog.naver.com/아이디` 의 그 아이디다. 이메일 주소나 비밀번호는 묻지 않는다.
2. **해시태그 수** → `tag_count` (꼭 넣는 해시태그 포함 전체 수, 기본 15, 네이버는 30개까지). 꼭 넣을 해시태그(상호, 지역 등)가 있으면 `tags` 에 목록으로 적는다. 나머지는 글의 핵심 검색어와 분류에서 채운다.
3. **상담 안내 문장** → `consult_text` (글 끝, 해시태그 위에 들어가는 한 줄. 예: "궁금한 점은 홈페이지 상담 신청으로 남겨 주세요"). 누르면 열릴 주소가 있으면 `consult_link`. 없으면 둘 다 빈 글자.
4. **장소** → `place`. 네이버 지도에 등록된 이름과 **똑같이** 적는다(검색 결과에서 이름이 꼭 같은 곳이 하나일 때만 넣고, 아니면 멈춘다). 넣지 않으려면 빈 글자.
5. **게시판 짝** → `category_map`. 홈페이지 분류마다 어느 네이버 게시판에 올릴지 묻는다. 분류 목록은 `sample` 이나 DB 에서 확인한다. 네이버 게시판 이름과 분류 이름이 같으면 적지 않아도 된다(같은 이름 → 짝 → 이름이 닮은 게시판 → 기본 게시판 순서로 고른다). 게시판은 프로그램이 만들지 않는다. 없는 게시판은 사용자가 네이버 블로그 관리 화면에서 먼저 만든다.

글자 모양(본문 19, 소제목 24 굵게, 왼쪽 정렬, 줄간격 210%, 그림 폭 500)은 프로그램에 정해져 있다. 그림 폭만 `image_width` 로 바꿀 수 있다.

설정 파일에 모두 적고, 마지막으로 설정 파일 전체를 보여 준다(키 값은 들어 있지 않다).

## 5단계: 전용 크롬 띄우기

1. `open` 을 실행한다. 평소 크롬과 따로인 창이 뜬다. 로그인 상태는 `~/.naver-blog/chrome-profile` 에 남는다.
2. 사용자에게 안내한다.
   1. 방금 뜬 크롬 창에서 네이버에 직접 로그인합니다. `로그인 상태 유지` 에 표시합니다.
   2. 로그인한 뒤 클로드 코드에 `로그인했어. 시험 모드로 한 편 돌려 줘` 라고 보냅니다.
   3. 이 창은 닫아도 됩니다. 올릴 때 프로그램이 같은 프로필로 다시 띄웁니다.
3. `list` 를 실행해 올릴 차례인 글이 몇 편인지, 네이버 썸네일이 없어 기다리는 글이 있는지 알려 준다.

그다음 요청(시험 모드, 발행, 밀린 글 올리기, 일꾼에게 맡기기, 멈춘 까닭)은 post 스킬(`../post/SKILL.md`)을 읽고 따른다.

한 편을 발행한 뒤에는 글쓰기 일꾼에게 맡겨 자동으로 올릴 수 있다고 한 줄 알린다(`네이버 올리기도 일꾼에게 맡겨 줘`). 이미 맡긴 사람이 이 스킬을 새 판으로 바꿨거나 파이썬을 새로 설치했으면 post 스킬의 "일꾼에게 맡기기"를 다시 한다.

## 막혔을 때

- `수파베이스가 401` → 비밀 키 변수 이름이 틀렸거나 공개 키를 골랐다. 2단계를 다시 본다.
- `수파베이스가 404` 나 표를 못 찾음 → `schema`·`table` 값을 확인한다.
- `글쓰기 화면이 뜨지 않았습니다` → 블로그 아이디가 맞는지, 로그인했는지 본다.
- 포트가 겹쳐 크롬이 안 뜸 → `port` 를 빈 번호로 바꾼다.

# 비즐릭 홈 약속

`bizlic-home-front`, `bizlic-home-admin`, `bizlic-home-check`, `bizlic-home-writer`, `bizlic-home-image` 다섯 스킬이 함께 지키는 약속이다. 스킬마다 같은 파일이 들어 있다. 코드는 여기에 없다. 이름, 칸, 권한, 기준만 있다. 코드는 이 약속을 따라 Claude 가 사용자의 폴더에 직접 쓴다.

**이미 있는 것이 먼저다.** 사용자의 폴더에 이 약속과 다른 이름의 페이지, 표, 칸이 이미 있으면 그것을 그대로 쓰고, 어떻게 달랐는지 `.bizlic-home/state.json` 의 `map` 에 적는다. 약속의 이름은 새로 만들 때만 쓴다. 다만 6장의 권한표와 7장의 서버 규칙은 이름이 달라도 그대로 지킨다.

## 1. 쓰는 것

| 자리 | 쓰는 것 |
|---|---|
| 화면 | Next.js 최신 안정판(App Router, TypeScript, `src/` 폴더, Tailwind CSS) |
| 데이터 | 수파베이스(`@supabase/supabase-js`, `@supabase/ssr`) |
| 올리는 곳 | 버셀. 코드는 깃허브 비공개 저장소 |
| 노드 | 20.19 이상(22 LTS 권장) |

- 패키지는 꼭 필요한 것만 더한다. 글 본문(마크다운)은 `react-markdown` 과 `remark-gfm` 으로 보여 준다. 본문 안의 HTML 은 그대로 그리지 않는다(`rehype-raw` 를 쓰지 않는다).
- 로그인, 비밀번호 저장, 세션은 수파베이스 Auth 가 주는 기능만 쓴다. 로그인 표나 비밀번호 칸을 직접 만들지 않는다.

### Next.js 판에 따라 다른 것

설치된 판의 안내 문서(`node_modules/next/dist/docs/`)가 이 약속보다 먼저다. 판마다 파일 이름과 쓰는 법이 다르니, 만들기 전에 필요한 부분을 읽는다. 16.5 판에서 확인한 것은 아래와 같다. 새로 만든 `next.config` 에 `cacheComponents: true` 가 들어 있다.

- 자료를 읽는 함수(`src/lib/data`)에 `"use cache"` 를 쓰고, 얼마나 오래 둘지(`cacheLife`)와 이름표(`cacheTag`)를 붙인다.
- 페이지에 `dynamic`, `revalidate`, `dynamicParams` 같은 옛 설정을 쓰지 않는다.
- `generateStaticParams` 는 빈 목록을 돌려주지 않게 한다. 글이 하나도 없을 때도 빌드가 통과해야 한다.
- `sitemap` 도 `"use cache"` 를 붙인다.
- 쿠키를 읽는 곳(관리 화면의 로그인 확인)은 `<Suspense>` 안에서 읽는다.
- `params` 는 기다려서(`await`) 읽는다.

판이 달라 위와 맞지 않으면 문서를 따른다. 어느 판이든 5장의 "바로 바뀌어야 한다"와 "5분 안에 보여야 한다"는 지킨다.

## 2. 폴더에 두는 것

| 파일 | 담는 것 | 깃허브 |
|---|---|---|
| `.env` | 계정 키(`GITHUB_TOKEN`, `VERCEL_TOKEN`, `SUPABASE_ACCESS_TOKEN`), 요금이 드는 키(`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY`), 카카오 값(`KAKAO_…`) | 올리지 않음 |
| `.env.local` | 프로젝트 값(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SITE_URL`), 전에 쓰던 임시 비밀번호(`ADMIN_TEMP_PASSWORD`, 남아 있으면 지운다), 홈페이지 자동 글쓰기 전용 열쇠(`WRITER_CRON_SECRET`, 9장) | 올리지 않음 |
| 버셀 환경 변수 | `.env.local` 의 프로젝트 값, `WRITER_CRON_SECRET`(있을 때), `.env` 의 `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`. `bh.mjs vercel` 이 넣는다. 계정 키 세 개와 임시 값은 넣지 않는다 | |
| `.bizlic-home/state.json` | 끝낸 단계, 고른 항목, 이름이 다른 것의 짝(`map`). 키와 고객 정보는 적지 않는다 | 올리지 않음 |
| `.bizlic-home/backups/` | 글, 상담, 사이트 정보를 내려받은 파일 | 올리지 않음 |
| `.bizlic-home/allow.json` | 사용자가 직접 더한 표나 함수 가운데 밖에 열어도 되는 것(없으면 만들지 않는다) | 올림 |
| `브랜드-소개.md` | 사용자가 쓴 브랜드 소개. 있으면 스킬이 읽는다. 없어도 된다 | 올림 |

- `.env`, `.env.local` 은 `cat`, Read 로 열지 않는다. 있는지는 `bh.mjs scan` 으로만 본다(이름과 있음·없음만 나온다).
- `.gitignore` 에 `.env`, `.env.local`, `.env*.local`, `.bizlic-home/backups/`, `.bizlic-home/state.json`, `.bizlic-home/last-check.json`, `.vercel` 이 있어야 한다. `bh.mjs` 가 올리기 전에 한 번 더 본다.

`state.json` 의 모양:

```json
{
  "version": 1,
  "industry": "pro",
  "optional": ["A11", "A12"],
  "steps": { "front.build": "2026-12-24T10:00:00+09:00" },
  "map": { "routes": {}, "tables": {}, "columns": {} },
  "retentionMonths": 12
}
```

`industry` 는 `pro`(변호사, 세무사 같은 전문직) 또는 `biz`(1인 사업자, 가게, 공방)다.

## 3. 홈페이지 화면

### 페이지

| 주소 | 내용 | 기능 번호 |
|---|---|---|
| `/` | 첫 화면: 하는 일 한 줄, 대표 서비스, 문의 버튼 | A1 |
| `/about` | 소개: 대표 소개, 걸어온 길 | A1 |
| `/services`, `/services/[slug]` | 서비스 목록과 서비스마다의 설명, 진행 순서 | A2 |
| `/blog`, `/blog/[slug]` | 공개한 글 목록, 글과 표지 | A3 |
| `/contact` | 상담 양식, 전화 버튼, 카카오톡 버튼 | A4, A5, A6 |
| `/privacy` | 개인정보처리방침 | A8 |
| `/sitemap.xml`, `/robots.txt` | 공개한 페이지와 글만 | A10 |
| `/faq`, `/location`, `/reviews`, `/pricing` | 고른 선택 기능만 | A11, A12, A13, A16 |
| `/llms.txt`, `/rss.xml` | 고른 경우만. 공개한 글만 | A15 |

- 모든 페이지에 머리(메뉴)와 하단(사업자 정보, A7)이 나온다.
- 전화 버튼은 `tel:` 링크다. 번호는 사이트 정보에서 읽는다(A6).
- 카카오톡 버튼은 사이트 정보의 카카오톡 채널 주소로 간다. 주소가 비어 있으면 버튼을 그리지 않는다(A5).
- 휴대폰 너비 360px 에서 가로로 넘치는 페이지가 없어야 한다(A9).
- 페이지마다 제목과 설명(metadata)이 있다(A10).
- 사용자가 주지 않아서 대신 채운 글은 본보기 글이다. 본보기로 채운 문단이나 항목의 맨 앞에 `[본보기]` 를 한 번 붙인다. 사용자가 준 값(상호, 전화번호 같은 것)에는 붙이지 않는다. 페이지 제목(`<title>`)과 검색용 설명에는 붙이지 않는다. 점검이 이 표시로 남은 본보기를 찾아 '직접 볼 것'으로 알려 준다.
- 사업자등록번호처럼 사실이어야 하는 값이 비어 있으면 숫자를 지어내지 않는다. 그 자리에 `[본보기] 사업자등록번호를 적어 주세요` 처럼 보여 준다.
- 홈페이지의 글은 해요체로 쓴다. 상호 바로 뒤에 조사(은·는, 이·가)를 붙이는 문장은 피한다. 상호의 끝 글자에 따라 조사가 틀어진다.
- 표지 그림이 없는 글은 브랜드 색 바탕 그림으로 대신한다(직접 그린 SVG 나 색 띠). 남의 사진을 가져오지 않는다.
- 찾아오는 길(A12)은 키가 필요 없는 방법으로 만든다. 주소 글자와 네이버 지도, 카카오맵의 주소 검색 링크를 둔다. 지도를 화면에 넣는 것은 사용자가 원할 때 방법을 묻는다.
- 메뉴와 고른 선택 기능은 코드에 적는다. `state.json` 은 깃허브에 올리지 않으므로 올린 홈페이지가 읽을 수 없다.
- 사이트 주소(사이트맵, robots, 공유 정보에 쓰는 주소)는 `NEXT_PUBLIC_SITE_URL`, 없으면 버셀이 주는 `VERCEL_PROJECT_PRODUCTION_URL`(앞에 `https://` 를 붙임), 그것도 없으면 `http://localhost:3000` 순서로 정한다. `.env.local` 의 `NEXT_PUBLIC_SITE_URL` 은 `bh.mjs vercel` 이 적는다.
- 숨긴 글이나 없는 글의 주소는 `notFound()` 로 답한다.
- 지어낸 숫자, 후기, 수상 이력, 고객 이름을 넣지 않는다. 후기(A13)는 사용자가 직접 준 것만 넣는다.

### 자료를 읽는 자리

페이지는 파일이나 DB 를 직접 읽지 않고 `src/lib/data/` 의 함수만 부른다. 그래야 관리 화면을 붙일 때 이 폴더만 바꾸면 된다.

| 함수 | 돌려주는 것 | 관리 화면 전 | 관리 화면 뒤 |
|---|---|---|---|
| `getSiteInfo()` | 사이트 정보 한 묶음 | `content/site.json` | `site_info` 표 |
| `listPosts()`, `getPost(slug)` | 공개한 글 | `content/posts/*.md` | `posts` 표 |
| `listCategories()` | 글 분류 | `content/posts` 의 분류 | `post_categories` 표 |
| `listServices()`, `getService(slug)` | 서비스 | `content/services.json` | 그대로(B8 을 고르면 `site_content` 표) |
| `getAbout()`, `listFaqs()` 처럼 그 밖의 글마다 하나 | 소개, 자주 묻는 질문, 찾아오는 길, 첫 화면의 글 | `content/<이름>.json` | 그대로(B8 을 고르면 `site_content` 표) |

파일의 모양:

- `content/services.json` 은 서비스의 목록이다. 서비스마다 `slug`, `name`, `summary`(한 줄), `description`(자세한 설명), `steps`(진행 순서, 글자 목록)를 둔다. `pro` 는 `prepare`(준비할 자료)를, `biz` 는 `price`(가격 안내)와 `examples`(작업 예시)를 더할 수 있다.
- `content/posts/*.md` 는 파일 이름이 주소 이름(slug)이다. 맨 위 머리말(`---` 사이)에 `title`, `summary`, `category`, `date`(공개 날짜), `draft`(`true` 면 숨김), `cover`, `cover_alt`, `keywords`, `meta_title`, `meta_description` 을 `이름: 값` 줄로 적는다. `bh.mjs import-content` 가 이 이름으로 읽어 DB 로 옮긴다. 머리말을 읽으려고 패키지를 더하지 않는다.

사이트 정보의 칸: `brand_name`, `tagline`, `owner_name`, `biz_no`(사업자등록번호), `address`, `phone`, `email`, `kakao_channel_url`, `hours`, `privacy_officer`(개인정보 보호책임자), `industry`, `inquiry_open`(상담 접수를 켰는지), `inquiry_retention_months`(상담 보관 기간, 달).

### 상담 양식

| 업종 | 칸 |
|---|---|
| `pro` | 이름, 연락처, 상담 분야, 원하는 상담 방법, 문의 내용 |
| `biz` | 이름, 연락처, 관심 있는 상품이나 서비스, 원하는 날짜, 문의 내용 |

- 주민등록번호, 계좌번호, 건강 정보를 받는 칸을 만들지 않는다.
- `pro` 양식에는 "자세한 사정은 상담할 때 말씀해 주세요" 안내를 넣는다.
- 양식 아래에 모으는 항목, 쓰는 목적, 보관 기간, 동의하지 않을 권리를 적고 동의 표시 칸을 둔다. 표시하지 않으면 보내지지 않는다.
- 숨긴 덫 칸(honeypot)을 만들지 않는다. 브라우저 자동 완성이 채우면 진짜 상담이 버려진다.
- `inquiry_open` 이 거짓이면 보내기 버튼 대신 "지금은 전화나 카카오톡으로 문의해 주세요" 를 보여 준다. **화면만 만든 단계에서는 늘 거짓이다.** 참으로 바꾸는 것은 점검 스킬이 잠금 점검을 통과한 뒤다.
- 꺼져 있을 때는 입력 칸도 쓸 수 없게 둔다(`fieldset disabled`). 보내는 서버 동작이 없는 양식을 열어 두면 적은 내용이 주소 줄에 실려 나갈 수 있다. 보내는 서버 동작이 아직 없으면 `inquiry_open` 이 참이어도 닫힌 것으로 그린다.
- 개인정보처리방침(`/privacy`)에 적는 모으는 항목과 보관 기간은 양식, 사이트 정보와 같아야 한다(A8).

## 4. 데이터베이스

수파베이스 프로젝트 이름은 `homepage`, 지역은 서울(`ap-northeast-2`)이다. 설계는 `supabase/migrations/` 에 번호를 붙인 SQL 파일로 쓰고 `bh.mjs sql` 로 넣는다. 수파베이스의 새 프로젝트는 표를 만들어도 밖에서 쓸 권한이 저절로 생기지 않는다고 보고, **표와 함수마다 권한(grant)을 따로 적는다.** 적지 않은 것은 닫힌 것이다. 서버의 비밀 키가 쓰는 역할(`service_role`)도 마찬가지다. 모든 표에 `grant all … to service_role`, 표의 번호 순서(sequence)에 `grant usage, select`, 서버가 부르는 함수에 `grant execute` 를 적는다. 적지 않으면 `bh.mjs` 와 서버 코드가 `42501` 로 거절당한다.

- 옛 프로젝트나 다시 쓰는 프로젝트는 권한이 저절로 붙어 있을 수 있다. 그래서 표를 만든 직후 `revoke all on table … from public, anon, authenticated` 를 먼저 적고 필요한 것만 다시 준다. 번호 순서도 `revoke all on sequence … from public, anon, authenticated` 를 적는다.
- `anon`, `authenticated`, `service_role` 에게 `grant usage on schema public` 을 준다.
- 번호(`id`)는 `generated by default as identity` 로 만든다. `serial` 을 쓰지 않는다(번호 순서의 권한이 따로 필요해진다).
- `bh.mjs sql` 은 파일 하나를 한 묶음(transaction)으로 넣는다. 파일에 `begin`, `commit` 을 쓰지 않는다.
- `updated_at` 은 트리거로 맞춰도 되고 서버 코드가 적어도 된다. 트리거 함수를 만들면 실행 권한을 거둔다.
- 관리 화면 스킬의 첫 SQL 파일(`0001_base.sql`)에 넣는 표: `site_info`, `post_categories`, `posts`, `inquiries`, `admins`, `kakao_tokens`, `notify_log`. B8 을 골랐으면 `site_content` 도 넣는다. `writer_settings`, `writer_topics`, `usage_log` 는 글쓰기 설정 스킬이 자기 SQL 파일로 더한다(앞 파일의 함수 가운데 `is_admin` 만 있다고 보고 쓴다).

모든 표에 `enable row level security` 를 건다. 모든 함수는 만든 직후 `revoke execute … from public, anon, authenticated` 를 하고 필요한 역할에만 다시 준다. `security definer` 함수에는 `set search_path = ''` 를 붙이고 표 이름 앞에 `public.` 을 적는다.

### 표

**`site_info`** 한 줄만 둔다(`id = 1`). 칸은 3장의 사이트 정보와 같고 `updated_at` 을 더한다.

**`post_categories`** `id`, `name`, `slug`(겹치지 않음), `sort`.

**`posts`**

| 칸 | 뜻 |
|---|---|
| `id` | 번호(자동) |
| `slug` | 주소에 쓰는 이름. 겹치지 않음 |
| `title`, `summary`, `body` | 제목, 한 줄 요약, 본문(마크다운) |
| `category` | 분류 이름(글자) |
| `cover_url`, `cover_alt` | 홈페이지 표지 그림 주소와 설명 |
| `naver_thumbnail_url` | 네이버 썸네일(정사각형) 주소 |
| `image_brief`, `image_note`, `image_claimed_at` | 썸네일 글자와 그릴 장면, 그림에 대해 알릴 말, 그림을 만드는 중이라는 표시(그림 만들기 스킬이 더함, 10장) |
| `keywords`, `faqs` | 핵심 검색어(글자 묶음), 자주 받는 질문(JSON) |
| `meta_title`, `meta_description` | 검색용 제목과 설명 |
| `status` | `draft`(숨김) 또는 `published`(공개) |
| `published_at` | 공개 시각. 앞날이면 예약 공개 |
| `checks` | 공개 전 확인 표시(JSON) |
| `review_notes` | 확인할 것(출처, 자신 없는 문장, 자동 검사 결과) |
| `source` | `manual`(직접 씀), `claude-code`(노트북), `button`(글쓰기 버튼), `schedule`(홈페이지 자동 글쓰기, 9장) 가운데 하나 |
| `is_test` | 점검이 넣은 시험 글이면 참 |
| `naver_url`, `naver_posted_at` | 네이버 글 주소와 올린 시각(네이버 올리기 스킬이 씀) |
| `created_at`, `updated_at` | 만든 시각, 고친 시각 |

**`inquiries`** `id`, `name`, `phone`, `topic`, `preferred`, `message`, `consent_at`, `status`(`new` 새로 옴, `contacted` 연락함, `done` 완료), `memo`, `is_test`, `created_at`.

**`admins`** `user_id`(수파베이스 Auth 의 사용자 번호), `created_at`. 관리 화면에 들어올 수 있는 계정의 명단이다.

**`site_content`**(B8 을 고른 경우만) `key`(글자, 겹치지 않음), `value`(`jsonb`), `updated_at`. `content/<이름>.json` 에 있던 서비스와 소개 글을 이름별로 담는다.

칸의 종류:

| 칸 | 종류 |
|---|---|
| 표의 `id` | `bigint generated by default as identity`. 한 줄만 두는 표(`site_info`, `kakao_tokens`, `writer_settings`)는 `integer` 이고 늘 `1`(`check (id = 1)`) |
| `site_info` 의 글자 칸 | `text`, 비어도 됨. `inquiry_open` 은 `boolean` 기본 `false`, `inquiry_retention_months` 는 `integer` 기본 `12` |
| `post_categories.sort`, `writer_topics.priority` | `integer` |
| `posts.slug` | `text`, 겹치지 않음 |
| `posts.category` | `text`(분류 이름). 분류 표와 묶지 않는다 |
| `posts.keywords` | `text[]` |
| `posts.faqs` | `jsonb`, 기본 `[]`. `[{ "q": 질문, "a": 답 }]` |
| `posts.checks` | `jsonb`, 기본 `{}`. `{ "facts": true, "sources": true, "meta": true, "ad_rules": true }` |
| `posts.status` | `text`, `draft` 또는 `published`, 기본 `draft` |
| 시각을 담는 칸(`published_at`, `created_at`, `consent_at` 등) | `timestamptz` |
| `is_test`, `notify_log.ok` | `boolean` |
| 그 밖의 글자 칸(`review_notes`, `inquiries` 의 칸, `hours` 등) | `text` |
| `admins.user_id` | `uuid`. `auth.users(id)` 를 가리키고 계정을 지우면 함께 지운다 |
| `usage_log.user_id` | `uuid` |
| `kakao_tokens` 의 `id` 밖의 칸 | 모두 비어도 됨 |

글쓰기 설정 스킬이 더하는 표: **`writer_settings`**(한 줄. `tone`, `guide`, `schedule`, `auto_publish`, `button_daily_limit`, `image_daily_limit`, `banned_words`, `updated_at`), **`writer_topics`**(`id`, `field`, `topic`, `priority`, `good_months`, `post_id`, `used_at`), **`usage_log`**(`id`, `kind` 는 `write` 또는 `image`, `user_id`, `created_at`). 글쓰기 방식을 넣으면서 더하는 칸과 표(`writer_runs`)는 9장에 있다.

글쓰기 설정의 칸 모양(`bh.mjs` 의 `writer-seed`, `writer-next`, `writer-save` 가 이 모양으로 읽고 쓴다):

| 칸 | 종류 | 모양 |
|---|---|---|
| `writer_settings.id` | 정수 | 늘 `1` |
| `tone` | `jsonb` | `{ "voice": 말투, "reader": 독자, "rules": [문장 규칙], "examples": [{ "before": …, "after": … }] }` |
| `guide` | `jsonb` | `{ "standard": 1, "min_chars": 1500, "max_chars": 2300, "min_headings": 5, "max_headings": 7, "rules": [지침 문장], "business": [내 사업 이야기], "sample": { "note": …, "title": …, "body": … } }`. 소제목 수는 `핵심 요약` 과 `자주 받는 질문` 을 함께 센 것이다. `standard` 가 없으면 0.6 판까지의 설정이다 |
| `schedule` | `jsonb` | `{ "days": ["mon"], "write_time": "08:00", "time": "09:00", "count": 1 }`. `days` 는 영어 세 글자 소문자(`sun`~`sat`), `write_time` 은 글 쓰는 시각, `time` 은 공개 시각(모두 한국 시각), `count` 는 한 번에 쓰는 편수(1~3) |
| `banned_words` | `text[]` | 쓰지 않는 말 |
| `auto_publish` | `boolean` | 기본 `false` |
| `button_daily_limit`, `image_daily_limit` | 정수 | 기본 `5`, `10` |
| `writer_topics.good_months` | `integer[]` | 쓰기 좋은 달. 비면 언제나 |
| `writer_topics.post_id` | `posts.id` 와 같은 종류 | 쓴 글. 글을 지우면 비운다(`on delete set null`) |

- `tone`, `guide`, `banned_words` 의 첫 값은 글쓰기 설정 스킬의 `write/references/writing-standard.json` 에서 가져온다. 글을 쓰는 세 길(노트북, 버튼, 홈페이지 서버)은 이 칸만 읽으므로, 글에 반영할 것은 모두 여기에 적는다.
- `business` 는 주인이 직접 알려 준 사실이다. 한 줄에 하나씩 적고, 손님을 알아볼 수 있는 내용은 넣지 않는다. 비어 있어도 된다.
- 화면에서 설정을 저장할 때는 읽은 값에 고친 칸만 바꿔 넣는다. 화면에 없는 이름도 남긴다.
- `bh.mjs writer-add` 파일의 모양: `{ "tone_rules": [], "examples": [{ "before": …, "after": … }], "guide_rules": [], "business": [], "banned_words": [], "remove": [] }`. 필요한 것만 적는다. 바꾸기 전 값은 `.bizlic-home/backups/` 에 남는다.

카톡 알림이 더하는 표: **`kakao_tokens`**(한 줄, `id = 1`. `rest_api_key`, `client_secret`, `access_token`, `access_expires_at`, `refresh_token`, `refresh_expires_at`, `updated_at`. `client_secret` 은 비어도 된다. 카카오 값은 버셀 환경 변수에 두지 않고 이 잠긴 표에만 둔다), **`notify_log`**(`id`, `kind`, `ok`, `detail`, `created_at`. `detail` 에 고객 이름과 연락처를 적지 않는다).

사진 보관함(storage bucket): **`media`**. `insert into storage.buckets` 로 만들고 공개(`public = true`)로 둔다. 규칙은 `storage.objects` 에 건다. 읽기 규칙에는 `bucket_id = 'media'` 를 꼭 넣는다(빼면 다른 보관함까지 열린다). 올리기, 덮어쓰기, 지우기 규칙은 `to authenticated` 로 만들고 `bucket_id = 'media'` 와 관리자 조건을 함께 넣는다. `storage.objects` 에 권한(grant)을 따로 줄 필요는 없다.

### 함수

| 함수 | 하는 일 | 부를 수 있는 역할 |
|---|---|---|
| `is_admin()` | 지금 로그인한 계정이 `admins` 에 있으면 참(`boolean`). `security definer`, `stable` | `authenticated`, `service_role` |
| `submit_inquiry(p_name text, p_phone text, p_message text, p_topic text default null, p_preferred text default null, p_consent boolean default false)` | 상담 한 건을 넣고 번호(`bigint`)를 돌려준다. `security definer` | `anon`, `authenticated`, `service_role` |
| `purge_old_inquiries()` | 보관 기간이 지난 상담을 지우고 지운 줄 수(`integer`)를 돌려준다. `security definer` | `service_role` 만 |
| `writer_schedule_tick()` | 홈페이지 자동 글쓰기의 때를 보고 홈페이지 서버를 부른다(9장). 글쓰기 설정 스킬이 더한다. `security definer` | `service_role` 만 |

`submit_inquiry` 가 지킬 것:

1. `site_info.inquiry_open` 이 거짓이면 `inquiry_closed` 오류를 낸다.
2. `p_consent` 가 참이 아니면 `consent_required` 오류를 낸다.
3. 앞뒤 빈칸을 뗀 뒤 길이를 본다. 이름 1~50자, 연락처 5~30자, 문의 내용 1~2000자, 나머지(비어도 됨)는 100자까지. 벗어나면 `invalid_input` 오류를 낸다.
4. 같은 연락처(숫자만 남겨 비교)로 최근 1시간에 이미 3건이 있으면(네 번째부터), 또는 전체가 최근 1시간에 이미 30건이면 `too_many` 오류를 낸다(C3).
5. `status` 는 늘 `new`, `is_test` 는 늘 거짓으로 넣는다. 부르는 쪽이 정하지 못한다.

오류는 `raise exception 'inquiry_closed'` 처럼 오류 메시지가 그 이름 그대로여야 한다. 서버 코드와 점검이 메시지로 가른다.

`purge_old_inquiries` 는 `created_at` 이 `site_info.inquiry_retention_months` 달보다 오래된 줄을 지운다(C4). `pg_cron` 확장을 켤 수 있으면 날마다 한 번 돌게 건다. 이 부분은 `do $$ begin … exception when others then raise notice … end $$` 로 감싸서, 확장을 켜지 못해도 파일이 들어가게 한다. 걸렸는지와 상관없이 관리 화면의 '오늘 할 일'을 열 때 서버가 비밀 키로 `purge_old_inquiries` 를 부른다.

### 예약 공개

글은 `status = 'published'` 이고 `published_at <= now()` 일 때만 밖에서 읽힌다. 이 조건을 권한 규칙(RLS)에 적는다. 따로 돌리는 예약 프로그램이 없어도 시각이 되면 읽히고, 그 전에는 주소를 알아도 읽히지 않는다(C5).

- **`anon` 에게도 걸리는 규칙에는 `is_admin()` 을 넣지 않는다.** `anon` 은 그 함수를 부를 권한이 없어서 글 읽기가 통째로 거절된다. 밖에서 읽는 규칙(`to anon, authenticated`, 공개 조건만)과 관리자 규칙(`to authenticated`, 관리자 조건)을 따로 만든다.
- `is_test` 는 읽기 규칙에 넣지 않는다. 점검이 시험 글을 공개로 넣어 밖에서 읽히는지 본다.

## 5. 관리 화면

주소는 `/admin` 아래다.

| 주소 | 내용 | 기능 번호 |
|---|---|---|
| `/admin/login` | 이메일과 비밀번호 로그인. 가입 화면은 만들지 않는다 | B1 |
| `/admin` | 오늘 할 일: 새 상담 수, 확인할 초안 수 | B2 |
| `/admin/inquiries` | 상담 목록, 상태 바꾸기, 메모, 이름으로 찾기 | B3 |
| `/admin/posts`, `/admin/posts/[id]` | 글 쓰기, 고치기, 미리 보기, 사진 넣기, 공개, 숨김, 예약 공개, 공개 전 확인 | B4, B6 |
| `/admin/categories` | 글 분류 | B5 |
| `/admin/site` | 사이트 정보 | B7 |
| `/admin/account` | 비밀번호 바꾸기 | B1 |
| `/admin/content` | 서비스와 소개 내용(고른 경우만) | B8 |
| `/admin/writer` | 말투, 주제, 편성, 글쓰기 방식, 자동 공개, 글쓰기 버튼(글쓰기 설정 스킬이 더함) | B9~B13 |

- 관리 화면의 모든 페이지와 서버 동작은 맨 처음에 "로그인했는가, 명단(`admins`)에 있는가"를 서버에서 확인한다. 화면에서 메뉴를 숨기는 것만으로 막지 않는다.
- 공개 전 확인(B6): 확인 항목은 `사실과 숫자를 확인함`, `출처 링크를 열어 봄`, `검색용 제목과 설명을 읽음`, `광고 규정에 어긋나는 표현이 없음`(광고 규정이 있는 업종만) 이다. 하나라도 비어 있으면 서버가 공개를 거절한다.
- 글을 공개하거나 숨기거나 사이트 정보를 고치면 홈페이지의 해당 페이지가 바로 바뀌어야 한다. 예약 공개한 글은 공개 시각이 지나고 늦어도 5분 안에 보여야 한다. 방법은 설치된 Next.js 판의 안내를 따른다(고칠 때 `revalidatePath` 나 이름표로 새로 그리게 하고, 글 목록과 글은 5분보다 짧은 주기로 새로 그린다).
- 관리자인지는 `admins` 표를 직접 읽지 않고 `rpc('is_admin')` 으로 묻는다. `admins` 에 '자기 줄 읽기' 규칙을 따로 만들지 않는다.
- 관리 화면 페이지에는 검색엔진이 수집하지 않게 `noindex` 를 넣고, 사이트맵에 넣지 않는다.

## 6. 권한표

밖(로그인하지 않은 사람)에서 할 수 있는 일은 두 가지뿐이다. **공개한 글과 사이트 정보 읽기, 상담 남기기.** 나머지는 모두 닫는다.

| 대상 | 로그인하지 않음(`anon`) | 로그인했지만 명단에 없음 | 관리자(명단에 있음) |
|---|---|---|---|
| `site_info`, `post_categories` | 읽기 | 읽기 | 읽기, 고치기 |
| `posts` | 공개했고 공개 시각이 지난 글만 읽기 | 같음 | 모두 |
| `inquiries` | 없음(`submit_inquiry` 로 넣기만) | 없음 | 읽기, 상태와 메모 고치기, 지우기 |
| `admins` | 없음 | 없음 | 읽기 |
| `writer_settings`, `writer_topics`, `usage_log`, `notify_log` | 없음 | 없음 | 읽기, 고치기(기록 표는 읽기만) |
| `kakao_tokens`, `writer_runs` | 없음 | 없음 | 없음(서버의 비밀 키만) |
| `media` 보관함 | 읽기 | 읽기 | 올리기, 지우기 |
| 새 가입 | 거절 | | |

`authenticated` 역할에 주는 규칙에는 빠짐없이 관리자 조건을 넣는다. 조건은 `(select public.is_admin())` 로 적는다(줄마다 다시 부르지 않는다). 예외는 위 표에서 "로그인하지 않음"과 같은 읽기뿐이다. 표마다 주는 권한의 정확한 낱말(SELECT, INSERT, UPDATE, DELETE)은 `access.json` 을 따른다. `inquiries` 의 고치기는 표 전체 `UPDATE` 로 주고, 화면에서 상태와 메모만 고치게 한다. 같은 내용이 기계가 읽는 모양으로 `access.json` 에 있고, 잠금 점검이 그 파일과 실제 DB 를 비교한다.

## 7. 서버에서 지킬 것

- 수파베이스 연결은 세 가지로 나눈다. 브라우저용(`src/lib/supabase/client.ts`, 공개 키), 서버용(`server.ts`, 공개 키와 쿠키), 비밀 키용(`admin.ts`, `SUPABASE_SECRET_KEY`). `admin.ts` 맨 위에 `import "server-only"` 를 둔다.
- `NEXT_PUBLIC_` 으로 시작하는 이름에는 수파베이스 주소, 공개 키, 사이트 주소만 넣는다. 비밀 키, 클로드 API 키, OpenAI 키, 카카오 값을 넣지 않는다.
- 비밀 키용 연결은 꼭 필요한 곳에서만 쓴다: 카카오 토큰 읽고 쓰기, 알림 기록 쓰기, 보관 기간 지난 상담 지우기, 글쓰기 버튼과 그림 버튼이 결과를 저장할 때, 예약 글쓰기 기록(`writer_runs`)을 읽고 쓸 때. 쓰기 전에 관리자 확인을 먼저 한다. 예외는 셋뿐이다: 방문자의 상담 접수 뒤에 보내는 카톡 알림, 전용 열쇠가 맞은 예약 글쓰기 요청(`POST /api/writer/run`, 9장), 전용 열쇠가 맞은 그림 만들기 요청(`POST /api/writer/image`, 10장).
- 상담 접수: 서버 동작이 공개 키 연결로 `submit_inquiry` 를 부른다. 성공하면 카톡 알림을 보낸다. 알림이 실패해도 상담 접수는 성공으로 답하고, 실패는 `notify_log` 에 남긴다.
- 요금이 드는 버튼(글쓰기, 그림 만들기)은 관리자만 누를 수 있고, `usage_log` 를 세어 하루 횟수를 넘으면 거절한다. 그림을 저절로 만드는 길도 같은 하루 한도를 함께 쓴다(10장).
- 홈페이지 자동 글쓰기가 쓴 글은 `writer_runs` 로 따로 세고 한 달 상한(`server_monthly_limit`)을 넘으면 쓰지 않는다. 글쓰기 버튼의 하루 횟수를 깎지 않는다.
- 오류를 화면에 보여 줄 때 키, 토큰, SQL 을 내보내지 않는다.

## 8. 점검 결과의 말

점검은 결과를 다섯 가지로만 말한다.

| 말 | 뜻 |
|---|---|
| `됨` | 직접 돌려 보고 기준을 넘음 |
| `빠짐` | 기능이 없음 |
| `안 됨` | 기능은 있지만 기준을 넘지 못함 |
| `확인 못 함` | 사람이 직접 봐야 함 |
| `다음 차시에 만듦` | 아직 만들 차례가 아님 |

고르지 않은 선택 기능은 세지 않는다. 기능과 기준의 목록은 `features.json` 에 있다.

## 9. 글쓰기 예약

예약으로 글을 쓰는 방식은 둘이고, 한 번에 하나만 켠다. `writer_settings.schedule_mode` 한 칸에 적는다.

| 값 | 뜻 | 글을 쓰는 것 | 드는 돈 | 쓴 글 |
|---|---|---|---|---|
| `off` | 직접 시키기. 예약 없음(기본) | | | |
| `laptop` | 노트북 자동 글쓰기 | 사용자 노트북의 글쓰기 일꾼(`bh-worker.mjs`)이 클로드 코드로 `/bizlic-home-writer:write` 를 부른다. 노트북이 켜져 있어야 한다. 클로드 앱은 닫혀 있어도 된다 | 클로드 구독에 포함 | 숨긴 글. `auto_publish` 를 켰으면 점검을 통과한 글만 공개 |
| `server` | 홈페이지 자동 글쓰기 | 수파베이스가 시각을 보고 홈페이지 서버를 부르고, 서버가 클로드 API 로 쓴다. 노트북이 꺼져 있어도 된다 | 한 편 쓸 때마다 API 요금 | 점검을 통과하면 공개(`server_auto_publish`, 기본 켜짐). 고친 뒤에도 남은 것이 있으면 숨긴 글 |

- 방식을 바꾸는 곳은 관리 화면의 `/admin/writer` 와 `bh.mjs writer-mode` 둘뿐이다. 둘 다 이 한 칸만 고친다. 한 칸이라서 두 방식이 함께 켜질 수 없다.
- 이 칸이 없는 DB(글쓰기 방식을 넣기 전에 만든 것)는 노트북 자동 글쓰기만 있던 때처럼 다룬다.
- 자동 공개는 방식마다 칸이 다르다. `auto_publish` 는 노트북에서 쓴 글에만, `server_auto_publish` 는 홈페이지 자동 글쓰기로 쓴 글에만 쓴다. 한쪽을 바꿔도 다른 쪽은 바뀌지 않는다. `schedule_mode` 가 `server` 인 동안 노트북에서 쓴 글은 늘 숨긴 글이다.
- 관리 화면에서 `auto_publish` 를 켤 때 `auto_publish_set_at` 에 그 시각을 적고, 끌 때 비운다. 점검이 이 칸으로 사용자가 직접 켠 것인지 안다. 스킬과 `bh.mjs` 는 `auto_publish` 를 바꾸지 않는다.
- 글쓰기 버튼으로 쓴 글은 어느 방식이든 늘 숨긴 글이다.

### 점검하고 고치기

쓴 글이 점검에 걸리면 AI 가 먼저 고친다. 거짓말이 섞인 글보다 내용이 적은 글이 낫다.

1. 걸린 내용은 출처를 다시 찾아 확인하고 맞게 고친다.
2. 정확하게 고칠 수 없는 내용은 `writer_settings.unfixed_mode` 대로 한다. 이 칸은 노트북과 홈페이지 서버가 함께 쓴다.

   | 값 | 이름 | 하는 일 |
   |---|---|---|
   | `review` | 내가 확인하기(기본) | 그 내용을 남기고 `확인할 것` 에 적는다. 글은 숨긴 글로 둔다. 자동 공개가 켜져 있어도 공개하지 않는다 |
   | `drop` | 빼고 올리기 | 그 내용을 뺀다. 제목, 요약, 검색용 제목과 설명, 자주 받는 질문에서도 함께 뺀다. 자동 공개가 켜져 있으면 공개하고, 꺼져 있으면 숨긴 글로 둔다 |

3. 고치거나 뺐으면 글을 처음부터 끝까지 다시 읽고 다듬는다. 뺀 자리의 앞뒤가 이어지는지, 도입에서 말한 개수와 순서가 본문과 맞는지, 빈 소제목이나 가리키는 것이 없어진 말('이 숫자', '앞에서 말한')이 남지 않았는지 본다. 이때 새 사실을 더하지 않고 뺀 내용을 되살리지 않는다. 다듬은 것을 기록에 남긴다. 뺀 것이 있는데 다듬은 기록이 없으면 자동 검사에 걸린 것으로 본다.
4. 다듬은 뒤 자동 검사를 다시 한다. 다시 고치는 것은 한 번까지다.
5. 내용을 빼서 분량과 소제목 수가 기준보다 적어진 것은 넘어간다. 본문이 500자(기준의 `min_chars` 가 더 작으면 그 숫자)보다 짧거나 소제목이 하나도 없으면 넘어가지 않는다.
6. 어느 값이든, 빼고 나니 독자의 질문에 답이 되지 않으면 올리지 않고 숨긴 글로 둔다.
7. 고친 것, 뺀 것, 다듬은 것, 남은 것은 글의 `review_notes` 에 적는다.

**다듬을 곳.** 자동 검사는 문장이 어색할 때 나는 티도 센다: 상투적인 말("안녕하세요", "이번 글에서는", "알아보겠습니다", "매우 중요합니다" 등), 지나친 높임말과 딱딱한 질문("~하시면", "~하십시오", "~습니까?"), 네 문장이 넘는 문단, 끝 세 글자가 같은 문장이 네 번 이어지는 곳. 공개를 막지 않고 `확인할 것` 에도 적지 않는다. 노트북의 글쓰기 일꾼은 이것만 걸려도 한 번 고치게 한다(구독에 포함). 홈페이지 자동 글쓰기는 다른 까닭으로 다시 고칠 때만 함께 보낸다(이것만으로 API 를 더 부르지 않는다).

- `unfixed_mode` 칸이 없는 DB 는 `review` 로 다룬다. 바꾸는 곳은 관리 화면의 `/admin/writer` 와 `bh.mjs writer-unfixed` 다.
- 자동 공개를 켜고 끄는 칸(`auto_publish`, `server_auto_publish`)은 그대로 따로 있다. `unfixed_mode` 를 바꿔도 자동 공개는 저절로 켜지지 않는다.
- 숨긴 글을 나중에 고치는 것은 `bh.mjs writer-open` 으로 꺼내 고친 뒤 `writer-save --post` 로 넣는다. 이때는 늘 숨긴 글로 둔다.

### 더하는 칸과 표

앞 SQL 파일은 고치지 않는다. 번호가 다음인 새 파일에 `add column if not exists`, `create table if not exists`, `create or replace function` 으로 더한다. 이 파일은 다시 넣어도 결과가 같아야 한다.

| 자리 | 칸 | 종류와 기본값 |
|---|---|---|
| `writer_settings` | `schedule_mode` | `text not null default 'off'`. `off`, `laptop`, `server` 만 받는다. 이 칸을 더할 때 `writer_settings` 에 이미 줄이 있으면 그 줄은 `laptop` 으로 둔다(아래) |
| | `server_ready` | `boolean not null default false`. 수파베이스에 예약이 걸렸는지. `bh.mjs writer-cron` 만 바꾼다 |
| | `server_auto_publish` | `boolean not null default true` |
| | `server_monthly_limit` | `integer not null default 8`. 홈페이지 자동 글쓰기가 한 달에 쓰는 편수의 상한 |
| | `server_cost_ack_at` | `timestamptz`. 요금 안내를 보고 켠 시각 |
| | `unfixed_mode` | `text not null default 'review'`. `review`, `drop` 만 받는다. 고치지 못한 내용이 있을 때 할 일(위 "점검하고 고치기") |
| | `auto_publish_set_at` | `timestamptz`. 관리 화면에서 노트북 쪽 자동 공개를 켠 시각 |
| | `laptop_checked_at`, `laptop_note` | `timestamptz`, `text`. 노트북 자동 글쓰기가 마지막으로 확인한 시각과 결과 한 줄 |
| `writer_topics` | `claimed_at`, `claimed_by` | `timestamptz`, `text`. 쓰는 중인 주제 표시 |
| `writer_runs`(새 표) | `id`, `run_key`, `status`, `post_id`, `published`, `model`, `input_tokens`, `output_tokens`, `detail`, `created_at`, `started_at`, `finished_at` | `run_key` 는 `text` 이고 겹치지 않는다. `status` 는 `queued`, `running`, `done`, `failed`, `skipped`(기본 `queued`). `post_id` 는 글을 지우면 비운다. `published` 는 `boolean not null default false`, 토큰 수는 `integer`, `created_at` 기본 `now()` |

- 글쓰기 방식을 넣기 전에는 노트북 자동 글쓰기만 있었다. 그래서 `schedule_mode` 칸을 처음 더하는 그때 `writer_settings` 에 이미 있던 줄은 `laptop` 이 되게 한다(칸이 없을 때만 기본값 `laptop` 으로 더한 뒤 기본값을 `off` 로 바꾸는 `do $$ … $$`). 쓰던 노트북 자동 글쓰기가 이 파일을 넣은 뒤에도 그대로 돈다. 새로 만드는 홈페이지는 글쓰기 설정 스킬이 사용자가 고른 방식을 `bh.mjs writer-mode` 로 적는다(나중에 정하겠다고 하면 `off`). 파일을 다시 넣어도 사용자가 고른 방식을 바꾸지 않는다.
- `posts.source` 에 정해진 값만 받는 조건(check)이 이미 걸려 있을 수 있다. 새 파일에서 `posts` 표의 check 조건 가운데 걸린 칸이 `source` 하나뿐인 것을 찾아 지우고(`pg_constraint` 의 `conkey` 를 읽는 `do $$ … $$`. 이름에 `source` 가 든 다른 칸의 조건은 건드리지 않는다), 네 값(`manual`, `claude-code`, `button`, `schedule`)을 받는 조건 하나를 다시 건다. 앞 조건은 언제나 지운다(남겨 두면 `schedule` 을 저장할 수 없다). 네 값 밖의 값이 든 글이 이미 있으면 새 조건은 걸지 않는다(있는 글을 고치지 않는다). `usage_log.kind` 는 바꾸지 않는다.
- `writer_runs` 는 잠금 규칙을 켜고 `anon`, `authenticated` 에게 아무 권한도 주지 않는다(`kakao_tokens` 와 같다). 표를 만든 바로 뒤에 `revoke all on public.writer_runs from public, anon, authenticated` 를 꼭 적고, 번호 순서(sequence)에도 같은 `revoke` 를 적는다. 새 표에 권한이 저절로 붙는 프로젝트가 있어서, 적지 않으면 열린다. `service_role` 에게만 `grant all` 과 번호 순서 권한을 준다. 관리 화면은 관리자 확인 뒤 비밀 키 연결로 읽는다.
- 홈페이지 자동 글쓰기가 쓴 글은 `writer_runs` 로만 센다. `usage_log` 의 `write` 는 글쓰기 버튼의 하루 횟수만 센다. 그림은 누가 만들든 `usage_log` 의 `image` 로 세고 하루 한도(`image_daily_limit`)를 함께 쓴다.

### 주제 잡기

같은 주제로 두 편이 나오지 않게, 쓰기 전에 주제를 잡는다. 잡기는 조건이 붙은 고치기 한 번으로 한다. `used_at` 이 비어 있고 `claimed_at` 이 비었거나 30분보다 오래된 줄에만 `claimed_at = now()` 와 `claimed_by`(`laptop`, `server`, `button`)를 적고, 고쳐진 줄이 있을 때만 그 주제로 쓴다. 고쳐진 줄이 없으면 다음 주제로 넘어간다. 먼저 읽고 나중에 고치는 두 걸음으로 하지 않는다(그 사이에 다른 곳이 같은 주제를 잡는다). 글을 저장하면 `used_at`, `post_id` 를 적고 `claimed_at`, `claimed_by` 를 비운다. 글을 쓰지 못하고 끝나면 잡은 것을 푼다(`claimed_at`, `claimed_by` 를 비운다). 노트북의 일꾼은 로그인이나 사용 한도 때문에 시작하지 못했을 때만 바로 풀고, 쓰다가 실패했으면 풀지 않고 시간이 지나게 둔다(곧바로 되풀이하지 않게 하려는 것이다).

주제를 고르는 순서는 어디서나 같다. 쓰지 않은 주제 가운데 쓰기 좋은 달(`good_months`)에 이번 달(한국 시각)이 든 것이 먼저, 그다음 `priority` 숫자가 작은 것, 그다음 번호(`id`)가 작은 것이다. 쓰기 좋은 달이 아니어도 쓸 수 있다. `good_months` 가 빈 주제는 달을 가리지 않는 주제이고, 순서에서는 이번 달이 든 주제 다음이다.

노트북은 `bh.mjs writer-next` 가 잡고 `writer-save` 가 푼다. 서버의 예약 글쓰기와 글쓰기 버튼도 같은 방법으로 잡는다.

### 노트북 자동 글쓰기

- **글쓰기 일꾼** 하나가 10분마다 돈다. 컴퓨터의 예약 기능(윈도우 작업 스케줄러의 `bizlic-home-worker`, 맥 launchd 의 `kr.miniax.bizlic-home-worker`)이 `~/.bizlic-home/worker/bh-worker.mjs run` 을 띄우고, 끝나면 꺼진다. 늘 떠 있지 않는다. 노트북 한 대에 하나이고 홈페이지 하나를 맡는다.
- 일꾼에는 요일, 시각, 편수를 적지 않는다. 돌 때마다 `bh.mjs writer-next <폴더> --scheduled --check` 로 그때의 관리 화면 설정을 읽어 정한다. 그래서 요일, 시각, 편수, 글쓰기 방식은 관리 화면에서만 바꾸면 된다. 이 확인은 AI 를 부르지 않아 구독 사용량이 들지 않는다.
- 쓸 때가 되면 `writer-next --scheduled` 로 주제를 잡고 클로드 코드(`claude -p`)에 한 편을 맡긴다. 클로드는 키 파일이 없는 빈 작업방에서 돌고, 명령을 실행하는 도구는 막혀 있고, `draft.md` 한 파일만 쓸 수 있다. 일꾼이 `bh.mjs writer-check` 로 자동 검사를 하고, 걸린 것이 있으면 클로드 코드에 한 번 더 맡겨 고치게 한 뒤 `bh.mjs writer-save` 로 저장한다. 두 번을 합쳐 25분을 넘기지 않는다. 한 번에 한 편만 쓴다. 편수가 둘이면 다음 10분에 이어서 쓴다.
- 클로드 코드는 사용자가 구독 계정으로 직접 로그인한 공식 프로그램만 쓴다. 로그인 정보를 읽거나 옮기지 않는다. API 키가 환경 변수에 있어도 넘기지 않고, API 계정으로 로그인돼 있으면 쓰지 않는다(요금이 따로 나가지 않게).
- `writer-next --scheduled` 가 `scheduled.run` 을 거짓으로 답하면 쓰지 않는다. 거짓인 경우: 방식이 `server` 나 `off`, 글 쓰는 요일이 아님, `write_time` 전, 오늘 쓸 편수를 이미 씀, 노트북이 잡은 주제가 50분 안에 있어 아직 쓰는 중, 오늘 시작한 횟수가 편수의 두 배에 이름(저장하지 못하는 일이 되풀이될 때).
- `write_time` 이 지났으면 그날(한국 시각) 안에는 언제든 쓴다. 노트북을 늦게 켜도 이어서 쓴다.
- 자동 공개를 켠 채 예약으로 쓴 글이 그날의 공개 시각(`time`)보다 늦게 끝나면 바로 공개한다.
- 일꾼은 확인할 때마다 `laptop_checked_at` 에 시각을, `laptop_note` 에 결과 한 줄을 적는다(`bh.mjs writer-note`). 이 두 칸은 `bh.mjs` 만 쓴다. 관리 화면은 읽기만 하고, 설정을 저장할 때 이 칸을 함께 보내지 않는다.
- 막 쓴 글의 그림은 저장할 때 홈페이지에 맡겨 함께 만든다. 돌 때마다 그림이 빠진 새 글도 한 편씩 찾아 채운다(10장). 글쓰기 방식과 상관없다.
- 네이버 올리기를 맡겼으면(`naver-blog` 스킬) 글쓰기 방식과 상관없이, 돌 때마다 공개됐고 아직 안 올린 글을 한 편 올린다.
- 클로드 로그인이 끝났거나 사흘 안에 끝날 때, 하루 두 번 쓰지 못했을 때, 네이버 올리기가 멈췄을 때는 `laptop_note` 에 적고, 카톡 알림이 연결돼 있으면 `bh.mjs writer-alert` 로 한 줄을 보낸다(같은 일은 하루에 한 번, `notify_log` 의 `kind` 는 `writer`).
- 0.2 판까지는 클로드 앱의 예약 작업(taskId `bizlic-home-writer`)이 한 시간마다 이 일을 했다. 일꾼을 켜면 그 작업은 끈다. 둘이 함께 돌아도 주제 잡기 때문에 글이 두 번 나오지는 않는다.

### 홈페이지 자동 글쓰기

부르는 길은 이렇다. `pg_cron` 이 10분마다 `public.writer_schedule_tick()` 을 부른다. 쓸 때가 되면 그 함수가 `pg_net` 으로 홈페이지의 `POST /api/writer/run` 을 부른다. 서버가 글을 쓴다. 버셀의 크론은 쓰지 않는다(무료 요금제는 하루 한 번이고 시각이 한 시간 안에서 흔들린다).

- 확장(`pg_cron`, `pg_net`, `supabase_vault`) 켜기, 전용 열쇠 만들기, Vault 에 넣기, 예약 걸기는 `bh.mjs writer-cron <폴더> on` 이 한다. SQL 파일에 넣지 않는다. 확장을 켤 수 없는 프로젝트면 이 방식을 열지 않고 사용자에게 알린다.
- 전용 열쇠 `WRITER_CRON_SECRET` 은 이 일에만 쓴다. `.env.local`, 버셀 환경 변수, 수파베이스 Vault(`bh_writer_key`) 세 곳에만 둔다. 부르는 주소는 Vault 의 `bh_writer_url` 에 둔다. 수파베이스 비밀 키를 `pg_net` 요청에 싣지 않는다.

**`writer_schedule_tick()`** 은 `plpgsql` 로 쓴다(만들 때 안에서 부르는 표와 함수가 있는지 보지 않으므로, 확장을 켜기 전에도 파일이 들어간다). `security definer`, `set search_path = ''`, 돌려주는 것은 낱말 하나(`text`)다. 만든 직후 `revoke execute … from public, anon, authenticated` 하고 `service_role` 에게만 준다. 순서:

1. `writer_settings` 한 줄을 읽는다. `schedule_mode` 가 `server` 가 아니거나 `server_ready` 가 참이 아니면 `'off'`.
2. `queued` 나 `running` 인 채 만든 지 20분이 지난 줄을 `failed` 로 바꾸고 `detail` 에 '시간 안에 끝나지 않음'을 적는다.
3. 한국 시각(`now() at time zone 'Asia/Seoul'`)의 요일이 `schedule.days` 에 없으면 `'not_today'`. `days` 나 `write_time` 이 없거나 읽을 수 없는 모양이어도 `'not_today'`. 시각이 `schedule.write_time` 전이면 `'early'`, 여섯 시간 넘게 지났으면 `'late'`. 날짜는 한국 시각의 오늘 하루 안에서만 본다(자정을 넘겨 이어 가지 않는다).
4. 오늘 줄은 `run_key` 가 `<오늘 날짜>#<숫자>` 꼴인 줄이다(`#limit` 줄은 세지 않는다). 오늘 줄 가운데 `queued`, `running` 이 있으면 `'busy'`. 그렇지 않고 오늘 줄이 `schedule.count`(1~3. 3 보다 크면 3)개 이상이면 `'done'`. 실패한 줄도 센다. 그래서 하루에 부르는 횟수가 편수를 넘지 않는다.
5. 이번 달 줄은 `run_key` 가 한국 시각의 이번 달(`YYYY-MM-`)로 시작하고 `#<숫자>` 로 끝나는 줄이다. 그 가운데 `queued`, `running`, `done` 이 `server_monthly_limit` 이상이면 `run_key` 가 `<오늘 날짜>#limit` 인 `skipped` 줄을 하나만 남기고(`on conflict (run_key) do nothing`) `'limit'`.
6. Vault 에서 `bh_writer_url`, `bh_writer_key` 를 읽는다(`vault.decrypted_secrets` 의 `decrypted_secret`). 하나라도 없거나 Vault 가 아직 없어 읽지 못하면(`exception when others`) `'not_ready'`.
7. `run_key` 가 `<오늘 날짜>#<오늘 줄 수 + 1>`(예: `2026-12-28#1`)인 줄을 `queued` 로 넣는다(`on conflict (run_key) do nothing`). 넣지 못했으면 `'dup'`.
8. `net.http_post(url := …, body := …, headers := …, timeout_milliseconds := 10000)` 로 주소를 부른다. 머리말은 `Content-Type: application/json` 과 `Authorization: Bearer <열쇠>`, 본문은 `{ "run_key": … }` 다. 부르다가 오류가 나면 그대로 내서 7번에서 넣은 줄도 함께 되돌린다(다음 10분에 다시 한다). `'sent'`.

**`POST /api/writer/run`** 은 관리자 로그인 없이 비밀 키 연결을 쓰는 세 길 가운데 하나다(7장). 순서:

1. `Authorization` 머리말의 열쇠를 `process.env.WRITER_CRON_SECRET` 과 비교한다. 길이가 같은지 먼저 보고 `crypto.timingSafeEqual` 로 비교한다. 환경 변수가 없거나 열쇠가 다르면 `401` 로만 답한다. 다른 정보는 주지 않는다.
2. 본문의 `run_key` 로 `writer_runs` 의 줄을 `queued` 에서 `running` 으로 바꾼다(조건이 붙은 고치기 한 번). 바뀐 줄이 없으면 이미 처리했거나 모르는 요청이다. 아무것도 쓰지 않고 `200` 으로 답한다. 그래서 `pg_net` 이 같은 요청을 다시 보내도 글은 한 번만 쓴다.
3. 설정을 다시 읽어 `schedule_mode` 가 `server` 가 아니면 그 줄을 `skipped` 로 바꾸고 `200` 으로 답하고 끝낸다.
4. `202` 로 먼저 답하고, 글쓰기는 응답 뒤에 이어서 한다(`next/server` 의 `after`. 설치된 판의 문서를 확인한다). 이 주소의 실행 시간 한도(`maxDuration`)는 300초로 적는다.
5. 글쓰기: 주제 잡기(`claimed_by = 'server'`), 요청문 만들기, 클로드 API 부르기, 자동 검사(글쓰기 버튼과 같은 함수), 걸린 것이 있으면 한 번 더 불러 고치기, 자동 검사 다시 하기, 저장, 주제에 쓴 표시, `writer_runs` 줄을 `done` 으로 바꾸기(모델, 답의 `usage.input_tokens` 와 `usage.output_tokens`(두 번 불렀으면 더한 값), 글 번호, 공개했는지) 순서다. 쓸 주제가 없거나 중간에 실패하면 줄을 `failed` 로 바꾸고 `detail` 에 까닭을 쉬운 말 한 줄로 적고, 잡은 주제를 푼다. 키, 오류 원문, 고객 정보는 적지 않는다. 주소 이름(`slug`)과 분류(`category`)는 글쓰기 버튼과 같은 방법으로 정한다(글쓰기 설정 스킬의 [7/10]).
6. 저장할 때 `source` 는 `schedule` 이다. 고치기까지 마친 뒤 자동 검사에서 걸린 것이 없고, 모델이 확인하지 못했다고 남긴 내용도 없고, `server_auto_publish` 가 참일 때만 `status = 'published'` 로 넣는다. `published_at` 은 오늘(한국 시각)의 `schedule.time` 이고, 그 시각이 이미 지났거나 `time` 이 없으면 지금이다(그림을 저절로 만드는 홈페이지면 5분 뒤. 그림이 먼저 붙게 한다). 그 밖에는 숨긴 글(`draft`)로 둔다. 자동 공개로 넣는 글의 `checks` 는 비워 둔다(공개 전 확인 B6 은 사람이 관리 화면에서 공개할 때의 규칙이다. 노트북의 자동 공개도 같다).
7. 서버에서는 법제처 MCP 를 쓸 수 없다. 본문에 법령을 끌어 쓴 흔적(`제` 뒤에 숫자와 `조` 가 오는 꼴(예: 제60조), `시행령`, `시행규칙`, `판례`, `대법원`, `헌법재판소`)이 있으면 자동 검사 결과에 "법령 원문을 사람이 확인해야 해요"를 더한다. 걸린 것이 있으므로 공개하지 않는다. `unfixed_mode` 가 `drop` 이면 고치기에서 확인할 수 없는 법령 내용을 빼게 한다. 빼고 나서 흔적이 없고 글이 답이 되면 공개할 수 있다. `review` 면 숨긴 글로 둔다.
8. 저장한 뒤 `writer_settings.auto_image_from` 이 채워져 있으면 자기 홈페이지의 `POST /api/writer/image` 를 전용 열쇠로 부른다(10장). 숨긴 글로 남는 글도 부른다. 함수로 바로 부르지 않는 것은 실행 시간을 따로 받으려는 것이다. 답을 기다리다 시간이 끝나도 그림 만들기는 이어진다. 실패해도 글은 그대로 둔다.
9. 카톡 알림이 연결돼 있으면 한 줄을 보내고 `notify_log` 에 남긴다(`kind` 는 `writer`). 보낼 말은 `writer_runs` 줄이 어떻게 끝났는지로 정한다. `done` 이고 숨긴 글로 남겼으면 "예약 글쓰기: 확인할 글이 있어요", `failed` 면 "예약 글쓰기: 이번 글을 쓰지 못했어요"다. 공개까지 했거나 `skipped` 면 보내지 않는다. 글 제목과 내용, 고객 정보는 넣지 않는다.

**관리 화면(`/admin/writer` 의 예약 칸)**

- 칸 이름은 `글쓰기 방식` 이다. 그 아래에 "요일, 시각, 편수, 주제대로 글을 누가 쓸지 골라요."를 적는다. 지금 방식을 보여 주고 아래 셋 가운데 하나를 고르게 한다. 이름과 설명을 이대로 적는다. 요일, 시각, 편수, 주제는 세 방식이 함께 쓰므로 방식을 바꿔도 다시 넣지 않는다.
  - `노트북 자동 글쓰기`(추천, `laptop`): 내 노트북의 클로드가 써요. 클로드 구독에 포함돼요. 노트북이 켜져 있어야 해요. 클로드 앱은 닫아도 돼요.
  - `홈페이지 자동 글쓰기`(`server`): 홈페이지 서버가 써요. 한 편마다 클로드 API 요금이 들어요. 노트북은 꺼져 있어도 돼요.
  - `직접 시키기`(`off`): 예약 없이, 필요할 때 채팅이나 `글쓰기` 버튼으로 써요.
- `홈페이지 자동 글쓰기` 는 서버에 `ANTHROPIC_API_KEY` 가 없거나 `server_ready` 가 거짓이면 고를 수 없게 하고 까닭을 적는다("클로드 API 키가 없어요", "노트북에서 글쓰기 설정 스킬을 다시 실행해 홈페이지 자동 글쓰기 예약을 걸어 주세요").
- 켜기 전에 확인 창을 띄운다. "한 편 쓸 때마다 클로드 API 요금이 들어요. 점검에 걸린 글은 한 번 더 고치느라 요금이 더 들어요. 점검을 통과한 글은 읽지 않아도 홈페이지에 공개돼요." 광고 규정이 있는 업종(`site_info.industry` 가 `pro`)이면 "광고 규정이 있는 업종은 공개 전에 직접 읽기를 권해요. 자동 공개를 꺼 두면 초안으로만 저장돼요."를 더한다. 확인하면 `schedule_mode = 'server'` 와 `server_cost_ack_at = now()` 를 적는다.
- 보여 주는 것: 이번 달 쓴 편수와 한 달 상한, 이번 달 쓴 토큰과 그것으로 셈한 요금(대략), 최근 실행 다섯 건(시각, 결과, 글 링크). 토큰 단가는 만들 때 클로드 API 공식 가격표에서 확인해 모델 이름 옆에 상수로 두고, 확인한 날짜를 화면에 적는다. 단가를 확인하지 못했으면 요금은 보이지 않고 토큰만 보인다. 요금을 지어내지 않는다.
- 한 달 상한 칸과 홈페이지 자동 글쓰기의 자동 공개 스위치를 둔다.
- `고치지 못한 내용이 있을 때` 칸을 자동 공개 스위치 옆에 둔다. 아래에 "점검에 걸리면 AI 가 먼저 고쳐요. 정확하게 고칠 수 없는 내용이 남으면 어떻게 할지 골라요."를 적고 둘 가운데 하나를 고르게 한다(`unfixed_mode`). 이름과 설명을 이대로 적는다.
  - `내가 확인하기`(`review`): 그 내용을 남겨 두고 초안으로 저장해요. 읽고 직접 공개해요.
  - `빼고 올리기`(`drop`): 그 내용을 빼고 올려요. 글이 짧아질 수 있어요.
  - `빼고 올리기` 를 골랐는데 지금 방식의 자동 공개가 꺼져 있으면 "자동 공개가 꺼져 있어 초안으로 저장돼요."와 `자동 공개 켜기` 단추를 보인다. 단추를 누르면 자동 공개 스위치를 켤 때와 똑같이 한다(노트북 쪽은 `auto_publish_set_at` 도 적는다).
  - 광고 규정이 있는 업종이면 "광고 규정이 있는 업종은 `내가 확인하기` 를 권해요."를 보인다.
- 글 쓰는 시각(`write_time`)은 22:30 까지만 받는다(예약은 그날 안에서만 돌고, 글 한 편을 쓰는 데 시간이 걸린다). 공개 시각(`time`)은 글 쓰는 시각보다 두 시간 넘게 뒤로 두기를 권하는 한 줄을 적는다.
- 안내 두 줄을 적는다. "네이버 올리기는 노트북이 켜져 있을 때 올라가요." "홈페이지 서버는 법령 원문을 확인하지 못해요. 법령을 다루는 글은 초안으로 남거나, `빼고 올리기` 를 골랐으면 그 내용을 빼요."
- 노트북 자동 글쓰기를 골랐을 때는 두 줄을 보인다. "노트북 자동 글쓰기는 노트북에 글쓰기 일꾼이 켜져 있어야 돌아요. 없으면 클로드에게 '글쓰기 일꾼 켜 줘'라고 하면 켜요." "일꾼은 10분마다 확인해요. 클로드 앱은 닫아도 되지만 노트북은 켜져 있어야 해요."
- 노트북 자동 글쓰기의 상태를 보인다: 마지막으로 확인한 시각(`laptop_checked_at`, 한국 시각)과 결과(`laptop_note`).
  - `laptop_checked_at` 이 비었으면 "노트북이 아직 확인한 적이 없어요."를 보인다.
  - 오늘이 글 쓰는 요일이고 `write_time` 에서 두 시간이 지났는데 그 뒤로 확인한 기록이 없으면 "노트북을 켜 주세요. 켜면 오늘 안에 이어서 써요. 켜져 있는데도 그대로면 채팅에 '글쓰기 일꾼 상태 보여 줘'라고 보내 주세요."를 눈에 띄게 보인다.

## 10. 그림 만들기

표지와 네이버 썸네일은 홈페이지 서버의 함수 하나(`makePostImage(글 번호, mode)`)가 만든다. 글을 어디서 썼든 이 함수를 쓴다. 그림 만들기 스킬이 만든다.

| 부르는 곳 | 길 | `mode` |
|---|---|---|
| 관리 화면의 `그림 만들기` 버튼 | 서버 동작(관리자 확인) | `redraw` 그림을 새로 그린다 |
| 관리 화면의 `글자만 다시 얹기` 버튼 | 서버 동작(관리자 확인) | `text` |
| 채팅으로 쓴 글, 노트북 자동 글쓰기 | `bh.mjs writer-save` 가 글을 저장한 뒤 `POST /api/writer/image` | `fill` 빈 칸만 채운다 |
| 숨긴 글을 고쳐 다시 저장할 때 | `bh.mjs writer-save --post` | `text` |
| 글쓰기 일꾼이 10분마다 찾은 빠진 글 | `bh.mjs writer-image --missing` | `fill` |
| 홈페이지 자동 글쓰기 | 서버가 자기 `POST /api/writer/image` 를 부른다 | `fill` |
| 관리 화면의 `글쓰기` 버튼 | 초안을 저장한 뒤 화면이 그림 만들기를 이어서 부른다(서버 동작, 관리자 확인) | `fill` |

저절로 만드는 것은 `auto_image_from` 이 채워져 있을 때만 한다. 그 시각 뒤에 AI 가 쓴 글(`source` 가 `manual` 이 아닌 글)만 만든다. 예전 글과 직접 쓴 글은 버튼으로 만든다.

### 더하는 칸

| 자리 | 칸 | 종류와 뜻 |
|---|---|---|
| `posts` | `image_brief` | `jsonb`. `{ "keyword": 키워드, "hook": 한 줄 훅, "tag": 시리즈 태그, "scene": 그릴 장면 }`. 넷 모두 없을 수 있다. `tag` 는 분류에 정한 태그가 없을 때만 쓴다. 글을 쓸 때 함께 정하고 관리 화면에서 고친다 |
| | `image_note` | `text`. 색 바탕으로 대신한 까닭처럼 알릴 말 한 줄. 잘 만들었으면 비운다 |
| | `image_claimed_at` | `timestamptz`. 그림을 만드는 중이라는 표시 |
| `writer_settings` | `auto_image_from` | `timestamptz default now()`. 글을 쓰면 그림도 저절로 만든다. 비면 만들지 않는다. 칸을 더할 때 있던 줄에도 그 시각이 들어가므로 예전 글은 대상이 아니다 |

- 관리 화면의 `글을 쓰면 그림도 만들기` 스위치가 이 칸을 바꾼다. 켜면 `now()`, 끄면 비운다. 이미 켜져 있을 때 다른 설정을 저장하면서 시각을 바꾸지 않는다.
- `media` 보관함: 글자 없는 원본 `bases/<글 번호>.png`, 표지 `covers/<글 번호>-<시각>.png`, 썸네일 `thumbs/<글 번호>-<시각>.png`. 색 바탕으로 만든 것은 이름에 `plain` 을 넣는다(`thumbs/<글 번호>-plain-<시각>.png`). 표지와 썸네일은 만들 때마다 이름을 달리한다(같은 이름이면 옛 그림이 한동안 보인다). 새 주소를 글에 적은 뒤 이 스킬이 만든 앞의 파일만 지운다. 사람이 올린 파일은 지우지 않는다.

### `POST /api/writer/image`

본문은 `{ "post_id": …, "mode": "fill" 또는 "text" }` 다. `redraw` 는 받지 않는다(새로 그리기는 관리자 버튼으로만 한다). `maxDuration` 은 300초로 적는다.

1. `Authorization: Bearer <열쇠>` 를 `process.env.WRITER_IMAGE_SECRET` 과 비교한다. 9장의 `/api/writer/run` 과 같은 방법이다. 환경 변수가 없거나 다르면 `401` 로만 답한다. 이 열쇠는 이 일에만 쓴다. `bh.mjs image-key` 가 만들어 `.env.local` 에 두고 `bh.mjs vercel` 이 버셀에 넣는다.
2. `makePostImage` 를 부르고 끝날 때까지 기다려 `200` 과 `{ "result": …, "note": … }` 로 답한다. `note` 는 사람이 읽을 쉬운 말 한 줄이고 없을 수 있다. 키, 오류 원문, 글 내용은 넣지 않는다.

| `result` | 뜻 |
|---|---|
| `made` | 표지와 썸네일을 만들었다 |
| `plain` | 색 바탕에 제목을 얹은 그림으로 대신했다. `note` 에 까닭 |
| `text` | 썸네일의 글자만 새로 얹었다 |
| `exists` | 이미 있어서 그대로 두었다 |
| `busy` | 다른 곳에서 만드는 중이다 |
| `gone` | 글이 없다 |
| `failed` | 만들지 못했다 |

### `makePostImage` 의 순서

1. 글을 읽는다. 없으면 `gone`. `fill` 인데 `cover_url` 과 `naver_thumbnail_url` 이 모두 있으면 `exists`.
2. 자리를 잡는다. `image_claimed_at` 이 비었거나 10분보다 오래된 줄만 `now()` 로 바꾼다(조건이 붙은 고치기 한 번). 바뀐 줄이 없으면 `busy`. **바뀐 줄로 돌려받은 값으로 1번의 `exists` 를 다시 본다**(읽고 잡는 사이에 다른 곳이 그림을 붙였을 수 있다). 끝나면 성공하든 실패하든 비운다. 채팅, 일꾼, 버튼이 같은 글을 함께 그리지 않게 한다.
3. `text` 면 `bases/<글 번호>.png` 를 내려받아 썸네일의 글자만 새로 얹는다. OpenAI 를 부르지 않는다. 원본이 없고 두 칸이 모두 비었으면 `fill` 처럼 한다. 원본이 없는데 그림이 있으면 `exists` 로 답하고 `note` 에 "글자만 바꿀 원본이 없어요. 바꾸려면 그림 만들기를 눌러 주세요."를 적는다. 색 바탕 그림이었으면(이름에 `plain`) 색 바탕으로 썸네일과 표지를 다시 만든다. 글자가 길어져 아래 "썸네일 검사"에 걸리면(줄여 놓기까지 해 본 뒤) 다시 그리지 않고 `색 띠에 제목` 모양으로 만든다. 썸네일이 이 기능이 만든 파일(`thumbs/<글 번호>-`)이 아니면 사람이 올린 것이니 바꾸지 않고 `exists` 로 답한다.
4. `fill` 인데 사람이 올린 표지가 있으면 그 표지를 원본으로 저장하고 썸네일만 만든다. 새로 그리지 않는다. 검사에 걸리면 `색 띠에 제목` 모양으로 만든다. 사람이 올린 그림을 덮어쓰지 않는다. `redraw` 도 사람이 올린 그림이 있으면 화면에서 먼저 묻는다.
5. `fill` 인데 원본(`bases/<글 번호>.png`)이 이미 있으면 그것을 쓰고 그리지 않는다. 이 원본이 검사에 걸리면(줄여 놓기까지 해 본 뒤) 다시 그리지 않고 `색 띠에 제목` 모양으로 만든다. 원본이 없을 때 오늘(한국 시각) `usage_log` 의 `image` 횟수가 `image_daily_limit` 이상이거나 OpenAI 키가 없으면 그리지 않고 색 바탕으로 간다.
6. 그린다. OpenAI 가 그림을 돌려주면 곧바로 `usage_log` 에 `image` 한 줄을 남긴다(뒤에서 실패해도 센다). 다시 그린 것도 한 줄로 센다. 저절로 만들 때의 `user_id` 는 비운다. 받은 그림은 다음 일을 하기 전에 원본으로 먼저 올린다. 뒤에서 실패해도 다시 부를 때 새로 그리지 않게 한다. `redraw` 만은 새 주소를 글에 적은 뒤에 원본을 바꾼다(적지 못했을 때 옛 그림과 원본이 어긋나지 않게).
7. 아래 "썸네일 검사"를 한다. 걸리면 먼저 그림을 줄여 놓아 본다(요금 없음). 그래도 걸리면 한도 안에서 **한 번만** 다시 그린다. 다시 그린 것도 걸리면 썸네일을 `색 띠에 제목` 모양으로 만든다(이 모양은 글자 뒤가 늘 단색이라 읽힌다).
8. 원본, 표지, 썸네일을 올리고 `cover_url`, `naver_thumbnail_url`, `cover_alt`, `image_note` 를 한 번에 적는다. 그림을 만드는 동안 사람이 그림을 올렸을 수 있으므로 `fill` 은 적기 직전에 다시 읽어 비어 있는 칸만 채운다. 글에 적지 못하면 방금 올린 표지와 썸네일을 지운다(원본은 둔다). 이미 공개한 글이면 그 글과 목록 페이지를 새로 그리게 한다(`revalidatePath`).
9. 그리지 못하면 색 바탕 그림으로 대신하고, 앞의 원본이 있으면 지운다. 다만 `redraw` 가 실패했는데 그림이 이미 있으면 **그대로 두고** `failed` 로 답한다. 있던 그림을 색 바탕으로 덮지 않는다. 색 바탕도 안 되면 `failed`. 글의 공개 상태는 어느 경우에도 바꾸지 않는다.

### 썸네일 글자

모양은 셋 가운데 하나다. 고른 모양, 치수, 아래의 색과 태그 표는 코드 한곳에 상수로 둔다.

| 모양 | 설명 |
|---|---|
| `정해 둔 자리`(기본) | 배경은 단색. 위쪽 띠, 큰 키워드, 한 줄 훅, 왼쪽 아래의 로고와 상호가 글마다 같은 자리에 들어가고 오른쪽 아래에 물건이 놓인다 |
| `그림 위에 제목` | 그림을 어둡게 하고 키워드와 훅을 가운데에 크게. 키워드 100~150, 훅 50 |
| `색 띠에 제목` | 위쪽 680은 그림, 아래쪽 400은 브랜드 색 띠. 띠에 키워드와 훅을 왼쪽 맞춤으로. 키워드 84~120, 훅 56 한 줄, 사이 20. 키워드가 두 줄이면 훅을 뺀다. 그림은 위쪽 칸에 맞춰 아래쪽을 남겨 자른다(주제가 아래에 있어 띠에 가려지지 않게) |

`정해 둔 자리` 의 치수(1080×1080, 왼쪽과 오른쪽 여백 64, 글자 너비는 952까지):

| 글자 | 자리(위에서) | 크기와 굵기 | 줄 |
|---|---|---|---|
| 위쪽 띠 왼쪽: 브랜드 이름 | 글자 아래 끝이 92 | 50, 굵게(700) | 1 |
| 위쪽 띠 오른쪽: 영어 시리즈 태그 | 글자 아래 끝이 92 | 40, 굵게(700) | 1 |
| 위쪽 띠의 선 | 112. 왼쪽 여백에서 오른쪽 여백까지 | 두께 2, 진하기 60% | |
| 키워드 | 168부터 | 120~170, 아주 굵게(800). 숫자나 영문 코드(예: V60), 3자 이하는 190까지 | 2줄까지 |
| 훅 | 키워드 아래 28 | 56~64, 굵게(700) | 2줄까지 |
| 왼쪽 아래: 로고와 상호 | 로고 아래 끝이 1020. 상호는 로고 오른쪽 16에 높이 가운데로 맞춤 | 로고 높이 56, 상호 48 굵게(700) | 1 |

- 줄 높이는 키워드 1.12, 훅 1.3이다. 글자 사이는 키워드 -0.03em, 훅 -0.02em 으로 조금 좁힌다.
- **키워드의 줄과 크기.** 한 줄로 쓸 때와 빈칸에서 나눠 두 줄로 쓸 때를 모두 셈해 글자가 더 크게 들어가는 쪽을 쓴다. 크기가 같으면 한 줄로 한다.
- **훅의 줄과 크기.** 키워드가 한 줄이면 훅은 너비 952까지 한 줄로 쓴다. 키워드가 두 줄이면 훅 한 줄은 560까지다. 넘으면 빈칸에서 나눠 두 줄로 쓰고, 두 줄일 때 한 줄의 너비는 640까지다. 오른쪽에 물건이 올라올 자리를 남기려는 것이다.
- 두 줄로 나눌 때는 두 줄의 길이가 비슷한 곳에서 나눈다. 첫 줄이 한 글자 낱말("몇", "못", "안", "더")로 끝나지 않게 한다.
- **긴 글자.** 키워드가 없거나 120에도 들어가지 않으면 제목을 22자쯤에서 줄여 키워드 자리에 84~120으로 두 줄까지 쓰고 훅은 뺀다. 훅이 56에도 들어가지 않으면 뺀다. 더 작게 줄여 억지로 넣지 않는다.
- **브랜드 이름과 상호.** 둘 다 사이트 정보에서 가져온다. 빈칸을 빼고 견줘 같으면 위쪽 왼쪽에는 분류를 적는다. 한 장에 같은 이름을 두 번 쓰지 않는다. 분류도 없으면 위쪽 왼쪽을 비운다.
- **긴 이름.** 브랜드 이름은 태그와의 사이가 40 이상 남을 때까지 50에서 32까지 줄인다. 그래도 닿으면 태그를 뺀다. 상호는 로고까지 합친 너비가 520을 넘지 않게 48에서 30까지 줄인다. 그래도 넘으면 상호를 빈칸에서 줄이지 말고 짧은 이름을 사용자에게 묻는다.
- **로고.** 홈페이지에 있는 로고 파일을 쓴다. 배경과 대비가 3보다 낮거나 파일에 네모난 바탕이 있으면 넣지 않는다. 없으면 상호만 왼쪽 여백에 붙여 적는다. 로고를 그려 내지 않는다.
- 글자 외곽선, 글자 그림자, 그라데이션, 테두리, 알약 모양 칸을 넣지 않는다. 글자는 단색 배경 위에 바로 얹는다.
- 색 바탕 썸네일(그림이 없을 때)은 `정해 둔 자리` 에서 물건만 뺀 것이다. 색 바탕 표지에는 글 제목과 브랜드 이름을 적는다.
- `next/og` 에서 가운데로 맞출 때는 `textAlign` 만 쓰지 말고 감싸는 칸에 `alignItems: 'center'` 와 글자 칸에 `maxWidth` 를 쓴다. `textAlign` 만 쓰면 한 줄짜리 글자가 왼쪽에 붙는다. 셈한 대로 줄을 나눠 줄마다 한 칸씩 놓고 `whiteSpace: 'nowrap'` 을 준다. 칸 안에서 저절로 줄이 바뀌면 셈과 어긋난다.

글자 폭은 크기에 한글 0.92, 빈칸 0.28, 영문 대문자 0.75, 영문 소문자 0.58, 숫자 0.65, 그 밖의 글자 0.6을 곱해 어림한다. Pretendard 로 잰 값에 조금 여유를 둔 것이다. 넣은 글꼴에서 폭을 잴 수 있으면 잰 값을 쓴다. **글꼴이 다르면 "프리랜서 부가세 신고 기간"을 그려 오른쪽 여백 64가 남는지 본다.** 넘치면 한글 값을 1.0으로 올린다(맑은 고딕처럼 폭이 넓은 글꼴은 0.92로 셈하면 넘친다).

### 색과 태그

분류마다 배경색과 영어 태그를 하나씩 정해 표로 둔다. 같은 분류의 글은 늘 같은 색과 태그로 나온다.

| 배경 | 글자 | 훅 |
|---|---|---|
| 머스터드 `#DCA428` | `#141414` | `#7A3600` |
| 연두 `#DCED84` | `#141414` | `#141414` |
| 보라 `#B08CF6` | `#141414` | `#141414` |
| 하늘 `#ABE3F8` | `#141414` | `#0F3446` |

- 분류를 관리 화면의 순서대로 네 색에 돌아가며 짝짓는다. 다섯째 분류부터는 처음 색으로 돌아간다. 표에 없는 새 분류도 같은 순서로 색을 얻는다.
- 사용자가 브랜드 색을 원하면 배경을 그 색 하나로 하거나 네 색 가운데 하나를 그 색으로 바꾼다. 글자는 `#141414` 와 흰색 가운데 더 잘 읽히는 쪽, 훅은 글자와 같은 색이다.
- 태그는 영어 대문자 두 낱말쯤, 18자까지, 끝에 마침표다. 분류의 뜻이 드러나게 짓는다. 예: `WORK GUIDE.`, `HAIR NOTE.`, `TAX CALENDAR.`
- 태그는 분류에 정한 것이 먼저다. 분류에 태그가 없을 때만 `image_brief.tag` 를 쓰고, 그것도 없으면 분류 이름을 적는다. 위쪽 왼쪽에 이미 분류를 적었으면 오른쪽은 비운다. 18자를 넘는 태그는 쓰지 않는다.

### 그림풍

고른 그림풍의 문장을 요청문 맨 앞에 넣는다. 기본은 `입체 오브제` 다.

| 그림풍 | `imageStyle` | 요청문에 넣을 문장 |
|---|---|---|
| `입체 오브제`(기본) | `object` | 입체 오브제. 진짜 물건을 스튜디오에서 찍은 것 같은 3D 렌더. 나무, 금속, 유리, 천, 종이의 재질이 사실적으로 보인다. 고급 잡지 표지 같은 부드러운 조명과 물건 바로 아래의 옅은 그림자 |
| 사진 콜라주 | `collage` | 고품질 사진 콜라주. 실제 물건과 작은 미니어처 모형을 한 장면에 놓고 가까이서 찍은 사진. 크기 차이가 또렷하고 재질이 사실적이다. 부드러운 스튜디오 조명 |
| 클레이 | `clay` | 3D 클레이. 매끈한 점토로 빚은 듯 둥글고 단순한 모양. 무광 질감, 부드러운 조명과 옅은 그림자 |
| 카툰 | `cartoon` | 카툰풍 일러스트. 굵기가 고른 짙은 외곽선과 평평한 색. 색은 네 가지까지. 물건은 단순하지만 어린이 그림처럼 보이지 않게 세련된 잡지 삽화 느낌 |
| 종이 | `paper` | 종이 공예. 도톰한 색종이를 오리고 겹쳐 만든 입체 모형. 종이의 결과 잘린 단면이 보이고, 층마다 옅은 그림자가 진다 |

### 그림 요청문

크기는 가로와 세로가 3:2 인 것(예: 1536×1024)을 쓴다. 순서대로 적는다.

1. 그림풍의 문장.
2. 장면: `image_brief.scene`. 없으면 제목과 요약에서 물건 한두 가지로 된 한 문장을 만든다.
3. 구도. `정해 둔 자리` 면 이렇게 적는다. "가로로 긴 화면. 물건은 화면의 오른쪽 아래에 크게 모아 놓는다(가로는 오른쪽 40% 안, 세로는 위에서 <비울 높이>% 지점보다 아래). 물건 전체의 높이는 화면 높이의 <물건 높이>%를 넘지 않는다. 화면의 왼쪽 60%와 위쪽 <비울 높이>%는 아무것도 없이 비운다. 물건이 화면 밖으로 잘리지 않는다." 다른 모양이면 "가운데에 주제를 두고 가장자리는 비운다"를 넣는다.
4. 배경: "<배경색> 한 가지 색. 바닥과 벽의 경계 없이 같은 색으로 이어진다. 무늬, 선, 테두리, 소품을 넣지 않는다." 물건 아래의 부드러운 그림자는 괜찮다.
5. 물건: "물건마다 실제 모양 그대로 그린다. 서로 다른 물건이 섞이거나, 이어 붙거나, 다른 물건으로 바뀌지 않는다."
6. 늘 넣는 말: "글자, 숫자, 로고, 상표, 실제 사람 얼굴 없음. 간판, 문서, 화면이 나와도 글자를 쓰지 않는다."

- <비울 높이>는 글자가 끝나는 높이로 셈한다. 키워드가 한 줄이면 훅이 끝나는 높이, 두 줄이면 키워드가 끝나는 높이를 1080으로 나눈 백분율에 3을 더한다. 42보다 작으면 42, 58보다 크면 58로 한다. 두 줄일 때 훅은 왼쪽에 있어 물건이 그 옆까지 올라와도 된다.
- <물건 높이>는 `94 - 비울 높이` 와 45 가운데 작은 값이다.
- 다시 그릴 때는 걸린 까닭을 한 문장 더한다(예: "앞의 그림은 물건이 왼쪽 가운데까지 들어왔다. 물건을 더 작게, 더 오른쪽 아래에 놓아라").

자르기: `정해 둔 자리` 의 썸네일은 **오른쪽을 남겨** 정사각으로, 표지(1200×630, 글자 없음)는 **아래쪽을 남겨** 자른다. 다른 모양이면 둘 다 가운데를 남긴다.

### 썸네일 검사

글자를 얹기 전에 서버가 그림의 점을 읽어 셈한다(`sharp`). AI 를 부르지 않는다. `정해 둔 자리` 일 때만 한다. 값은 코드 한곳에 상수로 둔다.

위쪽 절반을 통째로 보지 않고 **글자가 놓인 칸마다** 본다. 브랜드 이름, 태그, 키워드의 줄마다, 훅의 줄마다, 로고, 상호가 저마다 한 칸이다. 칸은 셈한 글자 폭과 줄 높이에 사방 8을 더한 네모다. 하나라도 걸리면 걸린 것이다.

| 보는 것 | 셈하는 법 | 걸리는 기준 |
|---|---|---|
| 그림이 글자를 덮었는가 | 칸 안에서 배경색과 멀리 떨어진 점(RGB 거리 60 초과)의 비율. 배경색은 정사각 그림의 왼쪽 위 400×400 의 가운뎃값 색 | 2% 초과 |
| 글자가 읽히는가 | 글자색과 배경색의 명도 대비(WCAG 셈법) | 4.5 미만. 훅은 큰 글자라 3 미만 |

걸렸을 때는 이 순서로 한다.

1. **줄여 놓기(요금 없음).** 배경이 한 가지 색이라 그림을 작게 놓아도 이어진다. 그림을 높이 1080의 90%, 80%, 70%로 줄여 오른쪽 아래에 맞춰 놓고, 남는 위쪽은 줄인 그림의 맨 윗줄 색을 위로 늘려 채운 뒤 흐리게 해 이음매를 없앤다. 크기마다 검사를 다시 하고 처음 통과한 것을 쓴다. 이 기능이 그린 원본에만 한다. 사람이 올린 그림에는 하지 않는다. 원본 파일과 표지는 바꾸지 않는다.
2. 70%에서도 걸리면 새로 그릴 수 있는 때(위 순서의 7번)에 한 번만 다시 그린다.
3. 또 걸리면 `색 띠에 제목`.

`그림 위에 제목` 은 검사 대신 대비가 4.5를 넘을 때까지 어두운 막을 짙게 한다. `색 띠에 제목` 과 색 바탕은 바탕색에 맞춰 글자색만 고른다.

### 앞 판에서 만든 그림

0.5 판까지는 주제를 가운데에 두고 그렸고 그림풍의 이름도 달랐다. `state` 의 `imageStyle` 이 위 다섯 값이 아니면 앞 판이다. 그림풍과 썸네일 모양을 다시 정하고 코드를 새 틀로 바꾼다. 이미 글에 붙은 그림은 저절로 바꾸지 않는다. 사용자가 `그림 만들기` 를 누르면 새 그림풍으로 바뀐다(한 장 요금). `글자만 다시 얹기` 는 옛 원본에 새 틀의 글자를 얹고, 글자가 덮이면 `색 띠에 제목` 으로 만든다.

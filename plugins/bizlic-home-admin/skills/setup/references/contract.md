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
| `.env` | 계정 키(`GITHUB_TOKEN`, `VERCEL_TOKEN`, `SUPABASE_ACCESS_TOKEN`), 요금이 드는 키(`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`), 카카오 값(`KAKAO_…`) | 올리지 않음 |
| `.env.local` | 프로젝트 값(`NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SITE_URL`), 임시 값(`ADMIN_TEMP_PASSWORD`) | 올리지 않음 |
| 버셀 환경 변수 | `.env.local` 의 프로젝트 값과 `.env` 의 `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`. `bh.mjs vercel` 이 넣는다. 계정 키 세 개와 임시 값은 넣지 않는다 | |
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
| `keywords`, `faqs` | 핵심 검색어(글자 묶음), 자주 받는 질문(JSON) |
| `meta_title`, `meta_description` | 검색용 제목과 설명 |
| `status` | `draft`(숨김) 또는 `published`(공개) |
| `published_at` | 공개 시각. 앞날이면 예약 공개 |
| `checks` | 공개 전 확인 표시(JSON) |
| `review_notes` | 확인할 것(출처, 자신 없는 문장, 자동 검사 결과) |
| `source` | `manual`, `claude-code`, `button` 가운데 하나 |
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

글쓰기 설정 스킬이 더하는 표: **`writer_settings`**(한 줄. `tone`, `guide`, `schedule`, `auto_publish`, `button_daily_limit`, `image_daily_limit`, `banned_words`, `updated_at`), **`writer_topics`**(`id`, `field`, `topic`, `priority`, `good_months`, `post_id`, `used_at`), **`usage_log`**(`id`, `kind` 는 `write` 또는 `image`, `user_id`, `created_at`).

글쓰기 설정의 칸 모양(`bh.mjs` 의 `writer-seed`, `writer-next`, `writer-save` 가 이 모양으로 읽고 쓴다):

| 칸 | 종류 | 모양 |
|---|---|---|
| `writer_settings.id` | 정수 | 늘 `1` |
| `tone` | `jsonb` | `{ "voice": 말투, "reader": 독자, "rules": [문장 규칙], "examples": [{ "before": …, "after": … }] }` |
| `guide` | `jsonb` | `{ "min_chars": 1500, "max_chars": 2000, "min_headings": 3, "max_headings": 5, "rules": [지침 문장] }` |
| `schedule` | `jsonb` | `{ "days": ["mon"], "write_time": "08:00", "time": "09:00", "count": 1 }`. `time` 은 공개 시각(한국 시각) |
| `banned_words` | `text[]` | 쓰지 않는 말 |
| `auto_publish` | `boolean` | 기본 `false` |
| `button_daily_limit`, `image_daily_limit` | 정수 | 기본 `5`, `10` |
| `writer_topics.good_months` | `integer[]` | 쓰기 좋은 달. 비면 언제나 |
| `writer_topics.post_id` | `posts.id` 와 같은 종류 | 쓴 글. 글을 지우면 비운다(`on delete set null`) |

카톡 알림이 더하는 표: **`kakao_tokens`**(한 줄, `id = 1`. `rest_api_key`, `client_secret`, `access_token`, `access_expires_at`, `refresh_token`, `refresh_expires_at`, `updated_at`. `client_secret` 은 비어도 된다. 카카오 값은 버셀 환경 변수에 두지 않고 이 잠긴 표에만 둔다), **`notify_log`**(`id`, `kind`, `ok`, `detail`, `created_at`. `detail` 에 고객 이름과 연락처를 적지 않는다).

사진 보관함(storage bucket): **`media`**. `insert into storage.buckets` 로 만들고 공개(`public = true`)로 둔다. 규칙은 `storage.objects` 에 건다. 읽기 규칙에는 `bucket_id = 'media'` 를 꼭 넣는다(빼면 다른 보관함까지 열린다). 올리기, 덮어쓰기, 지우기 규칙은 `to authenticated` 로 만들고 `bucket_id = 'media'` 와 관리자 조건을 함께 넣는다. `storage.objects` 에 권한(grant)을 따로 줄 필요는 없다.

### 함수

| 함수 | 하는 일 | 부를 수 있는 역할 |
|---|---|---|
| `is_admin()` | 지금 로그인한 계정이 `admins` 에 있으면 참(`boolean`). `security definer`, `stable` | `authenticated`, `service_role` |
| `submit_inquiry(p_name text, p_phone text, p_message text, p_topic text default null, p_preferred text default null, p_consent boolean default false)` | 상담 한 건을 넣고 번호(`bigint`)를 돌려준다. `security definer` | `anon`, `authenticated`, `service_role` |
| `purge_old_inquiries()` | 보관 기간이 지난 상담을 지우고 지운 줄 수(`integer`)를 돌려준다. `security definer` | `service_role` 만 |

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
| `/admin/writer` | 말투, 주제, 편성, 자동 공개, 글쓰기 버튼(글쓰기 설정 스킬이 더함) | B9~B13 |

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
| `kakao_tokens` | 없음 | 없음 | 없음(서버의 비밀 키만) |
| `media` 보관함 | 읽기 | 읽기 | 올리기, 지우기 |
| 새 가입 | 거절 | | |

`authenticated` 역할에 주는 규칙에는 빠짐없이 관리자 조건을 넣는다. 조건은 `(select public.is_admin())` 로 적는다(줄마다 다시 부르지 않는다). 예외는 위 표에서 "로그인하지 않음"과 같은 읽기뿐이다. 표마다 주는 권한의 정확한 낱말(SELECT, INSERT, UPDATE, DELETE)은 `access.json` 을 따른다. `inquiries` 의 고치기는 표 전체 `UPDATE` 로 주고, 화면에서 상태와 메모만 고치게 한다. 같은 내용이 기계가 읽는 모양으로 `access.json` 에 있고, 잠금 점검이 그 파일과 실제 DB 를 비교한다.

## 7. 서버에서 지킬 것

- 수파베이스 연결은 세 가지로 나눈다. 브라우저용(`src/lib/supabase/client.ts`, 공개 키), 서버용(`server.ts`, 공개 키와 쿠키), 비밀 키용(`admin.ts`, `SUPABASE_SECRET_KEY`). `admin.ts` 맨 위에 `import "server-only"` 를 둔다.
- `NEXT_PUBLIC_` 으로 시작하는 이름에는 수파베이스 주소, 공개 키, 사이트 주소만 넣는다. 비밀 키, 클로드 API 키, OpenAI 키, 카카오 값을 넣지 않는다.
- 비밀 키용 연결은 꼭 필요한 곳에서만 쓴다: 카카오 토큰 읽고 쓰기, 알림 기록 쓰기, 보관 기간 지난 상담 지우기, 글쓰기 버튼과 그림 버튼이 결과를 저장할 때. 쓰기 전에 관리자 확인을 먼저 한다(방문자의 상담 접수 뒤에 보내는 카톡 알림만 예외다).
- 상담 접수: 서버 동작이 공개 키 연결로 `submit_inquiry` 를 부른다. 성공하면 카톡 알림을 보낸다. 알림이 실패해도 상담 접수는 성공으로 답하고, 실패는 `notify_log` 에 남긴다.
- 요금이 드는 버튼(글쓰기, 그림 만들기)은 관리자만 누를 수 있고, `usage_log` 를 세어 하루 횟수를 넘으면 거절한다.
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

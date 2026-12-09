# 제작 도구별로 넣는 곳

메뉴 이름과 위치는 자주 바뀐다. 아래는 찾기 시작하는 곳이다. 화면에서 'SEO', '검색엔진', '사이트 인증', '헤더 코드', 'head', '맞춤 코드', 'Custom code' 같은 글자를 찾는다. 찾지 못하면 사용자에게 지금 보이는 메뉴를 물어보거나 그 빌더의 도움말 검색을 제안한다.

## 공통 원칙

- 소유확인 태그와 구조화 데이터는 **모든 페이지에 공통으로 들어가는 `<head>`** 에 넣는다. 빌더의 '헤더 코드', 'head 코드 삽입'이 이 자리다. 본문 HTML 블록에 넣으면 인식되지 않을 수 있다.
- 빌더에 '구글/네이버/빙 인증 코드' 칸이 따로 있으면 태그 전체가 아니라 content 값만 넣는다.
- 저장과 별도로 **게시(발행)** 버튼이 있는 빌더가 많다. 게시해야 홈페이지에 반영된다.
- robots.txt·sitemap.xml·llms.txt·IndexNow 키처럼 **사이트 최상위에 올리는 파일**은 대부분의 빌더에서 직접 올릴 수 없다. 빌더의 사이트맵 자동 생성과 robots.txt 설정을 쓰고, llms.txt·IndexNow는 건너뛴다.
- generate가 만든 robots.txt에는 기존 규칙이 반영되어 있다. 그래도 바꾸기 전에 지금 내용과 바뀌는 줄을 사용자에게 보여 준다.
- 빌더가 사이트맵을 이미 만들어 주면 생성한 sitemap.xml은 올리지 않고 빌더의 것을 제출한다 (`check-sitemap`이 찾아 준다).

## 직접 만든 사이트 (HTML, 호스팅)

- 태그: 모든 페이지의 `<head>`. 공통 헤더 파일이 있으면 거기에 한 번만.
- 파일: 호스팅의 파일 관리자나 FTP로 웹 루트(첫 화면 index 파일이 있는 곳)에 올린다.
- 소스가 이 컴퓨터에 있으면 Claude가 허락받고 수정한다. 배포 방법(FTP, git push, 호스팅 업로드 등)은 사용자에게 묻는다.

## Next.js

- App Router: `app/layout.(tsx|js)`의 metadata에 추가한다. 기존 metadata 내용은 그대로 둔다.
  ```ts
  export const metadata = {
    // ...기존 내용
    verification: {
      google: '구글코드',
      other: { 'naver-site-verification': '네이버코드', 'msvalidate.01': '빙코드' },
    },
  }
  ```
- 구조화 데이터: 공통 layout이나 첫 페이지에 `<script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(데이터) }} />`.
- robots·사이트맵: `app/robots.ts`·`app/sitemap.ts`가 있으면 그것을 고치고, 없으면 `public/robots.txt`·`public/sitemap.xml`. llms.txt·IndexNow 키도 `public/`.
- Pages Router: `pages/_document.(tsx|js)`의 `<Head>` 또는 공통 컴포넌트의 `next/head`.
- **사이트 기본 주소** (점검의 '사이트 기본 주소' ×): `metadataBase`, 사이트 설정 파일(예: `site.ts`, `config.ts`, `siteConfig`)의 url 값, `NEXT_PUBLIC_SITE_URL`·`SITE_URL` 같은 환경변수를 찾는다. robots.ts·sitemap.ts·구조화 데이터·llms.txt 라우트가 같은 값을 쓰는 경우가 많아 한 곳만 고치면 된다. 환경변수는 Vercel 등 호스팅의 프로젝트 설정에도 있을 수 있고, 바꾼 뒤 다시 배포해야 반영된다.
- **출시 전 검색 차단**: `metadata.robots`나 `robots.ts`가 '공개 전' 값(예: `launched: false`)에 묶여 있으면 일부러 막아 둔 것이다. 사용자 확인 없이 풀지 않는다. 소유확인 태그(`verification`)는 검색 차단과 상관없이 넣을 수 있다.
- Vercel의 미리보기(Preview) 배포 주소에는 `X-Robots-Tag: noindex` 헤더가 자동으로 붙는다. 실제 도메인이 Production 배포에 연결됐는지 확인한다.

## 그 밖의 프레임워크

- Nuxt: `nuxt.config`의 `app.head.meta` 또는 `useHead`. 파일은 `public/`(Nuxt 3), `static/`(Nuxt 2).
- Astro: 공통 레이아웃의 `<head>`. 파일은 `public/`.
- Gatsby: Head API나 SEO 컴포넌트. 파일은 `static/`.
- Hugo: `layouts/partials/head.html` 등. 파일은 `static/`.
- Jekyll: `_includes/head.html` 등. 파일은 저장소 최상위.
- GitHub Pages·Netlify·Vercel·Cloudflare Pages: 위처럼 소스를 고친 뒤 배포한다.

## 워드프레스

- 태그:
  - Yoast SEO: Yoast SEO > 설정 > 사이트 연결(Site connections)의 구글·빙 칸. 네이버 칸은 없으므로 네이버는 아래 헤더 코드 방법으로.
  - Rank Math: 일반 설정 > 웹마스터 도구의 구글·빙 칸. 네이버는 같은 화면의 사용자 정의 웹마스터 태그(Custom Webmaster Tags)에 태그 전체.
  - All in One SEO: 일반 설정 > 웹마스터 도구.
  - SEO 플러그인이 없으면 WPCode(Insert Headers and Footers) 같은 플러그인의 Header 칸에 태그 전체. 플러그인 설치는 사용자 허락 후.
- 사이트맵: Yoast·Rank Math는 `/sitemap_index.xml`, 플러그인이 없으면 워드프레스 기본 `/wp-sitemap.xml`.
- robots.txt: Yoast(도구 > 파일 편집기)나 Rank Math(일반 설정 > robots.txt 편집)에서 고친다.
- **설정 > 읽기 > '검색 엔진이 이 사이트를 색인하지 않도록 합니다'** 가 체크되어 있으면 해제해야 한다 (허락 후).
- llms.txt·IndexNow 키: 호스팅 파일 관리자로 최상위(wp-config.php가 있는 곳)에 올릴 수 있다.

## 윅스 (Wix)

- 대시보드의 마케팅·SEO 메뉴 > SEO 도구 > **사이트 인증**: 구글·빙 칸. 네이버가 목록에 없으면 기타(사용자 정의 메타 태그) 항목에 태그 전체.
- 구조화 데이터: SEO 설정의 구조화 데이터 마크업, 또는 설정 > 맞춤 코드(Custom Code)의 head (요금제·도메인 연결에 따라 제한될 수 있음).
- robots.txt: SEO 도구의 Robots.txt 편집기. 사이트맵은 자동 (`/sitemap.xml`).
- 최상위 파일 올리기는 안 된다 → llms.txt·IndexNow 건너뜀.
- 변경 후 '게시'.

## 아임웹

- 관리자 > 환경설정(사이트 설정) > **SEO** 메뉴: 사이트 제목·설명·대표 이미지, 헤더 코드 칸 등이 있다. 검색엔진 인증 코드 칸이 있으면 값만, 없으면 헤더 코드 칸에 태그 전체. 구조화 데이터도 헤더 코드에.
- robots.txt·사이트맵도 같은 SEO 메뉴에서 설정한다 (사이트맵 자동 생성).
- 최상위 파일 올리기는 안 된다.

## 카페24

- 관리자의 쇼핑몰(상점) 설정 > **검색엔진 최적화(SEO)** 메뉴: 메타태그, 검색로봇 접근 제어(robots.txt), 사이트맵·RSS 생성, head 태그 직접 편집(고급 설정) 등이 있다.
- 메뉴가 안 보이면 디자인 편집에서 공통 레이아웃의 `<head>`에 넣는다.

## 고도몰·메이크샵·식스샵

- 관리자에서 'SEO', '검색엔진 최적화', '외부 서비스 연동', '사이트 인증' 메뉴를 찾는다. 인증 코드 칸이 있으면 값만, 없으면 디자인(스킨) 편집의 공통 `<head>`에 태그 전체.
- 사이트맵·robots.txt는 그 SEO 메뉴의 생성·설정 기능을 쓴다.

## 티스토리

- 블로그 관리 > 꾸미기 > 스킨 편집 > **HTML 편집** > `<head>` 바로 아래에 태그 → 적용.
- 사이트맵 `https://<블로그>.tistory.com/sitemap.xml`, RSS `https://<블로그>.tistory.com/rss`는 기본으로 제공된다.

## 쇼피파이 (Shopify)

- 온라인 스토어 > 테마 > 코드 편집 > `layout/theme.liquid`의 `</head>` 바로 위.
- 사이트맵·robots.txt는 자동이다 (robots는 `robots.txt.liquid` 템플릿으로 수정). 최상위 파일 올리기는 안 된다.

## 스퀘어스페이스 (Squarespace)

- 설정의 개발자 도구 > **코드 삽입(Code Injection)** > 헤더. 요금제에 따라 제한될 수 있다.
- 사이트맵은 자동 (`/sitemap.xml`).

## 웹플로 (Webflow)

- Site settings > SEO: 구글 인증 칸, robots.txt, 사이트맵 자동 생성 켜기. 네이버·빙 태그와 구조화 데이터는 Custom code > Head code.
- 변경 후 Publish.

## 프레이머 (Framer)

- Site Settings > General > Custom Code의 `<head>` 시작 부분. 사이트맵은 자동. 변경 후 Publish.

## 제작 업체·개발자가 관리하는 사이트

사용자에게 소스도 관리자 화면 권한도 없으면 `handoff.md`를 따른다. 업체 없이 할 수 있는 등록(구글 도메인 속성·애널리틱스, 빙 가져오기)을 먼저 하고, 나머지는 업체에 보낼 요청서로 만든다.

## 어려운 경우

- **네이버 블로그·카페** (blog.naver.com 등): 태그를 넣을 수 없어 서치어드바이저·서치콘솔·빙 등록(소유확인)이 안 된다. 네이버 블로그는 네이버가 알아서 수집한다. 점검 결과만 안내한다.
- **노션** (notion.site): 태그를 넣을 수 없다. 우피(oopy) 같은 노션 홈페이지 서비스를 쓰면 그 서비스의 SEO 설정에서 인증 코드를 넣을 수 있는 경우가 있다.
- **구글 사이트도구** (sites.google.com): 태그를 넣을 수 없다. 구글은 사이트에 연결한 구글 애널리틱스로 소유확인되는 경우가 있고, 그러면 빙은 '구글 서치콘솔에서 가져오기'로 등록할 수 있다. 네이버 등록은 어렵다.

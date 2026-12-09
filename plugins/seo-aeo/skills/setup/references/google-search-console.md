# 구글 서치콘솔

주소: https://search.google.com/search-console

- 구글 계정 로그인이 필요하다. 로그인 화면(accounts.google.com)이 나오면 사용자에게 작업용 창에서 로그인을 맡긴다. 구글이 "이 브라우저 또는 앱은 안전하지 않을 수 있습니다"로 로그인을 막으면 우회하지 않고 SKILL.md의 "구글이 로그인을 막을 때"를 따른다.
- 이미 로그인되어 있으면 오른쪽 위 계정 버튼의 이름("Google 계정: ○○○")을 읽어 사용자에게 알리고, 이 계정에 등록할지 확인받는다.
- 기본은 **URL 접두어** 방식이다. 도메인 방식은 DNS 설정을 바꿔야 해서, 홈페이지를 직접 고칠 수 없고 사용자가 도메인 관리 화면에 들어갈 수 있을 때만 쓴다 (아래 A').
- **'속성 제거'는 누르지 않는다.** 소유권 확인 창 아래쪽에 '완료' 옆에 붙어 있다.
- 화면이 영어면: Add website(Add property), URL prefix, Continue, Other verification methods, HTML tag, Verify, Done, Remove property, Sitemaps, Add a new sitemap, Submit, URL inspection, Request indexing.
- 아래 `<site_url>`은 점검이 알려 준 최종 주소다 (예: `https://www.example.com/`).

## A. 사이트 추가하고 코드 받기

1. 작업용 브라우저에서 https://search.google.com/search-console/welcome 을 연다.
2. 이미 있는지 먼저 본다. 왼쪽 위 '속성 검색' 목록(안 보이면 왼쪽 위 ≡ 메뉴를 열면 나온다)을 열어 `<site_url>`과 똑같은 속성이 있는지 확인한다.
   - 있고, 고르면 실적 같은 데이터 화면이 열리면 이미 소유확인된 것이다 → `mark <site_url> google verified` 하고 C 단계로.
   - 없거나 확인 전이면 다음으로.
3. 화면 가운데 **'웹사이트 추가'**(또는 '속성 검색' 목록 맨 아래 '+ 속성 추가')를 누른다.
   - '속성 유형 선택' 창이 뜨면 맨 위 **'웹사이트 추가'**를 고른다. 아래의 Instagram·TikTok·X·YouTube(채널 추가)는 고르지 않는다.
4. 다음 '속성 유형 선택' 창의 두 칸 중 **오른쪽 'URL 접두어'** 칸에 `<site_url>`을 그대로 넣고, 그 칸 아래 '계속'.
   - '소유권 자동 확인됨'이 나오면 (애널리틱스 등으로 이미 확인됨) → `mark <site_url> google verified`, C 단계로.
5. '소유권 확인' 창이 뜬다. 맨 위 '권장 확인 방법'(HTML 파일)은 쓰지 않고, 아래 '다른 확인 방법'에서 **HTML 태그**를 펼친다.
6. 코드는 **입력칸 안에** 들어 있어 화면 읽기로는 잘려 보일 수 있다. 입력칸 값을 읽는다.
   ```
   browser eval "[...document.querySelectorAll('input, textarea')].map(e => e.value).filter(v => v && v.includes('google-site-verification'))"
   ```
   (Claude in Chrome으로 할 때는 큰따옴표 안의 식을 `javascript_tool`에 그대로 넣는다.) 나온 meta 태그를 그대로 저장한다.
   ```
   tags <site_url> --google "<meta 태그 전체>"
   ```
7. **'확인' 버튼은 아직 누르지 않는다.** 창 아래쪽 '완료'를 눌러 닫는다. 속성은 확인 전 상태로 계정에 남는다. 바로 옆 '속성 제거'는 누르지 않는다.

## A'. 도메인 속성으로 확인 (홈페이지를 직접 고칠 수 없을 때, DNS)

홈페이지에 태그를 넣을 수 없고, 사용자가 도메인을 산 곳(가비아·후이즈·카페24·호스팅케이알·Cloudflare 등)의 관리 화면에 들어갈 수 있을 때 쓴다. DNS에 TXT 레코드를 하나 추가하는 일이라 먼저 허락을 받는다. 기존 레코드는 지우거나 바꾸지 않는다 (홈페이지·메일이 끊길 수 있다).

1. A의 1~3처럼 '웹사이트 추가'까지 간 뒤, 두 칸 중 **왼쪽 '도메인'** 칸에 도메인만 넣는다 (예: `example.com`. https·www·끝의 / 없이) → '계속'.
2. 'DNS 레코드를 통해 도메인 소유권 확인' 창에 `google-site-verification=…` 값이 나온다. 값을 읽는다.
   ```
   browser eval "[...document.querySelectorAll('input, textarea')].map(e => e.value).filter(v => v && v.includes('google-site-verification='))"
   ```
   '확인'은 아직 누르지 않고 '나중에 확인'(또는 닫기)으로 창을 닫는다.
3. 사용자에게 도메인 관리 화면에서 TXT 레코드를 추가하도록 안내한다: DNS 관리(레코드 관리) 메뉴 → 레코드 추가 → 타입 `TXT`, 호스트(이름) `@`(빈칸으로 두는 곳도 있음), 값에 2의 문자열 전체 → 저장.
   - 사용자가 원하면 Claude가 작업용 창에서 넣을 수 있다. 로그인은 사용자가 하고, 넣을 레코드(타입·호스트·값)를 보여 주고 확인받은 뒤 저장한다.
   - 도메인 관리 화면에 들어갈 수 없거나, 네임서버가 호스팅·제작 업체로 되어 있어 DNS 메뉴가 없으면 이 방법은 쓸 수 없다 → 업체 요청서에 구글 태그를 넣는다 (`handoff.md`).
4. 반영 확인: `nslookup -type=TXT <도메인>` 결과에 그 값이 보이면, 서치콘솔에서 같은 도메인을 다시 추가하거나 속성 목록에서 골라 '확인'을 누른다. 반영에는 몇 분~몇 시간이 걸릴 수 있다 (드물게 하루 이상).
5. '소유권 확인됨'이 보이면 `mark <site_url> google verified`.
6. 도메인 속성은 http·https·www 주소를 모두 포함한다. 사이트맵 제출(C)은 입력칸에 **전체 주소**(예: `https://www.example.com/sitemap.xml`)를 넣고, 사이트맵 화면 주소는 `https://search.google.com/search-console/sitemaps?resource_id=sc-domain%3A<도메인>`이다.

## B. 소유확인

1. `check-tags <site_url>`로 구글 태그가 ○인지 먼저 확인한다.
2. A의 3~4처럼 같은 `<site_url>`을 다시 추가하면 같은 '소유권 확인' 창이 나온다. ('속성 검색' 목록에서 그 속성을 골랐을 때 확인 창이 나오면 그것을 써도 된다.)
3. 'HTML 태그'를 펼쳐 코드가 저장한 값과 같은지 본다 (A-6의 방법으로 읽기).
   - 다르면 새 코드로 `tags`를 다시 실행하고 홈페이지의 구글 태그도 바꾼다 (SKILL.md 5단계).
4. HTML 태그 칸 안의 '확인' → '소유권 확인됨'이 보이면 `mark <site_url> google verified`.
5. 실패하면 화면의 사유(태그를 찾지 못함, 사이트에 연결하지 못함 등)를 사용자에게 그대로 알리고 SKILL.md 6단계의 원인 찾기를 한다.

## C. 사이트맵 제출

1. 사이트맵 화면을 연다: `https://search.google.com/search-console/sitemaps?resource_id=<URL 인코딩한 site_url>`
   (예: `https://www.example.com/` → `https%3A%2F%2Fwww.example.com%2F`). 열리지 않으면 왼쪽 메뉴 'Sitemaps'. 도메인 속성이면 A'-6을 따른다.
2. '새 사이트맵 추가' 칸에 `check-sitemap`이 알려 준 도메인 뒷부분(예: `sitemap.xml`)을 넣고 '제출'.
   `check-sitemap`이 3(제출 불가)이었으면 제출하지 않는다.
3. '사이트맵이 제출되었습니다'가 나오고 목록에 보이면 `mark <site_url> google sitemap_submitted`.
   상태가 '가져올 수 없음'이어도 새로 등록한 사이트에서는 흔하다. 며칠 뒤 다시 보면 된다고 안내한다. robots.txt가 전체를 막고 있는(출시 전) 사이트도 오류로 보일 수 있다. 공개한 뒤 다시 보면 된다.

## D. 색인 생성 요청 (선택)

noindex를 일부러 둔 출시 전 사이트는 공개한 뒤에 한다.

1. 위쪽 검색창('... 의 모든 URL 검사')에 `<site_url>`을 넣고 Enter.
2. 검사 결과가 나오면 '색인 생성 요청' → 1~2분 뒤 '색인 생성 요청됨'이 보이면 `mark <site_url> google indexing_requested`.
   하루 요청 수가 정해져 있다. 중요한 페이지 몇 개만 한다.

## 안내 모드 (사용자가 직접 할 순서)

1. 평소 쓰는 브라우저에서 https://search.google.com/search-console 을 열고 구글 로그인.
2. '웹사이트 추가'(또는 '속성 추가') → '웹사이트 추가' → 오른쪽 'URL 접두어'에 `<site_url>` → 계속.
3. '다른 확인 방법' → 'HTML 태그' → 태그 복사 → Claude에게 붙여 넣기. '확인'은 나중에, 창은 '완료'로 닫기 ('속성 제거'는 누르지 않기).
4. (태그를 홈페이지에 넣은 뒤) 같은 주소로 다시 추가 → 'HTML 태그' → '확인' → 결과 알려 주기.
5. 왼쪽 'Sitemaps' → `sitemap.xml` 입력 → 제출.
6. 위쪽 검색창에 홈페이지 주소 → '색인 생성 요청'.

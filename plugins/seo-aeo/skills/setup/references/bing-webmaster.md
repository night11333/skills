# 빙 웹마스터 도구

주소: https://www.bing.com/webmasters

- 마이크로소프트·구글·페이스북 계정 중 하나로 로그인한다. 계정 고르기, 로그인, 권한 허용은 사용자가 직접.
- 처음 쓰면 이름·국가 같은 정보 입력이나 약관 화면이 나올 수 있다 → 사용자가 직접.
- 이미 로그인되어 있으면 어느 계정인지(오른쪽 위 계정 아이콘, 왼쪽 위에 보이는 기존 사이트) 사용자에게 알리고 이 계정에 추가할지 확인받는다.
- 화면은 대부분 영어다.
- 아래 `<site_url>`은 점검이 알려 준 최종 주소다.

## A. 사이트 추가하고 코드 받기

1. 작업용 브라우저에서 https://www.bing.com/webmasters/home 을 연다. 로그인 전이면 'Sign in' 창(계정 종류 고르기)이 뜬다 → 계정 종류 고르기와 로그인을 사용자에게 작업용 창에서 맡긴다. 로그인 창이 새 탭(팝업)으로 열리면 끝난 뒤 `browser tab-list`로 보고 원래 탭을 `browser tab-select`로 고른다.
2. 처음 쓰는 계정이면 바로 사이트 추가 화면이 나온다. 이미 사이트가 있는 계정이면 왼쪽 위 사이트 이름(사이트 선택 목록)을 눌러 `<site_url>`이 있는지 본다.
   - 있고 대시보드가 열리면 이미 소유확인된 것이다 → `mark <site_url> bing verified`, C 단계로.
   - 없으면 목록 맨 아래 **'+ Add a site'**.
3. 'Select one of the methods to add your site' 화면에서 오른쪽 **Add your site manually**의 'Enter your site URL' 칸에 `<site_url>`을 넣고 'Add'.
   (왼쪽 'Import your sites from GSC'는 구글 소유확인이 끝난 뒤 쓸 수 있는 다른 방법이다. 아래 B' 참고)
4. 'Add & verify site' 창의 'Choose one of the verification methods'에서 **HTML Meta Tag**를 펼친다 (처음에는 XML File이 펼쳐져 있다).
5. 코드는 색깔 입힌 글자 조각으로 나뉘어 있어 스크린샷으로 읽으면 틀리기 쉽다. 글자를 읽는다.
   ```
   browser eval "[...document.querySelectorAll('*')].map(e => e.textContent || '').filter(t => t.includes('msvalidate.01') && t.includes('content=')).sort((a, b) => a.length - b.length)[0]"
   ```
   (Claude in Chrome으로 할 때는 큰따옴표 안의 식을 `javascript_tool`에 그대로 넣는다.) 나온 meta 태그를 그대로 저장한다.
   ```
   tags <site_url> --bing "<meta 태그>"
   ```
6. **'Verify'는 아직 누르지 않는다.** 창 아래 **'Skip & verify later'**를 눌러 사이트를 목록에 남긴다 (확인은 B 단계).

## B. 소유확인

1. `check-tags <site_url>`로 빙 태그가 ○인지 먼저 확인한다.
2. 왼쪽 위 사이트 선택 목록에서 `<site_url>`을 고른다. 확인 전 사이트면 확인 방법 창이 다시 나온다. 안 나오면 '+ Add a site'로 같은 주소를 다시 넣는다.
3. 'HTML Meta Tag'를 펼쳐 코드가 저장한 값과 같은지 보고 'Verify'.
4. 성공 (대시보드로 바뀌거나 확인되었다는 안내) → `mark <site_url> bing verified`.
5. 실패 문구가 나오면 그대로 사용자에게 알리고 SKILL.md 6단계의 원인 찾기를 한다.

## B'. 구글 서치콘솔에서 가져오기 (태그 없이, 선택)

구글 서치콘솔에서 `<site_url>`이 소유확인된 뒤에만 쓸 수 있다.

1. '+ Add a site' → 왼쪽 'Import your sites from GSC'의 'Import' → 구글 계정 선택과 권한 허용 화면은 사용자가 직접.
2. 가져올 사이트 목록에서 `<site_url>`만 고르고 'Import'.
3. 사이트가 목록·대시보드에 보이면 `mark <site_url> bing verified`. 구글에 제출한 사이트맵도 함께 가져오므로, 사이트맵 목록에 보이면 `mark <site_url> bing sitemap_submitted`.

## B''. DNS로 확인 (홈페이지를 직접 고칠 수 없을 때, 선택)

구글에서 가져오기를 쓸 수 없고, 사용자가 도메인 관리 화면에 들어갈 수 있을 때만 쓴다. DNS 레코드 추가라 먼저 허락을 받는다.

1. '+ Add a site' → 오른쪽 'Add your site manually'에 `<site_url>` → 'Add'.
2. 소유확인 방법 중 **CNAME 레코드(DNS)** 를 고르면 넣을 레코드(호스트 이름과 값 `verify.bing.com`)가 나온다. 화면 글자를 읽어 사용자에게 보여 준다.
3. 도메인 관리 화면에서 CNAME 레코드를 추가한다 (구글 A'-3과 같은 방식. 기존 레코드는 지우거나 바꾸지 않는다).
4. 반영되면 'Verify' → 성공 화면이 보이면 `mark <site_url> bing verified`.

## C. 사이트맵 제출

1. 사이트맵 화면을 연다: `https://www.bing.com/webmasters/sitemaps?siteUrl=<URL 인코딩한 site_url>`. 열리지 않으면 왼쪽 메뉴 'Sitemaps'.
2. 'Submit sitemap' → `check-sitemap`이 알려 준 **전체 주소**(예: `https://www.example.com/sitemap.xml`)를 넣고 'Submit'. `check-sitemap`이 3(제출 불가)이었으면 제출하지 않는다.
3. 목록에 보이면 `mark <site_url> bing sitemap_submitted`.

## D. URL 제출 (선택)

noindex를 일부러 둔 출시 전 사이트는 공개한 뒤에 한다.

왼쪽 'URL Submission' → 'Submit URLs' → `<site_url>`(과 중요한 페이지)을 한 줄에 하나씩 넣고 'Submit' → `mark <site_url> bing indexing_requested`. 하루 제출 수가 정해져 있다.

## 안내 모드 (사용자가 직접 할 순서)

1. 평소 쓰는 브라우저에서 https://www.bing.com/webmasters 를 열고 'Sign in' (마이크로소프트 또는 구글 계정).
2. (사이트가 이미 있는 계정이면 왼쪽 위 사이트 이름 → '+ Add a site') 'Add your site manually'에 `<site_url>` → Add.
3. 'HTML Meta Tag' → 'Copy' → Claude에게 붙여 넣기. 'Verify'는 나중에, 창은 'Skip & verify later'로 닫기.
4. (태그를 홈페이지에 넣은 뒤) 사이트를 골라 'HTML Meta Tag' → 'Verify' → 결과 알려 주기.
5. 왼쪽 'Sitemaps' → 'Submit sitemap' → 사이트맵 전체 주소 → Submit.

# keys (키 연결)

깃허브·버셀·수파베이스 API 키를 받아 홈페이지 폴더의 `.env` 를 만듭니다.

1. 키 만드는 화면을 작업용 브라우저로 열고 이름과 권한을 채워 둡니다. 깃허브는 `repo`, `workflow`, `read:org` 권한이 표시된 채로 열립니다.
2. 사용자가 키를 만들고 복사해 입력 창에 붙여 넣습니다.
3. `.env` 에 `GITHUB_TOKEN`, `VERCEL_TOKEN`, `SUPABASE_ACCESS_TOKEN` 으로 저장하고, `.gitignore` 에 `.env` 를 넣습니다.
4. 키마다 실제로 서비스에 붙는지 확인해 ✅·❌ 로 보여 줍니다.

## 설치

클로드 코드 채팅창에 붙여 넣습니다. 명령 실행 허락 창이 뜨면 허락합니다.

```
이 플러그인을 설치해 줘: claude plugin install keys@night11333-skills 마켓이 아직 없으면 claude plugin marketplace add night11333/skills 부터 해
```

설치한 뒤에는 새 대화를 열고 `/keys:setup` 을 보냅니다.

## 키와 브라우저

- 키는 따로 뜨는 검은 입력 창에 붙여 넣습니다. 글자는 `*` 로 가려지고, 창이 `.env` 에 바로 적습니다. 키는 채팅에 남지 않고 Claude 도 키 값을 보지 않습니다.
- 웹 화면은 평소 크롬과 따로 뜨는 **작업용 브라우저**(Playwright)에서 진행합니다. 처음 한 번은 그 창에서 직접 로그인합니다. 로그인 정보는 사용자 폴더의 `.miniax-skills` 에 남고 keys·kakao-connect·law-mcp 가 함께 씁니다.
- 파이썬과 Playwright(약 40MB)가 없으면 설치해도 되는지 먼저 묻습니다. 네이버 올리기 스킬과 같은 것이라 한 번만 깔면 됩니다. 브라우저는 이미 깔린 크롬(없으면 엣지)을 씁니다.
- 로그인과 키 만들기 단추는 사용자가 누릅니다.

## 지우기

`claude plugin uninstall keys@night11333-skills`. 작업용 브라우저 정보까지 지우려면 사용자 폴더의 `.miniax-skills` 폴더도 지웁니다.

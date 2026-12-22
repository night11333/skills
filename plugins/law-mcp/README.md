# law-mcp (법제처 연결)

1. **법제처 MCP** 를 클로드 코드에 연결합니다. 클로드가 대화하며 법령·판례 원문을 찾아 읽습니다. 로그인이나 키가 필요 없습니다.
2. 법제처 OPEN API **인증값(OC)** 을 받습니다. 국가법령정보 공동활용 사이트(open.law.go.kr) 가입·OPEN API 신청 화면을 작업용 브라우저로 열고 시스템 정보 칸을 채워 둡니다. 개인 정보와 본인 인증, 가입 단추는 사용자가 합니다. 법제처 안내에 따르면 신청하면 바로 승인됩니다.
3. OC 를 입력 창으로 받아 `.env` 의 `LAW_OC` 에 저장하고, 법령 검색을 한 번 해서 확인합니다.

법제처 답은 법률 자문이 아니고, 최근 개정은 늦게 반영될 수 있습니다. 글에 쓰기 전에 원문 링크를 열어 확인합니다.

## 설치

클로드 코드 채팅창에 붙여 넣습니다. 명령 실행 허락 창이 뜨면 허락합니다.

```
이 플러그인을 설치해 줘: claude plugin install law-mcp@night11333-skills 마켓이 아직 없으면 claude plugin marketplace add night11333/skills 부터 해
```

설치한 뒤에는 새 대화를 열고 `/law-mcp:setup` 을 보냅니다.

## 키와 브라우저

- OC 는 따로 뜨는 검은 입력 창에 넣습니다. 창이 `.env` 에 바로 적습니다.
- 웹 화면은 평소 크롬과 따로 뜨는 **작업용 브라우저**(Playwright)에서 진행합니다. 처음 한 번은 그 창에서 직접 로그인합니다. 로그인 정보는 사용자 폴더의 `.miniax-skills` 에 남고 keys·kakao-connect·law-mcp 가 함께 씁니다.
- 파이썬과 Playwright(약 40MB)가 없으면 설치해도 되는지 먼저 묻습니다. 네이버 올리기 스킬과 같은 것이라 한 번만 깔면 됩니다. 브라우저는 이미 깔린 크롬(없으면 엣지)을 씁니다.

## 지우기

`claude plugin uninstall law-mcp@night11333-skills`, 법제처 MCP 연결은 `claude mcp remove law-mcp --scope user`.

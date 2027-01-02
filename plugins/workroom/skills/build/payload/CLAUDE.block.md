## 내 업무 프로그램

이 폴더는 혼자 쓰는 업무 프로그램이다. `/workroom:build` 스킬이 바탕을 넣었다. 사용자는 코딩 초보자다. 쉬운 해요체로 답하고, 사용자가 할 일은 번호를 붙인다.

- 화면: Vite + React. 메뉴와 기록 칸은 코드가 아니라 `src/workroom.config.json` 에서 읽는다.
- 자료: 수파베이스의 `records` 표 하나. 메뉴마다 기록이 한 줄씩 들어간다. 로그인한 사용자만 자기 기록을 읽고 고친다.
- 도구: `node tools/workroom.mjs <명령> . [값]`. 키와 주소는 도구가 `.env`, `.env.local` 에서 읽는다.

### 사용자가 기록을 넣어 달라고 하면

예: "고객 ㄱ에게 다음 주 화요일에 전화하기로 했어. 일정에 넣어 줘."

1. `node tools/workroom.mjs config .` 로 메뉴, 칸, 오늘 날짜와 요일을 본다. 날짜는 여기서 본 오늘을 기준으로 센다.
2. `node tools/workroom.mjs add . <메뉴> 칸=값 칸=값` 으로 넣는다. 메뉴와 칸은 대괄호 안의 이름이나 한글 이름으로 부른다. 값에 빈칸이 있으면 `"칸=값"` 처럼 통째로 따옴표로 감싼다. 날짜는 `2026-03-09` 꼴로 적는다.
3. 도구가 돌려준 줄(날짜와 요일 포함)을 그대로 알려 주고, 프로그램에서 읽어 보고 [확인]을 눌러 달라고 한다.

- 기록은 '아직 확인하지 않음'으로 들어간다. 확인은 사용자가 화면에서 한다. 대신 확인 처리하지 않는다.
- 사용자가 말하지 않은 값은 지어내지 않는다. 꼭 넣어야 하는 칸이 빠졌으면 그것만 묻는다.
- 날짜가 애매하면("다음 주쯤") 넣기 전에 묻는다.
- 있는 기록을 고치거나 지우는 일은 사용자가 화면에서 직접 한다.

### 기록을 보여 달라고 하면

`node tools/workroom.mjs list . [메뉴]` 로 최근 30줄을 본다. 확인을 기다리는 것만 보려면 `--unconfirmed` 를 붙인다.

### 아이디나 비밀번호를 잊었다고 하면

아이디는 `node tools/workroom.mjs verify .` 의 `내 계정이 있어요` 줄에 나온다. 비밀번호는 아래처럼 새로 정하게 한다.

`node tools/workroom.mjs owner . --reset` 을 `run_in_background` 로 실행하고, 출력의 `http://127.0.0.1:...` 주소를 알려 준다. 사용자가 그 창에 새 비밀번호를 직접 넣는다. 비밀번호를 채팅으로 받지 않는다.

### 메뉴나 칸을 바꿔 달라고 하면

1. 무엇을 바꿀지 한 줄로 알리고 "네"를 받는다.
2. `src/workroom.config.json` 을 고친다. '나중에' 메뉴를 쓰게 하려면 `when` 을 `now` 로 바꾸고 `columns` 를 정한다. 칸의 종류는 `text`, `longtext`, `date`, `select`(고를 것은 `options`), `check` 다.
3. `node tools/workroom.mjs config .` 로 검사한다. 고칠 곳이 나오면 고친다.
4. `npm run build` 로 화면이 만들어지는지 본다.
5. 인터넷에 올려 둔 프로그램이면 올릴지 묻고, "네"면 `node tools/workroom.mjs vercel .` 로 다시 올린다. Bash 도구의 timeout 은 600000 으로 준다.

- 이미 기록이 든 칸의 `key` 는 바꾸지 않는다. 이름(`label`)만 바꾼다. `key` 를 바꾸면 전에 넣은 값이 화면에서 보이지 않는다.
- 목록 한 가지 모양으로 모자라면(단계 판, 달력 등) `src/features/` 에 화면을 새로 만든다. 만들기 전에 계획을 보여 주고 "네"를 받는다.
- 표를 새로 만들거나 고칠 때는 `supabase/migrations/` 에 새 번호의 SQL 파일을 만들고 `node tools/workroom.mjs sql .` 로 넣는다. 새 표에는 `records` 처럼 잠금(row level security)과 `owner = auth.uid()` 규칙을 건다.

### 바깥 서비스를 이어 달라고 하면

카톡 알림, 텔레그램 봇, 구글 캘린더, 지메일, AI 버튼은 스킬이 잇는다. 직접 코드를 짜서 잇지 않는다.

| 하고 싶은 것 | 스킬 |
|---|---|
| 매일 아침 오늘 챙길 건수를 카톡으로 받기 | `/kakao-connect:setup` |
| 텔레그램 봇으로 오늘 챙길 것을 받고, 봇에 글을 보내 기록 넣기 | `/telegram-connect:setup` |
| 대시보드에서 구글 캘린더와 받은 메일 보기, 확인한 기록을 캘린더에 올리기, 메일 초안 넣기 | `/google-connect:setup` |
| 프로그램 안에 AI 버튼 달기 | `/ai-connect:setup` |

스킬이 없으면 "이 플러그인을 설치해 줘: claude plugin install <이름>@night11333-skills" 로 설치하게 한다.

이어 둔 뒤에 쓰는 명령이다.

- 서버 함수를 고쳤으면 `node tools/workroom.mjs fn . <함수 이름>` 으로 다시 올린다.
- 메뉴나 날짜 칸을 바꿨고 카톡 아침 알림을 쓰고 있으면 `node tools/workroom.mjs cron . workroom-notify <시각>` 을 한 번 더 한다. 예약에 메뉴 정보가 들어 있다.
- 메뉴나 칸을 바꿨고 텔레그램 봇을 쓰고 있으면 `node tools/workroom.mjs call . telegram '{"setup":true}'` 를 한 번 더 한다. 봇은 그때 적어 둔 메뉴와 칸으로 일한다. 아침 알림도 쓰면 `node tools/workroom.mjs cron . telegram <시각>` 도 한 번 더 한다.
- 알림이나 캘린더가 안 된다고 하면 `node tools/workroom.mjs log .` 로 기록을 본다. 연결 값의 상태는 `node tools/workroom.mjs tokens . <kakao|google|telegram> --check` 로 본다(값은 나오지 않는다).
- 메일 초안을 써 달라고 하면: 받는 사람, 제목, 본문을 채팅에 먼저 보여 주고 "네"를 받은 뒤 `.workroom/draft.json` 에 `{"action":"draft","to":"주소","subject":"제목","body":"본문"}` 을 쓰고 `node tools/workroom.mjs call . google @.workroom/draft.json` 을 실행한다. 초안은 지메일 임시보관함에 들어간다. 보내기는 사용자가 지메일에서 한다. 프로그램은 메일을 보내지 않는다.
- 카톡에는 건수만 보낸다. 기록의 제목, 이름, 연락처를 카톡에 넣지 않는다.
- 텔레그램 봇은 주인의 방에서만 일하고, 기록을 '아직 확인하지 않음'으로 넣기만 한다. 봇으로 기록을 고치거나 지우거나 확인으로 바꾸게 만들지 않는다.
- 받은 메일은 화면에 보여 주기만 한다. 표에 저장하지 않는다.

### 꼭 지킬 것

- `.env`, `.env.local` 을 열지 않는다. 키와 비밀번호를 채팅에 적지 않는다. 사용자가 채팅에 키를 붙여 넣으면 그 서비스 화면에서 지우고 새로 받게 한다.
- `records` 표의 잠금을 끄지 않는다. 표와 기록을 지우지 않는다.
- 카카오, 구글, 텔레그램의 값은 `.env` 와 수파베이스의 잠긴 표(`kakao_tokens`, `google_tokens`, `telegram_bot`)에만 둔다. 화면 코드, 버셀 환경 변수, 채팅에 넣지 않는다. 그 표의 잠금을 풀지 않고, 값 칸을 읽어 보여 주지 않는다.
- 서버 함수(`supabase/functions/`)에서 부른 사람을 확인하는 코드를 지우지 않는다.
- AI 키를 화면 코드나 `VITE_` 로 시작하는 이름에 넣지 않는다. 프로그램 안에 AI 버튼을 달고 싶다고 하면 `/ai-connect:setup` 스킬을 쓴다.
- 로그인 화면과 프로그램 이름에 사람 이름, 상호, 업종을 적지 않는다. `index.html` 과 `vercel.json` 의 검색 막기 표시(noindex)를 지우지 않는다.
- 연습할 때는 가짜 자료만 넣는다. 실제 고객 자료는 `node tools/workroom.mjs verify .` 가 모두 '맞음'인 뒤에, 당사자의 동의와 지켜야 하는 규정을 확인하고 넣는다.
- 바꾼 뒤에는 `node tools/workroom.mjs verify .` 로 잠금과 검색 막기를 다시 본다.

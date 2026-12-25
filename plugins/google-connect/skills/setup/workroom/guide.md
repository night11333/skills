# 업무 프로그램에 구글 잇기

`/workroom:build` 로 만든 업무 프로그램(Vite + 수파베이스)에 구글 캘린더와 지메일을 잇는 순서다. SKILL.md 의 4단계(읽어 보기)까지 끝낸 뒤에 한다.

## 어떻게 이어지나

- 구글에는 수파베이스의 **서버 함수 `google`** 만 닿는다. 화면(`src/`)에는 구글 주소도 값도 없다.
- 구글 값은 잠긴 표 `google_tokens` 에 있고, 서버 함수만 읽는다. 토큰이 끝나 가면 서버 함수가 스스로 새로 받아 표에 적는다.
- 화면은 로그인한 사람만 함수를 부를 수 있다. 함수는 부른 사람의 기록만 다룬다.
- Claude 는 프로그램의 도구(`node tools/workroom.mjs`)로 함수를 부른다. 도구로는 초안 넣기만 된다.

| 할 일 | 누가 | 어떻게 |
|---|---|---|
| 오늘 캘린더 보기 | 화면 | 대시보드의 `calendar` 카드. 보기만 한다 |
| 받은 메일 보기 | 화면 | 대시보드의 `mail` 카드. 보낸 사람, 제목, 첫 줄. 저장하지 않는다 |
| 기록을 캘린더에 올리기 | 화면 | `calendar: true` 인 메뉴에서 확인한 기록이 종일 일정으로 올라간다 |
| 메일 초안 넣기 | Claude | `node tools/workroom.mjs call . google @파일` |

## 먼저 알리기

사용자에게 알리고 "네"를 받는다.

1. 수파베이스에 표 두 개와 서버 함수 하나를 더해요.
2. 대시보드에 `오늘 캘린더`와 `받은 메일` 카드가 생겨요.
3. 날짜가 있는 메뉴에서 확인한 기록이 내 구글 캘린더에도 올라가요. 어느 메뉴를 올릴지는 같이 정해요.
4. 프로그램을 인터넷에 올려 두었으면 다시 올려요.

`--no-mail` 로 캘린더만 허락받았으면 메일 카드는 붙이지 않는다.

## 순서

명령은 프로그램 폴더에서 실행한다.

1. **표.** `${CLAUDE_SKILL_DIR}/workroom/google_connect.sql` 을 프로그램의 `supabase/migrations/` 에 `0020_google_connect.sql` 로 복사한다(그 번호가 이미 있으면 다음 번호). `node tools/workroom.mjs sql .` 로 넣는다.
2. **서버 함수.** `${CLAUDE_SKILL_DIR}/workroom/google` 폴더를 프로그램의 `supabase/functions/google` 로 복사한다. `node tools/workroom.mjs fn . google` 로 올린다.
   - `모르는 명령: fn` 이 나오면 프로그램의 도구가 옛 판이다. `/workroom:build` 를 다시 보내 도구와 화면을 새 판으로 맞추게 한 뒤 이어 간다.
3. **구글 값 옮기기.** `node tools/workroom.mjs tokens . google` 을 실행한다. `허락받은 범위` 줄에 `calendar.events` 와(메일도 하면) `gmail.readonly`, `gmail.compose` 가 보여야 한다. 값은 화면에 나오지 않는다.
4. **화면에 붙이기.** `src/workroom.config.json` 을 고친다.
   - 사용자와 어느 메뉴를 캘린더에 올릴지 정한다. `dateField` 가 있는 '지금' 메뉴만 된다. 그 메뉴에 `"calendar": true` 를 더한다.
   - `cards` 에 `{ "type": "calendar", "title": "오늘 캘린더", "days": 1 }` 을 더한다. 며칠 치를 볼지(1~14) 묻는다.
   - 메일도 하면 `{ "type": "mail", "title": "받은 메일", "max": 5 }` 를 더한다. 몇 통을 볼지(1~10) 묻는다.
   - 카드는 모두 6개까지다. 넘으면 무엇을 뺄지 사용자와 정한다.
   - 고친 설정을 `.workroom/config.draft.json` 에 쓰고 `node tools/workroom.mjs config . .workroom/config.draft.json` 으로 검사해 넣는다. 설정 파일을 직접 덮어쓰지 않는다.
   - 화면 코드에 `src/lib/google.ts` 가 없으면 프로그램의 화면이 옛 판이다. `/workroom:build` 를 다시 보내 새 판으로 맞춘다.
5. **직접 확인.** `npm run build` 가 되는지 보고, 프로그램을 띄워(`npm run dev`) 사용자와 함께 본다.
   1. 대시보드의 `오늘 캘린더` 카드에 내 구글 캘린더의 오늘 일정이 보이는지.
   2. `받은 메일` 카드에 받은 메일이 보이는지. 누르면 지메일이 새 탭으로 열리는지.
   3. `calendar: true` 로 한 메뉴에서 날짜가 있는 기록을 하나 만들고 `확인` 을 누른 뒤, 구글 캘린더에 그 날짜의 종일 일정이 생겼는지. 시험이 끝나면 그 기록을 지우고 구글 캘린더에서도 사라졌는지.
6. **이미 있던 기록.** 그 메뉴에 확인한 기록이 이미 있으면 목록 화면의 `캘린더에 모두 올리기` 를 사용자가 누르게 한다.
7. **다시 올리기.** 프로그램을 버셀에 올려 두었으면 `node tools/workroom.mjs vercel .` 로 다시 올린다. 올린 주소에서 5번을 한 번 더 본다.
8. **기록 확인.** `node tools/workroom.mjs log .` 에 `안 됨` 이 없는지, `node tools/workroom.mjs tokens . google --check` 의 잠금이 `걸려 있어요` 인지 본다.

카톡 아침 알림(`/kakao-connect:setup`)을 이미 쓰고 있고 이번에 메뉴의 날짜 칸을 바꿨으면 `node tools/workroom.mjs cron . workroom-notify <시각>` 을 한 번 더 한다.

## 메일 초안 넣기 (Claude 가 할 때)

사용자가 "이 기록으로 안내 메일 초안 써 줘"처럼 말하면 이렇게 한다.

1. 초안의 받는 사람, 제목, 본문을 채팅에 먼저 보여 주고 "임시보관함에 넣을까요?"라고 묻는다.
2. "네"가 오면 `.workroom/draft.json` 에 `{"action":"draft","to":"받는 주소","subject":"제목","body":"본문"}` 을 쓴다. 받는 사람을 모르면 `to` 를 뺀다.
3. `node tools/workroom.mjs call . google @.workroom/draft.json` 을 실행한다. 답에 `"ok":true` 가 있으면 들어간 것이다.
4. 사용자에게 지메일의 임시보관함에서 읽어 보고 직접 보내라고 알린다. 다 쓴 `.workroom/draft.json` 은 지운다.

- 답이 `"connected":false` 면 구글 연결이 끝난 것이다. SKILL.md 의 3단계(`login`)를 다시 하고 위 3번(`tokens . google`)을 다시 한다.
- 본문은 2만 자까지다. 첨부 파일은 넣지 못한다.
- 프로그램은 메일을 보내지 않는다. 보내기를 더하지 않는다.

## 화면에 이런 글이 보이면

| 화면의 글 | 까닭과 할 일 |
|---|---|
| 구글 캘린더를 아직 연결하지 않았어요 | 3번(값 옮기기)을 하지 않았거나 그 범위를 허락받지 않았다. `tokens . google --check` 로 범위를 본다 |
| 구글 연결이 끝났어요 | 허락이 끝났다(7일, 비밀번호 변경, 접근 끊기). `login` 을 다시 하고 3번을 다시 한다 |
| 저장은 됐어요. 구글 캘린더에는 올리지 못했어요 | `log .` 로 까닭을 본다. `event 403` 이면 Calendar API 를 켜지 않았거나 범위가 없다 |

## 지킬 것

- 구글 값을 `src/`, 버셀 환경 변수, 깃허브에 넣지 않는다. `google_tokens` 표의 잠금을 풀지 않는다.
- 서버 함수를 고칠 때 부른 사람 확인(맨 앞의 로그인 확인과 `x-workroom-secret` 확인)을 지우지 않는다. 도구는 그 확인이 없는 함수를 올리지 않는다.
- 받은 메일을 표에 저장하지 않는다. 기록(`notify_log`)에 주소, 제목, 본문을 남기지 않는다.
- 메일 보내기 범위(`gmail.send`)를 더하지 않는다.

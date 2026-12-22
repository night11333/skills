# hospital-base (병원 프로그램 바탕)

빈 작업 폴더에 병원 프로그램의 바탕을 넣고, 내 계정으로 인터넷에 올리는 스킬입니다. 병원사람들 12시간 AI 과정 1파트(3차시)에서 씁니다. 2파트부터 받는 근태·재고·후기 스킬은 모두 이 바탕 위에 기능을 더합니다.

## 스킬 하나

| 스킬 | 언제 | 하는 일 |
|---|---|---|
| `/hospital-base:setup` | 3차시 | 바탕 코드 넣기 → 부품 설치 → 수파베이스 프로젝트 `hospital`(서울) 만들기 → DB 바탕 넣기 → 새 가입 끄기 → 첫 대표원장 계정 `owner` 만들기 → 깃허브 비공개 저장소 `hospital` 에 저장 → 버셀 프로젝트 `hospital` 배포 → 확인 다섯 줄 |

## 바탕에 들어 있는 것

- 아이디로 로그인(아이디 뒤에 실제로는 없는 주소 `@medipeople.test` 를 붙여 저장해요)
- 역할 다섯 가지: 대표원장, 총괄실장, 실장·팀장, 직원, 출퇴근 단말기
- 직원 명부: 넣기, 고치기, 퇴사 처리(지우지 않아요)
- 병원 설정: 병원 정보, 부서, 직종, 근태 기준, 휴일
- 계정·권한: 직원 계정 만들기, 막기, 비밀번호 초기화(서버 함수 `medipeople-admin-users`)
- 모든 표에 권한(RLS). 로그인하지 않은 사람은 아무것도 읽지 못해요

## 먼저 있어야 하는 것

- 작업 폴더 `hospital` 과 그 안의 `CLAUDE.md`
- `.env` 에 키 세 줄: `GITHUB_TOKEN`, `VERCEL_TOKEN`, `SUPABASE_ACCESS_TOKEN`(수업 자료의 양식 `12h-01-env.txt`)
- Node.js 20.19 이상(22 LTS 권장), Git
- 수파베이스 조직(Organization) 하나

## 설치

Claude Code 채팅창에 붙여 넣습니다.

```
이 플러그인을 설치해 줘: claude plugin marketplace add night11333/skills 그다음 claude plugin install hospital-base@night11333-skills
```

설치한 뒤 새 대화를 열고, `hospital` 폴더에서 `/hospital-base:setup` 을 실행합니다.

## 알아 둘 것

- 키와 비밀번호는 채팅에 나오지 않아요. 첫 대표원장 비밀번호는 따로 뜨는 입력 창에 직접 넣어요.
- `.env` 와 `.env.local` 은 깃허브와 버셀에 올라가지 않아요.
- 연습할 때는 가짜 자료만 넣어요.

## 라이선스

[MIT](LICENSE)

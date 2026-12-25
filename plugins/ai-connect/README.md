# ai-connect (AI 연결)

내가 만든 프로그램이나 홈페이지에 AI 를 연결하는 스킬입니다. 클로드, ChatGPT, 제미나이 가운데 골라요.

## 스킬 하나

| 스킬 | 하는 일 |
|---|---|
| `/ai-connect:setup` | 고르기 → API 키 받기 → 버셀에 넣기 → AI 를 부르는 첫 기능 만들기 |

`제미나이 키만 넣어 줘`처럼 말하면 키만 받고 끝내요.

## 세 가지 AI

| | 클로드 | ChatGPT | 제미나이 |
|---|---|---|---|
| 만든 회사 | Anthropic | OpenAI | 구글 |
| 키 이름 | `ANTHROPIC_API_KEY` | `OPENAI_API_KEY` | `GEMINI_API_KEY` |
| 요금 | 쓴 만큼. 미리 충전 | 쓴 만큼. 미리 충전 | 무료 등급 있음. 유료는 쓴 만큼 |
| 주의할 것 | | | 무료 등급에 넣은 내용은 구글 제품을 좋게 만드는 데 쓰여요. 고객 정보를 넣지 않아요 |

채팅으로 쓰는 구독(클로드 Pro, ChatGPT Plus 등)과 API 요금은 따로예요.

## 지키는 것

- 키는 따로 뜨는 입력 창으로 받아요. 채팅에는 나오지 않아요.
- 키는 내 노트북의 `.env` 와 버셀의 비밀 값 칸에만 두어요. 화면 코드에 넣지 않아요.
- AI 를 부르는 버튼은 로그인한 사람만 누를 수 있고 하루 횟수 제한이 있어요.

## 먼저 있어야 하는 것

- 작업 폴더. 첫 기능까지 만들려면 Next.js 로 만든 프로그램과 버셀 연결
- Node.js 20.19 이상(권장 22 LTS)

## 설치

Claude Code 채팅창에 붙여 넣으세요.

```
이 플러그인을 설치해 줘: claude plugin marketplace add night11333/skills 그다음 claude plugin install ai-connect@night11333-skills
```

설치한 뒤에는 새 대화를 열어야 스킬이 보여요.

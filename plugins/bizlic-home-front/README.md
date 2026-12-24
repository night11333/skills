# bizlic-home-front (홈페이지 화면)

내 브랜드를 알리는 홈페이지의 화면을 만드는 스킬입니다. 미니AX 브랜딩 과정 1차시에서 씁니다.

이 스킬에는 홈페이지 코드가 들어 있지 않습니다. 무엇을 어떤 순서로 만들고 어떻게 확인할지 적은 약속과 점검 도구가 들어 있고, 코드는 내 Claude 가 내 폴더에 직접 만듭니다.

## 스킬 하나

| 스킬 | 언제 | 하는 일 |
|---|---|---|
| `/bizlic-home-front:setup` | 1차시 | 살펴보기 → 알려 주기 → 물어보기 → 만들기 → 확인하기 |
| `/bizlic-home-front:setup design` | 1차시 뒤 | 본뜰 사이트 2~3곳을 디자인에 반영하기(순서와 분위기만 참고하고 문장과 그림은 가져오지 않아요) |

## 만드는 것

- 첫 화면, 소개, 서비스, 블로그 목록과 글, 상담 양식, 개인정보처리방침
- 하단 사업자 정보, 전화 버튼, 카카오톡 버튼
- 휴대폰 화면, 검색 정보(제목, 설명, 사이트맵)
- 고르면 넣는 것: 자주 묻는 질문, 찾아오는 길, 후기, 가격 안내 등
- 깃허브 비공개 저장소에 저장하고 버셀에 올린 주소

상담 양식은 꺼진 채로 만들어요. 관리 화면을 만들고 점검을 통과한 뒤에 켭니다.

## 말로 만들던 홈페이지가 있어도 돼요

스킬은 폴더를 먼저 살펴보고 이미 있는 것은 그대로 둡니다. 빠진 것만 더해요. 스킬이 끝난 뒤에도 무엇이든 자유롭게 고칠 수 있어요.

## 먼저 있어야 하는 것

- 작업 폴더와 그 안의 `CLAUDE.md` (`/prepare:setup`)
- Node.js 20.19 이상(22 LTS 권장), Git
- 인터넷에 올리려면 `.env` 에 `GITHUB_TOKEN`, `VERCEL_TOKEN` (`/keys:setup`)
- 권한 모드 `자동`

## 설치

Claude Code 채팅창에 붙여 넣습니다.

```
이 플러그인을 설치해 줘: claude plugin marketplace add night11333/skills 그다음 claude plugin install bizlic-home-front@night11333-skills
```

설치한 뒤 새 대화를 열고, 작업 폴더에서 `/bizlic-home-front:setup` 을 실행합니다.

## 알아 둘 것

- 키는 채팅에 나오지 않아요. `.env` 와 `.env.local` 은 깃허브에 올라가지 않아요.
- 내용을 주지 않은 자리는 `[본보기]` 글로 채워요. 지어낸 숫자와 후기는 넣지 않아요.
- 개인정보처리방침은 본보기예요. 직접 읽고 내 사업에 맞게 고쳐 주세요.
- 함께 쓰는 스킬: [bizlic-home-admin](../bizlic-home-admin/README.md), [bizlic-home-check](../bizlic-home-check/README.md), [bizlic-home-writer](../bizlic-home-writer/README.md), [bizlic-home-image](../bizlic-home-image/README.md)

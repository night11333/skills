# prepare (준비하기)

클로드 코드로 만들 프로젝트의 작업 폴더를 준비합니다.

1. 작업 폴더를 묻습니다. 미리 만들어 연 폴더가 있으면 그 폴더를 그대로 쓰도록 먼저 권합니다. 원드라이브·구글 드라이브처럼 자동으로 올라가는 폴더는 피하게 권합니다.
2. 새 폴더를 만들 때만 위치와 이름을 묻습니다 (예: `homepage`, `workroom`).
3. 권한 모드(계획·수동·편집수락·자동)를 묻습니다.
4. CLAUDE.md 에 넣을 규칙을 묻습니다. 없으면 기본 규칙 4줄을 씁니다.
5. 그 폴더에 `.claude/settings.json`(권한 모드), `CLAUDE.md`, `.gitignore`(키 파일 막기)를 만들고, 새 대화를 여는 방법을 알려 줍니다.

`자동` 모드는 폴더 설정 파일로 정할 수 없어서(클로드 코드 공식 문서), 새 대화에서 `+` 버튼으로 직접 고르게 안내합니다.

## 설치

클로드 코드 채팅창에 붙여 넣습니다. 명령 실행 허락 창이 뜨면 허락합니다.

```
이 플러그인을 설치해 줘: claude plugin install prepare@night11333-skills 마켓이 아직 없으면 claude plugin marketplace add night11333/skills 부터 해
```

설치한 뒤에는 새 대화를 열고 `/prepare:setup` 을 보냅니다.

## 지우기

`claude plugin uninstall prepare@night11333-skills`. 작업 폴더는 그대로 남습니다.

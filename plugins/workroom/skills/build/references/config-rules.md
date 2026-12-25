# 지도에서 메뉴 설정 만드는 규칙

`내-일-AI-지도.md` 를 읽어 `src/workroom.config.json` 에 넣을 설정을 만든다. 지도에 없는 것을 지어내지 않는다.

## 설정의 꼴

```json
{
  "title": "업무 프로그램",
  "menus": [
    {
      "key": "schedule",
      "label": "일정",
      "block": "챙김",
      "when": "now",
      "columns": [
        { "key": "date", "label": "날짜", "type": "date", "required": true },
        { "key": "customer", "label": "고객", "type": "text" },
        { "key": "kind", "label": "종류", "type": "select", "options": ["전화", "미팅"] },
        { "key": "content", "label": "내용", "type": "longtext" }
      ],
      "titleField": "customer",
      "dateField": "date"
    },
    { "key": "contracts", "label": "계약", "block": "진행판", "when": "later", "say": "'계약' 메뉴를 더해 줘. 계약마다 지금 단계를 볼 수 있게 해 줘." }
  ],
  "cards": [
    { "type": "unconfirmed", "title": "확인을 기다리는 것" },
    { "type": "upcoming", "title": "오늘 일정", "menu": "schedule", "days": 7 },
    { "type": "later", "title": "오래 멈춘 계약", "note": "'계약' 메뉴를 만들면 채워져요" }
  ]
}
```

## title

- `업무 프로그램` 으로 둔다.
- 사용자가 바꾸고 싶다고 하면 바꾼다. 사람 이름, 상호, 업종은 넣지 않는다. 화면 파일에 실려 주소를 아는 사람이면 볼 수 있기 때문이라고 알린다.

## menus

지도 `5. 메뉴` 의 표에서 `대시보드` 와 `설정` 을 뺀 줄을 순서대로 옮긴다. 대시보드와 설정은 프로그램에 늘 들어 있다.

| 설정 | 지도에서 가져오는 곳 |
|---|---|
| `label` | '메뉴' 칸. 12자를 넘으면 줄이고 사용자에게 알린다 |
| `key` | 뜻이 통하는 영어 소문자로 짓는다. 예: schedule, contracts, customers, documents, notes, inquiries, money, library, content. 2~24자, 소문자와 숫자와 `_` 만. `dashboard`, `settings`, `login`, `new`, `later` 는 쓰지 않는다 |
| `block` | '블록' 칸 그대로 |
| `when` | '언제' 칸이 `지금` 이면 `now`, `나중에` 면 `later` |

`now` 메뉴가 하나는 있어야 한다. 지도에 `지금` 메뉴가 둘 넘게 있으면 `4. 첫 기능` 이 들어가는 메뉴만 `now` 로 두고 나머지는 `later` 로 한다.

### now 메뉴의 칸 (columns)

지도 `4. 첫 기능` 의 '남는 기록의 칸'을 순서대로 옮긴다.

- **`확인했는지` 는 뺀다.** 프로그램이 기록마다 따로 갖고 있다.
- 칸은 여덟 개까지. 넘으면 앞의 여덟 개만 넣고 뺀 것을 사용자에게 알린다.
- `key` 는 영어 소문자로 짓는다. 예: date, customer, kind, content, amount, next_date, place.
- 칸의 종류는 아래 차례로 정한다.

| 칸 이름 | 종류 |
|---|---|
| 이름 뒤 괄호에 고를 것이 있다. 예: `종류(전화, 미팅)` | `select`, 괄호 안을 `options` 로. 이름은 괄호 앞까지 |
| 날짜, 기한, 마감, 약속, '~일', '~한 날' | `date` |
| 내용, 메모, 초안, 요약, 상담 내용, 할 일 | `longtext` |
| '~했는지', '~여부' | `check` |
| 그 밖 (누구, 금액, 장소, 제목) | `text` |

- 금액도 `text` 다. 숫자 칸은 없다.
- `required`: 첫 날짜 칸에 `true`. 날짜 칸이 없으면 첫 칸에 `true`. 다른 칸에는 붙이지 않는다.
- `dateField`: 첫 날짜 칸. 없으면 적지 않는다.
- `titleField`: 상대를 부르는 칸(고객, 의뢰인, 수강생, 거래처). 없으면 첫 `text` 칸. 그것도 없으면 적지 않는다.

### later 메뉴의 say

지도 `6. 나중에 더할 것` 에서 '들어갈 메뉴'가 그 메뉴인 첫 줄의 '그때 클로드에게 보낼 말'을 옮긴다. 200자를 넘으면 줄인다. 그런 줄이 없으면 `'(메뉴 이름)' 메뉴를 더해 줘.` 로 적는다.

## cards

지도 `5. 메뉴` 의 대시보드 줄에 적힌 카드 세 개를 순서대로 옮긴다. 바탕을 만들 때는 넷까지만 넣는다(프로그램은 여섯까지 받는다. 남는 자리는 나중에 연결 스킬이 더하는 캘린더·메일 카드의 것이다).

| 지도의 카드 | 종류 |
|---|---|
| 확인을 기다리는 것 | `unconfirmed`. 늘 첫째로 둔다. 지도에 없어도 넣는다 |
| `now` 메뉴의 날짜에 기대는 것 (오늘 일정, 이번 주 약속, 다가오는 마감) | `upcoming`, `menu` 는 그 메뉴의 key, `days` 는 7. 그 메뉴에 `dateField` 가 없으면 `recent` 로 한다 |
| `now` 메뉴의 최근 기록 (최근 상담, 새 문의) | `recent`, `menu` 는 그 메뉴의 key |
| `나중에` 메뉴에 기대는 것, 계산이 필요한 것 (오래 멈춘 계약, 이번 달 매출) | `later`, `note` 는 `'(메뉴 이름)' 메뉴를 만들면 채워져요` |

- 카드 종류에는 `calendar`(구글 캘린더의 오늘 일정)와 `mail`(받은 메일)도 있다. 이 둘과 메뉴의 `"calendar": true` 는 `/google-connect:setup` 이 구글을 이은 뒤에 더한다. 바탕을 만들 때는 넣지 않는다. 연결하기 전에 넣으면 카드에 "아직 연결하지 않았어요"만 보인다.
- `title` 은 지도의 카드 이름을 20자 안으로 옮긴다. 괄호 안의 덧말은 뺀다.
- `upcoming` 카드의 이름이 '오늘 일정'이어도 프로그램은 오늘부터 `days` 일 안의 것을 날짜순으로 보여 준다. 지난 것 가운데 확인하지 않은 것도 함께 보인다.

## 만든 뒤

1. `<폴더>/.workroom/config.draft.json` 에 쓴다.
2. `config <폴더> .workroom/config.draft.json` 으로 검사한다. 고칠 곳이 나오면 초안을 고쳐 다시 돌린다.
3. 지도와 달라진 것(줄인 이름, 뺀 칸, `later` 로 돌린 카드)이 있으면 사용자에게 한 줄씩 알린다.

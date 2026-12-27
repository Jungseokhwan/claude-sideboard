# claude-sideboard

**눌러서 쓰는 Claude Code 옆 창 현황판입니다.** 한도, 컨텍스트, 할 일, 서브에이전트를 대화 옆에서 한눈에 보고, 명령을 입력하지 않고 모델과 effort를 바꿀 수 있습니다.

[English](README.md) | 한국어

```text
 ▐▛███▜▌   Claude Code v2.1.358
▝▜█████▛▘  Claude Pro
  ▘▘ ▝▝    ~/my-project

 Model Opus 5.6 ▾   Effort medium ▾
╭──────────────────────────────────────╮
│ Rate Limits                          │
│ 5-hour   ━━━━━━━━━━━━━━━━━━━━━   4% │
│          Resets in 3h 50m            │
│ Weekly   ━━━━━━━━━━━━━━━━━━━━━   5% │
│          Resets in 5d 5h             │
╰──────────────────────────────────────╯
╭──────────────────────────────────────╮
│ Context Window                       │
│ Context  ━━━━━━━━━━━━━━━━━━━━━  16% │
╰──────────────────────────────────────╯
╭──────────────────────────────────────╮
│ Todo  1/3 done                       │
│ ✓ Read the existing code             │
│ ▶ Build the login screen             │
│ ○ Run the tests                      │
╰──────────────────────────────────────╯
╭──────────────────────────────────────╮
│ Subagents                            │
│ Running  Explore  2m 15s             │
│   Find the auth code                 │
╰──────────────────────────────────────╯
```

## 설치

Claude Code 터미널 대화창에 입력합니다.

```
/plugin install status-board --marketplace Jungseokhwan/claude-sideboard
```

마켓플레이스를 추가할지 물으면 `y`로 답하고 적용 범위를 고릅니다. 셸에서 설치하려면 아래 명령을 씁니다.

```
claude plugin install status-board --marketplace Jungseokhwan/claude-sideboard
```

## 사용

```
/status-board
```

한 번 입력하면 켜지고 다시 입력하면 꺼집니다. 저절로 열리지 않습니다.

## 보여 주는 것

| 구역 | 내용 |
| --- | --- |
| **Model, Effort** | 누르면 선택 상자가 열립니다. `/model`, `/effort` 명령과 똑같이 동작합니다 |
| **Rate Limits** | 5시간 한도와 주간 한도의 쓴 비율, 초기화까지 남은 시간 |
| **Context Window** | 지금 대화가 찬 비율 |
| **Todo** | Claude가 기록한 작업 단계 |
| **Subagents** | 서브에이전트의 작업, 종류, 경과 시간 |

- 80% 이상이면 막대가 빨간색으로 바뀝니다.
- 아직 확인하지 못한 값은 추측하지 않고 비워 둡니다.
- 끝난 할 일과 서브에이전트는 다음 요청을 보낼 때 비워집니다.

## 알아 둘 점

- **모델이나 effort를 바꾸면 새 세션의 기본값도 바뀝니다.** `max`는 현재 세션에만 적용됩니다.
- 한도는 이 세션이 마지막으로 받은 응답 기준입니다. 다른 곳에서 쓴 양은 다음 요청 뒤에 반영됩니다.
- 터미널 너비가 110칸 이상이면 옆에 붙고, 더 좁으면 입력창 위에 나옵니다.

## 개인정보

인터넷에 접속하거나 외부 프로그램을 실행하지 않으며, 파일과 로그인 정보를 읽지 않습니다. 모델 요청에서는 effort 값만, 입력에서는 직접 보낸 것인지 자동 알림인지만 확인합니다. 내용은 읽거나 저장하지 않고 그대로 넘깁니다. Claude Code의 기본 할 일 도구가 기록한 목록과 시작 화면의 요금제 이름도 읽습니다. 할 일은 세션 안에만 보관합니다.

## 호환성

Windows의 Claude Code 2.1.358에서 만들고 테스트했습니다. macOS와 Linux에서는 아직 실행해 보지 않았습니다. 문제가 있으면 [Issues](https://github.com/Jungseokhwan/claude-sideboard/issues)에 알려 주세요.

## 라이선스

[MIT](LICENSE). Anthropic과 관계없는 비공식 커뮤니티 플러그인입니다.

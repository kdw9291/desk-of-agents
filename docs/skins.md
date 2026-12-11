# 스킨 / Skins

desk-of-agents는 같은 상태 모델을 두 가지 장면으로 그립니다. 설정(⚙)에서 스킨을 바꿔도 세션 상태, 메시지 비행, 정렬과 숨기기는 그대로 이어집니다.

desk-of-agents draws the same state model as two different scenes. Switching the skin in settings (⚙) keeps session state, in-flight messages, sorting and hiding as they are.

- **오피스 / Office** (기본 / default): 책상과 직원 / desks and workers
- **Black & White Kitchen**: 조리대와 셰프. 회색조 주방이고, 색은 상태를 알릴 때만 씁니다 / counters and chefs. The kitchen is grayscale; colour appears only to signal status

두 스킨 모두 주간·야간 테마와 한국어·영어를 지원합니다. / Both skins support day and night themes, and Korean and English.

## 구조 / How it works

```
OfficeView (서버 / server)
  → SceneBuilder: 장면 모델 / scene model (스킨 무관 / skin-independent)
  → layoutScene: 칸 배치 / cell layout
  → Skin.draw*: 그리기만 / drawing only (Strategy)
```

스킨은 장면 모델과 그리기 도구(Painter)만 압니다. 상태 판정, 이벤트, 서버, 다른 스킨은 import할 수 없습니다(ESLint로 강제). 두 스킨은 칸 크기가 같아 클릭, 툴팁, 정렬이 스킨과 무관하게 동작합니다.

A skin only knows the scene model and the Painter. It cannot import state logic, events, the server or another skin (enforced by ESLint). Both skins share the same cell size, so clicks, tooltips and sorting work the same in either.

## 대응표 / Mapping

| 의미 / Meaning                 | 오피스 / Office                                                                               | 주방 / Kitchen                                                                                                                      |
| ------------------------------ | --------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| 세션 / Session                 | 책상과 직원 / Desk and worker                                                                 | 조리대와 흰 조리복 셰프 / Counter and chef in white                                                                                 |
| 서브에이전트 / Subagent        | 옆에 선 작은 동료 / Small colleague beside the desk                                           | 검은 앞치마 보조(최대 2명 + "+N") / Helper in a black apron (up to 2, then "+N")                                                    |
| 작업 중 / Working              | 타이핑, 노트북 불빛, 도구 말풍선 / Typing, laptop glow, tool bubble                           | 팬 흔들기, 화구 불꽃, 조리 동사 말풍선("볶는 중 · npm test") / Pan shaking, lit burner, cooking-verb bubble ("Sautéing · npm test") |
| 입력 필요 / Needs input        | 빨간 러그, "승인: …" 말풍선 / Red rug, "Approve: …" bubble                                    | 빨간 매트, 손 들기, 빨간 벨 깜빡임 / Red mat, raised hand, blinking red bell                                                        |
| 오래 기다림 / Long wait        | 이름표에 대기 시간 / Wait time on the name tag                                                | 접시 김이 줄고, 2시간이 넘으면 식은 회색 접시 / Steam fades; after 2 hours the plate goes cold and gray                             |
| 완료 / Done                    | 초록 러그, 만세, ✓ / Green rug, arms up, ✓                                                    | 초록 ✓와 김 나는 접시 / Green ✓ and a steaming plate                                                                                |
| 대기 / Idle                    | 고개 숙이고 졸기(z) / Head down, dozing (z)                                                   | 팔짱(z) / Arms crossed (z)                                                                                                          |
| 실패 / Failed                  | 빨간 러그, 찡그린 얼굴, 노트북 연기, 오류 말풍선 / Red rug, frown, laptop smoke, error bubble | 탄 팬 연기, 오류 말풍선 / Smoke from a burnt pan, error bubble                                                                      |
| 확인 안 됨 / Stale             | 흐린 책상과 ? / Faded desk and ?                                                              | 흐린 조리대와 ? / Faded counter and ?                                                                                               |
| 종료 / Ended                   | 닫힌 노트북, "퇴근" 표지 / Closed laptop, "Off" sign                                          | 앞치마만 걸린 빈 조리대, "퇴근" 표지 / Empty counter with the apron hung up, "Off" sign                                             |
| 목록에서 사라짐 / Vanished     | 켜 둔 노트북, "자리 비움" 표지 / Laptop left on, "Away" sign                                  | 불만 켜진 빈 조리대, "자리 비움" 표지 / Empty counter with the burner still on, "Away" sign                                         |
| ListAgents                     | 돋보기로 둘러보기 / Looking around with a magnifier                                           | 고개 들어 주방 둘러보기 / Chef looks around the kitchen                                                                             |
| 메시지 전송 / Message sent     | 책상 사이를 나는 편지 봉투 / Envelope flying between desks                                    | 천장 레일을 따라 가는 주문 티켓 / Order ticket travelling along the ceiling rail                                                    |
| 답장 / Reply                   | 답장 봉투(다른 색) / Reply envelope (different colour)                                        | 되돌림 표시가 있는 회색 티켓 / Gray ticket with a return mark                                                                       |
| 전송 실패 / Send failed        | 빨갛게 변해 떨어지는 봉투 / Envelope that turns red and falls                                 | 레일 중간에서 찢어져 떨어지는 티켓 / Ticket that tears mid-rail and falls                                                           |
| 답 안 된 메시지 / Unanswered   | 책상 위 쪽지 더미 + 개수 / Note pile on the desk + count                                      | 조리대 위 작은 레일에 꽂힌 티켓 + 개수 / Tickets pinned on a small rail over the counter + count                                    |
| 답할 수 없음 / Cannot reply    | 바랜 쪽지 / Faded note                                                                        | 바랜 티켓 / Faded ticket                                                                                                            |
| 화면 밖 상대 / Off-screen peer | 사무실 문 / Office door                                                                       | 주방 스윙 도어 / Kitchen swing door                                                                                                 |
| 답 대기 연결선 / Waiting link  | 호버 시 점선 / Dotted line on hover                                                           | 호버 시 점선 / Dotted line on hover                                                                                                 |
| 상단 요약 / Top summary        | HUD("작업 중 3 · 입력 필요 1") / HUD ("Working 3 · Needs input 1")                            | 입구 보드("조리 중 3 · 호출 1") / Entrance board ("Cooking 3 · Calling 1")                                                          |
| 오늘 완료 / Done today         | 없음(아래 최근 이력 목록은 두 스킨 공통) / None (the recent-history list below is shared)     | 심사대에 쌓인 접시와 수 / Plates stacked on the judging table, with a count                                                         |

## 주방 조리 동사 / Kitchen cooking verbs

| 도구 / Tools                                 | 한국어    | English       |
| -------------------------------------------- | --------- | ------------- |
| Bash, PowerShell                             | 볶는 중   | Sautéing      |
| Edit, Write, MultiEdit, NotebookEdit         | 손질 중   | Prepping      |
| Read, Grep, Glob                             | 재료 확인 | Checking      |
| WebFetch, WebSearch                          | 장보는 중 | Shopping      |
| Agent, Task                                  | 보조 호출 | Briefing      |
| SendMessage, ListAgents                      | 주문 전달 | Passing order |
| TodoWrite, 계획 모드 / plan mode             | 메뉴 정리 | Planning menu |
| 그 밖(MCP 도구 등) / Others (MCP tools etc.) | 조리 중   | Cooking       |

## 주방 스킨에 대해 / About the kitchen skin

주방 스킨은 흑백 주방이라는 분위기만 빌린 오리지널 디자인입니다. 특정 방송, 인물, 로고, 서체와 관련이 없고, 모든 스프라이트는 코드로 직접 그렸습니다.

The kitchen skin is an original design that borrows only the mood of a black-and-white kitchen. It is not affiliated with any show, person, logo or typeface, and every sprite is drawn in code.

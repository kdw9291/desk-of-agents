# desk-of-agents

[![CI](https://github.com/kdw9291/desk-of-agents/actions/workflows/ci.yml/badge.svg)](https://github.com/kdw9291/desk-of-agents/actions/workflows/ci.yml)

내 컴퓨터의 모든 Claude Code 세션 상태와 세션끼리 주고받는 메시지를 픽셀아트 사무실로 보여 주는 로컬 현황판입니다.

[English](https://github.com/kdw9291/desk-of-agents/blob/main/README.md)

## 사용법

**미리 보기(설치 없음)**

```sh
npx desk-of-agents demo
```

**설치**

```sh
npx desk-of-agents install
```

**실행**

```sh
npx desk-of-agents
```

**업데이트**

```sh
npx desk-of-agents@latest install
npx desk-of-agents@latest
```

**삭제**

```sh
npx desk-of-agents uninstall
```

![오피스 스킨](https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/office.gif)

Claude Code 세션을 여러 개 띄워 두면 어느 세션이 일하는 중인지, 내 입력을 기다리는지, 방금 끝났는지 알기 어렵습니다. 세션끼리 보낸 메시지(`SendMessage`)는 더 따라가기 어렵습니다. desk-of-agents는 세션마다 책상을 하나씩 주고, 상태를 한눈에 보여 주며, 책상 사이로 메시지가 오가는 모습을 그립니다.

## 설치 상세

Node.js 22 이상이 필요합니다.

- `install`은 작은 collector 스크립트를 `~/.desk-of-agents/collector.mjs`에 복사하고 15개 이벤트에 async command hook을 등록합니다. 기존 설정과 hook은 그대로 두고, 먼저 백업(`settings.json.desk-of-agents-<시각>.bak`)을 남기며, 두 번 실행해도 달라지지 않습니다. `--dry-run`을 붙이면 바뀔 내용만 보여 줍니다.
- `install` 뒤에 새로 연 세션부터 현황판에 나타납니다. hook은 백그라운드로 돌기 때문에 현황판이 꺼져 있어도 Claude Code가 느려지거나 멈추지 않습니다.
- 옵션: `--port <포트>`(기본 47821, 저장됨), `--no-open`(브라우저를 열지 않음)

## 화면에 보이는 것

| 상태       | 뜻                                                                                            |
| ---------- | --------------------------------------------------------------------------------------------- |
| 작업 중    | 턴이나 백그라운드 작업이 진행 중. 말풍선에 지금 쓰는 도구와 대상                              |
| 입력 필요  | 권한 승인이나 질문으로 나를 기다리는 중. 이름표에 기다린 시간이 늘어남                        |
| 완료       | 3분 안에 턴이 끝남                                                                            |
| 대기       | 진행 중인 것이 없음                                                                           |
| 실패       | 마지막 턴이 API 오류(사용량 제한 등)로 끝남                                                   |
| 확인 안 됨 | 일하는 중이어야 하는데 30분 동안 소식이 없거나, 재시작 직후 복원됨. 추측하지 않고 흐리게 표시 |
| 종료       | 세션이 닫힘. "자리 비움"은 정상 종료 없이 프로세스가 사라진 경우                              |

- **서브에이전트**는 그 세션 책상 옆에 섭니다.
- **메시지**는 책상 사이를 날아갑니다. 답하지 않은 메시지는 받는 책상에 쪽지 더미와 개수로 쌓이고, 책상에 마우스를 올리면 누가 누구의 답을 기다리는지 선으로 보입니다. 화면에 없는 세션과의 메시지는 문으로 드나듭니다.
- **입력 필요 알림**: 설정에서 "입력 필요 알림"을 켜면 세션이 나를 기다리기 시작할 때 브라우저 알림과 짧은 소리로 알려 줍니다. 현황판 탭을 보고 있을 때는 소리만 납니다. 현황판 탭은 열어 두어야 합니다.
- **책상을 눌러 세션 열기**(Windows, macOS): 실행 중인 터미널 세션은 그 창이 앞으로 오고, 데스크톱 앱 세션은 Claude 앱이 앞으로 오고, 종료된 세션은 새 창에서 `claude --resume`으로 이어 엽니다. 책상에 마우스를 올리면 누르면 무엇을 하는지 보입니다. 종료된 세션의 책상은 누를 수 있게 1분 동안 남습니다. Windows에서 Windows Terminal은 창까지만 앞으로 오고 탭은 고르지 못합니다. macOS는 Terminal과 iTerm2에서 탭까지 고르고, Warp와 cmux는 탭은 못 고르고 앱만 앞으로 오며, 종료된 세션은 새 Terminal 창에서 이어 엽니다. 그 밖의 터미널은 지원하지 않습니다. 처음 누를 때 자동화 권한을 묻는데, macOS는 현황판을 띄운 터미널 앱 이름으로 묻습니다. 그래서 다른 터미널에서 현황판을 띄우면 다시 묻습니다.
- **목록에서 열기**: 세션 목록의 줄마다 "열기"(종료된 세션은 "이어 열기") 버튼이 있어 책상 클릭과 같은 일을 합니다. 키보드나 화면 낭독기로도 열 수 있습니다.
- **최근 이력**(사무실 아래): 한 쪽에 20줄씩, 세션과 종류(입력 필요, 메시지, 종료·실패)로 거를 수 있습니다. 종료된 세션은 책상이 사라진 뒤에도 1시간 동안 이력 줄에서 이어 열 수 있습니다.
- **배경 사진**(오피스 스킨): 설정에서 사진을 고르면 사무실 뒤에 깔립니다. 맞추기, 블러, 투명도, 픽셀 느낌을 조절할 수 있습니다. 사진은 1440px로 줄여 이 브라우저에만 저장하고 서버로 보내지 않습니다.
- **설정(⚙)**: 스킨, 주간·야간 테마, 한국어·영어, 알림, 배경 사진. 정렬과 세션 숨기기는 세션 목록에 있습니다.

### 스킨

같은 상태 모델을 사무실로도, **Black & White Kitchen**으로도 그립니다. 회색조 주방에서 셰프가 요리하고, 주문 티켓이 레일을 따라 오가며, 완료한 접시가 심사대에 쌓입니다. 스킨을 바꿔도 상태와 애니메이션은 그대로 이어집니다. [오피스 ↔ 주방 대응표](https://github.com/kdw9291/desk-of-agents/blob/main/docs/skins.md)를 참고하세요.

![주방 스킨](https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/kitchen.gif)

### 야간 테마

<p>
  <img src="https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/office-night.png" alt="야간 오피스" width="49%">
  <img src="https://raw.githubusercontent.com/kdw9291/desk-of-agents/main/docs/media/kitchen-night.png" alt="야간 주방" width="49%">
</p>

## 설계

```mermaid
flowchart LR
  CC[Claude Code hooks] -- async command hook --> COL[collector.mjs]
  COL -- HTTP + 토큰 --> SRV[로컬 서버 127.0.0.1]
  AG[claude agents --json] -- 10~60초마다 --> SRV
  SRV --> CORE[사실 → 상태 계산]
  CORE -- SSE --> WEB[브라우저: 장면 모델 → 스킨]
```

- **사실을 먼저, 상태는 계산으로.** hook 이벤트는 사실(열린 턴, 실행 중인 도구, 권한 대기, 백그라운드 작업, 실패, 종료)만 기록합니다. 상태는 이 사실에서 정해진 우선순위(종료 → 확인 안 됨 → 입력 필요 → 작업 중 → 실패 → 대기/완료)로 계산합니다. 이벤트가 빠지거나 순서가 바뀌어도(Esc 중단, 권한 거부, 진짜 끝이 아닌 `Stop`) 세션이 틀린 상태에 갇히지 않습니다. 전이 순서에 기대지 않기 때문입니다.
- **hook과 보정기.** hook 이벤트가 아예 나오지 않는 경우(Esc, 승인 뒤에 뜨는 확인 창, 비정상 종료)가 있습니다. 보정기가 `claude agents --json`을 10~60초마다 읽어 바로잡습니다.
- **방해하지 않는 hook.** collector는 async command hook입니다. 항상 종료 코드 0으로 끝나고, 아무것도 출력하지 않으며, 현황판이 꺼져 있어도 바로 끝납니다.
- **스킨은 전략 패턴.** 브라우저는 서버 화면 데이터를 스킨과 무관한 장면 모델로 바꾸고, 스킨은 그리기만 합니다. 스킨은 상태 로직이나 다른 스킨을 import할 수 없어서(ESLint로 강제) 주방 스킨은 순수한 그리기 계층입니다.
- **실측에서 출발.** 문서로 확정되지 않는 동작(메시지 형식, 중단 이벤트, 권한 타이밍)은 hook 로거로 먼저 측정했고, 그 시나리오를 테스트로 남겼습니다.
- **런타임 의존성 0.** `node:http`, Server-Sent Events, Canvas만 씁니다.

## 개인정보와 보안

- 서버는 127.0.0.1에서만 받고 외부로 요청하지 않습니다. hook 데이터는 내 컴퓨터 밖으로 나가지 않습니다.
- collector는 허용한 필드만 보냅니다. 프롬프트·메시지 요약 같은 글은 120자로 자르고, 메시지 짝짓기는 해시로 합니다.
- 요청에는 무작위 토큰이 필요하고 Host·Origin 검사를 거칩니다. 화면은 Content Security Policy 아래에서 글자로만 그립니다.
- 세션 창 열기는 정해진 시스템 프로그램만 절대 경로로 실행합니다(Windows는 `cmd.exe`·`powershell.exe`, macOS는 `osascript`·`open`). 이벤트에서 가져오는 값은 UUID로 검사한 세션 id와 정수로 검사한 프로세스 번호뿐이고, 폴더는 명령 글자가 아니라 작업 폴더로만 넘깁니다(macOS는 스크립트 인자로 넘겨 `quoted form of`로 인용). 화면은 세션 id만 보내며, 서버를 켤 때마다 바뀌는 토큰이 필요하고 1초에 한 번만 실행됩니다.
- 배경 사진은 브라우저 안에서 줄이고 다시 인코딩해 그 브라우저의 localStorage에만 저장합니다. 원본 파일, 파일 이름, 사진 메타데이터는 남지 않고 업로드되지 않습니다.
- npm 패키지에는 `dist/`, README, `LICENSE`만 들어갑니다(CI에서 검사).
- 범위 밖: 같은 OS 사용자 권한으로 도는 악성 프로그램.

## 알려진 한계

- hook으로 알 수 없는 상태(Esc 중단, 일부 권한 확인 창, 비정상 종료)는 보정기가 바로잡으므로 최대 1분쯤 늦게 반영될 수 있습니다.
- 이 컴퓨터의 세션만 보입니다. 클라우드 세션과 다른 컴퓨터는 보이지 않습니다.
- 0.1.0에서 올렸다면 `npx desk-of-agents install`을 한 번 더 실행해야 collector가 프로세스 번호와 실행 위치도 보냅니다. 그 전에는 `-p` 세션을 창 없는 세션으로 알아보지 못합니다.
- 스냅샷은 24시간 보관합니다. 재시작 직후에는 세션이 다시 소식을 보낼 때까지 "확인 안 됨"으로 보입니다.

## 개발

```sh
npm ci
npm test          # 빌드 후 Vitest 실행
npm run lint
npm run typecheck
```

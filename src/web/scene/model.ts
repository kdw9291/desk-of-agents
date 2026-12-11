// 장면 모델: 서버의 OfficeView를 "무엇을 어떻게 보여 줄지"로 바꾼 스킨 무관 데이터.
// 스킨은 이 모델만 보고 그린다. Java로 치면 Presenter가 만든 화면용 DTO다.
// 상태 판정은 서버(core)가 이미 끝냈다. 여기서는 표현에 필요한 값만 계산한다.
import type { SessionStatus, ToolView } from '../../shared/view.js';
import type { WaitLevel } from '../format.js';

export interface HelperModel {
  id: string;
  /** 서브에이전트 종류(Explore 등). 없으면 빈 문자열 */
  type: string;
  needsInput: boolean;
  tool: ToolView | null;
}

export interface StationModel {
  id: string;
  name: string;
  cwd: string | null;
  status: SessionStatus;
  /** 텍스트 한 줄 요약(툴팁·이름표) */
  activity: string;
  tool: ToolView | null;
  /** failed일 때 오류 종류(rate_limit 등) */
  error: string | null;
  waitLevel: WaitLevel;
  /** 입력 대기 경과(ms). needs_input이 아니면 0 */
  waitedMs: number;
  /** 입력 대기 경과 비율 0~1(경고 기준 2시간에서 1). 김이 줄어드는 연출 등에 쓴다 */
  waitRatio: number;
  /** 실행 중인 서브에이전트 */
  helpers: HelperModel[];
  /** 이 세션 앞으로 온 답 안 된 메시지 수(서버 계산, 요약과 HUD에 쓴다) */
  unanswered: number;
  /** 책상 위 쪽지(받은 메시지 중 아직 처리 안 된 것), 오래된 것부터 */
  notes: NoteModel[];
  /** 답을 기다리는 메시지로 이어진 상대 책상(화면에 있는 것만) */
  links: LinkModel[];
  /** ended 중에서도 프로세스가 목록에서 사라져 끝난 경우(비정상 종료 추정) */
  vanished: boolean;
  /** ListAgents 호출 직후 둘러보기 연출이 끝나는 시각(없으면 null) */
  lookAroundUntil: number | null;
}

/**
 * 쪽지 종류
 * - awaiting: 받았고 아직 답하지 않음
 * - undelivered: 보낸 기록만 있고 받았다는 기록이 아직 없음(상대가 바쁘거나 hook 없음)
 * - cannot_reply: 한쪽이 끝나 답할 수 없음(잠시 보여 주고 치운다)
 */
export type NoteKind = 'awaiting' | 'undelivered' | 'cannot_reply';

export interface NoteModel {
  messageId: string;
  fromName: string;
  summary: string;
  kind: NoteKind;
  sentAt: number | null;
}

export interface LinkModel {
  peerId: string;
  /** in: 상대가 나에게 보내고 내 답을 기다림 / out: 내가 보내고 상대 답을 기다림 */
  direction: 'in' | 'out';
}

export type FlightKind = 'send' | 'reply';

/** 책상 사이를 날아가는 메시지 한 건. 화면에 없는 쪽은 null이고 문(입구)에서 들어오거나 나간다 */
export interface FlightModel {
  messageId: string;
  fromId: string | null;
  toId: string | null;
  kind: FlightKind;
  failed: boolean;
  /** 출발 시각. 한꺼번에 온 메시지는 차례로 출발하므로 미래일 수 있다 */
  startedAt: number;
  durationMs: number;
}

export interface SummaryModel {
  /** 숨긴 세션까지 센 수(입력 필요를 놓치지 않게) */
  total: number;
  counts: Record<SessionStatus, number>;
  unanswered: number;
  /** 사용자가 숨겨 책상이 없는 세션 수 */
  hidden: number;
  /** 오늘(현지 자정 이후) 완료된 턴 수. 이력에서 센다 */
  doneToday: number;
}

export interface SceneModel {
  stations: StationModel[];
  flights: FlightModel[];
  summary: SummaryModel;
}

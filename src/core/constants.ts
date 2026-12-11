// 시간 상수. 근거: .dev-flow/design/02-state-machine.md §3
const SECOND = 1000;
const MINUTE = 60 * SECOND;

/** ✓(done)를 유지하는 시간. 지나면 idle */
export const DONE_HOLD_MS = 3 * MINUTE;
/** 이 시간 동안 소식이 없으면 working·needs_input을 stale로 */
export const STALE_AFTER_MS = 30 * MINUTE;
/** 마지막 이벤트 직후의 reconcile 결과는 믿지 않는다(경합 방지) */
export const RECONCILE_GRACE_MS = 5 * SECOND;
/** reconcile busy일 때 이보다 오래된 권한 대기는 승인된 것으로 본다 */
export const PERMISSION_SETTLE_MS = 3 * SECOND;
/** 종료된 세션 책상이 화면에 남는 시간. 이 동안 책상을 눌러 이어 열 수 있다(사람이 누를 여유) */
export const ENDED_HOLD_MS = 60 * SECOND;
/** 창 열기가 꺼져 있을 때(데모) 종료 책상이 남는 시간. 이어 열 수 없으니 퇴장만 보여 준다 */
export const ENDED_HOLD_NO_OPEN_MS = 10 * SECOND;
/** 끝난 서브에이전트가 화면에 남는 시간(퇴장 애니메이션) */
export const SUBAGENT_HOLD_MS = 10 * SECOND;
/** 종료된 세션 사실을 메모리에서 지우는 시간(메시지 cannot_reply 판정에 필요한 동안 보관) */
export const ENDED_PRUNE_MS = 60 * MINUTE;
/** 중복 이벤트 판정 기억 시간 */
export const DEDUPE_WINDOW_MS = 5 * MINUTE;
/** 송신·수신 기록을 짝지을 수 있는 최대 시간 차 */
export const PAIR_WINDOW_MS = 60 * SECOND;

/** 개수 상한(메모리 보호) */
export const MAX_TOMBSTONES = 256;
export const MAX_MESSAGES = 200;
export const MAX_HISTORY = 200;
export const MAX_SESSIONS = 200;
export const MAX_SUBAGENTS = 32;

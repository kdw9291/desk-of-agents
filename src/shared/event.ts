// collector → 서버로 보내는 이벤트 계약. 화이트리스트 필드만 담는다.
// 근거: .dev-flow/design/04-data-privacy.md §2
import type { PromptInfo } from './prompt.js';

export const EVENT_VERSION = 1;

/** 수집하는 hook 이벤트. 그 밖의 이벤트는 collector가 버린다. */
export const HOOK_EVENTS = [
  'SessionStart',
  'UserPromptSubmit',
  'PreToolUse',
  'PermissionRequest',
  'PostToolUse',
  'PostToolUseFailure',
  'PermissionDenied',
  'Notification',
  'Stop',
  'StopFailure',
  'SubagentStart',
  'SubagentStop',
  'SessionEnd',
] as const;

export type HookEventName = (typeof HOOK_EVENTS)[number];

export function isHookEventName(value: unknown): value is HookEventName {
  return typeof value === 'string' && (HOOK_EVENTS as readonly string[]).includes(value);
}

export interface ToolInfo {
  name: string;
  /** 도구가 하는 일 한 줄(명령, 파일 경로, 패턴 등). 해당 없는 도구는 빈 문자열 */
  target: string;
  /** tool_input 원문 전체의 해시. PermissionRequest ↔ Post 짝짓기 키 */
  inputHash: string;
}

/** SendMessage 입력 */
export interface SendInfo {
  to: string;
  summary: string;
  preview: string;
  /** 자르기 전 message 원문(앞뒤 공백 제거)의 해시 */
  messageHash: string;
}

/** SendMessage 결과 */
export interface SendResult {
  success: boolean;
  msgId: string | null;
  display: string;
}

export interface BackgroundTask {
  id: string;
  type: string;
  status: string;
}

export interface SanitizedEvent {
  v: typeof EVENT_VERSION;
  /** collector가 이벤트를 받은 시각(epoch ms). 정렬 기준 */
  at: number;
  /** 이 세션의 메시지 주소(CLAUDE_CODE_MESSAGING_SOCKET) */
  socket: string | null;
  /** 세션 프로세스 번호(CLAUDE_PID). 창 찾기에 쓴다 */
  pid?: number;
  /** 실행 위치(CLAUDE_CODE_ENTRYPOINT): cli, claude-desktop, sdk-cli 등 */
  entrypoint?: string;
  sessionId: string;
  event: HookEventName;
  promptId?: string;
  toolUseId?: string;
  agentId?: string;
  /** 빈 문자열도 그대로 둔다(빈 SubagentStop 판별에 필요) */
  agentType?: string;
  cwd?: string;
  permissionMode?: string;
  source?: string;
  reason?: string;
  notificationType?: string;
  sessionTitle?: string;
  prompt?: PromptInfo;
  tool?: ToolInfo;
  send?: SendInfo;
  sendResult?: SendResult;
  backgroundTasks?: BackgroundTask[];
  error?: string;
  /** Notification 문구 */
  message?: string;
  isInterrupt?: boolean;
}

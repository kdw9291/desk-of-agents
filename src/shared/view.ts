// 서버 → 브라우저로 보내는 뷰 모델. web은 이 타입만 안다.
import type { PromptInfo } from './prompt.js';

export const SESSION_STATUSES = [
  'working',
  'needs_input',
  'done',
  'idle',
  'failed',
  'stale',
  'ended',
] as const;

export type SessionStatus = (typeof SESSION_STATUSES)[number];

export interface ToolView {
  name: string;
  target: string;
}

export interface SubagentView {
  id: string;
  type: string;
  status: 'running' | 'finished';
  lastTool: ToolView | null;
  needsInput: boolean;
}

/** 책상을 눌렀을 때 할 일: 기존 터미널 창으로 이동, 데스크톱 앱 창으로 이동, 새 창에서 이어 열기, 열 수 없음 */
export type OpenAction = 'focus' | 'desktop' | 'resume' | 'none';
/** 열 수 없는 이유 */
export type OpenBlock = 'no_conversation' | 'no_folder' | 'no_window' | 'no_process';

export interface OpenPlan {
  action: OpenAction;
  reason: OpenBlock | null;
}

export interface SessionView {
  id: string;
  name: string;
  cwd: string | null;
  status: SessionStatus;
  /** needs_input에 들어간 시각(대기 시간 표시) */
  needsInputSince: number | null;
  lastPrompt: PromptInfo | null;
  lastTool: ToolView | null;
  /** 지금 승인을 기다리는 도구 */
  pending: ToolView | null;
  error: string | null;
  endedReason: string | null;
  backgroundRunning: number;
  subagents: SubagentView[];
  /** 이 세션 앞으로 온, 아직 답하지 않은 메시지 수 */
  unanswered: number;
  lastEventAt: number | null;
  /** 책상을 눌렀을 때 할 일 */
  open: OpenPlan;
}

export type SendResultKind = 'sent' | 'failed' | 'unknown';
export type ReplyState = 'awaiting' | 'replied' | 'cannot_reply' | 'not_applicable';

export interface PartyView {
  sessionId: string | null;
  name: string;
}

export interface MessageView {
  id: string;
  from: PartyView;
  to: PartyView;
  summary: string;
  preview: string;
  sentAt: number | null;
  receivedAt: number | null;
  sendResult: SendResultKind;
  failReason: string | null;
  reply: ReplyState;
}

export type HistoryKind =
  | 'started'
  | 'needs_input'
  | 'resolved'
  | 'done'
  | 'failed'
  | 'ended'
  | 'message_sent'
  | 'message_failed';

/** 최근 이력 한 줄(오래된 것부터) */
export interface HistoryView {
  id: string;
  at: number;
  sessionId: string;
  /** 그 시점의 세션 이름 */
  name: string;
  kind: HistoryKind;
  /** needs_input: 도구·대상, failed: 오류, ended: 이유, message_*: 요약 */
  detail: string;
  /** resolved: 입력을 기다린 시간 */
  waitedMs: number | null;
  /** message_*: 받는 쪽 이름 */
  to: string | null;
}

export interface OfficeView {
  generatedAt: number;
  sessions: SessionView[];
  messages: MessageView[];
  history: HistoryView[];
  /**
   * 지금 이어 열 수 있는 종료 세션 id. 책상이 사라진 뒤에도 서버가 기억하는 동안(ENDED_PRUNE_MS)
   * 이력의 종료 줄에서 이어 열 수 있다
   */
  resumable: string[];
}

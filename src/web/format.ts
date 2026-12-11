// 뷰 모델 → 화면 문구(순수 함수, 테스트 대상).
import type { MessageView, ReplyState, SessionView, ToolView } from '../shared/view.js';
import { t } from './i18n.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** 경과 시간을 짧게: 45초·12분·2시간 5분 / 45s·12m·2h 5m */
export function formatDuration(ms: number): string {
  const d = t().duration;
  if (ms < MINUTE) return d.seconds(Math.max(0, Math.floor(ms / 1000)));
  if (ms < HOUR) return d.minutes(Math.floor(ms / MINUTE));
  const hours = Math.floor(ms / HOUR);
  const minutes = Math.floor((ms % HOUR) / MINUTE);
  return minutes ? d.hoursMinutes(hours, minutes) : d.hours(hours);
}

export type WaitLevel = 'none' | 'normal' | 'long' | 'very_long';

/** 입력 대기 강조(30분)·경고(2시간) 기준. 모든 스킨이 같은 기준을 쓴다 */
export const WAIT_LONG_MS = 30 * MINUTE;
export const WAIT_VERY_LONG_MS = 2 * HOUR;

/** 입력 대기 시간 단계: 30분 이상 강조, 2시간 이상 경고 */
/** 종료 이유를 읽을 수 있는 말로. 모르는 값은 그대로 */
export function endReasonText(reason: string | null): string {
  if (!reason) return '';
  return t().endReasons[reason] ?? reason;
}

export function waitLevel(session: SessionView, now: number): WaitLevel {
  if (session.status !== 'needs_input' || session.needsInputSince === null) return 'none';
  const waited = now - session.needsInputSince;
  if (waited >= WAIT_VERY_LONG_MS) return 'very_long';
  if (waited >= WAIT_LONG_MS) return 'long';
  return 'normal';
}

export function toolText(tool: ToolView | null): string {
  if (!tool || !tool.name) return '';
  return tool.target ? `${tool.name} · ${tool.target}` : tool.name;
}

/** "지금 하는 일" 한 줄 */
export function activityText(session: SessionView): string {
  const a = t().activity;
  switch (session.status) {
    case 'needs_input': {
      const tool = toolText(session.pending);
      return tool ? a.awaitingApproval(tool) : a.awaitingAnswer;
    }
    case 'failed':
      return a.error(session.error ?? a.unknown);
    case 'ended':
      return `${a.ended}${session.endedReason ? ` (${endReasonText(session.endedReason)})` : ''}`;
    case 'stale':
      return a.stale;
    case 'working': {
      const tool = toolText(session.lastTool);
      if (session.backgroundRunning > 0 && !tool) return a.background(session.backgroundRunning);
      return tool || promptText(session) || a.working;
    }
    default:
      return promptText(session);
  }
}

export function promptText(session: SessionView): string {
  const prompt = session.lastPrompt;
  if (!prompt) return '';
  const a = t().activity;
  switch (prompt.kind) {
    case 'user':
      return prompt.preview;
    case 'task':
      return a.taskNotice(prompt.status || '?');
    case 'message':
      return a.messageFrom(prompt.fromName || a.otherSession, prompt.preview);
  }
}

export function subagentText(session: SessionView): string {
  const running = session.subagents.filter((s) => s.status === 'running');
  if (running.length === 0) return '';
  const a = t().activity;
  return `${a.subagents}: ${running
    .map((s) => {
      const tool = toolText(s.lastTool);
      const label = s.type || a.agent;
      return `${label}${s.needsInput ? ' ❗' : ''}${tool ? `(${tool})` : ''}`;
    })
    .join(', ')}`;
}

/** 메시지 목록 칩 상태: 전송 실패가 답장 상태보다 앞선다 */
export type MessageState = 'failed' | ReplyState;

export function messageState(message: MessageView): MessageState {
  return message.sendResult === 'failed' ? 'failed' : message.reply;
}

/** 칩 글자. 빈 문자열이면 칩을 그리지 않는다 */
export function messageStateLabel(state: MessageState): string {
  return state === 'failed' ? t().message.failed : t().reply[state];
}

/** 답을 기다리는 메시지(실패한 송신은 제외) */
export function isUnanswered(message: MessageView): boolean {
  return message.reply === 'awaiting' && message.sendResult !== 'failed';
}

/** 메시지 목록 한 줄(상태는 칩으로 따로 보인다): 보낸 이 → 받는 이 · 요약 */
export function messageLine(message: MessageView): string {
  const arrow = `${message.from.name} → ${message.to.name}`;
  const body = message.summary || message.preview;
  if (message.sendResult === 'failed') return `${arrow} · ${message.failReason ?? body}`;
  const delivery = message.receivedAt === null ? ` · ${t().message.notDelivered}` : '';
  return `${arrow} · ${body}${delivery}`;
}

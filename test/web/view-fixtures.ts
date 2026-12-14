// 화면 테스트용 OfficeView 조각(세션·메시지·뷰)
import type { MessageView, OfficeView, SessionView } from '../../src/shared/view.js';

export const NOW = 1_800_000_000_000;
export const HOUR = 3_600_000;

export function session(id: string, overrides: Partial<SessionView> = {}): SessionView {
  return {
    id,
    name: id,
    cwd: null,
    status: 'idle',
    needsInputSince: null,
    lastPrompt: null,
    lastTool: null,
    pending: null,
    error: null,
    endedReason: null,
    backgroundRunning: 0,
    subagents: [],
    unanswered: 0,
    lastEventAt: null,
    open: { action: 'focus', reason: null },
    ...overrides,
  };
}

export function message(
  id: string,
  from: string,
  to: string,
  overrides: Partial<MessageView> = {},
): MessageView {
  return {
    id,
    from: { sessionId: from, name: from },
    to: { sessionId: to, name: to },
    summary: '',
    preview: 'hi',
    sentAt: NOW,
    receivedAt: null,
    sendResult: 'sent',
    failReason: null,
    reply: 'awaiting',
    ...overrides,
  };
}

export const view = (sessions: SessionView[], messages: MessageView[] = []): OfficeView => ({
  generatedAt: NOW,
  sessions,
  messages,
  history: [],
  resumable: [],
});

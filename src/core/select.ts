// 상태 → 화면용 뷰 모델. 화면에 필요한 것만, 계산이 끝난 값으로 넘긴다.
import type { MessageView, OfficeView, SessionView, SubagentView } from '../shared/view.js';
import { ENDED_HOLD_MS } from './constants.js';
import { derive } from './derive.js';
import { displayName, type SessionFacts } from './facts.js';
import { unansweredCount, type MessageRecord } from './messages.js';
import { openPlan } from './open.js';
import type { OfficeState } from './reduce.js';

export function selectView(state: OfficeState, now: number): OfficeView {
  const sessions = [...state.sessions.values()]
    // 종료된 세션은 퇴장 애니메이션 시간만 보여 준다.
    .filter((f) => !f.ended || now - f.ended.at <= ENDED_HOLD_MS)
    .sort((a, b) => a.firstSeenAt - b.firstSeenAt || a.id.localeCompare(b.id))
    .map((f) => sessionView(f, state.messages, now));
  return {
    generatedAt: now,
    sessions,
    messages: state.messages.map(messageView),
    history: [...state.history],
  };
}

function sessionView(
  f: SessionFacts,
  messages: readonly MessageRecord[],
  now: number,
): SessionView {
  const status = derive(f, now);
  const pending = f.pendingPermissions[0];
  const waitingAgents = new Set(f.pendingPermissions.map((p) => p.agentId).filter(Boolean));
  const subagents: SubagentView[] = [...f.subagents.values()].map((s) => ({
    id: s.id,
    type: s.type,
    status: s.status,
    lastTool: s.lastTool,
    needsInput: waitingAgents.has(s.id),
  }));
  return {
    id: f.id,
    name: displayName(f),
    cwd: f.cwd,
    status,
    needsInputSince: status === 'needs_input' ? f.needsInputSince : null,
    lastPrompt: f.lastPrompt,
    lastTool: f.lastTool,
    pending: pending ? { name: pending.name, target: pending.target } : null,
    error: f.failure?.error ?? null,
    endedReason: f.ended?.reason ?? null,
    backgroundRunning: f.backgroundRunning,
    subagents,
    unanswered: unansweredCount(messages, f.id),
    lastEventAt: f.lastEventAt,
    open: openPlan(f, status === 'ended'),
  };
}

function messageView(m: MessageRecord): MessageView {
  return {
    id: m.id,
    from: { sessionId: m.fromSession, name: m.fromName },
    to: { sessionId: m.toSession, name: m.toName },
    summary: m.summary,
    preview: m.preview,
    sentAt: m.sentAt,
    receivedAt: m.receivedAt,
    sendResult: m.sendResult,
    failReason: m.failReason,
    reply: m.reply,
  };
}

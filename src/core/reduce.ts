// 사무실 전체 상태와 reducer. reduce(state, input, now) → 새 state (입력은 바꾸지 않음).
// Java 비유: 도메인 서비스가 외부 IO 없이 상태 전이만 하는 것. 시각은 Clock 주입처럼 인자로 받는다.
import { appendHistory, messageDraft, transitions, type HistoryEntry } from './history.js';
import type { SanitizedEvent } from '../shared/event.js';
import { DEDUPE_WINDOW_MS, ENDED_PRUNE_MS, MAX_SESSIONS, SUBAGENT_HOLD_MS } from './constants.js';
import { newSession, type SessionFacts } from './facts.js';
import { normalizeAddress, onEnded, onReceive, onSend, type MessageRecord } from './messages.js';
import { reconcileSession, sessionFromObservation, type AgentObservation } from './reconcile.js';
import { applyEvent } from './session.js';

export interface OfficeState {
  sessions: ReadonlyMap<string, SessionFacts>;
  /** 중복 이벤트 판정: 자연 키 → 처음 본 시각 */
  seen: ReadonlyMap<string, number>;
  messages: readonly MessageRecord[];
  /** 메시지 주소(uds: 접두사 없음) → session_id */
  addresses: ReadonlyMap<string, string>;
  /** 최근 이력(오래된 것부터, 최대 MAX_HISTORY) */
  history: readonly HistoryEntry[];
  /** 이력 id 발급 번호 */
  historySeq: number;
}

export type Input =
  | { type: 'event'; event: SanitizedEvent }
  | { type: 'reconcile'; agents: readonly AgentObservation[] }
  /** 1초마다. 시간이 지나 바뀌는 상태(done→idle, stale)와 정리 */
  | { type: 'tick' }
  /** 스냅샷에서 복원한 직후 */
  | { type: 'restored' };

export function emptyState(): OfficeState {
  return {
    sessions: new Map(),
    seen: new Map(),
    messages: [],
    addresses: new Map(),
    history: [],
    historySeq: 0,
  };
}

export function reduce(state: OfficeState, input: Input, now: number): OfficeState {
  switch (input.type) {
    case 'event':
      return reduceEvent(state, input.event, now);
    case 'reconcile':
      return reduceReconcile(state, input.agents, now);
    case 'tick':
      return prune(state, now);
    case 'restored':
      return markRestored(state);
  }
}

/**
 * 같은 이벤트가 두 번 오면(hook이 중복 등록된 경우 등) 두 번째를 버리기 위한 키.
 * 자연 id가 있는 이벤트만 대상이다. 시각은 키에 넣지 않는다(중복 실행은 시각이 다름).
 */
export function dedupeKey(e: SanitizedEvent): string | null {
  const head = `${e.sessionId}|${e.event}`;
  switch (e.event) {
    case 'PreToolUse':
    case 'PostToolUse':
    case 'PostToolUseFailure':
    case 'PermissionDenied':
      return e.toolUseId ? `${head}|${e.toolUseId}` : null;
    case 'UserPromptSubmit':
    case 'Stop':
    case 'StopFailure':
      return e.promptId ? `${head}|${e.promptId}` : null;
    case 'SubagentStart':
    case 'SubagentStop':
      return e.agentId ? `${head}|${e.agentId}` : null;
    case 'PermissionRequest':
      return e.promptId && e.tool
        ? `${head}|${e.promptId}|${e.agentId ?? ''}|${e.tool.name}|${e.tool.inputHash}`
        : null;
    case 'SessionEnd':
      return head;
    default:
      return null;
  }
}

function reduceEvent(state: OfficeState, event: SanitizedEvent, now: number): OfficeState {
  const key = dedupeKey(event);
  if (key !== null) {
    const firstAt = state.seen.get(key);
    if (firstAt !== undefined && now - firstAt < DEDUPE_WINDOW_MS) return state;
  }
  const seen = key === null ? state.seen : new Map(state.seen).set(key, now);

  const current = state.sessions.get(event.sessionId);
  if (!current && state.sessions.size >= MAX_SESSIONS) return { ...state, seen };
  // 처음 보는 session_id는 이벤트 종류와 상관없이 만든다(lazy 생성).
  const facts = applyEvent(current ?? newSession(event.sessionId, now), event);
  const sessions = new Map(state.sessions).set(event.sessionId, facts);
  const addresses = event.socket
    ? new Map(state.addresses).set(normalizeAddress(event.socket), event.sessionId)
    : state.addresses;
  const next: OfficeState = { ...state, sessions, seen, addresses };
  const withMessages = { ...next, messages: updateMessages(next, current, facts, event) };
  const drafts = transitions(current, facts, now);
  const sent = messageDraft(facts, event);
  return appendHistory(withMessages, sent ? [...drafts, sent] : drafts, now);
}

function updateMessages(
  state: OfficeState,
  before: SessionFacts | undefined,
  facts: SessionFacts,
  event: SanitizedEvent,
): readonly MessageRecord[] {
  if (facts.ended && !before?.ended) return onEnded(state.messages, facts.id);
  if (event.event === 'PostToolUse' && event.tool?.name === 'SendMessage') {
    return onSend(state.messages, state, facts, event);
  }
  if (event.event === 'UserPromptSubmit' && event.prompt?.kind === 'message') {
    return onReceive(state.messages, state, facts, event, event.prompt);
  }
  return state.messages;
}

function reduceReconcile(
  state: OfficeState,
  agents: readonly AgentObservation[],
  now: number,
): OfficeState {
  const observed = new Map(agents.map((a) => [a.sessionId, a]));
  const sessions = new Map<string, SessionFacts>();
  for (const [id, facts] of state.sessions) {
    sessions.set(id, reconcileSession(facts, observed.get(id), now));
  }
  // hook을 설치하기 전부터 떠 있던 세션, 서버가 늦게 켜진 경우
  for (const obs of agents) {
    if (!sessions.has(obs.sessionId) && sessions.size < MAX_SESSIONS) {
      sessions.set(obs.sessionId, sessionFromObservation(obs, now));
    }
  }
  let messages = state.messages;
  const drafts = [];
  for (const [id, facts] of sessions) {
    const before = state.sessions.get(id);
    if (facts.ended && !before?.ended) messages = onEnded(messages, id);
    drafts.push(...transitions(before, facts, now));
  }
  return appendHistory({ ...state, sessions, messages }, drafts, now);
}

function prune(state: OfficeState, now: number): OfficeState {
  let changed = false;
  const sessions = new Map<string, SessionFacts>();
  for (const [id, facts] of state.sessions) {
    if (facts.ended && now - facts.ended.at > ENDED_PRUNE_MS) {
      changed = true;
      continue;
    }
    const finished = [...facts.subagents.values()].filter(
      (s) => s.finishedAt !== null && now - s.finishedAt > SUBAGENT_HOLD_MS,
    );
    if (finished.length > 0) {
      const subagents = new Map(facts.subagents);
      for (const s of finished) subagents.delete(s.id);
      sessions.set(id, { ...facts, subagents });
      changed = true;
    } else {
      sessions.set(id, facts);
    }
  }
  const seen = new Map([...state.seen].filter(([, at]) => now - at < DEDUPE_WINDOW_MS));
  if (seen.size !== state.seen.size) changed = true;
  return changed ? { ...state, sessions, seen } : state;
}

function markRestored(state: OfficeState): OfficeState {
  const sessions = new Map<string, SessionFacts>();
  for (const [id, facts] of state.sessions) {
    sessions.set(id, { ...facts, restored: true, confirmedAt: null, seenByReconciler: false });
  }
  return { ...state, sessions };
}

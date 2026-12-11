// 최근 이력: 이벤트를 반영하기 전과 후의 상태를 같은 시각으로 계산해 바뀐 것만 남긴다.
// 상태는 저장하지 않고 사실에서 계산하므로(derive) 이력도 "계산 결과의 변화"로 기록한다.
// 시간이 지나서 생기는 변화(done → idle, stale)는 이벤트가 아니므로 남기지 않는다.
// 텍스트는 이미 잘린 필드(이름, 도구 대상, 오류, 메시지 요약)만 쓴다: 새로 모으는 정보는 없다.
import type { SanitizedEvent } from '../shared/event.js';
import type { HistoryView } from '../shared/view.js';
import { MAX_HISTORY } from './constants.js';
import { derive } from './derive.js';
import { displayName, type SessionFacts } from './facts.js';

export type HistoryEntry = HistoryView;

export interface HistoryState {
  readonly history: readonly HistoryEntry[];
  readonly historySeq: number;
}

type Draft = Omit<HistoryEntry, 'id' | 'at'>;

/** 한 세션의 이벤트 전후 비교 */
export function transitions(
  before: SessionFacts | undefined,
  after: SessionFacts | undefined,
  now: number,
): Draft[] {
  if (!after) return [];
  const base = { sessionId: after.id, name: displayName(after), waitedMs: null, to: null };
  const drafts: Draft[] = [];
  if (!before) drafts.push({ ...base, kind: 'started', detail: '' });
  const from = before ? derive(before, now) : null;
  const to = derive(after, now);
  if (from === to) return drafts;

  if (from === 'needs_input' && to !== 'ended') {
    const since = before?.needsInputSince ?? null;
    drafts.push({
      ...base,
      kind: 'resolved',
      detail: '',
      waitedMs: since === null ? null : Math.max(0, now - since),
    });
  }
  switch (to) {
    case 'needs_input': {
      const pending = after.pendingPermissions[0];
      const detail = pending ? `${pending.name} ${pending.target}`.trim() : '';
      drafts.push({ ...base, kind: 'needs_input', detail });
      break;
    }
    case 'done':
      drafts.push({ ...base, kind: 'done', detail: '' });
      break;
    case 'failed':
      drafts.push({ ...base, kind: 'failed', detail: after.failure?.error ?? '' });
      break;
    case 'ended':
      drafts.push({ ...base, kind: 'ended', detail: after.ended?.reason ?? '' });
      break;
    default:
      break;
  }
  return drafts;
}

/** SendMessage 결과 한 건 */
export function messageDraft(facts: SessionFacts, event: SanitizedEvent): Draft | null {
  if (event.event !== 'PostToolUse' || event.tool?.name !== 'SendMessage' || !event.send) {
    return null;
  }
  const failed = event.sendResult?.success === false;
  return {
    sessionId: facts.id,
    name: displayName(facts),
    kind: failed ? 'message_failed' : 'message_sent',
    detail: event.send.summary || event.send.preview,
    waitedMs: null,
    to: event.send.to,
  };
}

/** 이력 끝에 붙이고 상한을 넘으면 오래된 것부터 버린다 */
export function appendHistory<S extends HistoryState>(
  state: S,
  drafts: readonly Draft[],
  now: number,
): S {
  if (drafts.length === 0) return state;
  let seq = state.historySeq;
  const added = drafts.map((d) => ({ ...d, id: String((seq += 1)), at: now }));
  const history = [...state.history, ...added].slice(-MAX_HISTORY);
  return { ...state, history, historySeq: seq };
}

// 상태 스냅샷 직렬화. 재시작해도 책상·메시지가 남게 하되, 복원 직후는 모두 stale로 표시한다.
// 근거: 01-architecture.md §2.4, 04-data-privacy.md §5.6(변조된 스냅샷은 버림)
import {
  MAX_HISTORY,
  type MessageRecord,
  type OfficeState,
  type SessionFacts,
} from '../core/index.js';
import { parseEntrypoint, parsePid } from '../shared/origin.js';
import type { HistoryKind, HistoryView } from '../shared/view.js';

export const SNAPSHOT_VERSION = 1;
export const SNAPSHOT_TTL_MS = 24 * 60 * 60 * 1000;

interface SerializedSession extends Omit<SessionFacts, 'openTools' | 'subagents'> {
  openTools: [string, unknown][];
  subagents: [string, unknown][];
}

interface Snapshot {
  version: number;
  savedAt: number;
  sessions: SerializedSession[];
  messages: MessageRecord[];
  addresses: [string, string][];
  /** 없으면 빈 이력(이력 추가 전 스냅샷과 호환) */
  history?: HistoryView[];
}

export function serialize(state: OfficeState, now: number): string {
  const snapshot: Snapshot = {
    version: SNAPSHOT_VERSION,
    savedAt: now,
    sessions: [...state.sessions.values()].map((s) => ({
      ...s,
      openTools: [...s.openTools],
      subagents: [...s.subagents],
    })),
    messages: [...state.messages],
    addresses: [...state.addresses],
    history: [...state.history],
  };
  return JSON.stringify(snapshot);
}

/** 형식이 맞고 24시간 이내면 상태를, 아니면 null(빈 상태로 시작)을 돌려준다. */
export function deserialize(text: string, now: number): OfficeState | null {
  try {
    const data = JSON.parse(text) as unknown;
    if (!isRecord(data) || data['version'] !== SNAPSHOT_VERSION) return null;
    const savedAt = data['savedAt'];
    if (typeof savedAt !== 'number' || now - savedAt > SNAPSHOT_TTL_MS || savedAt > now + 60_000) {
      return null;
    }
    const sessions = new Map<string, SessionFacts>();
    for (const raw of asArray(data['sessions'])) {
      const facts = parseSession(raw);
      if (facts) sessions.set(facts.id, facts);
    }
    const messages = asArray(data['messages']).filter(isMessage);
    const addresses = new Map<string, string>(
      asArray(data['addresses']).filter(
        (pair): pair is [string, string] =>
          Array.isArray(pair) &&
          pair.length === 2 &&
          typeof pair[0] === 'string' &&
          typeof pair[1] === 'string',
      ),
    );
    const history = asArray(data['history']).filter(isHistory).slice(-MAX_HISTORY);
    const historySeq = history.reduce((max, h) => Math.max(max, Number(h.id) || 0), 0);
    return { sessions, messages, addresses, seen: new Map(), history, historySeq };
  } catch {
    return null;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

const SESSION_STRING_OR_NULL = [
  'title',
  'agentName',
  'cwd',
  'permissionMode',
  'messagingAddress',
  'promptId',
] as const;
const SESSION_NUMBER_OR_NULL = [
  'turnStartedAt',
  'pendingElicitationSince',
  'turnEndedAt',
  'lastEventAt',
  'confirmedAt',
  'needsInputSince',
] as const;

/** 필수 필드의 타입만 확인한다. 하나라도 어긋나면 그 세션은 버린다. */
function parseSession(raw: unknown): SessionFacts | null {
  if (!isRecord(raw) || typeof raw['id'] !== 'string' || typeof raw['firstSeenAt'] !== 'number') {
    return null;
  }
  for (const key of SESSION_STRING_OR_NULL) {
    if (raw[key] !== null && typeof raw[key] !== 'string') return null;
  }
  for (const key of SESSION_NUMBER_OR_NULL) {
    if (raw[key] !== null && typeof raw[key] !== 'number') return null;
  }
  if (
    typeof raw['turnOpen'] !== 'boolean' ||
    typeof raw['interrupted'] !== 'boolean' ||
    typeof raw['backgroundRunning'] !== 'number' ||
    !Array.isArray(raw['tombstones']) ||
    !Array.isArray(raw['pendingPermissions']) ||
    !Array.isArray(raw['openTools']) ||
    !Array.isArray(raw['subagents'])
  ) {
    return null;
  }
  try {
    return {
      ...(raw as unknown as SessionFacts),
      openTools: new Map(raw['openTools'] as [string, never][]),
      subagents: new Map(raw['subagents'] as [string, never][]),
      tombstones: (raw['tombstones'] as unknown[]).filter(
        (t): t is string => typeof t === 'string',
      ),
      // pid·실행 위치·대화 여부는 나중에 더한 필드라 옛 스냅샷에는 없다
      pid: parsePid(raw['pid']) ?? null,
      entrypoint: parseEntrypoint(raw['entrypoint']) ?? null,
      prompted:
        typeof raw['prompted'] === 'boolean'
          ? raw['prompted']
          : raw['lastPrompt'] != null || raw['turnStartedAt'] != null,
      restored: true,
      seenByReconciler: false,
    };
  } catch {
    return null;
  }
}

const HISTORY_KINDS: readonly HistoryKind[] = [
  'started',
  'needs_input',
  'resolved',
  'done',
  'failed',
  'ended',
  'message_sent',
  'message_failed',
];

function isHistory(raw: unknown): raw is HistoryView {
  return (
    isRecord(raw) &&
    typeof raw['id'] === 'string' &&
    typeof raw['at'] === 'number' &&
    typeof raw['sessionId'] === 'string' &&
    typeof raw['name'] === 'string' &&
    typeof raw['detail'] === 'string' &&
    HISTORY_KINDS.includes(raw['kind'] as HistoryKind) &&
    (raw['waitedMs'] === null || typeof raw['waitedMs'] === 'number') &&
    (raw['to'] === null || typeof raw['to'] === 'string')
  );
}

function isMessage(raw: unknown): raw is MessageRecord {
  return (
    isRecord(raw) &&
    typeof raw['id'] === 'string' &&
    typeof raw['bodyHash'] === 'string' &&
    typeof raw['reply'] === 'string' &&
    typeof raw['sendResult'] === 'string'
  );
}

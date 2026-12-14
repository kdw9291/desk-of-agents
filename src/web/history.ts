// 최근 이력 화면용 순수 함수: 한 줄 문장, 시각, 세션 필터.
// 주방 스킨의 심사대(S7.5)도 같은 HistoryView 데이터를 쓴다.
import type { HistoryKind, HistoryView } from '../shared/view.js';
import { endReasonText, formatDuration } from './format.js';

export { endReasonText };
import { t } from './i18n.js';

/** 이력 한 쪽의 줄 수 */
export const HISTORY_PAGE_SIZE = 20;
/** 필터 "모든 세션" 값 */
export const ALL_SESSIONS = '';

/** 이력 종류 필터 */
export const HISTORY_KINDS = ['all', 'needs_input', 'messages', 'endings'] as const;
export type HistoryKindFilter = (typeof HISTORY_KINDS)[number];

const KIND_GROUPS: Record<Exclude<HistoryKindFilter, 'all'>, readonly HistoryKind[]> = {
  needs_input: ['needs_input', 'resolved'],
  messages: ['message_sent', 'message_failed'],
  endings: ['ended', 'failed'],
};

export function isHistoryKindFilter(value: unknown): value is HistoryKindFilter {
  return HISTORY_KINDS.includes(value as HistoryKindFilter);
}

export function historyText(entry: HistoryView): string {
  const h = t().history;
  switch (entry.kind) {
    case 'started':
      return h.started;
    case 'needs_input':
      return h.needsInput(entry.detail);
    case 'resolved':
      return h.resolved(entry.waitedMs === null ? '' : formatDuration(entry.waitedMs));
    case 'done':
      return h.done;
    case 'failed':
      return h.failed(entry.detail || t().activity.unknown);
    case 'ended':
      return h.ended(endReasonText(entry.detail));
    case 'message_sent':
      return h.messageSent(entry.to ?? '?', entry.detail);
    case 'message_failed':
      return h.messageFailed(entry.to ?? '?', entry.detail);
  }
}

/** 시:분(24시간, 두 자리). 하루 넘게 지난 이력은 스냅샷 TTL(24시간)로 생기지 않는다 */
export function clockText(at: number): string {
  const date = new Date(at);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** 최근 것부터, 세션·종류 필터를 적용한 전체 줄 */
export function historyRows(
  history: readonly HistoryView[],
  sessionId: string,
  kind: HistoryKindFilter = 'all',
): HistoryView[] {
  const rows: HistoryView[] = [];
  for (let i = history.length - 1; i >= 0; i -= 1) {
    const entry = history[i];
    if (!entry) continue;
    if (sessionId !== ALL_SESSIONS && entry.sessionId !== sessionId) continue;
    if (kind !== 'all' && !KIND_GROUPS[kind].includes(entry.kind)) continue;
    rows.push(entry);
  }
  return rows;
}

/** 보고 있는 쪽. anchorId는 2쪽 이후를 볼 때 맨 위 기준 줄(새 이력이 와도 보던 줄이 밀리지 않게) */
export interface HistoryPaging {
  page: number;
  anchorId: string | null;
}

export interface HistoryPageResult {
  rows: HistoryView[];
  /** 1부터 */
  page: number;
  pages: number;
  /** 기준 줄 뒤로 새로 온 이력 수(2쪽 이후를 볼 때만) */
  newer: number;
  anchorId: string | null;
}

/**
 * 최근 것부터 정렬된 줄을 쪽으로 자른다.
 * 1쪽은 늘 최신을 보여 준다. 2쪽 이후는 기준 줄(anchorId)부터 센다: 새 이력이 와도 보던 줄이 그대로 있다.
 * 기준 줄이 사라졌으면(필터 변경·오래되어 밀려남) 기준 없이 센다.
 */
export function historyPage(
  rows: readonly HistoryView[],
  paging: HistoryPaging,
  size = HISTORY_PAGE_SIZE,
): HistoryPageResult {
  const anchorIndex =
    paging.page > 1 && paging.anchorId !== null
      ? rows.findIndex((row) => row.id === paging.anchorId)
      : -1;
  const newer = Math.max(0, anchorIndex);
  const counted = rows.slice(newer);
  const pages = Math.max(1, Math.ceil(counted.length / size));
  const page = Math.min(Math.max(1, Math.floor(paging.page)), pages);
  const start = (page - 1) * size;
  return {
    rows: counted.slice(start, start + size),
    page,
    pages,
    newer,
    anchorId: page > 1 ? (counted[0]?.id ?? null) : null,
  };
}

/**
 * 이어 열기 버튼을 달 이력 줄 id: 이어 열 수 있는 세션마다 가장 최근 종료 줄 하나.
 * 같은 세션이 여러 번 끝났어도 버튼은 하나만 보인다
 */
export function resumeRowIds(
  history: readonly HistoryView[],
  resumable: readonly string[],
): Set<string> {
  const allowed = new Set(resumable);
  const latest = new Map<string, string>();
  for (const entry of history) {
    if (entry.kind === 'ended' && allowed.has(entry.sessionId))
      latest.set(entry.sessionId, entry.id);
  }
  return new Set(latest.values());
}

/** 필터에 보일 세션: 이력에 나온 세션, 이름은 가장 최근 이름, 처음 나온 순서 */
export function historySessions(history: readonly HistoryView[]): { id: string; name: string }[] {
  const names = new Map<string, string>();
  for (const entry of history) names.set(entry.sessionId, entry.name);
  return [...names].map(([id, name]) => ({ id, name }));
}

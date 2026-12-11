// 최근 이력 화면용 순수 함수: 한 줄 문장, 시각, 세션 필터.
// 주방 스킨의 심사대(S7.5)도 같은 HistoryView 데이터를 쓴다.
import type { HistoryView } from '../shared/view.js';
import { endReasonText, formatDuration } from './format.js';

export { endReasonText };
import { t } from './i18n.js';

export const MAX_HISTORY_SHOWN = 50;
/** 필터 "모든 세션" 값 */
export const ALL_SESSIONS = '';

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

/** 최근 것부터, 필터를 적용해 최대 MAX_HISTORY_SHOWN개 */
export function historyRows(history: readonly HistoryView[], sessionId: string): HistoryView[] {
  const rows: HistoryView[] = [];
  for (let i = history.length - 1; i >= 0 && rows.length < MAX_HISTORY_SHOWN; i -= 1) {
    const entry = history[i];
    if (entry && (sessionId === ALL_SESSIONS || entry.sessionId === sessionId)) rows.push(entry);
  }
  return rows;
}

/** 필터에 보일 세션: 이력에 나온 세션, 이름은 가장 최근 이름, 처음 나온 순서 */
export function historySessions(history: readonly HistoryView[]): { id: string; name: string }[] {
  const names = new Map<string, string>();
  for (const entry of history) names.set(entry.sessionId, entry.name);
  return [...names].map(([id, name]) => ({ id, name }));
}

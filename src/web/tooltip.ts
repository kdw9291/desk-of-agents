// 책상 툴팁 내용과 화면 낭독기 알림(순수 함수, 테스트 대상).
import type { MessageView, SessionStatus, SessionView } from '../shared/view.js';
import { activityText, formatDuration, isUnanswered, subagentText } from './format.js';
import { t } from './i18n.js';

export interface TooltipContent {
  title: string;
  status: SessionStatus;
  /** 상태 이름(+ 대기 시간) */
  statusText: string;
  /** 빈 값은 빼고 순서대로 */
  lines: string[];
}

/** 툴팁에 보여 줄 받은 쪽지 수(최근 것부터) */
export const TOOLTIP_NOTES = 3;

export function tooltipContent(
  session: SessionView,
  now: number,
  messages: readonly MessageView[] = [],
): TooltipContent {
  const tip = t().tooltip;
  let statusText = t().status[session.status];
  if (session.status === 'needs_input' && session.needsInputSince !== null) {
    statusText += ` · ${t().page.waited(formatDuration(now - session.needsInputSince))}`;
  }
  const lines = [
    activityText(session),
    subagentText(session),
    session.cwd ? tip.folder(session.cwd) : '',
    session.unanswered > 0 ? t().page.unanswered(session.unanswered) : '',
    session.lastEventAt !== null ? tip.lastEvent(formatDuration(now - session.lastEventAt)) : '',
  ].filter((line) => line.length > 0);
  const incoming = messages
    .filter((m) => m.to.sessionId === session.id && isUnanswered(m))
    .sort((a, b) => (b.sentAt ?? 0) - (a.sentAt ?? 0));
  for (const m of incoming.slice(0, TOOLTIP_NOTES)) {
    const ago = m.sentAt === null ? '?' : formatDuration(now - m.sentAt);
    lines.push(tip.note(m.from.name, m.summary || m.preview, ago));
  }
  if (incoming.length > TOOLTIP_NOTES) lines.push(tip.moreNotes(incoming.length - TOOLTIP_NOTES));
  const open = openText(session);
  if (open) lines.push(open);
  return { title: session.name, status: session.status, statusText, lines };
}

/** 책상을 누르면 무엇을 하는지(열 수 없으면 그 이유) */
export function openText(session: SessionView): string {
  const open = t().open;
  const { action, reason } = session.open;
  if (action !== 'none') return open.hint[action];
  return reason ? open.blocked[reason] : '';
}

/** 알릴 상태: 사용자가 손을 써야 하는 것만 */
const ALERT_STATUSES: ReadonlySet<SessionStatus> = new Set(['needs_input', 'failed']);

/**
 * 이전 뷰와 비교해 새로 알릴 문장. prev가 null(첫 접속)이면 알리지 않는다
 * — 이미 기다리던 세션을 한꺼번에 읽어 주면 시끄럽기 때문이다.
 */
export function newAlerts(
  prev: readonly SessionView[] | null,
  next: readonly SessionView[],
): string[] {
  if (prev === null) return [];
  const before = new Map(prev.map((s) => [s.id, s.status]));
  const alert = t().alert;
  return next
    .filter((s) => ALERT_STATUSES.has(s.status) && before.get(s.id) !== s.status)
    .map((s) => (s.status === 'needs_input' ? alert.needsInput(s.name) : alert.failed(s.name)));
}

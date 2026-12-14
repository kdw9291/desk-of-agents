// 텍스트 목록: 세션, 세션 간 메시지, 최근 이력. 화면 낭독기·검색·복사를 위해 Canvas와 함께 유지한다.
// 색은 CSSOM으로만 지정한다(CSP).
import type { MessageView, SessionView } from '../../shared/view.js';
import {
  activityText,
  formatDuration,
  isUnanswered,
  messageLine,
  messageState,
  messageStateLabel,
  subagentText,
  waitLevel,
} from '../format.js';
import { t } from '../i18n.js';
import { MESSAGE_CHIPS, STATUS_CHIPS } from '../palette.js';
import { arrange } from '../scene/arrange.js';
import { renderHistory } from './history-list.js';
import { byId, el, type PageState } from './page-kit.js';

const MAX_MESSAGES_SHOWN = 30;

function renderSession(session: SessionView, now: number): HTMLElement {
  const row = el('li', 'session');
  row.dataset['status'] = session.status;
  row.dataset['id'] = session.id;
  // 책상 클릭 시 이 줄로 포커스를 옮길 수 있게(탭 순서에는 넣지 않음)
  row.tabIndex = -1;

  const chip = STATUS_CHIPS[session.status];
  const badge = el('span', 'chip', t().status[session.status]);
  badge.style.color = chip.fg;
  badge.style.backgroundColor = chip.bg;

  const main = el('div', 'session-main');
  const name = el('span', 'name', session.name);
  if (session.cwd) name.title = session.cwd;
  main.append(name, el('span', 'activity', activityText(session)));
  const sub = subagentText(session);
  if (sub) main.append(el('span', 'subagents', sub));

  const side = el('div', 'session-side');
  const level = waitLevel(session, now);
  if (level !== 'none' && session.needsInputSince !== null) {
    side.append(
      el(
        'span',
        `wait wait-${level}`,
        t().page.waited(formatDuration(now - session.needsInputSince)),
      ),
    );
  }
  if (session.unanswered > 0)
    side.append(el('span', 'unanswered', t().page.unanswered(session.unanswered)));
  const actions = el('div', 'session-actions');
  if (session.open.action !== 'none') {
    const open = el('button', 'hide-button', t().page.open[session.open.action]);
    open.type = 'button';
    open.dataset['open'] = session.id;
    open.title = t().open.hint[session.open.action];
    open.setAttribute('aria-label', t().page.openLabel(session.name));
    actions.append(open);
  }
  const hide = el('button', 'hide-button', t().page.hide);
  hide.type = 'button';
  hide.dataset['hide'] = session.id;
  hide.setAttribute('aria-label', t().page.hideLabel(session.name));
  actions.append(hide);
  side.append(actions);

  row.append(badge, main, side);
  return row;
}

function renderMessage(message: MessageView): HTMLElement {
  const state = messageState(message);
  const row = el('li', `message message-${state}`);
  const label = messageStateLabel(state);
  if (state !== 'not_applicable' && label) {
    const chip = MESSAGE_CHIPS[state];
    const badge = el('span', 'chip', label);
    badge.style.color = chip.fg;
    badge.style.backgroundColor = chip.bg;
    row.append(badge);
  }
  row.append(el('span', 'message-line', messageLine(message)));
  return row;
}

/** 세션·메시지·이력 목록과 탭 제목을 다시 그린다 */
export function renderLists(state: PageState): void {
  const latest = state.latest;
  if (!latest) return;
  const now = Date.now();
  const sessions = arrange(latest.sessions, state.arrangement).map((s) => renderSession(s, now));
  byId('sessions').replaceChildren(...sessions);
  byId('sessions-empty').hidden = latest.sessions.length > 0;
  const showHidden = byId('show-hidden');
  showHidden.hidden = state.arrangement.hidden.size === 0;
  showHidden.textContent = t().page.showHidden(state.arrangement.hidden.size);

  const unansweredOnly = (byId('unanswered-only') as HTMLInputElement).checked;
  const messages = [...latest.messages]
    .reverse()
    .filter((m) => !unansweredOnly || isUnanswered(m))
    .slice(0, MAX_MESSAGES_SHOWN);
  byId('messages').replaceChildren(...messages.map(renderMessage));
  byId('messages-empty').hidden = messages.length > 0;

  renderHistory(state);

  const waiting = latest.sessions.filter((s) => s.status === 'needs_input').length;
  document.title = waiting > 0 ? `(${waiting}) desk-of-agents` : 'desk-of-agents';
}

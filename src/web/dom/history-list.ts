// 최근 이력 목록: 세션·종류 필터와 쪽 넘기기.
// 서버는 최근 200건을 보내고, 화면은 한 쪽에 20줄씩 보여 준다. 2쪽 이후를 보는 중에는 새 이력이 와도 보던 줄이 밀리지 않는다.
import {
  ALL_SESSIONS,
  clockText,
  HISTORY_KINDS,
  historyPage,
  historyRows,
  historySessions,
  historyText,
  isHistoryKindFilter,
  resumeRowIds,
  type HistoryPaging,
} from '../history.js';
import { t } from '../i18n.js';
import type { SessionOpener } from './opener.js';
import { byId, el, type PageState } from './page-kit.js';

/** 보고 있는 쪽(화면 안에서만, 저장하지 않음) */
const paging: HistoryPaging = { page: 1, anchorId: null };

function fillSelect(select: HTMLSelectElement, options: { id: string; name: string }[]): void {
  const chosen = select.value;
  const key = options.map((o) => `${o.id}=${o.name}`).join('|');
  // 선택지가 바뀔 때만 다시 만든다(열어 둔 선택 상자가 닫히지 않게)
  if (select.dataset['key'] === key) return;
  select.replaceChildren(
    ...options.map((o) => {
      const option = el('option', undefined, o.name);
      option.value = o.id;
      return option;
    }),
  );
  select.dataset['key'] = key;
  select.value = options.some((o) => o.id === chosen) ? chosen : (options[0]?.id ?? '');
}

export function renderHistory(state: PageState): void {
  const history = state.latest?.history ?? [];
  const sessionSelect = byId('history-filter') as HTMLSelectElement;
  const kindSelect = byId('history-kind') as HTMLSelectElement;
  fillSelect(sessionSelect, [
    { id: ALL_SESSIONS, name: t().history.allSessions },
    ...historySessions(history),
  ]);
  const kinds = t().page.historyKinds;
  fillSelect(
    kindSelect,
    HISTORY_KINDS.map((kind) => ({ id: kind, name: kinds[kind] })),
  );
  const kind = isHistoryKindFilter(kindSelect.value) ? kindSelect.value : 'all';

  const result = historyPage(historyRows(history, sessionSelect.value, kind), paging);
  paging.page = result.page;
  paging.anchorId = result.anchorId;

  const resumeRows = resumeRowIds(history, state.latest?.resumable ?? []);
  const rows = result.rows.map((entry) => {
    const row = el('li', 'history-row');
    row.dataset['kind'] = entry.kind;
    const time = el('time', 'history-time', clockText(entry.at));
    time.dateTime = new Date(entry.at).toISOString();
    row.append(
      time,
      el('span', 'history-name', entry.name),
      el('span', 'history-text', historyText(entry)),
    );
    if (resumeRows.has(entry.id)) {
      const resume = el('button', 'link-button history-resume', t().page.open.resume);
      resume.type = 'button';
      resume.dataset['resume'] = entry.sessionId;
      resume.dataset['name'] = entry.name;
      resume.title = t().open.hint.resume;
      resume.setAttribute('aria-label', t().page.openLabel(entry.name));
      row.append(resume);
    }
    return row;
  });
  byId('history').replaceChildren(...rows);
  byId('history-empty').hidden = rows.length > 0;

  const pager = byId('history-pager');
  pager.hidden = result.pages <= 1;
  pager.setAttribute('aria-label', t().page.historyPagerLabel);
  byId('history-page').textContent = t().page.historyPage(result.page, result.pages);
  (byId('history-prev') as HTMLButtonElement).disabled = result.page <= 1;
  (byId('history-next') as HTMLButtonElement).disabled = result.page >= result.pages;
  const newer = byId('history-newer');
  newer.hidden = result.newer === 0;
  newer.textContent = t().page.historyNewer(result.newer);
}

/** 필터·쪽 넘기기·이어 열기 버튼을 잇는다 */
export function setupHistory(state: PageState, opener: SessionOpener): void {
  function go(page: number): void {
    paging.page = page;
    renderHistory(state);
  }
  function reset(): void {
    paging.anchorId = null;
    go(1);
  }
  byId('history-filter').addEventListener('change', reset);
  byId('history-kind').addEventListener('change', reset);
  byId('history-prev').addEventListener('click', () => go(paging.page - 1));
  byId('history-next').addEventListener('click', () => go(paging.page + 1));
  byId('history-newer').addEventListener('click', reset);
  byId('history').addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-resume]');
    const id = button?.dataset['resume'];
    // 서버가 지금도 이어 열 수 있다고 한 세션만(오래되어 잊힌 세션은 버튼이 사라진다)
    if (!id || !state.latest?.resumable.includes(id)) return;
    void opener.open({
      id,
      name: button.dataset['name'] ?? '',
      open: { action: 'resume', reason: null },
    });
  });
}

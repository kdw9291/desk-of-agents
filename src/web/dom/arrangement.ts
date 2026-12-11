// 정렬·숨기기. 사무실 책상과 목록이 같은 규칙을 쓴다.
// 숨긴 세션도 입력 필요 알림·HUD 개수에는 들어간다.
import type { OfficeView } from '../../shared/view.js';
import { t } from '../i18n.js';
import {
  HIDDEN_KEY,
  isSortMode,
  pruneHidden,
  readHidden,
  readSort,
  SORT_KEY,
  SORT_MODES,
  type Arrangement,
} from '../scene/arrange.js';
import type { OfficeCanvas } from './office-canvas.js';
import { byId, el, readStored, writeStored, type PageState } from './page-kit.js';

export interface ArrangementControls {
  /** 끝나서 사라진 세션은 숨김 목록에서도 지운다 */
  prune(view: OfficeView): void;
  /** 언어가 바뀌면 정렬 선택지 이름을 다시 붙인다 */
  relabel(): void;
}

export function setupArrangement(
  office: OfficeCanvas,
  state: PageState,
  render: () => void,
): ArrangementControls {
  const select = byId('sort') as HTMLSelectElement;

  function set(next: Arrangement): void {
    state.arrangement = next;
    writeStored(SORT_KEY, next.sort);
    writeStored(HIDDEN_KEY, JSON.stringify([...next.hidden]));
    office.setArrangement(next);
    render();
  }

  for (const mode of SORT_MODES) {
    const option = el('option');
    option.value = mode;
    select.append(option);
  }
  state.arrangement = {
    sort: readSort(readStored(SORT_KEY)),
    hidden: readHidden(readStored(HIDDEN_KEY)),
  };
  select.value = state.arrangement.sort;
  office.setArrangement(state.arrangement);
  select.addEventListener('change', () => {
    if (isSortMode(select.value)) set({ ...state.arrangement, sort: select.value });
  });
  byId('sessions').addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-hide]');
    const id = button?.dataset['hide'];
    if (!id) return;
    set({ ...state.arrangement, hidden: new Set([...state.arrangement.hidden, id]) });
  });
  byId('show-hidden').addEventListener('click', () => {
    set({ ...state.arrangement, hidden: new Set() });
  });

  return {
    prune(view) {
      const pruned = pruneHidden(
        state.arrangement.hidden,
        view.sessions.map((s) => s.id),
      );
      if (pruned.size !== state.arrangement.hidden.size) {
        set({ ...state.arrangement, hidden: pruned });
      }
    },
    relabel() {
      for (const option of select.options) {
        if (isSortMode(option.value)) option.textContent = t().page.sorts[option.value];
      }
    },
  };
}

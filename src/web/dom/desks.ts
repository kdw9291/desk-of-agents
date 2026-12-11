// 사무실 책상과의 상호작용: 마우스를 올리면 툴팁, 누르면 목록의 그 세션 줄로 이동하고 세션 창을 연다.
import { STATUS_CHIPS } from '../palette.js';
import type { SessionView } from '../../shared/view.js';
import { tooltipContent } from '../tooltip.js';
import type { OfficeCanvas } from './office-canvas.js';
import { byId, el, type PageState } from './page-kit.js';

export interface Desks {
  /** 툴팁을 지금 상태로 다시 그린다(새 화면 데이터가 오면) */
  renderTooltip(): void;
  /** 목록에서 그 세션 줄로 이동해 잠깐 강조한다(책상 클릭·알림 클릭) */
  focusRow(id: string): void;
}

export function setupDesks(
  office: OfficeCanvas,
  state: PageState,
  onOpen: (session: SessionView) => void = () => undefined,
): Desks {
  const canvas = byId('office');
  const tooltip = byId('tooltip');
  let hovered: { id: string; x: number; y: number } | null = null;

  function renderTooltip(): void {
    const session = hovered && state.latest?.sessions.find((s) => s.id === hovered?.id);
    if (!hovered || !session) {
      tooltip.hidden = true;
      canvas.style.cursor = '';
      return;
    }
    const tip = tooltipContent(session, Date.now(), state.latest?.messages ?? []);
    const chip = STATUS_CHIPS[tip.status];
    const status = el('span', 'chip', tip.statusText);
    status.style.color = chip.fg;
    status.style.backgroundColor = chip.bg;
    tooltip.replaceChildren(
      el('strong', 'tooltip-title', tip.title),
      status,
      ...tip.lines.map((line) => el('span', 'tooltip-line', line)),
    );
    tooltip.hidden = false;
    canvas.style.cursor = 'pointer';
    // 커서 오른쪽 아래에 두되 화면 밖으로 나가면 반대쪽으로 붙인다.
    const gap = 14;
    const { width, height } = tooltip.getBoundingClientRect();
    const left =
      hovered.x + gap + width > window.innerWidth ? hovered.x - gap - width : hovered.x + gap;
    const top =
      hovered.y + gap + height > window.innerHeight ? hovered.y - gap - height : hovered.y + gap;
    tooltip.style.left = `${Math.max(4, left)}px`;
    tooltip.style.top = `${Math.max(4, top)}px`;
  }

  function focusRow(id: string): void {
    const row = [...byId('sessions').children].find(
      (node): node is HTMLElement => node instanceof HTMLElement && node.dataset['id'] === id,
    );
    if (!row) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    row.scrollIntoView({ block: 'center', behavior: reduce ? 'auto' : 'smooth' });
    row.focus({ preventScroll: true });
    row.classList.remove('flash');
    void row.offsetWidth; // 같은 줄을 다시 눌러도 강조가 다시 보이게
    row.classList.add('flash');
    window.setTimeout(() => row.classList.remove('flash'), 1500);
  }

  canvas.addEventListener('mousemove', (event) => {
    const id = office.stationIdAt(event.clientX, event.clientY);
    hovered = id ? { id, x: event.clientX, y: event.clientY } : null;
    office.setFocus(id);
    renderTooltip();
  });
  canvas.addEventListener('mouseleave', () => {
    hovered = null;
    office.setFocus(null);
    renderTooltip();
  });
  // 툴팁은 Esc로 닫을 수 있어야 한다(WCAG 1.4.13)
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && hovered) {
      hovered = null;
      renderTooltip();
    }
  });
  canvas.addEventListener('click', (event) => {
    const id = office.stationIdAt(event.clientX, event.clientY);
    if (!id) return;
    focusRow(id);
    const session = state.latest?.sessions.find((s) => s.id === id);
    if (session) onOpen(session);
  });

  return { renderTooltip, focusRow };
}

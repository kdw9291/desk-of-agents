// web: 브라우저 화면의 시작점. 서버 SSE를 받아 픽셀 사무실(Canvas)과 텍스트 목록을 함께 그린다.
// 텍스트 목록은 화면 낭독기·검색·복사를 위해 유지한다(Canvas는 aria-hidden).
// 기능별 화면 코드는 dom/ 아래에 있고, 여기서는 그것들을 이어 붙이기만 한다.
// 보안: 모든 데이터는 textContent로만 넣는다(innerHTML 금지, ESLint로 강제). 색은 CSSOM으로만 지정(CSP).
import type { OfficeView } from '../shared/view.js';
import { setupAlerts } from './dom/alerts.js';
import { setupLanguage, setupSettingsMenu, setupThemeAndSkin } from './dom/appearance.js';
import { setupArrangement } from './dom/arrangement.js';
import { setupDesks } from './dom/desks.js';
import { setupHistory } from './dom/history-list.js';
import { renderLists } from './dom/lists.js';
import { OfficeCanvas } from './dom/office-canvas.js';
import { PhotoBackdrop } from './dom/photo-backdrop.js';
import { setupPhotoSettings } from './dom/photo-settings.js';
import { setupOpener } from './dom/opener.js';
import { byId, type PageState } from './dom/page-kit.js';
import { t } from './i18n.js';
import { createSkin } from './skin-catalog.js';

const office = new OfficeCanvas(byId('office') as HTMLCanvasElement, createSkin('office', 'day'));
const state: PageState = { latest: null, arrangement: { sort: 'arrival', hidden: new Set() } };

const opener = setupOpener();
const desks = setupDesks(office, state, (session) => void opener.open(session));
// 목록의 열기 버튼: 캔버스 책상을 누를 수 없는 키보드·화면 낭독기 사용자도 같은 요청을 보낸다
byId('sessions').addEventListener('click', (event) => {
  const id = (event.target as HTMLElement).closest<HTMLElement>('[data-open]')?.dataset['open'];
  const session = id && state.latest?.sessions.find((s) => s.id === id);
  if (session) void opener.open(session);
});

function render(): void {
  if (!state.latest) return;
  renderLists(state);
  desks.renderTooltip();
}

type ConnectionState = 'connecting' | 'connected' | 'disconnected';
let connection: ConnectionState = 'connecting';

function setConnection(next: ConnectionState): void {
  connection = next;
  const node = byId('connection');
  node.textContent = t().page[next];
  node.dataset['ok'] = String(next === 'connected');
}

setupSettingsMenu();
setupHistory(state, opener);
const arrangement = setupArrangement(office, state, render);
const backdrop = new PhotoBackdrop();
const theme = setupThemeAndSkin(office, backdrop);
const photo = setupPhotoSettings(backdrop);
const alerts = setupAlerts(desks.focusRow);
setupLanguage(() => {
  theme.relabel();
  photo.relabel();
  arrangement.relabel();
  setConnection(connection);
  alerts.showHint();
  render();
});
byId('unanswered-only').addEventListener('change', render);

const source = new EventSource('/stream');
source.addEventListener('open', () => setConnection('connected'));
source.addEventListener('error', () => setConnection('disconnected'));
source.addEventListener('view', (event) => {
  try {
    const previous = state.latest?.sessions ?? null;
    const latest = JSON.parse((event as MessageEvent<string>).data) as OfficeView;
    state.latest = latest;
    alerts.onView(previous, latest.sessions);
    arrangement.prune(latest);
    office.update(latest);
    render();
  } catch {
    // 형식이 다른 메시지는 무시한다.
  }
});

// 대기 시간 표시가 흘러가도록 주기적으로 다시 그린다.
setInterval(render, 15_000);

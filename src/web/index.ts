// web: 브라우저 화면. 서버 SSE를 받아 픽셀 사무실(Canvas)과 텍스트 목록을 함께 그린다.
// 텍스트 목록은 화면 낭독기·검색·복사를 위해 유지한다(Canvas는 aria-hidden).
// 보안: 모든 데이터는 textContent로만 넣는다(innerHTML 금지, ESLint로 강제). 색은 CSSOM으로만 지정(CSP).
import type { MessageView, OfficeView, SessionView } from '../shared/view.js';
import {
  activityText,
  formatDuration,
  isUnanswered,
  messageLine,
  messageState,
  messageStateLabel,
  subagentText,
  waitLevel,
} from './format.js';
import { OfficeCanvas } from './dom/office-canvas.js';
import {
  detectLocale,
  isLocale,
  LOCALE_NAMES,
  LOCALES,
  setLocale,
  t,
  type Locale,
} from './i18n.js';
import { MESSAGE_CHIPS, STATUS_CHIPS } from './palette.js';
import {
  arrange,
  HIDDEN_KEY,
  isSortMode,
  pruneHidden,
  readHidden,
  readSort,
  SORT_KEY,
  SORT_MODES,
  type Arrangement,
} from './scene/arrange.js';
import { ALL_SESSIONS, clockText, historyRows, historySessions, historyText } from './history.js';
import { createSkin, readSkin, SKIN_CATALOG, SKIN_KEY } from './skin-catalog.js';
import type { SkinId } from './skins/types.js';
import {
  readChoice,
  resolveTheme,
  THEME_CHOICES,
  THEME_KEY,
  isThemeChoice,
  type ThemeChoice,
} from './theme.js';
import { Notifier } from './dom/notifier.js';
import { needsInputArrivals, notifyPlan } from './notify.js';
import { newAlerts, tooltipContent } from './tooltip.js';

const MAX_MESSAGES_SHOWN = 30;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function byId(id: string): HTMLElement {
  const node = document.getElementById(id);
  if (!node) throw new Error(`#${id} 없음`);
  return node;
}

let latest: OfficeView | null = null;
const office = new OfficeCanvas(byId('office') as HTMLCanvasElement, createSkin('office', 'day'));
let arrangement: Arrangement = { sort: 'arrival', hidden: new Set() };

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
  const hide = el('button', 'hide-button', t().page.hide);
  hide.type = 'button';
  hide.dataset['hide'] = session.id;
  hide.setAttribute('aria-label', t().page.hideLabel(session.name));
  side.append(hide);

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

function render(): void {
  if (!latest) return;
  const now = Date.now();
  const list = byId('sessions');
  const sessions = arrange(latest.sessions, arrangement).map((s) => renderSession(s, now));
  list.replaceChildren(...sessions);
  byId('sessions-empty').hidden = latest.sessions.length > 0;
  const showHidden = byId('show-hidden');
  showHidden.hidden = arrangement.hidden.size === 0;
  showHidden.textContent = t().page.showHidden(arrangement.hidden.size);

  const unansweredOnly = (byId('unanswered-only') as HTMLInputElement).checked;
  const messages = [...latest.messages]
    .reverse()
    .filter((m) => !unansweredOnly || isUnanswered(m))
    .slice(0, MAX_MESSAGES_SHOWN);
  byId('messages').replaceChildren(...messages.map(renderMessage));
  byId('messages-empty').hidden = messages.length > 0;

  renderHistory();

  const waiting = latest.sessions.filter((s) => s.status === 'needs_input').length;
  document.title = waiting > 0 ? `(${waiting}) desk-of-agents` : 'desk-of-agents';
  renderTooltip();
}

// ── 최근 이력 ─────────────────────────────────────────
function renderHistory(): void {
  const history = latest?.history ?? [];
  const select = byId('history-filter') as HTMLSelectElement;
  const chosen = select.value;
  const options = [
    { id: ALL_SESSIONS, name: t().history.allSessions },
    ...historySessions(history),
  ];
  const key = options.map((o) => `${o.id}=${o.name}`).join('|');
  // 선택지가 바뀔 때만 다시 만든다(열어 둔 선택 상자가 닫히지 않게)
  if (select.dataset['key'] !== key) {
    select.replaceChildren(
      ...options.map((o) => {
        const option = el('option', undefined, o.name);
        option.value = o.id;
        return option;
      }),
    );
    select.dataset['key'] = key;
    select.value = options.some((o) => o.id === chosen) ? chosen : ALL_SESSIONS;
  }
  const rows = historyRows(history, select.value).map((entry) => {
    const row = el('li', 'history-row');
    row.dataset['kind'] = entry.kind;
    const time = el('time', 'history-time', clockText(entry.at));
    time.dateTime = new Date(entry.at).toISOString();
    row.append(
      time,
      el('span', 'history-name', entry.name),
      el('span', 'history-text', historyText(entry)),
    );
    return row;
  });
  byId('history').replaceChildren(...rows);
  byId('history-empty').hidden = rows.length > 0;
}

// ── 책상 툴팁·클릭 ────────────────────────────────────
const canvas = byId('office');
const tooltip = byId('tooltip');
let hovered: { id: string; x: number; y: number } | null = null;

function renderTooltip(): void {
  const session = hovered && latest?.sessions.find((s) => s.id === hovered?.id);
  if (!hovered || !session) {
    tooltip.hidden = true;
    canvas.style.cursor = '';
    return;
  }
  const tip = tooltipContent(session, Date.now(), latest?.messages ?? []);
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

function setupDesks(): void {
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
    if (id) focusRow(id);
  });
}

/** 목록에서 그 세션 줄로 이동해 잠깐 강조한다(책상 클릭·알림 클릭) */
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

// ── 정렬·숨기기 ───────────────────────────────────────
// 사무실 책상과 목록이 같은 규칙을 쓴다. 숨긴 세션도 입력 필요 알림·HUD 개수에는 들어간다.
function setArrangement(next: Arrangement): void {
  arrangement = next;
  writeStored(SORT_KEY, next.sort);
  writeStored(HIDDEN_KEY, JSON.stringify([...next.hidden]));
  office.setArrangement(next);
  render();
}

function labelSortOptions(): void {
  const select = document.getElementById('sort') as HTMLSelectElement | null;
  for (const option of select?.options ?? []) {
    if (isSortMode(option.value)) option.textContent = t().page.sorts[option.value];
  }
}

function setupArrangement(): void {
  const select = byId('sort') as HTMLSelectElement;
  for (const mode of SORT_MODES) {
    const option = el('option');
    option.value = mode;
    select.append(option);
  }
  arrangement = {
    sort: readSort(readStored(SORT_KEY)),
    hidden: readHidden(readStored(HIDDEN_KEY)),
  };
  select.value = arrangement.sort;
  office.setArrangement(arrangement);
  select.addEventListener('change', () => {
    if (isSortMode(select.value)) setArrangement({ ...arrangement, sort: select.value });
  });
  byId('sessions').addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-hide]');
    const id = button?.dataset['hide'];
    if (!id) return;
    setArrangement({ ...arrangement, hidden: new Set([...arrangement.hidden, id]) });
  });
  byId('show-hidden').addEventListener('click', () => {
    setArrangement({ ...arrangement, hidden: new Set() });
  });
}

/** 끝나서 사라진 세션은 숨김 목록에서도 지운다 */
function pruneArrangement(view: OfficeView): void {
  const pruned = pruneHidden(
    arrangement.hidden,
    view.sessions.map((s) => s.id),
  );
  if (pruned.size !== arrangement.hidden.size) setArrangement({ ...arrangement, hidden: pruned });
}

// ── 입력 필요 알림(브라우저 알림·소리) ────────────────
const NOTIFY_KEY = 'desk-of-agents.notify';
const notifier = new Notifier(focusRow);
let notifyEnabled = false;

function showNotifyHint(): void {
  const hint = byId('notify-hint');
  const blocked = notifyEnabled && notifier.permission() !== 'granted';
  hint.hidden = !blocked;
  hint.textContent = blocked ? t().page.notifyBlocked : '';
}

function setupNotify(): void {
  const box = byId('notify') as HTMLInputElement;
  notifyEnabled = readStored(NOTIFY_KEY) === 'on';
  box.checked = notifyEnabled;
  box.addEventListener('change', () => {
    notifyEnabled = box.checked;
    writeStored(NOTIFY_KEY, notifyEnabled ? 'on' : 'off');
    if (notifyEnabled) void notifier.enable().then(showNotifyHint);
    else showNotifyHint();
  });
  // 소리는 사용자 동작 뒤에만 낼 수 있어서, 다시 열었을 때는 첫 클릭·키 입력 때 준비한다.
  const unlock = (): void => {
    if (notifyEnabled) notifier.unlockSound();
  };
  document.addEventListener('pointerdown', unlock);
  document.addEventListener('keydown', unlock);
  showNotifyHint();
}

function notify(previous: SessionView[] | null, next: SessionView[]): void {
  notifier.run(
    notifyPlan(needsInputArrivals(previous, next), {
      enabled: notifyEnabled,
      permission: notifier.permission(),
      hidden: document.hidden,
    }),
  );
}

// ── 화면 낭독기 알림 ──────────────────────────────────
function announce(previous: SessionView[] | null, next: SessionView[]): void {
  const alerts = newAlerts(previous, next);
  if (alerts.length > 0) byId('announcer').textContent = alerts.join('. ');
}

type ConnectionState = 'connecting' | 'connected' | 'disconnected';
let connection: ConnectionState = 'connecting';

function setConnection(state: ConnectionState): void {
  connection = state;
  const node = byId('connection');
  node.textContent = t().page[state];
  node.dataset['ok'] = String(state === 'connected');
}

// ── 테마·스킨 ─────────────────────────────────────────
// 테마: 자동이면 OS의 밝은/어두운 설정을 따르고, 고르면 그 값을 기억한다.
// 스킨: 바꾸면 Skin 객체만 바꿔 끼운다(장면·애니메이션은 그대로 이어진다).
const darkQuery = window.matchMedia('(prefers-color-scheme: dark)');
let themeChoice: ThemeChoice = 'auto';
let skinChoice: SkinId = 'office';

function readStored(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // 저장소를 쓸 수 없는 환경(사생활 모드 등)
  }
}

function writeStored(key: string, value: string): void {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // 저장 실패해도 이번 화면에는 적용한다.
  }
}

function applyTheme(): void {
  const id = resolveTheme(themeChoice, darkQuery.matches);
  document.documentElement.dataset['theme'] = id;
  office.setSkin(createSkin(skinChoice, id));
}

function labelThemeOptions(): void {
  const theme = document.getElementById('theme') as HTMLSelectElement | null;
  for (const option of theme?.options ?? []) {
    if (isThemeChoice(option.value)) option.textContent = t().page.themes[option.value];
  }
  const skin = document.getElementById('skin') as HTMLSelectElement | null;
  for (const option of skin?.options ?? []) {
    option.textContent = t().page.skins[option.value as SkinId] ?? option.value;
  }
}

function setupSkin(): void {
  const select = byId('skin') as HTMLSelectElement;
  for (const entry of SKIN_CATALOG) {
    const option = el('option');
    option.value = entry.id;
    select.append(option);
  }
  // 고를 것이 하나뿐이면 바꿀 수 없음을 보여 준다(주방 스킨이 생기면 풀린다)
  select.disabled = SKIN_CATALOG.length < 2;
  skinChoice = readSkin(readStored(SKIN_KEY));
  select.value = skinChoice;
  select.addEventListener('change', () => {
    skinChoice = readSkin(select.value);
    writeStored(SKIN_KEY, skinChoice);
    applyTheme();
  });
}

function setupSettingsMenu(): void {
  const menu = byId('settings') as HTMLDetailsElement;
  // 바깥을 누르거나 Esc로 닫는다
  document.addEventListener('click', (event) => {
    if (menu.open && !menu.contains(event.target as Node)) menu.open = false;
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && menu.open) {
      menu.open = false;
      menu.querySelector('summary')?.focus();
    }
  });
}

function setupTheme(): void {
  const select = byId('theme') as HTMLSelectElement;
  for (const choice of THEME_CHOICES) {
    const option = el('option');
    option.value = choice;
    select.append(option);
  }
  themeChoice = readChoice(readStored(THEME_KEY));
  select.value = themeChoice;
  labelThemeOptions();
  applyTheme();
  select.addEventListener('change', () => {
    if (!isThemeChoice(select.value)) return;
    themeChoice = select.value;
    writeStored(THEME_KEY, themeChoice);
    applyTheme();
  });
  darkQuery.addEventListener('change', () => {
    if (themeChoice === 'auto') applyTheme();
  });
}

// ── 언어 ──────────────────────────────────────────────
const LOCALE_KEY = 'desk-of-agents.locale';
type StaticKey =
  | 'language'
  | 'historyTitle'
  | 'historyFilter'
  | 'historyEmpty'
  | 'sort'
  | 'theme'
  | 'settings'
  | 'skin'
  | 'notify'
  | 'sessions'
  | 'sessionsEmpty'
  | 'messages'
  | 'messagesEmpty'
  | 'unansweredOnly';
const STATIC_KEYS: readonly string[] = [
  'language',
  'historyTitle',
  'historyFilter',
  'historyEmpty',
  'sort',
  'theme',
  'settings',
  'skin',
  'notify',
  'sessions',
  'sessionsEmpty',
  'messages',
  'messagesEmpty',
  'unansweredOnly',
];

function readStoredLocale(): string | null {
  try {
    return window.localStorage.getItem(LOCALE_KEY);
  } catch {
    return null; // 저장소를 쓸 수 없는 환경(사생활 모드 등)
  }
}

function applyLocale(locale: Locale): void {
  setLocale(locale);
  document.documentElement.lang = locale;
  for (const node of document.querySelectorAll<HTMLElement>('[data-i18n]')) {
    const key = node.dataset['i18n'] ?? '';
    if (STATIC_KEYS.includes(key)) node.textContent = t().page[key as StaticKey];
  }
  labelThemeOptions();
  labelSortOptions();
  setConnection(connection);
  showNotifyHint();
  render();
}

function setupLanguage(): void {
  const select = byId('language') as HTMLSelectElement;
  for (const locale of LOCALES) {
    const option = el('option', undefined, LOCALE_NAMES[locale]);
    option.value = locale;
    select.append(option);
  }
  const initial = detectLocale(readStoredLocale(), navigator.languages);
  select.value = initial;
  applyLocale(initial);
  select.addEventListener('change', () => {
    if (!isLocale(select.value)) return;
    try {
      window.localStorage.setItem(LOCALE_KEY, select.value);
    } catch {
      // 저장 실패해도 이번 화면에는 적용한다.
    }
    applyLocale(select.value);
  });
}

function connect(): void {
  const source = new EventSource('/stream');
  source.addEventListener('open', () => setConnection('connected'));
  source.addEventListener('error', () => setConnection('disconnected'));
  source.addEventListener('view', (event) => {
    try {
      const previous = latest?.sessions ?? null;
      latest = JSON.parse((event as MessageEvent<string>).data) as OfficeView;
      announce(previous, latest.sessions);
      notify(previous, latest.sessions);
      pruneArrangement(latest);
      office.update(latest);
      render();
    } catch {
      // 형식이 다른 메시지는 무시한다.
    }
  });
}

setupSettingsMenu();
byId('history-filter').addEventListener('change', renderHistory);
setupArrangement();
setupSkin();
setupTheme();
setupLanguage();
setupNotify();
setupDesks();
byId('unanswered-only').addEventListener('change', render);
connect();
// 대기 시간 표시가 흘러가도록 주기적으로 다시 그린다.
setInterval(render, 15_000);

// 화면 통합 테스트 하네스: 가짜 DOM(happy-dom)에 실제 index.html을 올리고 실제 src/web/index.ts를 돌린다.
// 서버 대신 가짜 EventSource로 화면 데이터를 밀어 넣고, 브라우저 알림·소리·캔버스는 기록만 하는 가짜로 바꾼다.
// Spring으로 치면 @SpringBootTest + 가짜 외부 API: 모듈 하나가 아니라 화면 전체가 맞물려 도는지 본다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { vi } from 'vitest';
import type { OfficeView } from '../../src/shared/view.js';

// happy-dom 환경에서는 import.meta.url이 file: 주소가 아니라 작업 폴더 기준으로 읽는다(테스트는 저장소 루트에서 돈다).
const PAGE = readFileSync(join(process.cwd(), 'src', 'web', 'static', 'index.html'), 'utf-8');

/** 서버 SSE 대신 테스트가 이벤트를 보낸다 */
class FakeEventSource {
  static last: FakeEventSource | null = null;
  private readonly listeners = new Map<string, ((event: MessageEvent<string>) => void)[]>();

  constructor(readonly url: string) {
    FakeEventSource.last = this;
  }

  addEventListener(type: string, listener: (event: MessageEvent<string>) => void): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  emit(type: string, data = ''): void {
    for (const listener of this.listeners.get(type) ?? []) {
      listener(new MessageEvent(type, { data }));
    }
  }
}

/** 띄운 알림을 기록한다. 권한은 테스트가 정한다 */
class FakeNotification {
  static permission: NotificationPermission = 'default';
  static granting: NotificationPermission = 'granted';
  static shown: FakeNotification[] = [];
  static requests = 0;
  private readonly clicks: (() => void)[] = [];
  closed = false;

  constructor(
    readonly title: string,
    readonly options: NotificationOptions = {},
  ) {
    FakeNotification.shown.push(this);
  }

  static async requestPermission(): Promise<NotificationPermission> {
    FakeNotification.requests += 1;
    FakeNotification.permission = FakeNotification.granting;
    return FakeNotification.permission;
  }

  addEventListener(type: string, listener: () => void): void {
    if (type === 'click') this.clicks.push(listener);
  }

  click(): void {
    for (const listener of this.clicks) listener();
  }

  close(): void {
    this.closed = true;
  }
}

/** 소리: 울린 횟수(오실레이터 수)만 센다 */
class FakeAudioContext {
  static oscillators = 0;
  state: AudioContextState = 'running';
  currentTime = 0;
  destination = {};

  resume(): Promise<void> {
    this.state = 'running';
    return Promise.resolve();
  }

  createOscillator(): object {
    FakeAudioContext.oscillators += 1;
    return { frequency: {}, connect: (node: object) => node, start() {}, stop() {} };
  }

  createGain(): object {
    const gain = {
      gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} },
      connect: (node: object) => node,
    };
    return gain;
  }
}

/** 무엇을 그리든 받아 주는 2D 컨텍스트(그림 자체는 골든 스냅샷 테스트가 본다) */
function fakeContext(): CanvasRenderingContext2D {
  const ignore = (): undefined => undefined;
  return new Proxy({} as Record<string | symbol, unknown>, {
    get: (target, key) =>
      key in target ? target[key] : key === 'measureText' ? () => ({ width: 0 }) : ignore,
    set: (target, key, value) => {
      target[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

export interface PageOptions {
  /** 미리 저장해 둔 설정(localStorage) */
  stored?: Record<string, string>;
  /** 브라우저 알림 권한 */
  permission?: NotificationPermission;
  /** 권한을 물으면 사용자가 고를 답 */
  granting?: NotificationPermission;
  /** 현황판 탭이 가려져 있는가 */
  hidden?: boolean;
}

export interface Page {
  /** 서버가 새 화면 데이터를 보낸 것처럼 한다 */
  send(view: OfficeView): void;
  /** SSE 연결이 열리거나 끊긴 것처럼 한다 */
  connection(state: 'open' | 'error'): void;
  byId<T extends HTMLElement = HTMLElement>(id: string): T;
  /** 세션 목록의 이름들(보이는 순서) */
  sessionNames(): string[];
  notifications: typeof FakeNotification.shown;
  notificationRequests(): number;
  beeps(): number;
  /** 체크박스·선택 상자 값을 바꾸고 change를 보낸다 */
  choose(id: string, value: string | boolean): void;
}

let hidden = false;

export async function openPage(options: PageOptions = {}): Promise<Page> {
  vi.resetModules();
  // 실제 페이지 구조를 그대로 쓴다(스크립트·스타일 태그만 뺀다)
  const parsed = new DOMParser().parseFromString(
    PAGE.replace(/<link[^>]*>|<script[^>]*><\/script>/g, ''),
    'text/html',
  );
  document.head.replaceChildren(
    ...[...parsed.head.childNodes].map((n) => document.importNode(n, true)),
  );
  document.body.replaceChildren(
    ...[...parsed.body.childNodes].map((n) => document.importNode(n, true)),
  );
  document.documentElement.lang = parsed.documentElement.lang;

  window.localStorage.clear();
  for (const [key, value] of Object.entries(options.stored ?? {})) {
    window.localStorage.setItem(key, value);
  }

  FakeEventSource.last = null;
  FakeNotification.permission = options.permission ?? 'default';
  FakeNotification.granting = options.granting ?? 'granted';
  FakeNotification.shown = [];
  FakeNotification.requests = 0;
  FakeAudioContext.oscillators = 0;
  hidden = options.hidden ?? false;
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });

  vi.stubGlobal('EventSource', FakeEventSource);
  vi.stubGlobal('Notification', FakeNotification);
  vi.stubGlobal('AudioContext', FakeAudioContext);
  vi.stubGlobal('requestAnimationFrame', () => 0);
  vi.stubGlobal(
    'matchMedia',
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener() {},
        removeEventListener() {},
      }) as unknown as MediaQueryList,
  );
  HTMLCanvasElement.prototype.getContext = (() =>
    fakeContext()) as unknown as HTMLCanvasElement['getContext'];

  await import('../../src/web/index.js');

  const source = FakeEventSource.last as FakeEventSource | null;
  if (!source) throw new Error('화면이 /stream에 연결하지 않았습니다');
  const byId = <T extends HTMLElement = HTMLElement>(id: string): T => {
    const node = document.getElementById(id);
    if (!node) throw new Error(`#${id} 없음`);
    return node as T;
  };

  return {
    send: (view) => source.emit('view', JSON.stringify(view)),
    connection: (state) => source.emit(state),
    byId,
    sessionNames: () =>
      [...byId('sessions').querySelectorAll('.session .name')].map((n) => n.textContent ?? ''),
    get notifications() {
      return FakeNotification.shown;
    },
    notificationRequests: () => FakeNotification.requests,
    beeps: () => FakeAudioContext.oscillators,
    choose: (id, value) => {
      const node = byId<HTMLInputElement | HTMLSelectElement>(id);
      if (typeof value === 'boolean') (node as HTMLInputElement).checked = value;
      else node.value = value;
      node.dispatchEvent(new Event('change', { bubbles: true }));
    },
  };
}

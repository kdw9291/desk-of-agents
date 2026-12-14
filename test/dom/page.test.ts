// @vitest-environment happy-dom
// 화면 통합 테스트: 실제 index.html + 실제 src/web/index.ts를 가짜 서버 이벤트로 돌린다.
// 지금까지 브라우저에서 손으로 확인하던 흐름(목록, 알림, 설정, 숨기기, 언어)을 자동으로 지킨다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HistoryKind, OfficeView } from '../../src/shared/view.js';
import { message, NOW, session, view } from '../web/view-fixtures.js';
import { openPage, type Page } from './harness.js';

beforeEach(() => {
  // 대기 시간 다시 그리기(15초)·강조 해제 타이머가 다음 테스트로 새지 않게
  vi.useFakeTimers({ toFake: ['setInterval', 'setTimeout', 'clearInterval', 'clearTimeout'] });
});

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const KO = { 'desk-of-agents.locale': 'ko' };

describe('세션 목록', () => {
  it('서버가 보낸 세션을 상태 칩과 함께 보여 주고, 입력 필요 개수를 탭 제목에 붙인다', async () => {
    // given
    const page = await openPage({ stored: KO });
    // when
    page.send(
      view([
        session('a', { name: 'api', status: 'working' }),
        session('b', { name: 'web', status: 'needs_input' }),
      ]),
    );
    // then
    expect(page.sessionNames()).toEqual(['api', 'web']);
    const chips = [...page.byId('sessions').querySelectorAll('.chip')].map((c) => c.textContent);
    expect(chips).toEqual(['작업 중', '입력 필요']);
    expect(page.byId('sessions-empty').hidden).toBe(true);
    expect(document.title).toBe('(1) desk-of-agents');
  });

  it('세션 이름에 HTML이 들어 있어도 글자로만 보여 준다', async () => {
    // given
    const page = await openPage({ stored: KO });
    // when
    page.send(view([session('x', { name: '<img src=x onerror=alert(1)>' })]));
    // then
    expect(page.sessionNames()).toEqual(['<img src=x onerror=alert(1)>']);
    expect(page.byId('sessions').querySelector('img')).toBeNull();
  });

  it('연결 상태를 보여 준다', async () => {
    // given
    const page = await openPage({ stored: KO });
    // when
    page.connection('open');
    // then
    expect(page.byId('connection').textContent).toBe('연결됨');
    expect(page.byId('connection').dataset['ok']).toBe('true');
  });
});

describe('숨기기', () => {
  it('숨긴 세션은 목록에서 빠지고, 다시 보이기를 누르면 돌아온다', async () => {
    // given
    const page = await openPage({ stored: KO });
    page.send(view([session('a', { name: 'api' }), session('b', { name: 'web' })]));
    // when
    page.byId('sessions').querySelector<HTMLButtonElement>('[data-hide="a"]')?.click();
    // then
    expect(page.sessionNames()).toEqual(['web']);
    expect(page.byId('show-hidden').hidden).toBe(false);
    expect(page.byId('show-hidden').textContent).toBe('숨긴 세션 1개 보이기');
    expect(window.localStorage.getItem('desk-of-agents.hidden')).toBe('["a"]');
    // when
    page.byId('show-hidden').click();
    // then
    expect(page.sessionNames()).toEqual(['api', 'web']);
  });
});

describe('메시지 목록', () => {
  it('답 안 된 것만 고르면 답한 메시지는 빠진다', async () => {
    // given
    const page = await openPage({ stored: KO });
    page.send(
      view(
        [session('a'), session('b')],
        [
          message('m1', 'a', 'b', { summary: '답 대기 중', reply: 'awaiting' }),
          message('m2', 'b', 'a', { summary: '답 받음', reply: 'replied' }),
        ],
      ),
    );
    expect(page.byId('messages').children).toHaveLength(2);
    // when
    page.choose('unanswered-only', true);
    // then
    const lines = [...page.byId('messages').querySelectorAll('.message-line')];
    expect(lines.map((l) => l.textContent).join(' ')).toContain('답 대기 중');
    expect(lines).toHaveLength(1);
  });
});

describe('입력 필요 알림', () => {
  const working = view([session('a', { name: 'api', status: 'working' })]);
  const waiting = view([
    session('a', {
      name: 'api',
      status: 'needs_input',
      pending: { name: 'Bash', target: 'npm test' },
    }),
  ]);
  const notifyOn = { ...KO, 'desk-of-agents.notify': 'on' };

  it('다른 탭을 보는 중에 입력 필요로 바뀌면 알림과 소리를 내고, 알림을 누르면 그 줄로 간다', async () => {
    // given
    const page = await openPage({ stored: notifyOn, permission: 'granted', hidden: true });
    document.dispatchEvent(new Event('pointerdown')); // 소리 준비(사용자 동작)
    page.send(working);
    // when
    page.send(waiting);
    // then
    expect(page.notifications.map((n) => [n.title, n.options.body])).toEqual([
      ['api: 입력이 필요합니다', 'Bash · npm test'],
    ]);
    expect(page.beeps()).toBeGreaterThan(0);
    // when
    page.notifications[0]?.click();
    // then
    const row = page.byId('sessions').querySelector<HTMLElement>('[data-id="a"]');
    expect(document.activeElement).toBe(row);
    expect(row?.classList.contains('flash')).toBe(true);
    expect(page.notifications[0]?.closed).toBe(true);
  });

  it('현황판을 보고 있으면 알림 없이 소리만 낸다', async () => {
    // given
    const page = await openPage({ stored: notifyOn, permission: 'granted', hidden: false });
    document.dispatchEvent(new Event('pointerdown'));
    page.send(working);
    // when
    page.send(waiting);
    // then
    expect(page.notifications).toHaveLength(0);
    expect(page.beeps()).toBeGreaterThan(0);
  });

  it('처음 연 화면에서 이미 기다리던 세션이나, 같은 대기의 반복은 알리지 않는다', async () => {
    // given
    const page = await openPage({ stored: notifyOn, permission: 'granted', hidden: true });
    // when
    page.send(waiting);
    page.send(waiting);
    // then
    expect(page.notifications).toHaveLength(0);
  });

  it('꺼져 있으면 아무것도 하지 않는다', async () => {
    // given
    const page = await openPage({ stored: KO, permission: 'granted', hidden: true });
    document.dispatchEvent(new Event('pointerdown'));
    page.send(working);
    // when
    page.send(waiting);
    // then
    expect(page.notifications).toHaveLength(0);
    expect(page.beeps()).toBe(0);
  });

  it('켜면 권한을 묻고 저장하며, 허용하지 않으면 소리만 낸다고 안내한다', async () => {
    // given
    const page = await openPage({ stored: KO, permission: 'default', granting: 'denied' });
    expect(page.byId('notify-hint').hidden).toBe(true);
    // when
    page.choose('notify', true);
    await vi.waitFor(() => expect(page.byId('notify-hint').hidden).toBe(false));
    // then
    expect(page.notificationRequests()).toBe(1);
    expect(window.localStorage.getItem('desk-of-agents.notify')).toBe('on');
    expect(page.byId('notify-hint').textContent).toBe(
      '브라우저 알림이 허용되지 않아 소리만 냅니다',
    );
  });
});

describe('언어', () => {
  it('영어로 바꾸면 제목과 상태 칩이 영어가 되고 선택을 기억한다', async () => {
    // given
    const page = await openPage({ stored: KO });
    page.send(view([session('a', { status: 'working' })]));
    // when
    page.choose('language', 'en');
    // then
    expect(document.documentElement.lang).toBe('en');
    expect(document.querySelector('[data-i18n="sessions"]')?.textContent).toBe('Sessions');
    expect(page.byId('sessions').querySelector('.chip')?.textContent).toBe('Working');
    expect(window.localStorage.getItem('desk-of-agents.locale')).toBe('en');
  });
});

describe('목록에서 세션 열기', () => {
  it('열 수 있는 세션 줄에 열기 버튼이 있고, 누르면 그 세션 id로 열기를 요청한다', async () => {
    // given
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('token')
        ? new Response(JSON.stringify({ token: 't' }))
        : new Response(JSON.stringify({ ok: true })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const page = await openPage({ stored: KO });
    page.send(
      view([
        session('a', { name: 'api', open: { action: 'focus', reason: null } }),
        session('b', { name: 'old', status: 'ended', open: { action: 'resume', reason: null } }),
        session('c', { name: 'bg', open: { action: 'none', reason: 'no_window' } }),
      ]),
    );
    const buttons = [...page.byId('sessions').querySelectorAll<HTMLButtonElement>('[data-open]')];
    // then
    expect(buttons.map((b) => [b.dataset['open'], b.textContent])).toEqual([
      ['a', '열기'],
      ['b', '이어 열기'],
    ]);
    expect(buttons[0]?.getAttribute('aria-label')).toBe('api 창 열기');
    // when
    buttons[1]?.click();
    // then
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => u === '/api/open')).toBe(true),
    );
    const [, init] = fetchMock.mock.calls.find(([u]) => u === '/api/open') as unknown as [
      string,
      RequestInit,
    ];
    expect(JSON.parse(String(init.body))).toEqual({ sessionId: 'b' });
  });
});

describe('최근 이력', () => {
  /** 오래된 것부터 n줄. kinds를 돌아가며 쓴다 */
  function historyView(n: number, kinds: HistoryKind[] = ['done']): OfficeView {
    return {
      ...view([session('a', { name: 'api' })]),
      history: Array.from({ length: n }, (_, i) => ({
        id: `h${i}`,
        at: NOW - (n - i) * 1000,
        sessionId: 'a',
        name: 'api',
        kind: kinds[i % kinds.length] ?? 'done',
        detail: `#${i}`,
        waitedMs: null,
        to: null,
      })),
    };
  }

  function shownIds(page: Page): string[] {
    return [...page.byId('history').querySelectorAll('.history-row')].map(
      (row) => row.querySelector('.history-text')?.textContent ?? '',
    );
  }

  it('한 쪽에 20줄씩 보여 주고 다음·이전으로 넘긴다', async () => {
    // given
    const page = await openPage({ stored: KO });
    page.send(historyView(45));
    // then
    expect(page.byId('history').children).toHaveLength(20);
    expect(page.byId('history-pager').hidden).toBe(false);
    expect(page.byId('history-page').textContent).toBe('1 / 3쪽');
    expect(page.byId<HTMLButtonElement>('history-prev').disabled).toBe(true);
    // when
    page.byId('history-next').click();
    page.byId('history-next').click();
    // then
    expect(page.byId('history-page').textContent).toBe('3 / 3쪽');
    expect(page.byId('history').children).toHaveLength(5);
    expect(page.byId<HTMLButtonElement>('history-next').disabled).toBe(true);
    // when
    page.byId('history-prev').click();
    // then
    expect(page.byId('history-page').textContent).toBe('2 / 3쪽');
  });

  it('20줄 이하면 쪽 넘기기를 숨긴다', async () => {
    // given
    const page = await openPage({ stored: KO });
    // when
    page.send(historyView(20));
    // then
    expect(page.byId('history-pager').hidden).toBe(true);
  });

  it('2쪽을 보는 중에 새 이력이 와도 보던 줄이 그대로이고, 누르면 최신으로 돌아간다', async () => {
    // given
    const page = await openPage({ stored: KO });
    page.send(historyView(45));
    page.byId('history-next').click();
    const before = shownIds(page);
    // when
    page.send(historyView(48));
    // then
    expect(shownIds(page)).toEqual(before);
    expect(page.byId('history-newer').hidden).toBe(false);
    expect(page.byId('history-newer').textContent).toBe('새 이력 3건 — 최신으로');
    // when
    page.byId('history-newer').click();
    // then
    expect(page.byId('history-page').textContent).toBe('1 / 3쪽');
    expect(page.byId('history-newer').hidden).toBe(true);
  });

  it('책상이 사라진 종료 세션도 이력의 종료 줄에서 이어 열 수 있다', async () => {
    // given
    const fetchMock = vi.fn(async (url: string) =>
      url.endsWith('token')
        ? new Response(JSON.stringify({ token: 't' }))
        : new Response(JSON.stringify({ ok: true })),
    );
    vi.stubGlobal('fetch', fetchMock);
    const page = await openPage({ stored: KO });
    const base = historyView(2, ['started', 'ended']);
    // when: 서버가 이어 열 수 있다고 알려 준 세션
    page.send({ ...base, sessions: [], resumable: ['a'] });
    const button = page.byId('history').querySelector<HTMLButtonElement>('[data-resume]');
    // then
    expect(button?.textContent).toBe('이어 열기');
    expect(button?.closest<HTMLElement>('.history-row')?.dataset['kind']).toBe('ended');
    // when
    button?.click();
    // then
    await vi.waitFor(() =>
      expect(fetchMock.mock.calls.some(([u]) => u === '/api/open')).toBe(true),
    );
    // when: 서버가 잊으면 버튼이 사라진다
    page.send({ ...base, sessions: [], resumable: [] });
    // then
    expect(page.byId('history').querySelector('[data-resume]')).toBeNull();
  });

  it('종류 필터를 고르면 그 종류만 1쪽부터 보여 준다', async () => {
    // given
    const page = await openPage({ stored: KO });
    page.send(historyView(45, ['done', 'ended', 'message_sent']));
    page.byId('history-next').click();
    // when
    page.choose('history-kind', 'endings');
    // then
    const kinds = [...page.byId('history').querySelectorAll<HTMLElement>('.history-row')].map(
      (row) => row.dataset['kind'],
    );
    expect(new Set(kinds)).toEqual(new Set(['ended']));
    expect(page.byId('history-pager').hidden).toBe(true);
    const labels = [...page.byId<HTMLSelectElement>('history-kind').options].map((o) => o.text);
    expect(labels).toEqual(['전체', '입력 필요', '메시지', '종료·실패']);
  });
});

describe('배경 사진', () => {
  afterEach(() => vi.restoreAllMocks());

  /** 사진 고르기: 브라우저 디코딩·인코딩은 가짜로 바꾸고, 줄인 크기와 저장만 본다 */
  function stubEncoding(): { sizes: string[] } {
    const sizes: string[] = [];
    vi.stubGlobal('createImageBitmap', async () => ({ width: 4032, height: 3024, close() {} }));
    vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockImplementation(function (
      this: HTMLCanvasElement,
      type?: string,
    ) {
      sizes.push(`${this.width}x${this.height}`);
      return `data:${type ?? 'image/png'};base64,AAAA`;
    });
    return { sizes };
  }

  function pick(page: Page): void {
    const input = page.byId<HTMLInputElement>('photo-file');
    Object.defineProperty(input, 'files', {
      configurable: true,
      value: [new Blob(['x'], { type: 'image/jpeg' })],
    });
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }

  const PHOTO_CONTROLS = ['photo-clear', 'photo-fit', 'photo-blur', 'photo-veil', 'photo-pixelate'];

  it('사진이 없으면 고르기만 할 수 있다', async () => {
    // when
    const page = await openPage({ stored: KO });
    // then
    expect(page.byId<HTMLInputElement>('photo-file').disabled).toBe(false);
    for (const id of PHOTO_CONTROLS) {
      expect(page.byId<HTMLInputElement>(id).disabled).toBe(true);
    }
  });

  it('고른 사진을 긴 변 1440px WebP로 줄여 이 브라우저에만 저장한다', async () => {
    // given
    const { sizes } = stubEncoding();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const page = await openPage({ stored: KO });
    // when
    pick(page);
    // then
    await vi.waitFor(() =>
      expect(window.localStorage.getItem('desk-of-agents.photo')).toBe(
        'data:image/webp;base64,AAAA',
      ),
    );
    expect(sizes).toEqual(['1440x1080']);
    expect(fetchMock).not.toHaveBeenCalled();
    for (const id of PHOTO_CONTROLS) {
      expect(page.byId<HTMLInputElement>(id).disabled).toBe(false);
    }
  });

  it('읽을 수 없는 사진이면 이유를 보여 주고 저장하지 않는다', async () => {
    // given
    vi.stubGlobal('createImageBitmap', async () => {
      throw new Error('HEIC');
    });
    const page = await openPage({ stored: KO });
    // when
    pick(page);
    // then
    await vi.waitFor(() => expect(page.byId('photo-error').hidden).toBe(false));
    expect(page.byId('photo-error').textContent).toBe(
      '이 사진을 읽을 수 없습니다(다른 형식으로 저장해 보세요)',
    );
    expect(window.localStorage.getItem('desk-of-agents.photo')).toBeNull();
  });

  it('저장된 사진과 설정을 불러오고, 바꾸면 저장하며, 지우면 사진만 지운다', async () => {
    // given
    const page = await openPage({
      stored: {
        ...KO,
        'desk-of-agents.photo': 'data:image/webp;base64,AAAA',
        'desk-of-agents.photo-settings': JSON.stringify({
          fit: 'contain',
          blur: 6,
          veil: 40,
          pixelate: false,
        }),
      },
    });
    // then
    expect(page.byId<HTMLSelectElement>('photo-fit').value).toBe('contain');
    expect(page.byId<HTMLInputElement>('photo-blur').value).toBe('6');
    expect(page.byId<HTMLInputElement>('photo-veil').value).toBe('40');
    expect(page.byId<HTMLInputElement>('photo-pixelate').checked).toBe(false);
    expect(page.byId<HTMLInputElement>('photo-clear').disabled).toBe(false);
    // when
    page.choose('photo-blur', '10');
    page.choose('photo-pixelate', true);
    // then
    expect(JSON.parse(window.localStorage.getItem('desk-of-agents.photo-settings') ?? '')).toEqual({
      fit: 'contain',
      blur: 10,
      veil: 40,
      pixelate: true,
    });
    // when
    page.byId('photo-clear').click();
    // then
    expect(window.localStorage.getItem('desk-of-agents.photo')).toBeNull();
    expect(page.byId<HTMLInputElement>('photo-clear').disabled).toBe(true);
  });

  it('저장된 값이 우리 형식이 아니면 무시한다', async () => {
    // when
    const page = await openPage({
      stored: { ...KO, 'desk-of-agents.photo': 'data:image/svg+xml;base64,PHN2Zz4=' },
    });
    // then
    expect(page.byId<HTMLInputElement>('photo-clear').disabled).toBe(true);
  });

  it('영어로 바꾸면 맞추기 선택지 이름도 바뀐다', async () => {
    // given
    const page = await openPage({ stored: KO });
    // when
    page.choose('language', 'en');
    // then
    const labels = [...page.byId<HTMLSelectElement>('photo-fit').options].map((o) => o.text);
    expect(labels).toEqual(['Fill', 'Show all']);
    expect(document.querySelector('[data-i18n="photo"]')?.textContent).toBe('Background photo');
  });
});

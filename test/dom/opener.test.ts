// @vitest-environment happy-dom
// 책상 클릭 → 열기 요청: 화면 토큰을 받아 세션 id만 보내고, 실패하면 이유를 보여 주는지 본다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OPEN_PATH, PAGE_TOKEN_HEADER, PAGE_TOKEN_PATH } from '../../src/shared/config.js';
import type { SessionView } from '../../src/shared/view.js';
import { setupOpener } from '../../src/web/dom/opener.js';
import { setLocale } from '../../src/web/i18n.js';
import { session as fixture } from '../web/view-fixtures.js';

type Reply = { status: number; body: unknown };

function session(overrides: Partial<SessionView> = {}): SessionView {
  return fixture('abc', { name: 'lab', ...overrides });
}

let replies: Reply[];
let tokens: string[];
const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
  if (url === PAGE_TOKEN_PATH) {
    return new Response(JSON.stringify({ token: tokens.shift() ?? 'last' }));
  }
  const next = replies.shift() ?? { status: 200, body: { ok: true } };
  void init;
  return new Response(JSON.stringify(next.body), { status: next.status });
});

beforeEach(() => {
  document.body.replaceChildren();
  const notice = document.createElement('p');
  notice.id = 'open-notice';
  notice.hidden = true;
  document.body.append(notice);
  replies = [];
  tokens = ['t1', 't2'];
  fetchMock.mockClear();
  vi.stubGlobal('fetch', fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  setLocale('ko');
});

const notice = (): HTMLElement => document.getElementById('open-notice') as HTMLElement;

function openCalls() {
  return fetchMock.mock.calls.filter(([url]) => url === OPEN_PATH);
}

describe('setupOpener', () => {
  it('화면 토큰을 헤더에 붙여 세션 id만 보낸다', async () => {
    // when
    await setupOpener().open(session());
    // then
    const [, init] = openCalls()[0] ?? [];
    expect(init?.method).toBe('POST');
    expect((init?.headers as Record<string, string>)[PAGE_TOKEN_HEADER]).toBe('t1');
    expect(JSON.parse(String(init?.body))).toEqual({ sessionId: 'abc' });
    expect(notice().hidden).toBe(true);
  });

  it('열 수 없는 세션은 요청하지 않는다', async () => {
    // when
    await setupOpener().open(session({ open: { action: 'none', reason: 'no_window' } }));
    // then
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('실패하면 이유를 화면 아래에 보여 준다', async () => {
    // given
    replies = [{ status: 200, body: { ok: false, reason: 'not_in_front' } }];
    // when
    await setupOpener().open(session());
    // then
    expect(notice().hidden).toBe(false);
    expect(notice().textContent).toBe('Windows가 창 전환을 막았습니다. 작업 표시줄을 확인하세요');
  });

  it('서버가 다시 켜져 토큰이 바뀌었으면(401) 새 토큰으로 한 번 더 보낸다', async () => {
    // given
    replies = [{ status: 401, body: {} }];
    // when
    await setupOpener().open(session());
    // then
    const calls = openCalls();
    expect(calls).toHaveLength(2);
    expect((calls[1]?.[1]?.headers as Record<string, string>)[PAGE_TOKEN_HEADER]).toBe('t2');
    expect(notice().hidden).toBe(true);
  });

  it('새 창에서 이어 열 때는 여는 중이라고 알린다', async () => {
    // when
    await setupOpener().open(session({ open: { action: 'resume', reason: null } }));
    // then
    expect(notice().textContent).toBe('lab: 새 창에서 여는 중');
  });

  it('모르는 이유나 연결 실패도 문구로 바꾼다(영어)', async () => {
    // given
    setLocale('en');
    replies = [{ status: 200, body: { ok: false, reason: '<img src=x>' } }];
    // when
    await setupOpener().open(session());
    // then
    expect(notice().textContent).toBe('Could not open the window');
    // when: 서버 꺼짐
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await setupOpener().open(session());
    // then
    expect(notice().textContent).toBe('Cannot reach the dashboard server');
  });
});

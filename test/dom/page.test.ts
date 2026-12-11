// @vitest-environment happy-dom
// 화면 통합 테스트: 실제 index.html + 실제 src/web/index.ts를 가짜 서버 이벤트로 돌린다.
// 지금까지 브라우저에서 손으로 확인하던 흐름(목록, 알림, 설정, 숨기기, 언어)을 자동으로 지킨다.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { message, session, view } from '../web/view-fixtures.js';
import { openPage } from './harness.js';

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

import { beforeEach, describe, expect, it } from 'vitest';
import { setLocale } from '../../src/web/i18n.js';
import { needsInputArrivals, notifyPlan } from '../../src/web/notify.js';
import { session } from './view-fixtures.js';

describe('needsInputArrivals', () => {
  it('처음 받은 화면에서는 이미 기다리던 세션을 알리지 않는다', () => {
    // then
    expect(needsInputArrivals(null, [session('a', { status: 'needs_input' })])).toEqual([]);
  });

  it('입력 필요로 새로 바뀐 세션만 고른다', () => {
    // given
    const prev = [
      session('a', { status: 'working' }),
      session('b', { status: 'needs_input' }),
      session('c', { status: 'idle' }),
    ];
    const next = [
      session('a', { status: 'needs_input' }),
      session('b', { status: 'needs_input' }),
      session('c', { status: 'working' }),
      session('d', { status: 'needs_input' }),
    ];
    // then
    expect(needsInputArrivals(prev, next).map((s) => s.id)).toEqual(['a', 'd']);
  });
});

describe('notifyPlan', () => {
  beforeEach(() => setLocale('ko'));
  const arrivals = [
    session('a', {
      name: 'api',
      status: 'needs_input',
      pending: { name: 'Bash', target: 'npm test' },
    }),
  ];
  const base = { enabled: true, permission: 'granted' as const, hidden: true };

  it('꺼져 있거나 새로 기다리는 세션이 없으면 아무것도 안 한다', () => {
    // then
    expect(notifyPlan(arrivals, { ...base, enabled: false })).toEqual({
      notifications: [],
      sound: false,
    });
    expect(notifyPlan([], base)).toEqual({ notifications: [], sound: false });
  });

  it('탭을 안 보고 있고 권한이 있으면 세션마다 알림과 소리', () => {
    // when
    const plan = notifyPlan(arrivals, base);
    // then
    expect(plan.sound).toBe(true);
    expect(plan.notifications).toEqual([
      { tag: 'a', title: 'api: 입력이 필요합니다', body: 'Bash · npm test' },
    ]);
  });

  it('탭을 보고 있거나 권한이 없으면 소리만', () => {
    // then
    expect(notifyPlan(arrivals, { ...base, hidden: false })).toEqual({
      notifications: [],
      sound: true,
    });
    expect(notifyPlan(arrivals, { ...base, permission: 'denied' })).toEqual({
      notifications: [],
      sound: true,
    });
    expect(notifyPlan(arrivals, { ...base, permission: 'unsupported' })).toEqual({
      notifications: [],
      sound: true,
    });
  });

  it('기다리는 도구를 모르면 본문은 비워 둔다', () => {
    // when
    const plan = notifyPlan([session('b', { name: 'web', status: 'needs_input' })], base);
    // then
    expect(plan.notifications[0]).toEqual({ tag: 'b', title: 'web: 입력이 필요합니다', body: '' });
  });
});

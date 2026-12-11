import { describe, expect, it } from 'vitest';
import { DONE_HOLD_MS, STALE_AFTER_MS } from '../../src/core/constants.js';
import { derive } from '../../src/core/derive.js';
import { displayName, newSession, type SessionFacts } from '../../src/core/facts.js';

const T0 = 1_000_000;

function facts(overrides: Partial<SessionFacts> = {}): SessionFacts {
  return { ...newSession('s1', T0), lastEventAt: T0, ...overrides };
}

const tool = { toolUseId: 't1', name: 'Bash', target: 'ls', startedAt: T0 };
const permission = { key: 'Bash:h', name: 'Bash', target: 'ls', since: T0, agentId: null };

describe('derive 우선순위', () => {
  it.each<[string, Partial<SessionFacts>, number, string]>([
    ['처음 본 세션(턴 없음)', {}, T0, 'idle'],
    ['열린 턴', { turnOpen: true }, T0, 'working'],
    ['열린 도구 호출', { openTools: new Map([['t1', tool]]) }, T0, 'working'],
    ['백그라운드 작업만 돎', { backgroundRunning: 1, turnEndedAt: T0 }, T0, 'working'],
    ['권한 대기', { turnOpen: true, pendingPermissions: [permission] }, T0, 'needs_input'],
    ['MCP 입력 대기', { pendingElicitationSince: T0 }, T0, 'needs_input'],
    ['턴이 방금 끝남', { turnEndedAt: T0 }, T0 + 1000, 'done'],
    ['DONE_HOLD 경과', { turnEndedAt: T0 }, T0 + DONE_HOLD_MS, 'idle'],
    ['중단됨', { turnEndedAt: T0, interrupted: true }, T0, 'idle'],
    [
      'API 오류로 끝남',
      { turnEndedAt: T0, failure: { error: 'rate_limit' } },
      T0 + DONE_HOLD_MS * 2,
      'failed',
    ],
    ['종료', { ended: { reason: 'exit', at: T0 }, turnOpen: true }, T0, 'ended'],
    ['복원 직후', { restored: true, turnOpen: true }, T0, 'stale'],
    ['복원 직후(쉬는 세션도)', { restored: true }, T0, 'stale'],
    ['working인데 30분 넘게 조용함', { turnOpen: true }, T0 + STALE_AFTER_MS + 1, 'stale'],
    [
      'needs_input인데 30분 넘게 조용함',
      { pendingPermissions: [permission] },
      T0 + STALE_AFTER_MS + 1,
      'stale',
    ],
    [
      '쉬는 세션은 오래 조용해도 stale이 아님',
      { turnEndedAt: T0 },
      T0 + STALE_AFTER_MS * 2,
      'idle',
    ],
    [
      'reconcile 확인이 있으면 stale이 아님',
      { turnOpen: true, confirmedAt: T0 + STALE_AFTER_MS },
      T0 + STALE_AFTER_MS + 1,
      'working',
    ],
  ])('%s → %s', (_name, overrides, now, expected) => {
    // then
    expect(derive(facts(overrides), now)).toBe(expected);
  });

  it('종료가 권한 대기보다 우선한다', () => {
    // given
    const f = facts({ pendingPermissions: [permission], ended: { reason: 'x', at: T0 } });
    // then
    expect(derive(f, T0)).toBe('ended');
  });

  it('권한 대기가 실패 표시보다 우선한다', () => {
    // given
    const f = facts({ pendingPermissions: [permission], failure: { error: 'x' } });
    // then
    expect(derive(f, T0)).toBe('needs_input');
  });
});

describe('displayName', () => {
  it.each<[Partial<SessionFacts>, string]>([
    [{ title: 'lab-c', agentName: 'x', cwd: '/a/b' }, 'lab-c'],
    [{ agentName: '멤버십 작업', cwd: '/a/b' }, '멤버십 작업'],
    [{ cwd: 'C:\\work\\desk' }, 'desk'],
    [{ cwd: '/home/u/proj/' }, 'proj'],
    [{}, 's1'],
  ])('%o → %s', (overrides, expected) => {
    // then
    expect(displayName(facts(overrides))).toBe(expected);
  });
});

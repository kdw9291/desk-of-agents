import { describe, expect, it } from 'vitest';
import {
  ENDED_PRUNE_MS,
  RECONCILE_GRACE_MS,
  STALE_AFTER_MS,
  SUBAGENT_HOLD_MS,
} from '../../src/core/constants.js';
import type { AgentObservation } from '../../src/core/reconcile.js';
import { reduce, type OfficeState } from '../../src/core/reduce.js';
import { T0, ev, run, session, status, tool } from './helpers.js';

const LATER = T0 + RECONCILE_GRACE_MS + 1000;

function obs(overrides: Partial<AgentObservation> = {}): AgentObservation {
  return {
    sessionId: 's1',
    name: null,
    cwd: null,
    status: 'idle',
    backgroundState: null,
    ...overrides,
  };
}

function reconcile(state: OfficeState, agents: AgentObservation[], now = LATER): OfficeState {
  return reduce(state, { type: 'reconcile', agents }, now);
}

const prompt = ev('UserPromptSubmit');
const pre = ev('PreToolUse', { at: T0 + 10, toolUseId: 't1', tool: tool('Bash', 'ping') });
const permission = ev('PermissionRequest', { at: T0 + 10, tool: tool('Bash', 'ping') });

describe('reconcile', () => {
  it('hook에서 pid를 못 받은 세션은 목록의 pid를 쓰고, 받은 세션은 hook 값을 지킨다', () => {
    // then
    expect(session(reconcile(run([prompt]), [obs({ pid: 77 })])).pid).toBe(77);
    const withHook = run([ev('UserPromptSubmit', { pid: 5 })]);
    expect(session(reconcile(withHook, [obs({ pid: 77 })])).pid).toBe(5);
  });

  it('목록에 있으면 확인 시각과 이름을 갱신한다', () => {
    // when
    const state = reconcile(run([prompt]), [obs({ status: 'busy', name: '멤버십 작업' })]);
    // then
    expect(session(state)).toMatchObject({
      confirmedAt: LATER,
      agentName: '멤버십 작업',
      seenByReconciler: true,
    });
  });

  it('목록에 있으면 오래 조용한 working도 stale이 아니다', () => {
    // given
    const late = T0 + STALE_AFTER_MS + 1000;
    // when
    const state = reconcile(run([prompt]), [obs({ status: 'busy' })], late);
    // then
    expect(status(state, late + 1)).toBe('working');
  });

  it('status=idle인데 턴·도구가 열려 있으면 Esc 중단으로 보고 idle로 만든다', () => {
    // when
    const state = reconcile(run([prompt, pre]), [obs({ status: 'idle' })]);
    // then
    expect(session(state)).toMatchObject({
      turnOpen: false,
      interrupted: true,
      turnEndedAt: LATER,
    });
    expect(status(state, LATER)).toBe('idle');
  });

  it('status=idle이어도 권한 대기는 남긴다(거부 뒤에도 입력을 기다리는 중)', () => {
    // when
    const state = reconcile(run([prompt, pre, permission]), [obs({ status: 'idle' })]);
    // then
    expect(status(state, LATER)).toBe('needs_input');
  });

  it('status=busy이면 오래된 권한 대기를 푼다(승인 뒤 실행 중)', () => {
    // when
    const state = reconcile(run([prompt, pre, permission]), [obs({ status: 'busy' })]);
    // then
    expect(session(state).pendingPermissions).toEqual([]);
    expect(status(state, LATER)).toBe('working');
  });

  it('status=busy인데 hook을 놓쳐 쉬는 것으로 보이면 working으로 만든다', () => {
    // when
    const state = reconcile(run([ev('SessionStart', { source: 'startup', promptId: undefined })]), [
      obs({ status: 'busy' }),
    ]);
    // then
    expect(status(state, LATER)).toBe('working');
  });

  it('status=waiting이면 대기가 없을 때 출처 미상 대기를 추가한다', () => {
    // when
    const state = reconcile(run([prompt]), [obs({ status: 'waiting' })]);
    // then
    expect(status(state, LATER)).toBe('needs_input');
  });

  it('백그라운드 state=done이면 백그라운드 작업을 끝난 것으로 본다', () => {
    // given
    const stop = ev('Stop', {
      at: T0 + 20,
      backgroundTasks: [{ id: 'b', type: 'shell', status: 'running' }],
    });
    // when
    const state = reconcile(run([prompt, stop]), [
      obs({ status: 'idle', backgroundState: 'done' }),
    ]);
    // then
    expect(session(state).backgroundRunning).toBe(0);
    expect(status(state, LATER)).toBe('done');
  });

  it('목록에서 본 세션이 사라지면 ended(vanished)', () => {
    // given
    const seen = reconcile(run([prompt]), [obs({ status: 'busy' })]);
    // when
    const state = reconcile(seen, [], LATER + 10_000);
    // then
    expect(status(state, LATER + 10_000)).toBe('ended');
    expect(session(state).ended?.reason).toBe('vanished');
  });

  it('목록에서 본 적 없는 세션은 목록에 없어도 종료로 보지 않는다', () => {
    // when
    const state = reconcile(run([prompt]), []);
    // then
    expect(status(state, LATER)).toBe('working');
  });

  it('마지막 이벤트 후 grace 안의 관찰은 보정에 쓰지 않는다', () => {
    // when
    const state = reconcile(
      run([prompt, pre]),
      [obs({ status: 'idle' })],
      T0 + 10 + RECONCILE_GRACE_MS - 1,
    );
    // then
    expect(status(state, T0 + 20)).toBe('working');
    expect(session(state).confirmedAt).not.toBeNull();
  });

  it('처음 보는 세션은 이름과 busy/idle로 만든다', () => {
    // when
    const state = reconcile(run([]), [
      obs({ sessionId: 'old1', name: '예전 세션', status: 'busy', cwd: '/w' }),
      obs({ sessionId: 'old2', status: 'idle' }),
    ]);
    // then
    expect(session(state, 'old1')).toMatchObject({ agentName: '예전 세션', cwd: '/w' });
    expect(status(state, LATER, 'old1')).toBe('working');
    expect(status(state, LATER, 'old2')).toBe('idle');
  });

  it('종료된 세션은 건드리지 않는다', () => {
    // when
    const state = reconcile(run([ev('SessionEnd', { reason: 'exit' })]), [obs({ status: 'busy' })]);
    // then
    expect(status(state, LATER)).toBe('ended');
  });
});

describe('tick', () => {
  it('종료된 서브에이전트를 SUBAGENT_HOLD 뒤 지운다', () => {
    // given
    const state = run([
      prompt,
      ev('SubagentStop', { at: T0 + 1, agentId: 'a1', agentType: 'Explore' }),
    ]);
    // when
    const kept = reduce(state, { type: 'tick' }, T0 + 1 + SUBAGENT_HOLD_MS);
    const pruned = reduce(state, { type: 'tick' }, T0 + 2 + SUBAGENT_HOLD_MS);
    // then
    expect(session(kept).subagents.size).toBe(1);
    expect(session(pruned).subagents.size).toBe(0);
  });

  it('종료된 세션을 ENDED_PRUNE 뒤 메모리에서 지운다', () => {
    // given
    const state = run([ev('SessionEnd', { reason: 'exit' })]);
    // when
    const pruned = reduce(state, { type: 'tick' }, T0 + ENDED_PRUNE_MS + 1);
    // then
    expect(pruned.sessions.size).toBe(0);
  });

  it('바뀐 것이 없으면 같은 state를 돌려준다', () => {
    // given
    const state = run([prompt]);
    // then
    expect(reduce(state, { type: 'tick' }, T0 + 1)).toBe(state);
  });
});

describe('restored', () => {
  it('복원 직후 모든 세션은 stale이고, 다음 이벤트나 reconcile로 풀린다', () => {
    // given
    const restored = reduce(run([prompt]), { type: 'restored' }, T0 + 5);
    // then
    expect(status(restored, T0 + 5)).toBe('stale');
    expect(status(run([ev('Stop', { at: T0 + 6, promptId: 'p1x' })], restored), T0 + 6)).toBe(
      'done',
    );
    expect(status(reconcile(restored, [obs({ status: 'busy' })]), LATER)).toBe('working');
  });
});

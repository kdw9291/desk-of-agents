import { describe, expect, it } from 'vitest';
import { MAX_HISTORY, RECONCILE_GRACE_MS } from '../../src/core/constants.js';
import { reduce, type OfficeState } from '../../src/core/reduce.js';
import { T0, ev, run, tool } from './helpers.js';

function kinds(state: OfficeState): string[] {
  return state.history.map((h) => `${h.sessionId}:${h.kind}${h.detail ? `(${h.detail})` : ''}`);
}

describe('이력', () => {
  it('한 턴의 흐름: 시작 → 입력 필요 → 해소 → 완료', () => {
    // when
    const state = run([
      ev('SessionStart', { at: T0, promptId: undefined, sessionTitle: 'api' }),
      ev('UserPromptSubmit', { at: T0 + 10 }),
      ev('PermissionRequest', { at: T0 + 20, tool: tool('Bash', 'terraform apply') }),
      ev('PreToolUse', { at: T0 + 90_010, toolUseId: 't1', tool: tool('Bash', 'terraform apply') }),
      ev('PostToolUse', {
        at: T0 + 90_020,
        toolUseId: 't1',
        tool: tool('Bash', 'terraform apply'),
      }),
      ev('Stop', { at: T0 + 90_040 }),
    ]);
    // then
    expect(kinds(state)).toEqual([
      's1:started',
      's1:needs_input(Bash terraform apply)',
      's1:resolved',
      's1:done',
    ]);
    expect(state.history[2]).toMatchObject({ waitedMs: 90_000, name: 'api' });
    expect(state.history.map((h) => h.id)).toEqual(['1', '2', '3', '4']);
  });

  it('실패와 종료는 이유를 남긴다', () => {
    // when
    const state = run([
      ev('UserPromptSubmit', { at: T0 }),
      ev('StopFailure', { at: T0 + 5, error: 'rate_limit' }),
      ev('SessionEnd', { at: T0 + 9, reason: 'prompt_input_exit' }),
    ]);
    // then
    expect(kinds(state)).toEqual([
      's1:started',
      's1:failed(rate_limit)',
      's1:ended(prompt_input_exit)',
    ]);
  });

  it('메시지 보냄과 전송 실패를 받는 쪽 이름과 함께 남긴다', () => {
    // given
    const send = (at: number, success: boolean) =>
      ev('PostToolUse', {
        at,
        toolUseId: `t${at}`,
        tool: tool('SendMessage', 'lab-b'),
        send: { to: 'lab-b', summary: 'ping', preview: 'ping body', messageHash: 'h' },
        sendResult: { success, msgId: success ? 'm1' : null, display: '' },
      });
    // when
    const state = run([
      ev('UserPromptSubmit', { at: T0 }),
      send(T0 + 1, true),
      send(T0 + 2, false),
    ]);
    // then
    expect(state.history.slice(1)).toEqual([
      expect.objectContaining({ kind: 'message_sent', to: 'lab-b', detail: 'ping' }),
      expect.objectContaining({ kind: 'message_failed', to: 'lab-b', detail: 'ping' }),
    ]);
  });

  it('상태가 그대로인 이벤트는 남기지 않는다(도구 사용 중의 Pre/Post)', () => {
    // when
    const state = run([
      ev('UserPromptSubmit', { at: T0 }),
      ev('PreToolUse', { at: T0 + 1, toolUseId: 't1', tool: tool('Read', 'a.ts') }),
      ev('PostToolUse', { at: T0 + 2, toolUseId: 't1', tool: tool('Read', 'a.ts') }),
    ]);
    // then
    expect(kinds(state)).toEqual(['s1:started']);
  });

  it('중복 이벤트는 이력도 한 번', () => {
    // given
    const stop = ev('Stop', { at: T0 + 5 });
    // when
    const state = run([ev('UserPromptSubmit', { at: T0 }), stop, { ...stop, at: T0 + 6 }]);
    // then
    expect(kinds(state)).toEqual(['s1:started', 's1:done']);
  });

  it(`최근 ${MAX_HISTORY}건만 남기고 id는 계속 늘어난다`, () => {
    // given: 턴 하나마다 완료 이력 하나(세션 수 상한과 무관하게 한 세션에서)
    const turns = MAX_HISTORY + 10;
    const events = Array.from({ length: turns }, (_, i) => [
      ev('UserPromptSubmit', { at: T0 + i * 10, promptId: `p${i}` }),
      ev('Stop', { at: T0 + i * 10 + 5, promptId: `p${i}` }),
    ]).flat();
    // when
    const state = run(events);
    // then: 시작 1 + 완료 turns
    expect(state.history).toHaveLength(MAX_HISTORY);
    expect(state.history[0]?.id).toBe(String(turns + 1 - MAX_HISTORY + 1));
    expect(state.history.at(-1)?.id).toBe(String(turns + 1));
  });

  it('reconcile로 사라진 세션의 종료도 남긴다', () => {
    // given
    const started = run([ev('UserPromptSubmit', { at: T0 })]);
    const later = T0 + RECONCILE_GRACE_MS + 1000;
    const seen = reduce(
      started,
      {
        type: 'reconcile',
        agents: [{ sessionId: 's1', name: null, cwd: null, status: 'busy', backgroundState: null }],
      },
      later,
    );
    // when
    const gone = reduce(seen, { type: 'reconcile', agents: [] }, later + 1000);
    // then
    expect(kinds(gone)).toEqual(['s1:started', 's1:ended(vanished)']);
  });
});

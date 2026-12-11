// 02-state-machine.md §4 매핑표: 한 행 = 테스트 한 개
import { describe, expect, it } from 'vitest';
import { DONE_HOLD_MS } from '../../src/core/constants.js';
import { emptyState, reduce } from '../../src/core/reduce.js';
import { T0, ev, run, session, status, tool } from './helpers.js';

const prompt = ev('UserPromptSubmit', { prompt: { kind: 'user', preview: '해 줘' } });
const pre = (id: string, at = T0 + 10, extra = {}) =>
  ev('PreToolUse', { at, toolUseId: id, tool: tool('Bash', 'ls'), ...extra });
const post = (id: string, at = T0 + 20, extra = {}) =>
  ev('PostToolUse', { at, toolUseId: id, tool: tool('Bash', 'ls'), ...extra });
const permission = (at = T0 + 15, extra = {}) =>
  ev('PermissionRequest', { at, tool: tool('Bash', 'ls'), ...extra });
const stop = (at = T0 + 30, running = 0) =>
  ev('Stop', {
    at,
    backgroundTasks: Array.from({ length: running }, (_, i) => ({
      id: `b${i}`,
      type: 'subagent',
      status: 'running',
    })),
  });

describe('reduce: 매핑표', () => {
  it('처음 보는 session_id의 아무 이벤트로 세션을 만든다(lazy 생성)', () => {
    // when
    const state = run([pre('t1', T0)]);
    // then
    expect(session(state).firstSeenAt).toBe(T0);
    expect(status(state, T0)).toBe('working');
  });

  it('SessionStart(startup)는 이름·작업 폴더를 기록하고 idle이다', () => {
    // when
    const state = run([
      ev('SessionStart', {
        source: 'startup',
        sessionTitle: 'lab-c',
        cwd: '/w',
        promptId: undefined,
      }),
    ]);
    // then
    expect(session(state)).toMatchObject({ title: 'lab-c', cwd: '/w' });
    expect(status(state, T0)).toBe('idle');
  });

  it('SessionStart(resume)는 종료를 해제한다', () => {
    // when
    const state = run([
      ev('SessionEnd', { reason: 'exit' }),
      ev('SessionStart', { at: T0 + 1, source: 'resume', promptId: undefined }),
    ]);
    // then
    expect(status(state, T0 + 1)).toBe('idle');
  });

  it('SessionStart(compact)는 진행 중인 턴을 닫지 않는다', () => {
    // when
    const state = run([
      prompt,
      ev('SessionStart', { at: T0 + 5, source: 'compact', promptId: undefined }),
    ]);
    // then
    expect(status(state, T0 + 5)).toBe('working');
  });

  it('UserPromptSubmit은 턴을 열고 이전 턴의 잔여 사실을 정리한다', () => {
    // given: 거부 뒤(이벤트 없음) 남은 열린 도구와 권한 대기
    const before = run([prompt, pre('t1'), permission()]);
    // when
    const state = run([ev('UserPromptSubmit', { at: T0 + 100, promptId: 'p2' })], before);
    // then
    expect(session(state)).toMatchObject({
      turnOpen: true,
      promptId: 'p2',
      pendingPermissions: [],
    });
    expect(session(state).openTools.size).toBe(0);
    expect(status(state, T0 + 100)).toBe('working');
  });

  it('UserPromptSubmit은 프롬프트 종류를 기록한다', () => {
    // when
    const state = run([
      ev('UserPromptSubmit', { prompt: { kind: 'task', taskId: 'b1', status: 'completed' } }),
    ]);
    // then
    expect(session(state).lastPrompt).toEqual({ kind: 'task', taskId: 'b1', status: 'completed' });
  });

  it('PreToolUse는 열린 도구 호출과 마지막 도구를 기록한다', () => {
    // when
    const state = run([prompt, pre('t1')]);
    // then
    expect([...session(state).openTools.keys()]).toEqual(['t1']);
    expect(session(state).lastTool).toEqual({ name: 'Bash', target: 'ls' });
  });

  it('PermissionRequest는 needs_input으로 만들고 진입 시각을 기록한다', () => {
    // when
    const state = run([prompt, pre('t1'), permission(T0 + 15)]);
    // then
    expect(status(state, T0 + 15)).toBe('needs_input');
    expect(session(state).needsInputSince).toBe(T0 + 15);
  });

  it('PostToolUse는 같은 키의 권한 대기를 풀고 working으로 돌린다', () => {
    // when
    const state = run([prompt, pre('t1'), permission(), post('t1')]);
    // then
    expect(status(state, T0 + 20)).toBe('working');
    expect(session(state).needsInputSince).toBeNull();
    expect(session(state).openTools.size).toBe(0);
  });

  it('PostToolUseFailure도 도구 호출과 대기를 닫는다', () => {
    // when
    const state = run([
      prompt,
      pre('t1'),
      permission(),
      ev('PostToolUseFailure', {
        at: T0 + 20,
        toolUseId: 't1',
        tool: tool('Bash', 'ls'),
        error: 'Exit 1',
      }),
    ]);
    // then
    expect(status(state, T0 + 20)).toBe('working');
    expect(session(state).openTools.size).toBe(0);
  });

  it('PermissionDenied는 같은 키의 대기와 도구 호출을 지운다', () => {
    // when
    const state = run([
      prompt,
      pre('t1'),
      permission(),
      ev('PermissionDenied', { at: T0 + 20, toolUseId: 't1', tool: tool('Bash', 'ls') }),
    ]);
    // then
    expect(session(state).pendingPermissions).toEqual([]);
    expect(session(state).openTools.size).toBe(0);
  });

  it('Notification(permission_prompt)은 대기가 없을 때만 출처 미상 대기를 추가한다', () => {
    // when
    const fresh = run([
      prompt,
      ev('Notification', { at: T0 + 6, notificationType: 'permission_prompt' }),
    ]);
    const already = run([
      prompt,
      pre('t1'),
      permission(),
      ev('Notification', { at: T0 + 21, notificationType: 'permission_prompt' }),
    ]);
    // then
    expect(status(fresh, T0 + 6)).toBe('needs_input');
    expect(session(already).pendingPermissions).toHaveLength(1);
  });

  it('Notification(elicitation_dialog)은 needs_input, elicitation_complete는 해제한다', () => {
    // when
    const waiting = run([
      prompt,
      ev('Notification', { at: T0 + 1, notificationType: 'elicitation_dialog' }),
    ]);
    const done = run(
      [ev('Notification', { at: T0 + 2, notificationType: 'elicitation_complete' })],
      waiting,
    );
    // then
    expect(status(waiting, T0 + 1)).toBe('needs_input');
    expect(status(done, T0 + 2)).toBe('working');
  });

  it('Notification(idle_prompt)은 열린 도구·대기가 없으면 턴을 닫는다(Stop 유실 대비)', () => {
    // when
    const state = run([
      prompt,
      ev('Notification', { at: T0 + 60_000, notificationType: 'idle_prompt' }),
    ]);
    // then
    expect(session(state).turnOpen).toBe(false);
    expect(status(state, T0 + 60_000 + DONE_HOLD_MS)).toBe('idle');
  });

  it('Notification(idle_prompt)은 열린 도구가 있으면 무시한다', () => {
    // when
    const state = run([
      prompt,
      pre('t1'),
      ev('Notification', { at: T0 + 30, notificationType: 'idle_prompt' }),
    ]);
    // then
    expect(status(state, T0 + 30)).toBe('working');
  });

  it('그 밖의 Notification은 상태를 바꾸지 않는다', () => {
    // when
    const state = run([
      prompt,
      ev('Notification', { at: T0 + 1, notificationType: 'agent_completed' }),
    ]);
    // then
    expect(status(state, T0 + 1)).toBe('working');
  });

  it('Stop에 실행 중 백그라운드 작업이 있으면 working을 유지한다', () => {
    // when
    const state = run([prompt, stop(T0 + 30, 1)]);
    // then
    expect(session(state)).toMatchObject({ turnOpen: false, backgroundRunning: 1 });
    expect(status(state, T0 + 30)).toBe('working');
  });

  it('Stop에 실행 중 작업이 없으면 done, DONE_HOLD 뒤 idle', () => {
    // when
    const state = run([prompt, pre('t1'), stop()]);
    // then
    expect(status(state, T0 + 30)).toBe('done');
    expect(status(state, T0 + 30 + DONE_HOLD_MS)).toBe('idle');
  });

  it('StopFailure는 failed이고 오류 종류를 기록한다', () => {
    // when
    const state = run([prompt, ev('StopFailure', { at: T0 + 5, error: 'rate_limit' })]);
    // then
    expect(status(state, T0 + 5)).toBe('failed');
    expect(session(state).failure).toEqual({ error: 'rate_limit' });
  });

  it('failed 뒤 새 입력이 오면 working', () => {
    // when
    const state = run([
      prompt,
      ev('StopFailure', { at: T0 + 5, error: 'rate_limit' }),
      ev('UserPromptSubmit', { at: T0 + 10, promptId: 'p2' }),
    ]);
    // then
    expect(status(state, T0 + 10)).toBe('working');
  });

  it('SubagentStart는 서브에이전트를 running으로 만들고 세션 상태에는 영향이 없다', () => {
    // when
    const state = run([
      ev('SessionStart', { source: 'startup', promptId: undefined }),
      ev('SubagentStart', { at: T0 + 1, agentId: 'a1', agentType: 'Explore' }),
    ]);
    // then
    expect(session(state).subagents.get('a1')).toMatchObject({
      type: 'Explore',
      status: 'running',
    });
    expect(status(state, T0 + 1)).toBe('idle');
  });

  it('agent_type이 빈 SubagentStop은 무시한다', () => {
    // when
    const state = run([prompt, ev('SubagentStop', { at: T0 + 1, agentId: 'a9', agentType: '' })]);
    // then
    expect(session(state).subagents.size).toBe(0);
  });

  it('SubagentStop은 Start가 없었어도 finished로 기록한다', () => {
    // when
    const state = run([
      prompt,
      ev('SubagentStop', { at: T0 + 1, agentId: 'a1', agentType: 'Explore' }),
    ]);
    // then
    expect(session(state).subagents.get('a1')).toMatchObject({
      status: 'finished',
      finishedAt: T0 + 1,
    });
  });

  it('SessionEnd는 ended로 만들고 서브에이전트를 비운다', () => {
    // when
    const state = run([
      prompt,
      ev('SubagentStart', { at: T0 + 1, agentId: 'a1', agentType: 'Explore' }),
      ev('SessionEnd', { at: T0 + 2, reason: 'prompt_input_exit' }),
    ]);
    // then
    expect(status(state, T0 + 2)).toBe('ended');
    expect(session(state).subagents.size).toBe(0);
  });

  it('ended 뒤 새 입력이 오면 다시 working', () => {
    // when
    const state = run([
      ev('SessionEnd', { reason: 'exit' }),
      ev('UserPromptSubmit', { at: T0 + 1, promptId: 'p2' }),
    ]);
    // then
    expect(status(state, T0 + 1)).toBe('working');
  });
});

describe('reduce: 서브에이전트 도구 이벤트', () => {
  it('agent_id가 붙은 도구 이벤트는 서브에이전트만 갱신하고 세션의 열린 도구에 넣지 않는다', () => {
    // when
    const state = run([
      prompt,
      stop(T0 + 5, 1),
      ev('PreToolUse', {
        at: T0 + 10,
        toolUseId: 't9',
        agentId: 'a1',
        agentType: 'Explore',
        tool: tool('Glob', '**/*.ts'),
      }),
    ]);
    // then
    expect(session(state).openTools.size).toBe(0);
    expect(session(state).turnOpen).toBe(false);
    expect(session(state).subagents.get('a1')?.lastTool).toEqual({
      name: 'Glob',
      target: '**/*.ts',
    });
  });

  it('서브에이전트의 권한 요청도 세션을 needs_input으로 만든다', () => {
    // when
    const state = run([prompt, permission(T0 + 15, { agentId: 'a1' })]);
    // then
    expect(status(state, T0 + 15)).toBe('needs_input');
    expect(session(state).pendingPermissions[0]?.agentId).toBe('a1');
  });
});

describe('reduce: 순서·중복·늦은 이벤트', () => {
  it('PermissionRequest가 PreToolUse보다 먼저 와도 결과가 같다', () => {
    // when
    const normal = run([prompt, pre('t1', T0 + 10), permission(T0 + 16)]);
    const swapped = run([prompt, permission(T0 + 10), pre('t1', T0 + 16)]);
    // then
    expect(status(swapped, T0 + 16)).toBe(status(normal, T0 + 16));
    expect(status(swapped, T0 + 16)).toBe('needs_input');
  });

  it('PostToolUse 뒤에 늦게 온 PreToolUse는 무시한다(working에 갇히지 않음)', () => {
    // when
    const state = run([prompt, post('t1', T0 + 20), pre('t1', T0 + 21), stop(T0 + 30)]);
    // then
    expect(session(state).openTools.size).toBe(0);
    expect(status(state, T0 + 30)).toBe('done');
  });

  it('같은 이벤트가 두 번 와도 한 번과 같다', () => {
    // when
    const once = run([prompt, pre('t1'), permission()]);
    const twice = run([prompt, prompt, pre('t1'), pre('t1'), permission(), permission()]);
    // then
    expect(session(twice).pendingPermissions).toHaveLength(1);
    expect(session(twice).openTools.size).toBe(session(once).openTools.size);
  });

  it('중복 판정은 5분이 지나면 잊는다', () => {
    // given
    const first = run([ev('SubagentStart', { agentId: 'a1', agentType: 'Explore' })]);
    // when
    const again = reduce(
      first,
      {
        type: 'event',
        event: ev('SubagentStart', { at: T0 + 6 * 60_000, agentId: 'a1', agentType: 'Plan' }),
      },
      T0 + 6 * 60_000,
    );
    // then
    expect(session(again).subagents.get('a1')?.type).toBe('Plan');
  });

  it('이전 턴의 늦은 PreToolUse는 현재 턴 상태를 바꾸지 않는다', () => {
    // given: 턴 p2가 T0+100에 시작
    const state = run([
      prompt,
      ev('UserPromptSubmit', { at: T0 + 100, promptId: 'p2' }),
      stop(T0 + 110),
    ]);
    // when: 턴 p1의 Pre가 늦게 도착
    const after = run(
      [ev('PreToolUse', { at: T0 + 50, promptId: 'p1', toolUseId: 'old', tool: tool('Bash') })],
      state,
    );
    // then
    expect(session(after).openTools.size).toBe(0);
    expect(status(after, T0 + 110)).toBe('done');
  });

  it('더 오래된 UserPromptSubmit이 늦게 와도 현재 턴을 덮지 않는다', () => {
    // when
    const state = run([
      ev('UserPromptSubmit', { at: T0 + 100, promptId: 'p2' }),
      ev('UserPromptSubmit', { at: T0 + 50, promptId: 'p1' }),
    ]);
    // then
    expect(session(state).promptId).toBe('p2');
  });

  it('ended 뒤 늦게 온 Stop은 상태를 되살리지 않는다', () => {
    // when
    const state = run([prompt, ev('SessionEnd', { at: T0 + 10, reason: 'exit' }), stop(T0 + 5)]);
    // then
    expect(status(state, T0 + 10)).toBe('ended');
  });
});

describe('reduce: 불변성', () => {
  it('입력 state를 바꾸지 않는다', () => {
    // given
    const before = run([prompt, pre('t1')]);
    const snapshot = JSON.stringify(
      [...before.sessions.values()].map((s) => [...s.openTools.keys()]),
    );
    // when
    reduce(before, { type: 'event', event: post('t1') }, T0 + 20);
    // then
    expect(JSON.stringify([...before.sessions.values()].map((s) => [...s.openTools.keys()]))).toBe(
      snapshot,
    );
    expect(session(before).openTools.has('t1')).toBe(true);
  });

  it('빈 상태에서 시작할 수 있다', () => {
    // then
    expect(emptyState().sessions.size).toBe(0);
  });
});

describe('reduce: 세션 출처(pid·실행 위치·대화 여부)', () => {
  it('이벤트의 pid·실행 위치를 기억하고 새 프로세스(resume)면 바꾼다', () => {
    // when
    const s = run([
      ev('SessionStart', { pid: 100, entrypoint: 'cli' }),
      ev('SessionEnd', { at: T0 + 1, reason: 'other' }),
      ev('SessionStart', { at: T0 + 2, source: 'resume', pid: 200 }),
    ]);
    // then
    expect(session(s)).toMatchObject({ pid: 200, entrypoint: 'cli' });
  });

  it('입력이 오기 전에는 대화 없음, 입력이 오면 대화 있음', () => {
    // then
    expect(session(run([ev('SessionStart')])).prompted).toBe(false);
    expect(
      session(run([ev('SessionStart'), ev('UserPromptSubmit', { at: T0 + 1 })])).prompted,
    ).toBe(true);
  });

  it('resume으로 시작한 세션은 이전 대화가 있다', () => {
    // then
    expect(session(run([ev('SessionStart', { source: 'resume' })])).prompted).toBe(true);
  });
});
